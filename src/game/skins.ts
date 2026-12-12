// Skins (design doc 12.7): looks only, never stronger. Two ways to get them (owner's decision 2026-12-12):
// 100 💎 unlock one skin, or one purchase (1 JD, Play app only) unlocks every skin, also the ones added later.
// Every gem counts once, ever: it joins your total the first time you FINISH an official level with it collected,
// so replaying a level or building a homemade one earns nothing new. Saved on this phone, like the rest (12.4).
import type { Elem } from './level';
import { BUILT_LEVELS, levelData } from './levels.ts';
import { loadProgress } from './progress.ts';
import { COOL_HAIRS, HOT_HAIRS, type HairStyle } from '../render/character';

export const SKIN_COST = 100;
/** The one skins product in Google Play Console: one-time, priced 1.000 JOD. */
export const ALL_SKINS_ID = 'all_skins';
export const ALL_SKINS_PRICE = '1 JD'; // shown until the store tells us the local price

/** The names on the Skins screen. */
export const HAIR_NAMES: Record<Elem, Record<string, string>> = {
  fire: { classic: 'Flame crown', swept: 'Swept back', short: 'Short flames', curly: 'Curly', braid: 'Flame braid' },
  water: { classic: 'Side sweep', ponytail: 'High ponytail', twintails: 'Twin tails', curly: 'Curly', straight: 'Long straight' },
};

const GEMS_KEY = 'hbcg.gems.v1';
const SKINS_KEY = 'hbcg.skins.v1';

interface SkinSave {
  /** skins unlocked with gems, as "fire:swept" */
  owned: string[];
  /** bought every skin */
  all?: boolean;
  fire?: string;
  water?: string;
}

export const hairsFor = (elem: Elem): readonly HairStyle[] => (elem === 'fire' ? HOT_HAIRS : COOL_HAIRS);

/** A hairstyle name from anywhere (a save, the other phone): the style if it's one of this character's, else the normal look. */
export function cleanHair(elem: Elem, raw: unknown): HairStyle {
  return (hairsFor(elem) as readonly unknown[]).includes(raw) ? (raw as HairStyle) : 'classic';
}

function read<T>(key: string, fallback: T): T {
  try {
    const v = JSON.parse(localStorage.getItem(key) ?? 'null');
    return v && typeof v === 'object' ? (v as T) : fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, v: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch {
    // storage blocked: it only lasts this session
  }
}

const loadSkins = (): SkinSave => {
  const s = read<SkinSave>(SKINS_KEY, { owned: [] });
  return { ...s, owned: Array.isArray(s.owned) ? s.owned.filter((x) => typeof x === 'string') : [] };
};

// how many gems each official level has (worked out once)
let gemCounts: Map<string, number> | null = null;
function gemCount(id: string): number {
  if (!gemCounts) {
    gemCounts = new Map();
    for (const l of BUILT_LEVELS) {
      try {
        gemCounts.set(l.id, levelData(l).gems.length);
      } catch {
        gemCounts.set(l.id, 0);
      }
    }
  }
  return gemCounts.get(id) ?? 0;
}

/** After finishing an official level: remember which of its gems the team had (each counts once, ever). */
export function recordGems(id: string, indices: Iterable<number>): void {
  const n = gemCount(id);
  if (!n) return;
  const all = read<Record<string, number[]>>(GEMS_KEY, {});
  const set = new Set(Array.isArray(all[id]) ? all[id] : []);
  for (const i of indices) if (Number.isInteger(i) && i >= 0 && i < n) set.add(i);
  all[id] = [...set].sort((a, b) => a - b);
  write(GEMS_KEY, all);
}

/** Every gem found so far. A level with 2+ stars had all its gems found, so it counts in full (players from before skins). */
export function gemsFound(): number {
  const all = read<Record<string, number[]>>(GEMS_KEY, {});
  const progress = loadProgress();
  let sum = 0;
  for (const l of BUILT_LEVELS) {
    const n = gemCount(l.id);
    if ((progress[l.id]?.stars ?? 0) >= 2) sum += n;
    else sum += new Set((all[l.id] ?? []).filter((i) => Number.isInteger(i) && i >= 0 && i < n)).size;
  }
  return sum;
}

export const gemsSpent = (): number => loadSkins().owned.length * SKIN_COST;
export const gemsLeft = (): number => Math.max(0, gemsFound() - gemsSpent());

export const ownsAllSkins = (): boolean => loadSkins().all === true;

export function setAllSkins(on: boolean): void {
  write(SKINS_KEY, { ...loadSkins(), all: on });
}

export function ownsHair(elem: Elem, hair: HairStyle): boolean {
  const s = loadSkins();
  return hair === 'classic' || s.all === true || s.owned.includes(`${elem}:${hair}`);
}

/** Spend 100 💎 on a hairstyle. False if it's owned already or there aren't enough gems. */
export function unlockHair(elem: Elem, hair: HairStyle): boolean {
  if (ownsHair(elem, hair) || gemsLeft() < SKIN_COST || cleanHair(elem, hair) !== hair) return false;
  const s = loadSkins();
  write(SKINS_KEY, { ...s, owned: [...s.owned, `${elem}:${hair}`] });
  return true;
}

/** The hairstyle this phone wears for each character (the normal look if it isn't owned). */
export function pickedHair(elem: Elem): HairStyle {
  const h = cleanHair(elem, loadSkins()[elem]);
  return ownsHair(elem, h) ? h : 'classic';
}

export function pickHair(elem: Elem, hair: HairStyle): boolean {
  if (!ownsHair(elem, hair)) return false;
  write(SKINS_KEY, { ...loadSkins(), [elem]: hair });
  return true;
}

/** What the other phone is told: this phone's pick for each character. */
export const mySkins = (): { fire: HairStyle; water: HairStyle } => ({ fire: pickedHair('fire'), water: pickedHair('water') });
