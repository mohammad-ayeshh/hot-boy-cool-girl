// Best-time records (docs/GAME_DESIGN.md 13.10). One record per official level: the fastest win and the pair who did
// it. Both phones of a pair send the same run (level, run id, time); a record counts only when the two claims meet.
// Names go through the same filter as the game (src/game/names.ts); a name that isn't allowed is saved as ''
// ("Anonymous"). Times are accepted as sent (owner, 2026-12-12).

import { recordName, typedName } from '../../src/game/names.ts';

const PAIR_WINDOW_MS = 30_000; // both phones' claims must arrive within 30 s of each other
const SAME_TIME = 0.2; // seconds: the two phones' times must agree this closely
const PER_LEVEL_MS = 30_000; // one claim per level per phone every 30 s
const PER_HOUR = 30; // and at most 30 claims an hour per phone
const CACHE_S = 300; // the public list is cached by Cloudflare for 5 minutes
export const MAX_RECORD_BODY = 1_000;
const LIST_URL = 'https://records.cache/list'; // cache key for the public list (any fixed URL works)

const LV = /^\d{1,2}-\d{1,2}$/;
const RUN = /^[A-Za-z0-9:_-]{4,40}$/;
const ID = /^[A-Za-z0-9_-]{8,40}$/;

/** Checks a phone's claim. Returns { ok, why } or { ok, claim }. Pure: tested by tools/stats_check.ts. */
export function validateClaim(text) {
  let b;
  try {
    b = JSON.parse(text);
  } catch {
    return { ok: false, why: 'bad json' };
  }
  if (!b || typeof b !== 'object' || b.v !== 1) return { ok: false, why: 'bad version' };
  if (typeof b.lv !== 'string' || !LV.test(b.lv)) return { ok: false, why: 'bad level' };
  if (typeof b.run !== 'string' || !RUN.test(b.run)) return { ok: false, why: 'bad run' };
  if (typeof b.id !== 'string' || !ID.test(b.id)) return { ok: false, why: 'bad id' };
  if (b.elem !== 'fire' && b.elem !== 'water') return { ok: false, why: 'bad side' };
  if (typeof b.time !== 'number' || !Number.isFinite(b.time) || b.time <= 0 || b.time > 3600) return { ok: false, why: 'bad time' };
  return {
    ok: true,
    claim: { lv: b.lv, run: b.run, id: b.id, elem: b.elem, time: Math.round(b.time * 10) / 10, name: recordName(b.name) },
  };
}

const flagOk = (cc) => (typeof cc === 'string' && /^[A-Z]{2}$/.test(cc) && cc !== 'XX' && cc !== 'T1' ? cc : null);

