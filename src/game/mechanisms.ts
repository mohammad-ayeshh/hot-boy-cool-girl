// Shared mechanisms (design doc 10.1, 10.2): pressure buttons, levers, moving platforms, gates.
// Linked things share a gold rune: a button or lever "powers" every platform and gate with its rune.
// Pure logic, no drawing. Both phones run it; the host's phone sends corrections (13.1, 13.2).
// Coordinates in tiles. Buttons and levers sit on the floor at the bottom of their cell (y + 1).
import type { Elem, Level, Liquid, Rect } from './level';

export type Rune = 'circle' | 'triangle' | 'square' | 'star';

/** Password gates (16.7, G5): the 8 temple animals carved on symbol stones and wall carvings. */
export const ANIMALS = ['snake', 'monkey', 'jaguar', 'frog', 'bird', 'fish', 'bat', 'turtle'] as const;
export type Animal = (typeof ANIMALS)[number];

/**
 * A level's password (16.7): stepping on symbol stones in this order turns `rune` on, and it stays on
 * (like a lever). Official chapters fill `code` from the team's random code (G3); homemade levels fix it (G14).
 */
export interface Pattern { code: Animal[]; rune: Rune }

/** `seen`: only this player sees it (Different eyes, 16.7); it still works for both. */
export type MechDef = (
  | { kind: 'button'; x: number; y: number; rune: Rune }
  | { kind: 'lever'; x: number; y: number; rune: Rune }
  /** top-left at (x, y), w tiles wide, half a tile thick; travels to `to` while powered */
  | { kind: 'platform'; x: number; y: number; w: number; to: [number, number]; rune: Rune }
  /** fills w × h tiles while closed; slides up into the ceiling while powered */
  | { kind: 'gate'; x: number; y: number; w: number; h: number; rune: Rune }
  /** a symbol stone on the floor (G2): stepping onto it enters its animal */
  | { kind: 'stone'; x: number; y: number; animal: Animal }
  /** an animal carved into the back wall (G9), with 1–4 dots for its place in the code (G6). Only decoration. */
  | { kind: 'carving'; x: number; y: number; animal: Animal; dots: number }
  /**
   * Crumbling stones (16.7, K1–K6): a row of `w` one-tile blocks starting at cell (x, y). Each block shakes when
   * someone stands on it, falls away, and grows back a few seconds later. No rune: nothing powers them.
   */
  | { kind: 'crumble'; x: number; y: number; w: number }
  /**
   * A timed switch (16.7, S1–S6): on while someone stands on it, and for `secs` more seconds after they step off.
   * It powers its rune like a button.
   */
  | { kind: 'timer'; x: number; y: number; rune: Rune; secs: number }
  /**
   * A push box (16.7, B1–B8): one tile, resting in cell (x, y). Either player pushes it by walking into its side;
   * nobody can pull it. It falls, sinks in liquid, holds buttons and timed switches, starts crumbling stones, rides
   * lifts and stops closing gates; it never flips a lever or presses a symbol stone.
   */
  | { kind: 'box'; x: number; y: number }
) & { seen?: Elem };

type ButtonDef = Extract<MechDef, { kind: 'button' }>;
type LeverDef = Extract<MechDef, { kind: 'lever' }>;
type PlatformDef = Extract<MechDef, { kind: 'platform' }>;
type GateDef = Extract<MechDef, { kind: 'gate' }>;
type StoneDef = Extract<MechDef, { kind: 'stone' }>;
type CarvingDef = Extract<MechDef, { kind: 'carving' }>;
type CrumbleDef = Extract<MechDef, { kind: 'crumble' }>;
type TimerDef = Extract<MechDef, { kind: 'timer' }>;
type BoxDef = Extract<MechDef, { kind: 'box' }>;

export interface ButtonState { def: ButtonDef; pressed: boolean; sink: number }
/** `on` here: the characters (by key) standing on it right now, so standing still doesn't flip it again. */
export interface LeverState { def: LeverDef; on: boolean; angle: number; holdUntil: number; standing: Set<string> }
export interface PlatformState { def: PlatformDef; p: number; rect: Rect; dx: number; dy: number; moving: boolean }
export interface GateState { def: GateDef; open: number; rect: Rect; moving: boolean }
/** `on`: which characters stand on it now (a stone counts when someone steps onto it); `flash`: a wrong step. */
export interface StoneState { def: StoneDef; on: Set<string>; sink: number; flash: number }
/** `near`: 0..1 how close the nearest player is; `lit`: someone is close enough to light it (drawing only). */
export interface CarvingState { def: CarvingDef; near: number; lit: boolean }
/**
 * Progress on the level's pattern. `entered`: stones stepped on correctly so far (they stay sunk).
 * `resets` counts wrong steps, so the guest can tell a reset happened from the host's state.
 */
export interface VaultState { pattern: Pattern; entered: number[]; solved: boolean; resets: number; holdUntil: number }

/**
 * One crumbling block (16.7, K1–K6). `t`: seconds since someone first stood on it, or -1 while it is whole.
 * 0 … CRUMBLE_SHAKE: shaking (still solid); after that it is gone, until CRUMBLE_SHAKE + CRUMBLE_BACK has passed
 * and nobody is in its space. `x`, `y`: its cell; `rect` is its solid part (no height while gone).
 */
export interface CrumbleState { def: CrumbleDef; x: number; y: number; t: number; rect: Rect; holdUntil: number }

/**
 * A timed switch (16.7, S1–S6). `pressed`: someone stands on it now; `left`: seconds it stays on after that
 * (full while pressed, 0 = off); `on`: it was powering its rune at the last update (to notice it running out).
 */
export interface TimerState { def: TimerDef; pressed: boolean; left: number; sink: number; on: boolean }

/**
 * The rising tide (16.7, V1–V6): violet poison that fills the level from the bottom. `from`: where its surface
 * rests before anyone moves (y in tiles); `to`: the highest it climbs (a smaller y); `speed`: tiles per second.
 */
export interface Tide { from: number; to: number; speed: number }
/** `y`: the surface now; `running`: someone has moved, so it is rising (or has reached `to`). */
export interface TideState { def: Tide; y: number; running: boolean }
/** The tide kills only when the feet are clearly under its surface (7.4): this many tiles. */
export const TIDE_DEPTH = 0.3;

/**
 * A push box (16.7, B1–B8). `x`, `y`: its top-left corner (tiles); `rect` is its solid body (in `solids`, so the
 * heroes stand on it and walk into it). `owner`: the hero pushing it now ('fire' / 'water'), or null; while a hero
 * on the other phone owns it, its spot comes from that phone (`buf`, played back BOX_DELAY ms late, B6).
 * `dx`, `dy`: how far it moved since the heroes riding it were last carried.
 */
