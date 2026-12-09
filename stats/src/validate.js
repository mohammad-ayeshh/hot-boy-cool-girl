// Checks one batch of play stats from a phone (docs/PLAY_STATS.md, "API contract") and turns it into clean rows.
// Pure: no Cloudflare APIs, so `npm run check:stats` can run it in Node. Anything unexpected is dropped or trimmed;
// a batch is refused only when it can't be tied to a player.

export const MAX_BODY = 8 * 1024; // bytes
export const MAX_EVENTS = 50;

export const EVENTS = new Set([
  'open',
  'room_create',
  'room_join',
  'room_fail',
  'paired',
  'level_start',
  'level_end',
  'designer',
  'site_play',
  'site_apk',
  'site_feedback',
  'js_error',
]);
const APPS = new Set(['web', 'app', 'test', 'site']);
const ID = /^[A-Za-z0-9_-]{8,40}$/;
const LEVEL = /^(\d{1,2}-\d{1,2}|custom)$/;

/** A trimmed string of at most `max` characters, or null. Control characters are removed. */
function str(x, max) {
  if (typeof x !== 'string') return null;
  // eslint-disable-next-line no-control-regex
  const s = x.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);
  return s || null;
}

/** A finite number clamped to [lo, hi] and rounded to 0.1, or null. */
function num(x, lo, hi) {
  if (typeof x !== 'number' || !Number.isFinite(x)) return null;
  return Math.round(Math.min(hi, Math.max(lo, x)) * 10) / 10;
}

/**
 * @param {string} text the request body
 * @param {number} now the server's clock (ms); event times are placed relative to it
 * @param {string | null} country two-letter country from Cloudflare, if any
 * @returns {{ ok: true, session: object, events: object[] } | { ok: false, why: string }}
 */
export function validate(text, now, country = null) {
  if (typeof text !== 'string' || !text) return { ok: false, why: 'empty' };
  if (new TextEncoder().encode(text).length > MAX_BODY) return { ok: false, why: 'too big' };
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    return { ok: false, why: 'not JSON' };
  }
  if (!body || typeof body !== 'object' || body.v !== 1) return { ok: false, why: 'wrong version' };
  if (typeof body.pid !== 'string' || !ID.test(body.pid)) return { ok: false, why: 'bad pid' };
  if (typeof body.sid !== 'string' || !ID.test(body.sid)) return { ok: false, why: 'bad sid' };
  if (!Array.isArray(body.ev)) return { ok: false, why: 'no events' };
  if (body.ev.length > MAX_EVENTS) return { ok: false, why: 'too many events' };

  // Event times are "ms since the page opened". The phone sends a batch right after its newest event (at most
  // ~15 s later), so the newest event is placed at `now` and the others before it.
  const raw = body.ev.filter((e) => e && typeof e === 'object' && EVENTS.has(e.e));
  const ts = raw.map((e) => num(e.t, 0, 1e10) ?? 0);
  const newest = ts.length ? Math.max(...ts) : 0;
  const events = raw.map((e, i) => {
    const lv = typeof e.lv === 'string' && LEVEL.test(e.lv) ? e.lv : null;
    return {
      t: Math.round(now - (newest - ts[i])),
      e: e.e,
      lv,
      a: num(e.a, 0, 1e6),
      b: num(e.b, 0, 1e6),
      c: num(e.c, 0, 1e6),
      s: str(e.s, 120),
    };
  });

  const dev = body.dev && typeof body.dev === 'object' ? body.dev : {};
  const cc = typeof country === 'string' && /^[A-Z]{2}$/.test(country) ? country : null;
  const session = {
    sid: body.sid,
    pid: body.pid,
    first_t: events.length ? Math.min(...events.map((e) => e.t)) : now,
    last_t: now,
    app: APPS.has(body.app) ? body.app : 'web',
    ver: str(String(body.ver ?? ''), 20),
    src: str(body.from, 60),
    country: cc,
    os: str(dev.os, 30),
    osv: str(dev.osv, 20),
    model: str(dev.model, 40),
    browser: str(dev.browser, 30),
    w: num(dev.w, 0, 10000),
    h: num(dev.h, 0, 10000),
    lang: str(dev.lang, 20),
  };
  return { ok: true, session, events };
}
