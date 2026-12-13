// Skins (design doc 12.7): looks only, never stronger. Two ways to get them (owner's decision 2026-12-12):
// 100 💎 unlock one skin, or one purchase (1 JD, Play app only) unlocks every skin, also the ones added later.
// Every gem counts once, ever: it joins your total the first time you FINISH an official level with it collected,
// so replaying a level or building a homemade one earns nothing new. Saved on this phone, like the rest (12.4).
import type { Elem } from './level';
import { BUILT_LEVELS, levelData } from './levels.ts';
import { loadProgress } from './progress.ts';
import { COOL_HAIRS, COOL_OUTFITS, HOT_HAIRS, HOT_OUTFITS, type HairStyle, type Outfit } from '../render/character';

export const SKIN_COST = 100;
/** The one skins product in Google Play Console: one-time, priced 1.000 JOD. */
export const ALL_SKINS_ID = 'all_skins';
export const ALL_SKINS_PRICE = '1 JD'; // shown until the store tells us the local price

/** The names on the Skins screen. */
export const HAIR_NAMES: Record<Elem, Record<string, string>> = {
  fire: { classic: 'Flame crown', swept: 'Swept back', curly: 'Curly', braid: 'Flame braid' },
  water: { classic: 'Side sweep', ponytail: 'High ponytail', twintails: 'Twin tails', curly: 'Curly', straight: 'Long straight' },
};
export const OUTFIT_NAMES: Record<Elem, Record<string, string>> = {
  fire: { classic: 'Everyday', hoodie: 'Hoodie', jacket: 'Leather jacket', jersey: 'Sports jersey' },
  water: { classic: 'Everyday', dress: 'Dress', raincoat: 'Raincoat', hoodie: 'Hoodie', sailor: 'Sailor top' },
};

const GEMS_KEY = 'hbcg.gems.v1';
const SKINS_KEY = 'hbcg.skins.v1';

interface SkinSave {
  /** skins unlocked with gems: hairstyles as "fire:swept", outfits as "fire:fit:jacket" */
  owned: string[];
  /** bought every skin */
  all?: boolean;
  /** the hairstyle worn */
  fire?: string;
  water?: string;
  /** the outfit worn */
  fireFit?: string;
  waterFit?: string;
}

export const hairsFor = (elem: Elem): readonly HairStyle[] => (elem === 'fire' ? HOT_HAIRS : COOL_HAIRS);

/** A hairstyle name from anywhere (a save, the other phone): the style if it's one of this character's, else the normal look. */
export function cleanHair(elem: Elem, raw: unknown): HairStyle {
  return (hairsFor(elem) as readonly unknown[]).includes(raw) ? (raw as HairStyle) : 'classic';
}

export const outfitsFor = (elem: Elem): readonly Outfit[] => (elem === 'fire' ? HOT_OUTFITS : COOL_OUTFITS);

/** An outfit name from anywhere: the outfit if it's one of this character's, else the everyday clothes. */
export function cleanOutfit(elem: Elem, raw: unknown): Outfit {
  return (outfitsFor(elem) as readonly unknown[]).includes(raw) ? (raw as Outfit) : 'classic';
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

export function ownsOutfit(elem: Elem, fit: Outfit): boolean {
  const s = loadSkins();
  return fit === 'classic' || s.all === true || s.owned.includes(`${elem}:fit:${fit}`);
}

/** Spend 100 💎 on an outfit. False if it's owned already or there aren't enough gems. */
export function unlockOutfit(elem: Elem, fit: Outfit): boolean {
  if (ownsOutfit(elem, fit) || gemsLeft() < SKIN_COST || cleanOutfit(elem, fit) !== fit) return false;
  const s = loadSkins();
  write(SKINS_KEY, { ...s, owned: [...s.owned, `${elem}:fit:${fit}`] });
  return true;
}

/** The outfit this phone wears for each character (the everyday clothes if it isn't owned). */
export function pickedOutfit(elem: Elem): Outfit {
  const f = cleanOutfit(elem, loadSkins()[elem === 'fire' ? 'fireFit' : 'waterFit']);
  return ownsOutfit(elem, f) ? f : 'classic';
}

export function pickOutfit(elem: Elem, fit: Outfit): boolean {
  if (!ownsOutfit(elem, fit)) return false;
  write(SKINS_KEY, { ...loadSkins(), [elem === 'fire' ? 'fireFit' : 'waterFit']: fit });
  return true;
}

/** Is there still a skin this phone doesn't own? */
function skinLeftToUnlock(): boolean {
  if (ownsAllSkins()) return false;
  return (['fire', 'water'] as const).some((e) => hairsFor(e).some((h) => !ownsHair(e, h)) || outfitsFor(e).some((f) => !ownsOutfit(e, f)));
}

const NOTICE_KEY = 'hbcg.skinNotice.v1';

/**
 * The "you can unlock a skin" notice (12.7, owner 2026-12-13): true once, on the finish that brings the gems left to
 * 100 or more. It shows again only after the gems left dropped under 100 (a skin was unlocked) and climbed back.
 * A player who already has 100+ when this arrives sees it once at their next finish. Nothing left to unlock: never.
 */
export function takeSkinNotice(): boolean {
  const armed = read<{ armed?: boolean }>(NOTICE_KEY, {}).armed !== false;
  if (gemsLeft() < SKIN_COST) {
    if (!armed) write(NOTICE_KEY, { armed: true });
    return false;
  }
  if (!armed || !skinLeftToUnlock()) return false;
  write(NOTICE_KEY, { armed: false });
  return true;
}

export interface SkinPicks { fire: HairStyle; water: HairStyle; fit: { fire: Outfit; water: Outfit } }

/** What the other phone is told: this phone's picks for each character (an older game reads only the hair). */
export const mySkins = (): SkinPicks => ({
  fire: pickedHair('fire'), water: pickedHair('water'),
  fit: { fire: pickedOutfit('fire'), water: pickedOutfit('water') },
});
