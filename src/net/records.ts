// Best-time records (design doc 13.10): the fastest pair on every official level, kept on the stats Worker.
// The game downloads the whole list at most every 10 minutes (Cloudflare caches it too) and keeps the last copy on the
// phone. A phone sends a claim only when its pair beat the record it knows; both phones of the pair send the same run,
// and the Worker sets the record when the two claims meet. Like the stats, nothing here can break or slow the game.
import { STATS_URL } from './stats';
import { recordName } from '../game/names';

export interface BestTime {
  time: number;
  fire: string; // '' = Anonymous
  water: string;
  fireCc: string; // two-letter country or ''
  waterCc: string;
}

const LIST_KEY = 'hbcg.records.v1';
const ID_KEY = 'hbcg.records.id'; // the phone's records id (separate from the anonymous stats id)
const HIDE_KEY = 'hbcg.records.hideName';
const REFRESH_MS = 10 * 60_000;
const PER_LEVEL_MS = 30_000; // same limit as the Worker: one claim per level every 30 s

let list: Record<string, BestTime> = {};
let known = false; // a list was loaded (from the server or the phone): "no record" really means none yet
let fetchedAt = 0;
let fetching = false;
const sentAt: Record<string, number> = {};
let onChange: () => void = () => {};

function load(): void {
  try {
    const saved = JSON.parse(localStorage.getItem(LIST_KEY) ?? 'null') as { r?: Record<string, BestTime> } | null;
    if (saved?.r && typeof saved.r === 'object') { list = saved.r; known = true; }
  } catch {
    // nothing saved yet, or storage blocked
  }
}

function save(): void {
  try {
    localStorage.setItem(LIST_KEY, JSON.stringify({ r: list }));
  } catch {
    // private mode: this visit only
  }
}

/** Start: the saved copy at once, then a fresh one from the Worker. `changed` runs when the list changes. */
export function initRecords(changed: () => void): void {
  onChange = changed;
  load();
  refreshRecords();
}

/** Fetch the list again if the last copy is older than 10 minutes (or `force`). Never throws. */
export function refreshRecords(force = false): void {
  if (fetching || (!force && Date.now() - fetchedAt < REFRESH_MS)) return;
  fetching = true;
  fetch(`${STATS_URL}records`, { cache: force ? 'no-cache' : 'default' })
    .then((r) => (r.ok ? r.json() : null))
    .then((d: { v?: number; r?: Record<string, [number, string, string, string, string]> } | null) => {
      if (!d || d.v !== 1 || !d.r) return;
      const next: Record<string, BestTime> = {};
      for (const [lv, x] of Object.entries(d.r)) {
        if (!Array.isArray(x) || typeof x[0] !== 'number') continue;
        next[lv] = { time: x[0], fire: recordName(x[1]), water: recordName(x[2]), fireCc: cc(x[3]), waterCc: cc(x[4]) };
      }
      list = next;
      known = true;
      fetchedAt = Date.now();
      save();
      onChange();
    })
    .catch(() => {})
    .finally(() => { fetching = false; });
}

const cc = (x: unknown) => (typeof x === 'string' && /^[A-Z]{2}$/.test(x) ? x : '');

export const getRecord = (lv: string): BestTime | undefined => list[lv];

/** Did this time beat the record we know? False when the list was never loaded (we can't tell). */
export function beatsRecord(lv: string, time: number): boolean {
  if (!known) return false;
  const r = list[lv];
  return !r || time < r.time;
}

/** The player's choice in Settings: show their name on records (on unless turned off). */
export function namesShown(): boolean {
  try {
    return localStorage.getItem(HIDE_KEY) !== '1';
  } catch {
    return true;
  }
}

export function setNamesShown(on: boolean): void {
  try {
    if (on) localStorage.removeItem(HIDE_KEY);
    else localStorage.setItem(HIDE_KEY, '1');
  } catch {
    // ignore
  }
}

function recordsId(): string {
  try {
    // the dev server: every tab is its own phone, so two tabs can set a record together (the Worker wants two ids)
    const store = import.meta.env.DEV ? sessionStorage : localStorage;
    let id = store.getItem(ID_KEY);
    if (!id || !/^[A-Za-z0-9_-]{8,40}$/.test(id)) {
      const a = new Uint8Array(12);
      crypto.getRandomValues(a);
      id = Array.from(a, (b) => 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'[b & 63]).join('');
      store.setItem(ID_KEY, id);
    }
    return id;
  } catch {
    return '';
  }
}

/**
 * A pair won an official level. If it beats the record we know (or we know none), tell the Worker, and show it on
 * this phone at once (the Worker's answer and the next list fix any difference). Both phones call this with the same
 * `run` (room code + round) and the same time, which the host sent to both.
 */
export function claimRecord(o: { lv: string; run: string; time: number; elem: 'fire' | 'water'; me: string; friend: string }): void {
  try {
    const r = list[o.lv];
    if (r && o.time >= r.time) return;
    const now = Date.now();
    if (now - (sentAt[o.lv] ?? 0) < PER_LEVEL_MS) return;
    const id = recordsId();
    if (!id) return;
    sentAt[o.lv] = now;
    const me = namesShown() ? recordName(o.me) : '';
    // shown here right away; the friend's name as their phone sends it may differ (their own switch), the list fixes it
    const friend = recordName(o.friend);
    list[o.lv] = {
      time: o.time,
      fire: o.elem === 'fire' ? me : friend,
      water: o.elem === 'water' ? me : friend,
      fireCc: '',
      waterCc: '',
    };
    save();
    const body = JSON.stringify({ v: 1, lv: o.lv, run: o.run, id, elem: o.elem, time: o.time, name: me });
    // text/plain: a "simple" request, no extra permission round-trip
    fetch(`${STATS_URL}r`, { method: 'POST', body, headers: { 'Content-Type': 'text/plain' }, keepalive: true }).catch(() => {});
    // the friend's claim lands within seconds: then the Worker has the real record, flags included
    setTimeout(() => refreshRecords(true), 40_000);
  } catch {
    // records must never break the game
  }
}

/** A country's flag emoji from its two letters ('' for none). */
export function flag(cc: string): string {
  return /^[A-Z]{2}$/.test(cc) ? String.fromCodePoint(...[...cc].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65)) : '';
}