export interface BoxState {
  def: BoxDef; x: number; y: number; vy: number; rect: Rect; grounded: boolean; dx: number; dy: number;
  owner: string | null;
  /** when this phone's owner started pushing (ms), to settle who was first (B6) */
  claimT: number;
  /** when this phone's owner last pushed it (ms) */
  pushT: number;
  /** how fast this phone's pusher moves it now (tiles/s): a push starts heavy and picks up speed (BOX_START) */
  pushV: number;
  /** the partner's pushes: spots to play back late; o 0 = they let go there; bp 1 = it bumped into something there */
  buf: { t: number; x: number; y: number; vy: number; o: 0 | 1; bp?: 1 }[];
  /** when the partner's last message about it came */
  msgT: number;
  /** ignore the host's corrections until then (this phone just let go of it) */
  holdUntil: number;
  /**
   * host: the push (its `claimT`) for which it already settled a contest and kept the box. It decides once: later
   * messages from the same push, each with its own network delay, must not change its mind.
   */
  keptFor: number;
  /** tiles slid since the last scrape sound */
  slide: number;
  /** the liquid it is in, if any (for the splash, and drawing it under the surface) */
  wet: Liquid | null;
}
/** A push box's message (B6): where it is, while its pusher's phone moves it. o 0: let go (it falls from there). ms: how long they have pushed. */
export interface BoxMsg { i: number; x: number; y: number; vy: number; o: 0 | 1; ms: number; bp?: 1 }

/** Push box (B1): tiles per second, to start with (Feel Lab "Box push speed", `?lab=box`). Running is 7.5. */
export const BOX_SPEED = 3;
/** A push starts heavy: the box takes this long (seconds) to reach full push speed (the owner's wish, 2026-12-19). */
export const BOX_START = 0.2;
/** The partner's box is shown this far in the past, like the partner (13.2). ms. */
export const BOX_DELAY = 100;
const BOX_GRAVITY = 110; // tiles/s², a little lighter than a falling hero
const BOX_FALL_CAP = 18;
const BOX_SINK_CAP = 2.5; // slower in liquid
/** A box nobody has pushed for this long is let go (a push that flickers for a frame keeps its owner). ms. */
const BOX_LET_GO = 100;
/** No word from the partner's phone about a box it pushes for this long: let it go here too (a lost message). ms. */
const BOX_SILENT = 600;

/** What the host sends 5× a second (and right after a stone is stepped on) to keep the guest's world in sync. */
export interface MechSync { lv?: number[]; pl?: number[]; pw?: { en: number[]; ok: 0 | 1; rs: number }; cr?: number[]; tm?: number[]; td?: [0 | 1, number]; bx?: number[] }

/** A hero as the push box needs it (a `Body` from body.ts fits): the pusher's phone moves it along with the box. */
export interface Pusher { x: number; vx: number; readonly y: number; readonly grounded: boolean; readonly left: number; readonly right: number; readonly top: number }
/** A hero a box can carry or shove aside (a `Body` fits). */
export interface Rider { x: number; y: number; prevX: number; prevY: number; readonly left: number; readonly right: number; readonly top: number }

/** What a mechanism needs to know about a character. */
export interface Feet { left: number; right: number; y: number; vx: number; grounded: boolean }
/** A character's whole body, for "is someone in this space?" */
export interface Box { left: number; right: number; top: number; y: number }

/** Crumbling stones (K2, K3): how long a block shakes before it falls, and how long it stays away. Seconds. */
export const CRUMBLE_SHAKE = 0.7;
export const CRUMBLE_BACK = 5;

/** A carving lights up when a character's middle is this close (tiles), and goes dark again past CARVING_DARK (G9). */
export const CARVING_LIGHT = 2.6;
export const CARVING_DARK = 3.6;
/** Distance from a character (middle x, feet y) to a carving's middle. */
export function carvingDistance(d: { x: number; y: number }, x: number, feetY: number): number {
  return Math.hypot(x - (d.x + 0.5), feetY - 0.75 - (d.y + 0.5));
}

export const PLATFORM_THICK = 0.5;
const PLATFORM_SPEED = 3; // tiles/s
const GATE_SPEED = 2.2; // full opens per second

export type MechEvent =
  | { k: 'button'; i: number; down: boolean }
  | { k: 'lever'; i: number; on: boolean; local: boolean }
  | { k: 'platform'; i: number; start: boolean }
  | { k: 'gate'; i: number; opening: boolean }
  /** a symbol stone was stepped on: `ok` = the right one (`n` = how many are entered now); wrong = everything reset. i = -1: unknown stone */
  | { k: 'stone'; i: number; ok: boolean; n: number; local: boolean }
  /** the whole pattern was entered: its rune is on for good */
  | { k: 'solved' }
  /** crumbling block `i` started to shake (`local`: under a character simulated on this phone), fell, or grew back */
  | { k: 'crumble'; i: number; what: 'shake' | 'fall' | 'back'; local: boolean }
  /** timed switch `i` was stepped on, stepped off (its clock starts), ticked (`left` seconds to go) or ran out */
  | { k: 'timer'; i: number; what: 'down' | 'up' | 'tick' | 'out'; left: number }
  /** the tide started to rise */
  | { k: 'tide' }
  /**
   * push box `i` (16.7, B6): a hero started pushing it (`claim`) or let go (`release`); this phone gave it up to the
   * partner, who started first (`yield`); the host settled who keeps it (`verdict`, `owner`); it scraped along a
   * floor (`scrape`), landed (`land`, `v` = speed), fell into a liquid (`splash`) or, pushed at speed, bumped into a
   * wall or another box (`bump`). `local`: about this phone's hero.
   */
  | { k: 'box'; i: number; what: 'claim' | 'release' | 'yield' | 'verdict' | 'scrape' | 'land' | 'splash' | 'bump'; local: boolean; owner?: string; v?: number; liquid?: Liquid };

export class Mechanisms {
  buttons: ButtonState[] = [];
  levers: LeverState[] = [];
  platforms: PlatformState[] = [];
  gates: GateState[] = [];
  stones: StoneState[] = [];
  carvings: CarvingState[] = [];
  /** Crumbling stones, one entry per block (a def `w` wide gives `w` of them). */
  crumbles: CrumbleState[] = [];
  timers: TimerState[] = [];
  boxes: BoxState[] = [];
  /** How fast a pushed box moves, tiles/s (B1): the Feel Lab setting; the route robot also tries it 20% slower (B7). */
  boxSpeed = BOX_SPEED;
  /**
   * The route robot's lag test (16.7, S5): every timed switch runs this many seconds short. A timed level must
   * still be winnable like that, so two phones that disagree a little about a clock both leave room to spare.
   */
  timerCut = 0;
  /** The level's rising tide, if it has one. */
  tide: TideState | null = null;
  /** The route robot's spare-time test (16.7, V5): the tide rises this many times faster. */
  tideRush = 1;
  /** The level's password, if it has one. */
  vault: VaultState | null = null;
  /** Solid rectangles for collision (platforms + closed part of gates); updated in place. */
  readonly solids: Rect[] = [];
  private readonly defs: MechDef[];
  private readonly pattern: Pattern | undefined;
  private readonly tideDef: Tide | undefined;

