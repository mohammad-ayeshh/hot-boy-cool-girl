// Play stats (docs/GAME_DESIGN.md 13.9, docs/PLAY_STATS.md). A separate Worker from the relay, so a bug here can
// never stop friends from connecting. Phones POST small anonymous event batches to /e; the owner reads them on
// /stats (password = the STATS_KEY secret). A daily clean-up deletes everything older than 12 months.

import { validate, MAX_BODY } from './validate.js';
import { PAGE } from './page.js';
import { claimRecord, cleanClaims, listRecords, ownerRecords } from './records.js';

const KEEP_DAYS = 365;
const DAY = 86_400_000;

// Pages allowed to send (same list as relay/src/index.js; the Android app's page is https://localhost).
const ALLOWED = [
  /^https:\/\/mohammad-ayeshh\.github\.io$/,
  /^https?:\/\/localhost(:\d+)?$/,
  /^https?:\/\/127\.0\.0\.1(:\d+)?$/,
  /^https?:\/\/(10|192\.168|172\.(1[6-9]|2\d|3[01]))\.[\d.]+(:\d+)?$/, // dev server on the home network
];

function cors(origin) {
  const ok = origin && ALLOWED.some((re) => re.test(origin));
  return ok
    ? {
        'Access-Control-Allow-Origin': origin,
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type',
        Vary: 'Origin',
      }
    : null;
}

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname === '/e') return collect(request, env);
    // best-time records (13.10): the list for everyone, a claim from a phone, and the owner's list/edit
    if (url.pathname === '/records' || url.pathname === '/r') {
      const headers = cors(request.headers.get('Origin'));
      if (!headers) return new Response('Not allowed', { status: 403 });
      if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
      if (url.pathname === '/records' && request.method === 'GET') return listRecords(env, ctx, headers);
      if (url.pathname === '/r' && request.method === 'POST') return claimRecord(request, env, ctx, headers);
      return new Response('Wrong method', { status: 405, headers });
    }
    if (url.pathname === '/api/records') {
      const denied = checkKey(request, env);
      return denied ?? ownerRecords(request, env, ctx);
    }
    if (url.pathname === '/stats' && request.method === 'GET')
      return new Response(PAGE, {
        headers: {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'no-store',
          'Content-Security-Policy': "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'",
          'X-Robots-Tag': 'noindex',
        },
      });
    if (url.pathname === '/api/summary' && request.method === 'GET') return summary(request, env, url);
    return new Response('Not found', { status: 404 });
  },

  async scheduled(_event, env) {
    const old = Date.now() - KEEP_DAYS * DAY;
    await env.DB.batch([
      env.DB.prepare('DELETE FROM events WHERE t < ?').bind(old),
      env.DB.prepare('DELETE FROM sessions WHERE last_t < ?').bind(old),
    ]);
    await cleanClaims(env);
  },
};

// ---------------------------------------------------------------- receiving events

async function collect(request, env) {
  const headers = cors(request.headers.get('Origin'));
  if (!headers) return new Response('Not allowed', { status: 403 });
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  if (request.method !== 'POST') return new Response('Use POST', { status: 405, headers });
  if (Number(request.headers.get('Content-Length') || 0) > MAX_BODY)
    return new Response('Too big', { status: 413, headers });

  const text = await request.text();
  const res = validate(text, Date.now(), request.cf?.country ?? null);
  if (!res.ok) return new Response(res.why, { status: 400, headers });

  const s = res.session;
  const stmts = [
    env.DB.prepare(
      `INSERT INTO sessions (sid, pid, first_t, last_t, app, ver, src, country, os, osv, model, browser, w, h, lang)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(sid) DO UPDATE SET last_t = excluded.last_t,
         model = COALESCE(excluded.model, sessions.model), country = COALESCE(sessions.country, excluded.country)`,
    ).bind(s.sid, s.pid, s.first_t, s.last_t, s.app, s.ver, s.src, s.country, s.os, s.osv, s.model, s.browser, s.w, s.h, s.lang),
    ...res.events.map((e) =>
      env.DB.prepare('INSERT INTO events (sid, pid, t, e, lv, a, b, c, s) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)').bind(
        s.sid, s.pid, e.t, e.e, e.lv, e.a, e.b, e.c, e.s,
      ),
    ),
  ];
  await env.DB.batch(stmts);
  return new Response(null, { status: 204, headers });
}

// ---------------------------------------------------------------- the owner's summary