/** POST /r: one phone's claim. Answers { status: 'waiting' | 'record' | 'slower' }. */
export async function claimRecord(request, env, ctx, headers) {
  const reply = (data, status = 200) =>
    new Response(JSON.stringify(data), { status, headers: { ...headers, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
  if (Number(request.headers.get('Content-Length') || 0) > MAX_RECORD_BODY) return reply({ error: 'too big' }, 413);
  const text = await request.text();
  if (text.length > MAX_RECORD_BODY) return reply({ error: 'too big' }, 413);
  const res = validateClaim(text);
  if (!res.ok) return reply({ error: res.why }, 400);
  const c = res.claim;
  const now = Date.now();
  const db = env.DB;

  const limits = await db
    .prepare(
      `SELECT SUM(t >= ?) AS hour, SUM(lv = ? AND t >= ?) AS level FROM claims WHERE pid = ? AND t >= ?`,
    )
    .bind(now - 3_600_000, c.lv, now - PER_LEVEL_MS, c.id, now - 3_600_000)
    .first();
  if ((limits?.hour ?? 0) >= PER_HOUR || (limits?.level ?? 0) >= 1) return reply({ status: 'limited' }, 429);

  const cc = flagOk(request.cf?.country);
  await db
    .prepare('INSERT INTO claims (lv, run, pid, elem, name, cc, time, t) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(c.lv, c.run, c.id, c.elem, c.name, cc, c.time, now)
    .run();

  // the friend's phone: same level and run, the other side, another phone, a time that agrees, sent just now
  const mate = await db
    .prepare(
      `SELECT pid, elem, name, cc, time FROM claims
       WHERE lv = ? AND run = ? AND pid != ? AND elem != ? AND t >= ? AND ABS(time - ?) <= ?
       ORDER BY t DESC LIMIT 1`,
    )
    .bind(c.lv, c.run, c.id, c.elem, now - PAIR_WINDOW_MS, c.time, SAME_TIME)
    .first();
  if (!mate) return reply({ status: 'waiting' });

  const fire = c.elem === 'fire' ? { ...c, pid: c.id, cc } : mate;
  const water = c.elem === 'water' ? { ...c, pid: c.id, cc } : mate;
  const time = Math.min(c.time, mate.time);
  // only replaces a slower record (or none): one statement, so two pairs finishing at once can't overwrite a faster one
  const done = await db
    .prepare(
      `INSERT INTO records (lv, time, fire, water, fire_cc, water_cc, fire_pid, water_pid, t)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(lv) DO UPDATE SET time = excluded.time, fire = excluded.fire, water = excluded.water,
         fire_cc = excluded.fire_cc, water_cc = excluded.water_cc, fire_pid = excluded.fire_pid,
         water_pid = excluded.water_pid, t = excluded.t
       WHERE excluded.time < records.time`,
    )
    .bind(c.lv, time, fire.name, water.name, fire.cc, water.cc, fire.pid, water.pid, now)
    .run();
  if (!done.meta?.changes) return reply({ status: 'slower' });
  ctx.waitUntil(caches.default.delete(LIST_URL));
  return reply({ status: 'record', time });
}

/** GET /records: every record, as one small list, cached by Cloudflare for 5 minutes. */
export async function listRecords(env, ctx, headers) {
  const cache = caches.default;
  let res = await cache.match(LIST_URL);
  if (!res) {
    const rows = (await env.DB.prepare('SELECT lv, time, fire, water, fire_cc, water_cc FROM records').all()).results;
    const r = Object.fromEntries(rows.map((x) => [x.lv, [x.time, x.fire || '', x.water || '', x.fire_cc || '', x.water_cc || '']]));
    res = new Response(JSON.stringify({ v: 1, r }), {
      headers: { 'Content-Type': 'application/json', 'Cache-Control': `public, max-age=${CACHE_S}` },
    });
    ctx.waitUntil(cache.put(LIST_URL, res.clone()));
  }
  const out = new Response(res.body, res);
  for (const [k, v] of Object.entries(headers)) out.headers.set(k, v);
  return out;
}

/** The owner's page: list every record, delete one, or rename one side (name '' = Anonymous). */
export async function ownerRecords(request, env, ctx) {
  const json = (data, status = 200) =>
    new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
  if (request.method === 'GET') {
    const rows = (await env.DB.prepare('SELECT lv, time, fire, water, fire_cc, water_cc, t FROM records').all()).results;
    return json({ records: rows });
  }
  if (request.method !== 'POST') return json({ error: 'use GET or POST' }, 405);
  let b;
  try {
    b = await request.json();
  } catch {
    return json({ error: 'bad json' }, 400);
  }
  if (!b || typeof b.lv !== 'string' || !LV.test(b.lv)) return json({ error: 'bad level' }, 400);
  if (b.act === 'delete') {
    await env.DB.prepare('DELETE FROM records WHERE lv = ?').bind(b.lv).run();
  } else if (b.act === 'rename' && (b.side === 'fire' || b.side === 'water')) {
    const name = typedName(String(b.name ?? '')).trim();
    await env.DB.prepare(`UPDATE records SET ${b.side} = ? WHERE lv = ?`).bind(name, b.lv).run(); // side is one of two fixed words
  } else return json({ error: 'bad action' }, 400);
  ctx.waitUntil(caches.default.delete(LIST_URL));
  return json({ ok: true });
}

/** Daily clean-up: claims are only needed for a minute; keep a day for the rate limits and in case of questions. */
export const cleanClaims = (env) => env.DB.prepare('DELETE FROM claims WHERE t < ?').bind(Date.now() - 86_400_000).run();