  constructor(defs: MechDef[], pattern?: Pattern, tide?: Tide) {
    this.defs = defs;
    this.pattern = pattern;
    this.tideDef = tide;
    this.reset();
  }

  reset(): void {
    this.buttons = [];
    this.levers = [];
    this.platforms = [];
    this.gates = [];
    this.stones = [];
    this.carvings = [];
    this.crumbles = [];
    this.timers = [];
    this.boxes = [];
    this.resetTide();
    this.vault = this.pattern ? { pattern: this.pattern, entered: [], solved: false, resets: 0, holdUntil: 0 } : null;
    this.solids.length = 0;
    for (const d of this.defs) {
      if (d.kind === 'button') this.buttons.push({ def: d, pressed: false, sink: 0 });
      else if (d.kind === 'lever') this.levers.push({ def: d, on: false, angle: -1, holdUntil: 0, standing: new Set() });
      else if (d.kind === 'platform') {
        const rect = { x0: d.x, y0: d.y, x1: d.x + d.w, y1: d.y + PLATFORM_THICK };
        this.platforms.push({ def: d, p: 0, rect, dx: 0, dy: 0, moving: false });
        this.solids.push(rect);
      } else if (d.kind === 'stone') this.stones.push({ def: d, on: new Set(), sink: 0, flash: 0 });
      else if (d.kind === 'carving') this.carvings.push({ def: d, near: 0, lit: false });
      else if (d.kind === 'timer') this.timers.push({ def: d, pressed: false, left: 0, sink: 0, on: false });
      else if (d.kind === 'box') {
        const rect = { x0: d.x, y0: d.y, x1: d.x + 1, y1: d.y + 1 };
        this.boxes.push({ def: d, x: d.x, y: d.y, vy: 0, rect, grounded: true, dx: 0, dy: 0, owner: null, claimT: 0, pushT: 0, pushV: 0, buf: [], msgT: 0, holdUntil: 0, keptFor: -1, slide: 0, wet: null });
        this.solids.push(rect);
      } else if (d.kind === 'crumble') {
        for (let k = 0; k < d.w; k++) {
          const rect = { x0: d.x + k, y0: d.y, x1: d.x + k + 1, y1: d.y + 1 };
          this.crumbles.push({ def: d, x: d.x + k, y: d.y, t: -1, rect, holdUntil: 0 });
          this.solids.push(rect);
        }
      } else {
        const rect = { x0: d.x, y0: d.y, x1: d.x + d.w, y1: d.y + d.h };
        this.gates.push({ def: d, open: 0, rect, moving: false });
        this.solids.push(rect);
      }
    }
  }

  powered(rune: Rune): boolean {
    return (
      this.buttons.some((b) => b.pressed && b.def.rune === rune) ||
      this.levers.some((l) => l.on && l.def.rune === rune) ||
      this.timers.some((t) => (t.pressed || t.left > 0) && t.def.rune === rune) ||
      (!!this.vault?.solved && this.vault.pattern.rune === rune)
    );
  }

  /** Index of the platform someone is standing on, or -1. */
  platformUnder(f: Feet): number {
    if (!f.grounded) return -1;
    return this.platforms.findIndex((p) => Math.abs(f.y - p.rect.y0) < 0.06 && f.right > p.rect.x0 && f.left < p.rect.x1);
  }

  /** Buttons: pressed while anyone stands on them. */
  updateButtons(heroes: Feet[], events: MechEvent[]): void {
    const all = this.boxes.length ? heroes.concat(this.boxFeet()) : heroes; // a box holds a button down too (B5)
    this.buttons.forEach((b, i) => {
      const { x, y } = b.def;
      const down = all.some((f) => f.grounded && Math.abs(f.y - (y + 1)) < 0.08 && f.right > x + 0.15 && f.left < x + 0.85);
      if (down !== b.pressed) events.push({ k: 'button', i, down });
      b.pressed = down;
    });
    // Timed switches: pressed like a button; the clock is full while someone stands there and starts on the step-off.
    this.timers.forEach((t, i) => {
      const { x, y } = t.def;
      const down = all.some((f) => f.grounded && Math.abs(f.y - (y + 1)) < 0.08 && f.right > x + 0.15 && f.left < x + 0.85);
      if (down) t.left = this.timerSecs(t);
      if (down !== t.pressed) events.push({ k: 'timer', i, what: down ? 'down' : 'up', left: t.left });
      t.pressed = down;
    });
  }

  /** The tide goes back to where it rests (a restart; the Feel Lab after it caught someone). */
  resetTide(): void {
    this.tide = this.tideDef ? { def: this.tideDef, y: this.tideDef.from, running: false } : null;
  }

  /** Someone moved: the tide starts to rise (V2). Returns whether it just started. */
  startTide(events: MechEvent[]): boolean {
    const t = this.tide;
    if (!t || t.running) return false;
    t.running = true;
    events.push({ k: 'tide' });
    return true;
  }

  /** Are feet at `feetY` clearly under the tide (V4)? */
  tideCovers(feetY: number): boolean {
    return !!this.tide && feetY > this.tide.y + TIDE_DEPTH;
  }

  /** How long timed switch `t` stays on after the step-off (shortened by the robot's lag test). */
  timerSecs(t: TimerState): number {
    return Math.max(0, t.def.secs - this.timerCut);
  }

  /**
   * A rune that is on only because a timed switch is running out: how much of its time is left, 0..1 (the draining
   * ring on the things it powers, S3). null: the rune is off, or something else holds it on (a button, a lever, a
   * solved password, a timed switch someone still stands on).
   */
  runeClock(rune: Rune): number | null {
    if (this.buttons.some((b) => b.pressed && b.def.rune === rune) || this.levers.some((l) => l.on && l.def.rune === rune) ||
      (!!this.vault?.solved && this.vault.pattern.rune === rune)) return null;
    let best: number | null = null;
    for (const t of this.timers) {
      if (t.def.rune !== rune) continue;
      if (t.pressed) return null;
      if (t.left > 0) best = Math.max(best ?? 0, t.left / (this.timerSecs(t) || 1));
    }
    return best;
  }

