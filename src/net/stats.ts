// Anonymous play stats (design doc 13.9, docs/PLAY_STATS.md). Small event batches go to our own Cloudflare Worker
// (stats/), never to Google or an ad company. Rules: a random player id made on this phone, never a name; the game
// never waits for stats and nothing here can throw into the game; the player can switch it off in Settings, and
// browsers that send Global Privacy Control or Do Not Track are never counted.

/** The Worker. The dev server sends to a local copy (`npx wrangler@4 dev` in stats/), never to the live one. */
export const STATS_URL = import.meta.env.DEV ? 'http://localhost:8787/' : 'https://hbcg-stats.mohammad-ayeshh.workers.dev/';

export type StatEvent =
  | 'open'
  | 'room_create'
  | 'room_join'
  | 'room_fail'
  | 'paired'
  | 'level_start'
  | 'level_end'
  | 'designer'
  | 'site_play'
  | 'site_apk'
  | 'site_feedback'
  | 'js_error';

export interface StatFields {
  lv?: string;
  a?: number;
  b?: number;
  c?: number;
  s?: string;
}

type App = 'web' | 'app' | 'test' | 'site';
interface Dev { os?: string; osv?: string; model?: string; browser?: string; w?: number; h?: number; lang?: string }
interface Queued extends StatFields { t: number; e: StatEvent }

const OFF_KEY = 'hbcg.stats.off';
const PID_KEY = 'hbcg.pid';
const SEND_EVERY_MS = 15_000;
const SEND_AT = 10;
const MAX_BATCH = 50;
const MAX_ERRORS = 3;

let started = false;
let app: App = 'web';
let ver = '';
let pid = '';
let sid = '';
let from = 'direct';
let t0 = 0;
let dev: Dev = {};
let queue: Queued[] = [];
let errors = 0;

/** A random id of `bytes` bytes, as URL-safe text (16 bytes → 22 characters). */
function randomId(bytes: number): string {
  const b = new Uint8Array(bytes);
  crypto.getRandomValues(b);
  return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** The browser asked sites not to track it (Global Privacy Control or Do Not Track). */
function browserSaysNo(): boolean {
  const n = navigator as Navigator & { globalPrivacyControl?: boolean; msDoNotTrack?: string };
  const w = window as Window & { doNotTrack?: string };
  return n.globalPrivacyControl === true || n.doNotTrack === '1' || w.doNotTrack === '1' || n.msDoNotTrack === '1';
}

/** The player's Settings switch (on unless they turned it off). */
export function statsAllowed(): boolean {
  try {
    return localStorage.getItem(OFF_KEY) !== '1';
  } catch {
    return true;
  }
}

/** False when the browser itself asks not to be tracked: the Settings switch then shows off and can't turn it on. */
export function statsPossible(): boolean {
  return !browserSaysNo();
}

export function setStatsAllowed(on: boolean): void {
  try {
    if (on) localStorage.removeItem(OFF_KEY);
    else localStorage.setItem(OFF_KEY, '1');
  } catch {
    // storage blocked: the choice lasts this visit
  }
  if (!on) queue = [];
  offThisVisit = !on;
}
let offThisVisit = false;

const enabled = () => started && !offThisVisit && statsAllowed() && !browserSaysNo();

function readUa(): Dev {
  const ua = navigator.userAgent;
  const d: Dev = { w: Math.round(screen.width), h: Math.round(screen.height), lang: navigator.language };
  let m: RegExpMatchArray | null;
  if ((m = ua.match(/Android (\d+(?:\.\d+)?)/))) {
    d.os = 'Android';
    d.osv = m[1];
    const model = ua.match(/Android [^;)]*; ([^;)]+?)(?: Build\/[^;)]*)?\)/)?.[1];
    if (model && model !== 'K' && !/wv$/.test(model)) d.model = model;
  } else if ((m = ua.match(/(iPhone|iPad|iPod).*? OS (\d+)_(\d+)/))) {
    d.os = 'iOS';
    d.osv = `${m[2]}.${m[3]}`;
    d.model = m[1];
  } else if (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) {
    d.os = 'iOS';
    d.model = 'iPad';
  } else if (/Windows/.test(ua)) d.os = 'Windows';
  else if (/CrOS/.test(ua)) d.os = 'ChromeOS';
  else if (/Mac OS X/.test(ua)) d.os = 'Mac';
  else if (/Linux/.test(ua)) d.os = 'Linux';

  d.browser =
    app === 'app' || app === 'test' ? 'App' :
    /SamsungBrowser/.test(ua) ? 'Samsung Internet' :
    /Edg(A|iOS)?\//.test(ua) ? 'Edge' :
    /OPR\/|Opera/.test(ua) ? 'Opera' :
    /Firefox|FxiOS/.test(ua) ? 'Firefox' :
    /; wv\)/.test(ua) ? 'In-app browser' :
    /Instagram|FBAN|FBAV|TikTok|Snapchat|WhatsApp/.test(ua) ? 'In-app browser' :
    /Chrome|CriOS/.test(ua) ? 'Chrome' :
    /Safari/.test(ua) ? 'Safari' : 'Other';
  return d;
}