/** Compares two strings in time that doesn't depend on where they differ. */
function sameKey(a, b) {
  const x = new TextEncoder().encode(a);
  const y = new TextEncoder().encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

// Columns the page may break players down by (never taken from the request).
const BREAKDOWNS = ['app', 'os', 'model', 'browser', 'country', 'src', 'lang'];

/** The owner's password check for /api/*: null when it's right, otherwise the answer to send. */
function checkKey(request, env) {
  if (!env.STATS_KEY) return json({ error: 'STATS_KEY is not set on the Worker' }, 503);
  const auth = request.headers.get('Authorization') || '';
  if (!sameKey(auth, `Bearer ${env.STATS_KEY}`)) return json({ error: 'wrong password' }, 401);
  return null;
}

async function summary(request, env, url) {
  const denied = checkKey(request, env);
  if (denied) return denied;

  const days = Math.min(400, Math.max(1, Math.round(Number(url.searchParams.get('days')) || 30)));
  const tz = Math.min(840, Math.max(-840, Math.round(Number(url.searchParams.get('tz')) || 0))); // minutes east of UTC
  const now = Date.now();
  const since = now - days * DAY;
  const local = `(first_t / 1000 + ${tz * 60})`; // tz is a clamped integer, safe to inline
  const db = env.DB;
  const all = (sql, ...args) => db.prepare(sql).bind(...args).all().then((r) => r.results);
  const one = (sql, ...args) => db.prepare(sql).bind(...args).first();

  const [players, newPlayers, perDay, perHour, site, rooms, roomFails, levels, recent, errors, ...breakdowns] =
    await Promise.all([
      one(
        `SELECT COUNT(DISTINCT CASE WHEN last_t >= ? THEN pid END) AS day,
                COUNT(DISTINCT CASE WHEN last_t >= ? THEN pid END) AS week,
                COUNT(DISTINCT CASE WHEN last_t >= ? THEN pid END) AS month,
                COUNT(DISTINCT CASE WHEN last_t >= ? THEN pid END) AS range,
                COUNT(DISTINCT pid) AS ever
         FROM sessions WHERE app != 'site'`,
        now - DAY, now - 7 * DAY, now - 30 * DAY, since,
      ),
      one(
        `SELECT COUNT(*) AS n FROM
           (SELECT pid, MIN(first_t) AS f FROM sessions WHERE app != 'site' GROUP BY pid HAVING MAX(last_t) >= ?)
         WHERE f >= ?`,
        since, since,
      ),
      all(
        `SELECT date(${local}, 'unixepoch') AS d,
                COUNT(DISTINCT CASE WHEN app != 'site' THEN pid END) AS players,
                COUNT(DISTINCT CASE WHEN app = 'site' THEN pid END) AS visitors
         FROM sessions WHERE first_t >= ? GROUP BY d ORDER BY d`,
        since,
      ),
      all(
        `SELECT CAST(strftime('%H', ${local}, 'unixepoch') AS INTEGER) AS h, COUNT(*) AS n
         FROM sessions WHERE first_t >= ? AND app != 'site' GROUP BY h ORDER BY h`,
        since,
      ),
      all(
        `SELECT e, COUNT(*) AS n, COUNT(DISTINCT pid) AS people FROM events
         WHERE t >= ? AND e IN ('site_play', 'site_apk', 'site_feedback') GROUP BY e`,
        since,
      ).then(async (clicks) => ({
        visitors: (await one(`SELECT COUNT(DISTINCT pid) AS n FROM sessions WHERE app = 'site' AND last_t >= ?`, since)).n,
        clicks,
      })),
      all(
        `SELECT e, COUNT(*) AS n FROM events
         WHERE t >= ? AND e IN ('room_create', 'room_join', 'room_fail', 'paired', 'designer') GROUP BY e`,
        since,
      ),
      all(
        `SELECT s.app AS app, ev.s AS why, COUNT(*) AS n FROM events ev JOIN sessions s ON s.sid = ev.sid
         WHERE ev.t >= ? AND ev.e = 'room_fail' GROUP BY s.app, ev.s`,
        since,
      ),
      all(
        `SELECT lv,
                COUNT(DISTINCT CASE WHEN e = 'level_start' THEN pid END) AS players,
                SUM(e = 'level_start') AS tries,
                COUNT(DISTINCT CASE WHEN e = 'level_end' AND s = 'win' THEN pid END) AS winners,
                SUM(e = 'level_end' AND s = 'quit') AS quits,
                SUM(e = 'level_end' AND s = 'hidden') AS hidden,
                SUM(e = 'level_end' AND s = 'drop') AS drops,
                AVG(CASE WHEN e = 'level_end' AND s = 'win' THEN a END) AS win_time,
                AVG(CASE WHEN e = 'level_end' AND s = 'win' THEN b END) AS win_deaths,
                AVG(CASE WHEN e = 'level_end' AND s = 'win' THEN c END) AS stars,
                AVG(CASE WHEN e = 'level_end' AND s != 'win' THEN b END) AS lose_deaths
         FROM events WHERE t >= ? AND lv IS NOT NULL AND e IN ('level_start', 'level_end') GROUP BY lv`,
        since,
      ),
      all(
        `SELECT x.sid, substr(x.pid, 1, 6) AS player, x.first_t, x.last_t, x.app, x.country, x.os, x.osv, x.model,
                x.browser, x.src, x.lang,
                (SELECT COUNT(*) FROM sessions p WHERE p.pid = x.pid) AS visits,
                (SELECT group_concat(lv, ' ') FROM (SELECT DISTINCT ev.lv AS lv FROM events ev
                   WHERE ev.sid = x.sid AND ev.e = 'level_start' AND ev.lv IS NOT NULL)) AS levels,
                (SELECT COUNT(*) FROM events ev WHERE ev.sid = x.sid AND ev.e = 'level_end' AND ev.s = 'win') AS wins
         FROM sessions x ORDER BY x.last_t DESC LIMIT 50`,
      ),
      all(
        `SELECT s AS msg, COUNT(*) AS n, MAX(t) AS last FROM events
         WHERE t >= ? AND e = 'js_error' GROUP BY s ORDER BY n DESC LIMIT 15`,
        since,
      ),
      ...BREAKDOWNS.map((col) =>
        all(
          `SELECT COALESCE(${col}, '?') AS k, COUNT(DISTINCT pid) AS n FROM sessions
           WHERE last_t >= ? ${col === 'app' ? '' : "AND app != 'site'"} GROUP BY k ORDER BY n DESC LIMIT 15`,
          since,
        ),
      ),
    ]);

  return json({
    now,
    days,
    players,
    newPlayers: newPlayers.n,
    perDay,
    perHour,
    site,
    rooms,
    roomFails,
    levels,
    recent,
    errors,
    breakdowns: Object.fromEntries(BREAKDOWNS.map((col, i) => [col, breakdowns[i]])),
  });
}