  /**
   * Levers: stepping onto one flips it, whichever way you come from (owner's rule, 2026-11-10). Standing on it
   * doesn't flip it again: step off and back on for that. Only characters simulated on this phone flip them.
   */
  updateLevers(local: { key: string; feet: Feet }[], now: number, events: MechEvent[]): void {
    this.levers.forEach((l, i) => {
      const { x, y } = l.def;
      for (const { key, feet: f } of local) {
        const on = f.grounded && Math.abs(f.y - (y + 1)) < 0.08 && f.right > x + 0.25 && f.left < x + 0.75;
        if (on === l.standing.has(key)) continue;
        if (!on) { l.standing.delete(key); continue; }
        l.standing.add(key);
        l.on = !l.on;
        l.holdUntil = now + 700; // ignore older host corrections for a moment
        events.push({ k: 'lever', i, on: l.on, local: true });
      }
    });
  }

  /**
   * Symbol stones: a stone counts when a character steps onto it (only characters simulated on this phone;
   * the partner's steps arrive over the network). To enter the same animal twice, step off and on again (G11).
   */
  updateStones(local: { key: string; feet: Feet }[], now: number, events: MechEvent[]): void {
    this.stones.forEach((s, i) => {
      const { x, y } = s.def;
      for (const { key, feet: f } of local) {
        const on = f.grounded && Math.abs(f.y - (y + 1)) < 0.08 && f.right > x + 0.2 && f.left < x + 0.8;
        if (on === s.on.has(key)) continue;
        if (!on) { s.on.delete(key); continue; }
        s.on.add(key);
        this.pressStone(i, events, true, now);
      }
    });
  }

  /**
   * Someone stepped onto stone `i`. The right animal sinks and stays down; the last one solves the pattern.
   * A wrong one resets every stone (G7). `local`: stepped on this phone (the guest then trusts itself for a moment).
   */
  pressStone(i: number, events: MechEvent[], local = false, now = 0): void {
    const v = this.vault, s = this.stones[i];
    if (!s) return;
    if (local && v) v.holdUntil = now + 700;
    if (!v || v.solved) {
      // the pattern is already done (or the level has none): the stone just answers the step
      events.push({ k: 'stone', i, ok: true, n: v ? v.entered.length : 0, local });
      return;
    }
    if (s.def.animal === v.pattern.code[v.entered.length]) {
      v.entered.push(i);
      events.push({ k: 'stone', i, ok: true, n: v.entered.length, local });
      if (v.entered.length >= v.pattern.code.length) {
        v.solved = true;
        events.push({ k: 'solved' });
      }
    } else {
      v.entered = [];
      v.resets++;
      s.flash = 1;
      events.push({ k: 'stone', i, ok: false, n: 0, local });
    }
  }

  /** Is crumbling block `i` gone right now (fallen, not back yet)? */
  crumbleGone(i: number): boolean {
    return this.crumbles[i].t >= CRUMBLE_SHAKE;
  }

  /** Block `i` starts to shake, if it is whole. Returns whether it did. */
  shakeCrumble(i: number, events: MechEvent[], local = false, now = 0): boolean {
    const c = this.crumbles[i];
    if (!c || c.t >= 0) return false;
    c.t = 0;
    if (local) c.holdUntil = now + 700; // ignore older host corrections for a moment
    events.push({ k: 'crumble', i, what: 'shake', local });
    return true;
  }

  /**
   * Crumbling stones (16.7, K1–K6). A block starts to shake when a character simulated on this phone stands on it
   * (the partner's steps arrive over the network); it shakes for CRUMBLE_SHAKE, falls away, and grows back
   * CRUMBLE_BACK later, but never while anyone (`all`: both characters as this phone shows them) is in its space.
   */
  updateCrumbles(localHeroes: Feet[], heroes: Box[], dt: number, now: number, events: MechEvent[]): void {
    // A box's weight starts a block too, on each phone as it shows the box (B5); a block never grows back into a box.
    const local = this.boxes.length ? localHeroes.concat(this.boxFeet()) : localHeroes;
    const all = this.boxes.length ? heroes.concat(this.boxes.map((b) => ({ left: b.x, right: b.x + 1, top: b.y, y: b.y + 1 }))) : heroes;
    this.crumbles.forEach((c, i) => {
      if (c.t < 0) {
        if (local.some((f) => f.grounded && Math.abs(f.y - c.y) < 0.08 && f.right > c.x + 0.1 && f.left < c.x + 0.9)) this.shakeCrumble(i, events, true, now);
        return;
      }
      const was = c.t;
      c.t += dt;
      if (was < CRUMBLE_SHAKE && c.t >= CRUMBLE_SHAKE) {
        c.rect.y1 = c.rect.y0; // no height: it blocks nothing (like an open gate)
        events.push({ k: 'crumble', i, what: 'fall', local: false });
      } else if (c.t >= CRUMBLE_SHAKE + CRUMBLE_BACK && !all.some((b) => b.right > c.x && b.left < c.x + 1 && b.y > c.y && b.top < c.y + 1)) {
        this.restoreCrumble(i, events);
      }
    });
  }

  private restoreCrumble(i: number, events: MechEvent[]): void {
    const c = this.crumbles[i];
    c.t = -1;
    c.rect.y1 = c.y + 1;
    events.push({ k: 'crumble', i, what: 'back', local: false });
  }

  // ---- push boxes (16.7, B1–B8) ----

  /** Resting boxes as feet on the floor: they hold buttons and timed switches and start crumbling stones (B5). */
  boxFeet(): Feet[] {
    return this.boxes.filter((b) => b.grounded).map((b) => ({ left: b.x, right: b.x + 1, y: b.y + 1, vx: 0, grounded: true }));
  }

  /** Index of the box someone stands on, or -1. */
  boxUnder(f: Feet): number {
    if (!f.grounded) return -1;
    return this.boxes.findIndex((b) => Math.abs(f.y - b.y) < 0.06 && f.right > b.x + 0.02 && f.left < b.x + 0.98);
  }

  /** What stops box `i` at (x, y): stone, every moving solid but itself, and the heroes (`heroes`). Liquids don't (B3). */
  private boxBlock(level: Level, i: number, x: number, y: number, heroes: Box[]): { left: number; right: number; top: number; bottom: number } | null {
    const b = this.boxes[i];
    let hit = level.hit(x, y, x + 1, y + 1, b.rect, false);
    for (const h of heroes) {
      if (h.right <= x || h.left >= x + 1 || h.y <= y || h.top >= y + 1) continue;
      hit = hit ? { left: Math.min(hit.left, h.left), right: Math.max(hit.right, h.right), top: Math.min(hit.top, h.top), bottom: Math.max(hit.bottom, h.y) } : { left: h.left, right: h.right, top: h.top, bottom: h.y };
    }
    return hit;
  }

  /**
   * What holds box `i` up: the y of the top it rests on, or null. Its middle part must rest on it, so it tips into
   * a hole once it is mostly over it.
   */
  private boxHeld(level: Level, i: number, heroes: Box[]): number | null {
    const b = this.boxes[i];
    const hit = level.hit(b.x + 0.15, b.y + 1, b.x + 0.85, b.y + 1.02, b.rect, false);
    if (hit) return hit.top;
    const h = heroes.find((o) => o.right > b.x + 0.15 && o.left < b.x + 0.85 && o.top >= b.y + 1 - 0.01 && o.top < b.y + 1.02);
    return h ? h.top : null;
  }