/** Chrome on Android hides the phone model in the user agent; it gives it when asked (no permission needed). */
async function askModel(): Promise<void> {
  const uad = (navigator as Navigator & {
    userAgentData?: { getHighEntropyValues(h: string[]): Promise<{ model?: string; platformVersion?: string; platform?: string }> };
  }).userAgentData;
  if (!uad?.getHighEntropyValues) return;
  try {
    const v = await uad.getHighEntropyValues(['model', 'platformVersion']);
    if (v.model) dev.model = v.model;
    if (v.platformVersion && dev.os === 'Android') dev.osv = v.platformVersion.split('.')[0];
  } catch {
    // not given: the user agent's guess stays
  }
}

function arrivedFrom(): string {
  const params = new URLSearchParams(location.search);
  if (params.has('room')) return 'room-link';
  const utm = params.get('utm_source');
  if (utm) return `utm:${utm.slice(0, 40)}`;
  try {
    if (document.referrer) {
      const r = new URL(document.referrer);
      return r.host === location.host ? 'website' : r.host;
    }
  } catch {
    // odd referrer
  }
  return 'direct';
}

function playerId(): string {
  try {
    let id = localStorage.getItem(PID_KEY);
    if (!id || !/^[A-Za-z0-9_-]{8,40}$/.test(id)) {
      id = randomId(16);
      localStorage.setItem(PID_KEY, id);
    }
    return id;
  } catch {
    return randomId(16); // storage blocked: a new id each visit
  }
}

/** Start counting this page. `kind` is set by the website; the game works it out itself. */
export function initStats(opts: { app?: 'site'; ver?: string } = {}): void {
  if (started) return;
  try {
    const native = !!(window as Window & { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.();
    app = opts.app ?? (import.meta.env.VITE_TEST_BUILD === '1' ? 'test' : native ? 'app' : 'web');
    ver = opts.ver ?? '';
    t0 = performance.now();
    from = arrivedFrom();
    started = true;
    if (enabled()) identify();
    window.setInterval(() => flush(false), SEND_EVERY_MS);
    // leaving or hiding the page: send what's left right away
    document.addEventListener('visibilitychange', () => { if (document.hidden) flush(true); });
    addEventListener('pagehide', () => flush(true));
    addEventListener('error', (e) => trackError(e.message));
    addEventListener('unhandledrejection', (e) => trackError(String((e.reason as Error)?.message ?? e.reason)));
  } catch {
    started = false;
  }
}

/** The player id (only made once counting is allowed), this visit's id and the phone's details. */
function identify(): void {
  pid = playerId();
  sid = randomId(12);
  dev = readUa();
  void askModel();
}

function trackError(msg: string): void {
  if (errors >= MAX_ERRORS || !msg) return;
  errors++;
  track('js_error', { s: msg.slice(0, 120) });
}

/** Count one event. Never throws, never waits. */
export function track(e: StatEvent, fields: StatFields = {}): void {
  if (!enabled()) return;
  try {
    if (!pid) identify(); // switched on during this visit
    queue.push({ t: Math.round(performance.now() - t0), e, ...fields });
    if (queue.length >= SEND_AT) flush(false);
  } catch {
    // stats must never break the game
  }
}

/** Send what's queued. `leaving`: the page may close now, so use sendBeacon (survives the page closing). */
export function flush(leaving: boolean): void {
  if (!queue.length || !enabled()) return;
  try {
    while (queue.length) {
      const ev = queue.splice(0, MAX_BATCH);
      const body = JSON.stringify({ v: 1, pid, sid, app, ver, from, dev, ev });
      const url = `${STATS_URL}e`;
      // text/plain: a "simple" request, so no extra permission round-trip (CORS preflight) is needed
      if (leaving && navigator.sendBeacon?.(url, new Blob([body], { type: 'text/plain' }))) continue;
      fetch(url, { method: 'POST', body, keepalive: true, headers: { 'Content-Type': 'text/plain' } }).catch(() => {});
    }
  } catch {
    queue = [];
  }
}