  /** Put box `i` at (x, y), keeping track of how far it moved (to carry its riders) and its liquid. */
  private placeBox(i: number, x: number, y: number, level: Level | null, events: MechEvent[]): void {
    const b = this.boxes[i];
    if (b.grounded && Math.abs(y - b.y) < 1e-6) {
      b.slide += Math.abs(x - b.x);
      if (b.slide > 0.5) { b.slide = 0; events.push({ k: 'box', i, what: 'scrape', local: false }); }
    }
    b.dx += x - b.x;
    b.dy += y - b.y;
    b.x = x;
    b.y = y;
    b.rect.x0 = x;
    b.rect.x1 = x + 1;
    b.rect.y0 = y;
    b.rect.y1 = y + 1;
    if (!level) return;
    const t = level.tile(Math.floor(x + 0.5), Math.floor(y + 0.5));
    const wet = t === 'lava' || t === 'water' || t === 'poison' ? t : null;
    if (wet && !b.wet) events.push({ k: 'box', i, what: 'splash', local: false, liquid: wet });
    b.wet = wet;
  }

  /**
   * Boxes this phone moves itself (nobody pushes them, or a hero on this phone does; `locals`: those heroes): they
   * ride lifts, fall, sink, and are shoved out of a lift's way. A box the partner pushes is moved by `sampleBoxes`.
   * `heroes`: both heroes as this phone shows them (a box rests on a head rather than fall into a hero).
   */
  updateBoxes(level: Level, dt: number, locals: string[], heroes: Box[], events: MechEvent[]): void {
    if (!this.boxes.length) return;
    // lowest first, so a box on a box moves after the one under it
    const order = this.boxes.map((_, i) => i).sort((a, c) => this.boxes[c].y - this.boxes[a].y);
    const moved = this.boxes.map(() => [0, 0]);
    for (const i of order) {
      const b = this.boxes[i];
      if (b.owner && !locals.includes(b.owner)) continue;
      const x0 = b.x, y0 = b.y;
      if (b.grounded) {
        // riding a lift, or a box that rides something
        const pl = this.platforms.find((p) => (p.dx || p.dy) && Math.abs(b.y + 1 - (p.rect.y0 - p.dy)) < 0.06 && p.rect.x1 > b.x + 0.05 && p.rect.x0 < b.x + 0.95);
        let cx = pl ? pl.dx : 0, cy = pl ? pl.dy : 0;
        if (!pl) {
          const under = this.boxes.findIndex((o, j) => j !== i && Math.abs(b.y + 1 - (o.y - moved[j][1])) < 0.06 && o.x + 1 > b.x + 0.05 && o.x < b.x + 0.95);
          if (under >= 0) [cx, cy] = moved[under];
        }
        if ((cx || cy) && !this.boxBlock(level, i, b.x + cx, b.y + cy, heroes)) this.placeBox(i, b.x + cx, b.y + cy, level, events);
      }
      // a lift rising into a box it isn't carrying lifts it onto its top (a lift never comes down into a box: it stops)
      for (const p of this.platforms) {
        const r = p.rect;
        if (!(r.x0 < b.x + 1 && r.x1 > b.x && r.y0 < b.y + 1 && r.y1 > b.y) || b.y + 0.5 >= (r.y0 + r.y1) / 2) continue;
        if (!this.boxBlock(level, i, b.x, r.y0 - 1, heroes)) this.placeBox(i, b.x, r.y0 - 1, level, events);
      }
      // falling and sinking (B1, B3)
      const rest = this.boxHeld(level, i, heroes);
      if (rest !== null) {
        if (!b.grounded && b.vy > 2) events.push({ k: 'box', i, what: 'land', local: false, v: b.vy });
        // settle exactly onto what holds it (the test above allows a hair of a gap)
        if (rest - 1 > b.y + 1e-6 && !this.boxBlock(level, i, b.x, rest - 1, heroes)) this.placeBox(i, b.x, rest - 1, level, events);
        b.grounded = true;
        b.vy = 0;
      } else {
        // tipping off an edge or into a hole a little to one side: line up with the gap first (a box fits a one-tile
        // hole exactly)
        if (this.boxBlock(level, i, b.x, b.y + 0.02, heroes)) {
          const sx = Math.round(b.x);
          if (sx !== b.x && Math.abs(sx - b.x) <= 0.35 && !this.boxBlock(level, i, sx, b.y + 0.02, heroes)) this.placeBox(i, sx, b.y, level, events);
        }
        b.grounded = false;
        b.vy = Math.min(b.vy + BOX_GRAVITY * dt, b.wet ? BOX_SINK_CAP : BOX_FALL_CAP);
        if (b.wet && b.vy > BOX_SINK_CAP) b.vy = BOX_SINK_CAP;
        const steps = Math.max(1, Math.ceil((b.vy * dt) / 0.25));
        const part = (b.vy * dt) / steps;
        for (let s = 0; s < steps; s++) {
          const ny = b.y + part;
          const hit = this.boxBlock(level, i, b.x, ny, heroes);
          if (!hit) { this.placeBox(i, b.x, ny, level, events); continue; }
          if (hit.top >= b.y + 1 - 1e-3) {
            // landed on it
            if (b.vy > 2) events.push({ k: 'box', i, what: 'land', local: false, v: b.vy });
            this.placeBox(i, b.x, hit.top - 1, level, events);
            b.vy = 0;
            b.grounded = true;
            break;
          }
          b.vy = 0; // wedged against something beside it
          break;
        }
      }
      moved[i] = [b.x - x0, b.y - y0];
    }
  }

  /**
   * A hero on this phone (`key`) walks into a box's side with `dir` held: the box slides at `boxSpeed` and the hero
   * moves with it (P6: the pusher's own phone moves it, B6). Call it right after the hero's own step. A box the
   * partner is pushing is a wall meanwhile, and so is a box with a wall, another box or the other hero in front.
   * `others`: the other hero as this phone shows it. A box this hero stopped pushing is let go after BOX_LET_GO, or at once if it tips off an edge.
   */
  push(key: string, h: Pusher, dir: number, level: Level, others: Box[], dt: number, now: number, events: MechEvent[]): void {
    let pushed = -1;
    if (dir && h.grounded) {
      pushed = this.boxes.findIndex((b) => b.grounded && (b.owner === null || b.owner === key) &&
        (dir > 0 ? Math.abs(b.x - h.right) < 0.02 : Math.abs(h.left - b.x - 1) < 0.02) && h.y > b.y + 0.3 && h.top < b.y + 0.95);
    }
    if (pushed >= 0) {
      const b = this.boxes[pushed];
      if (b.owner !== key) {
        b.owner = key;
        b.claimT = now;
        b.buf = [];
        events.push({ k: 'box', i: pushed, what: 'claim', local: true });
      }
      b.pushT = now;
      // a push starts heavy and picks up speed over BOX_START
      const want = Math.min(this.boxSpeed, b.pushV + (this.boxSpeed / BOX_START) * dt);
      const moved = this.slideBox(pushed, Math.sign(dir) * want * dt, level, others, events);
      if (b.pushV > this.boxSpeed * 0.5 && Math.abs(moved) < want * dt * 0.5) events.push({ k: 'box', i: pushed, what: 'bump', local: true });
      b.pushV = Math.abs(moved) / dt;
      if (moved && level.free(h.left + moved, h.top, h.right + moved, h.y)) h.x += moved;
      h.vx = moved / dt;
    }
    this.boxes.forEach((b, i) => {
      if (b.owner === key && i !== pushed) b.pushV = 0;
      // a box that tips off an edge is let go at once, so both phones run its whole fall themselves
      if (b.owner !== key || i === pushed || (now - b.pushT <= BOX_LET_GO && b.grounded)) return;
      b.owner = null;
      b.holdUntil = now + 700; // the host's word may still be about the push: trust this phone for a moment
      events.push({ k: 'box', i, what: 'release', local: true });
    });
  }

  /** Slide box `i` sideways by up to `dx`; returns how far it went. */
  private slideBox(i: number, dx: number, level: Level, heroes: Box[], events: MechEvent[]): number {
    const b = this.boxes[i];
    let nx = b.x + dx;
    const y0 = b.y + 1e-3, y1 = b.y + 1 - 1e-3;
    let hit = level.hit(nx, y0, nx + 1, y1, b.rect, false);
    for (const h of heroes) {
      if (h.right <= nx || h.left >= nx + 1 || h.y <= y0 || h.top >= y1) continue;
      hit = hit ? { ...hit, left: Math.min(hit.left, h.left), right: Math.max(hit.right, h.right) } : { left: h.left, right: h.right, top: h.top, bottom: h.y };
    }
    if (hit) nx = dx > 0 ? Math.max(b.x, Math.min(nx, hit.left - 1)) : Math.min(b.x, Math.max(nx, hit.right));
    const moved = nx - b.x;
    if (moved) this.placeBox(i, nx, b.y, level, events);
    return moved;
  }

  /** The boxes a hero on this phone pushes now (`key`), as messages for the partner's phone (B6). */
  boxMsgs(key: string, now: number): BoxMsg[] {
    const out: BoxMsg[] = [];
    this.boxes.forEach((b, i) => { if (b.owner === key) out.push(this.boxMsg(i, now)); });
    return out;
  }

  boxMsg(i: number, now: number): BoxMsg {
    const b = this.boxes[i], r = (v: number) => Math.round(v * 1000) / 1000;
    return { i, x: r(b.x), y: r(b.y), vy: r(b.vy), o: b.owner ? 1 : 0, ms: b.owner ? Math.round(now - b.claimT) : 0 };
  }

  /**
   * A message from the partner's phone about a box their hero (`key`) pushes (B6). Their spots are played back
   * BOX_DELAY late. If a hero on this phone pushes the same box, whoever started first keeps it: the host settles it
   * (`host`; `oneWay`: about how long a message takes, ms) and says so with a `verdict` event; the guest waits for it.
   */
  remoteBox(m: BoxMsg, key: string, now: number, host: boolean, oneWay: number, events: MechEvent[]): void {
    const b = this.boxes[m.i];
    if (!b) return;
    const mine = b.owner !== null && b.owner !== key;
    if (mine) {
      // a guest keeps pushing until the host's word comes; the host decides once per push of its own
      if (m.o !== 1 || !host || b.keptFor === b.claimT) return;
      const theirs = m.ms + oneWay, own = now - b.claimT;
      const winner = theirs > own ? key : b.owner!;
      events.push({ k: 'box', i: m.i, what: 'verdict', local: true, owner: winner });
      if (winner !== key) { b.keptFor = b.claimT; return; }
      this.yieldBox(m.i, key, now, events);
    }
    if (b.owner !== key) {
      if (m.o === 0) {
        // they let go while it wasn't theirs here (we had given up waiting): it falls from their spot
        if (now > b.holdUntil) { this.placeBox(m.i, m.x, m.y, null, events); b.vy = m.vy; }
        return;
      }
      b.owner = key;
      b.buf = [];
      events.push({ k: 'box', i: m.i, what: 'claim', local: false });
    }
    b.msgT = now;
    b.buf.push({ t: now, x: m.x, y: m.y, vy: m.vy, o: m.o, ...(m.bp ? { bp: 1 as const } : {}) });
    if (b.buf.length > 60) b.buf.splice(0, b.buf.length - 60);
  }

  /** The host's word on who keeps box `i` (B6). If it isn't a hero on this phone (`locals`), let go of it. */
  verdictBox(i: number, owner: string, locals: string[], now: number, events: MechEvent[]): void {
    const b = this.boxes[i];
    if (!b || locals.includes(owner) || !b.owner || !locals.includes(b.owner)) return;
    this.yieldBox(i, owner, now, events);
  }

  private yieldBox(i: number, owner: string, now: number, events: MechEvent[]): void {
    const b = this.boxes[i];
    b.owner = owner;
    b.buf = [];
    b.msgT = now;
    events.push({ k: 'box', i, what: 'yield', local: true });
  }

  /** Boxes the partner pushes (`locals`: the heroes on this phone): follow their spots BOX_DELAY late (B6). */
  sampleBoxes(now: number, locals: string[], level: Level, events: MechEvent[]): void {
    this.boxes.forEach((b, i) => {
      if (!b.owner || locals.includes(b.owner)) return;
      if (now - b.msgT > BOX_SILENT) {
        // no word for a while (their "let go" was lost): it is nobody's; the host's world state puts it right
        b.owner = null;
        b.buf = [];
        events.push({ k: 'box', i, what: 'release', local: false });
        return;
      }
      const t = now - BOX_DELAY, buf = b.buf;
      while (buf.length > 1 && buf[1].t <= t) buf.shift();
      const a = buf[0], c = buf[1];
      if (!a || a.t > t) return;
      if (a.bp) { delete a.bp; events.push({ k: 'box', i, what: 'bump', local: false }); } // their box bumped into something
      if (a.o === 0) {
        this.placeBox(i, a.x, a.y, level, events);
        b.vy = a.vy;
        b.owner = null;
        b.buf = [];
        events.push({ k: 'box', i, what: 'release', local: false });
        return;
      }
      const k = c && c.t > a.t ? Math.max(0, Math.min(1, (t - a.t) / (c.t - a.t))) : 0;
      b.grounded = true;
      b.vy = 0;
      this.placeBox(i, a.x + ((c?.x ?? a.x) - a.x) * k, a.y + ((c?.y ?? a.y) - a.y) * k, level, events);
    });
  }

  /**
   * After the boxes moved: carry the heroes that stood on them (`riding`: the box under each hero, from `boxUnder`
   * before the boxes moved), and move anyone a box came into (a box the partner pushes, a box on a lift) out of its
   * way: up onto it if the feet are near its top, else to the nearer side.
   */
  carryOnBoxes(heroes: Rider[], riding: number[], level: Level): void {
    if (!this.boxes.length) return;
    const moves = this.takeBoxMoves();
    heroes.forEach((h, k) => {
      const j = riding[k];
      if (j >= 0) {
        const [dx, dy] = moves[j], b = this.boxes[j];
        if ((dx || dy) && level.free(h.left + dx, h.top + dy, h.right + dx, b.y - 1e-4)) {
          h.x += dx;
          h.prevX += dx;
          h.prevY += dy;
          h.y = b.y - 1e-4;
        }
      }
      for (const b of this.boxes) {
        if (!(b.x < h.right - 0.01 && b.x + 1 > h.left + 0.01 && b.y < h.y - 0.01 && b.y + 1 > h.top + 0.01)) continue;
        if (h.y - b.y < 0.45 && level.free(h.left, b.y - 1e-4 - (h.y - h.top), h.right, b.y - 1e-4)) {
          h.y = h.prevY = b.y - 1e-4;
          continue;
        }
        const half = (h.right - h.left) / 2;
        const nx = h.x < b.x + 0.5 ? b.x - half - 1e-4 : b.x + 1 + half + 1e-4;
        if (level.free(nx - half, h.top, nx + half, h.y)) h.x = h.prevX = nx;
      }
    });
  }

  /** How far each box moved since the last call (to carry the heroes riding it); starts counting again. */
  takeBoxMoves(): [number, number][] {
    return this.boxes.map((b) => { const m: [number, number] = [b.dx, b.dy]; b.dx = b.dy = 0; return m; });
  }

  /** Is stone `i` sunk as part of what's entered so far? */
  stoneDown(i: number): boolean {
    return !!this.vault?.entered.includes(i);
  }

  /**
   * Move platforms and gates toward their powered / unpowered positions.
   * `closing(rect, i)` is told the solid part of every gate that is closing: whoever is under it gets crushed.
   */
  update(dt: number, closing: (r: Rect, i: number) => void, events: MechEvent[]): void {
    const tide = this.tide;
    if (tide?.running) tide.y = Math.max(tide.def.to, tide.y - tide.def.speed * this.tideRush * dt);
    for (const b of this.buttons) b.sink += ((b.pressed ? 1 : 0) - b.sink) * Math.min(1, dt * 20);
    for (const l of this.levers) l.angle += ((l.on ? 1 : -1) - l.angle) * Math.min(1, dt * 14);
    this.timers.forEach((t, i) => {
      if (!t.pressed && t.left > 0) {
        // ticks: twice a second, four times a second in the last 1.5 s (S3)
        const beat = (v: number) => (v > 1.5 ? Math.ceil(v * 2) + 100 : Math.ceil(v * 4));
        const old = t.left;
        t.left = Math.max(0, t.left - dt);
        if (t.left > 0 && beat(t.left) !== beat(old)) events.push({ k: 'timer', i, what: 'tick', left: t.left });
      }
      const on = t.pressed || t.left > 0;
      if (t.on && !on) events.push({ k: 'timer', i, what: 'out', left: 0 });
      t.on = on;
      // the switch rises back up slowly as its time runs out
      const target = t.pressed ? 1 : on ? 0.25 + 0.75 * (t.left / (this.timerSecs(t) || 1)) : 0;
      t.sink += (target - t.sink) * Math.min(1, dt * 20);
    });
    this.stones.forEach((s, i) => {
      s.sink += ((this.stoneDown(i) ? 1 : s.on.size ? 0.4 : 0) - s.sink) * Math.min(1, dt * 16);
      s.flash = Math.max(0, s.flash - dt * 1.8);
    });
    this.platforms.forEach((pl, i) => {
      const d = pl.def;
      const dist = Math.hypot(d.to[0] - d.x, d.to[1] - d.y) || 1;
      const target = this.powered(d.rune) ? 1 : 0;
      const old = pl.p;
      const step = (PLATFORM_SPEED / dist) * dt;
      pl.p = target > pl.p ? Math.min(target, pl.p + step) : Math.max(target, pl.p - step);
      const before = { x: pl.rect.x0, y: pl.rect.y0 };
      this.placePlatform(pl);
      // A lift that would come down onto a box (or push into one beside it) stops on it, like a gate (B4): a box is
      // never broken or pushed into stone. A box on top of it, or one it lifts from below, just rides it.
      if (pl.p !== old && this.boxes.some((b) => {
        const r = pl.rect;
        return r.x0 < b.x + 1 - 1e-3 && r.x1 > b.x + 1e-3 && r.y0 < b.y + 1 - 1e-3 && r.y1 > b.y + 1e-3 && b.y + 0.5 >= (r.y0 + r.y1) / 2;
      })) {
        pl.p = old;
        this.placePlatform(pl);
      }
      const moving = pl.p !== old;
      if (moving !== pl.moving) events.push({ k: 'platform', i, start: moving });
      pl.moving = moving;
      pl.dx = pl.rect.x0 - before.x;
      pl.dy = pl.rect.y0 - before.y;
    });
    this.gates.forEach((g, i) => {
      const target = this.powered(g.def.rune) ? 1 : 0;
      const old = g.open;
      // Clamp to the target, not to 0..1: a fully open gate must stay put, not twitch shut a little every step
      // (that twitch counted as "closing" and could crush someone jumping through an open trapdoor).
      let open = target > g.open ? Math.min(target, g.open + GATE_SPEED * dt) : Math.max(target, g.open - GATE_SPEED * dt);
      // A closing gate stops on a box (16.7, B4): a box is never broken, so the gate can't shut while one is under it.
      if (open < old) {
        const d = g.def;
        for (const b of this.boxes) {
          if (b.x + 1 <= d.x + 0.02 || b.x >= d.x + d.w - 0.02 || b.y + 1 <= d.y || b.y >= d.y + d.h) continue;
          open = Math.max(open, Math.min(old, 1 - (b.y - d.y) / d.h));
        }
      }
      // A closing gate doesn't stop for anyone (10.2): standing in the gateway is deadly.
      if (open < old) closing({ x0: g.def.x, y0: g.def.y, x1: g.def.x + g.def.w, y1: g.def.y + g.def.h * (1 - open) }, i);
      const moving = open !== old;
      if (moving && !g.moving) events.push({ k: 'gate', i, opening: open > old });
      g.moving = moving;
      g.open = open;
      g.rect.y1 = g.def.y + g.def.h * (1 - open);
    });
  }

  private placePlatform(pl: PlatformState): void {
    const d = pl.def;
    const e = pl.p * pl.p * (3 - 2 * pl.p); // ease in and out (8.2)
    const x = d.x + (d.to[0] - d.x) * e;
    const y = d.y + (d.to[1] - d.y) * e;
    pl.rect.x0 = x;
    pl.rect.x1 = x + d.w;
    pl.rect.y0 = y;
    pl.rect.y1 = y + PLATFORM_THICK;
  }

  // ---- network: the host's word on the shared world ----

  state(): MechSync {
    const s: MechSync = { lv: this.levers.map((l) => (l.on ? 1 : 0)), pl: this.platforms.map((p) => Math.round(p.p * 1000) / 1000) };
    const v = this.vault;
    if (v) s.pw = { en: [...v.entered], ok: v.solved ? 1 : 0, rs: v.resets };
    if (this.tide) s.td = [this.tide.running ? 1 : 0, Math.round(this.tide.y * 1000) / 1000];
    if (this.timers.length) s.tm = this.timers.map((t) => Math.round(t.left * 100) / 100);
    if (this.crumbles.length) s.cr = this.crumbles.map((c) => (c.t < 0 ? -1 : Math.round(c.t * 100) / 100));
    // push boxes (B6): x, y and who pushes it (0 nobody, 1 Hot Boy, 2 Cool Girl), three numbers per box
    if (this.boxes.length) s.bx = this.boxes.flatMap((b) => [Math.round(b.x * 1000) / 1000, Math.round(b.y * 1000) / 1000, b.owner === 'fire' ? 1 : b.owner === 'water' ? 2 : 0]);
    return s;
  }

  /**
   * Guest: blend toward the host's state (levers and the password snap unless we just touched them ourselves).
   * The host's word on the password is final (13.1); changes it brings are reported as events so they are heard.
   */
  correct(s: MechSync, now: number, events: MechEvent[] = [], heroes: Box[] = [], locals: string[] = [], level: Level | null = null): void {
    const all = this.boxes.length ? heroes.concat(this.boxes.map((b) => ({ left: b.x, right: b.x + 1, top: b.y, y: b.y + 1 }))) : heroes;
    // Push boxes (B6): a box nobody pushes follows the host's spot, once it rests here. A box a hero on this phone
    // pushes (or just let go of) is this phone's own; one the partner pushes follows their messages, unless the
    // host says nobody pushes it and no message has come for a while (their "let go" was lost).
    this.boxes.forEach((b, i) => {
      const x = s.bx?.[i * 3], y = s.bx?.[i * 3 + 1], o = s.bx?.[i * 3 + 2];
      if (x === undefined || y === undefined) return;
      if (b.owner && locals.includes(b.owner)) return;
      if (b.owner) {
        if (o !== 0 || now - b.msgT < 300) return;
        b.owner = null;
        b.buf = [];
      }
      if (now <= b.holdUntil || o !== 0) return;
      const far = Math.abs(x - b.x) + Math.abs(y - b.y);
      if (far < 0.004 || (!b.grounded && far < 1)) return; // a falling box lands the same way here; let it
      if (far > 0.6) this.placeBox(i, x, y, level, events);
      else this.placeBox(i, b.x + (x - b.x) * 0.5, b.y + (y - b.y) * 0.5, level, events);
      b.vy = 0;
    });
    // Crumbling stones: both phones run the same clock from the same step, so they normally agree already. The host
    // only fixes a block that is clearly out of step (a lost message): one the guest never saw shake, one that is
    // back on the host but not here, or clocks more than 0.3 s apart. A block the guest's own character just
    // stepped on is left alone for a moment, and a block never grows back inside a character.
    s.cr?.forEach((t, i) => {
      const c = this.crumbles[i];
      if (!c || now <= c.holdUntil) return;
      if (t < 0) {
        if (c.t >= CRUMBLE_SHAKE && !all.some((b) => b.right > c.x && b.left < c.x + 1 && b.y > c.y && b.top < c.y + 1)) this.restoreCrumble(i, events);
        else if (c.t >= 0 && c.t < CRUMBLE_SHAKE) c.t = -1;
      } else if (c.t < 0) {
        if (t > CRUMBLE_SHAKE + CRUMBLE_BACK - 0.5) return; // it just grew back here; the host's is about to
        this.shakeCrumble(i, events);
        c.t = t;
        if (t >= CRUMBLE_SHAKE) { c.rect.y1 = c.rect.y0; events.push({ k: 'crumble', i, what: 'fall', local: false }); }
      } else if (Math.abs(c.t - t) > 0.3 && (c.t >= CRUMBLE_SHAKE) === (t >= CRUMBLE_SHAKE)) c.t = t;
    });
    // The tide: both phones raise it at the same speed from the moment they see the first move, so they differ by
    // the network delay at most. The guest follows the host's surface (13.1) once they are clearly apart.
    if (this.tide && s.td) {
      if (s.td[0] === 1 && this.startTide(events)) this.tide.y = s.td[1];
      else if (s.td[0] === 1 && Math.abs(this.tide.y - s.td[1]) > 0.05) this.tide.y += (s.td[1] - this.tide.y) * 0.5;
    }
    // Timed switches: the host's clock is the one that counts (13.1). Each phone starts the clock when it sees the
    // step-off, so they differ by the network delay; the guest follows the host once they are more than 0.1 s apart.
    s.tm?.forEach((left, i) => {
      const t = this.timers[i];
      if (t && !t.pressed && Math.abs(t.left - left) > 0.1) t.left = left;
    });
    const v = this.vault, pw = s.pw;
    if (v && pw && now > v.holdUntil) {
      if (pw.rs > v.resets) {
        for (const st of this.stones) st.flash = 0.6;
        events.push({ k: 'stone', i: -1, ok: false, n: 0, local: false });
      } else if (pw.en.length > v.entered.length) {
        events.push({ k: 'stone', i: pw.en[pw.en.length - 1], ok: true, n: pw.en.length, local: false });
      }
      const wasSolved = v.solved;
      v.entered = [...pw.en];
      v.resets = pw.rs;
      v.solved = pw.ok === 1;
      if (v.solved && !wasSolved) events.push({ k: 'solved' });
    }
    s.lv?.forEach((v, i) => {
      const l = this.levers[i];
      if (l && now > l.holdUntil) l.on = v === 1;
    });
    s.pl?.forEach((v, i) => {
      const p = this.platforms[i];
      if (p && Math.abs(p.p - v) > 0.03) {
        p.p += (v - p.p) * 0.5;
        this.placePlatform(p);
      }
    });
  }

  setLever(i: number, on: boolean): boolean {
    const l = this.levers[i];
    if (!l || l.on === on) return false;
    l.on = on;
    return true;
  }
}
