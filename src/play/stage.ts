// The stage: one level on screen with both characters, all game-feel effects, sound and haptics.
// Used by the Feel Lab (both characters on this phone) and by the online game (one character is
// simulated here, the partner's comes from the network).
// Ownership (design doc 13.1): this phone decides its own character's moves, death and gems.
import { Application, Container, Graphics, Sprite, Text } from 'pixi.js';
import * as device from '../engine/device';
import * as sfx from '../engine/sfx';
import { music } from '../engine/music';
import { Controls } from '../engine/input';
import { Body, HITBOX_H, HITBOX_W, NO_INPUT, STEP, TOUCH_NEAR, derive, touching, type JumpStats, type Phys } from '../game/body';
import { COLS, ROWS, LIQUID_DEPTH, Level, type DeathCause, type Elem, type Gem, type LevelData, type Liquid, type Rect } from '../game/level';
import { CARVING_DARK, CARVING_LIGHT, CRUMBLE_BACK, CRUMBLE_SHAKE, Mechanisms, carvingDistance, type BoxMsg, type Feet, type MechDef, type MechEvent, type MechSync, type Rune } from '../game/mechanisms';
import { drawAnimal } from '../render/animals';
import type { Settings } from '../game/settings';
import { ParticleSystem, makeGlowTexture } from '../render/particles';
import { CharacterView, FLIP_S, IGNITE_S, igniteFlare, type HairStyle, type Outfit, type Pose } from '../render/character';
import { Pools, T, airParticle, drawBackground, drawScenery, drawTiles, lerpColor } from '../render/world';
import { THEMES, themeFor, type Theme } from '../render/themes';
import { COOL_HAIR, HOT_BAND, HOT_BAND_LOW, HairChain, coolHairChains, drawBand, drawCoolHair } from '../render/hair';

const FIRE_FX = [0xfff0c2, 0xffb02e, 0xff6a1a];
const WATER_FX = [0xe4faff, 0x7adfff, 0x1fa3ff];
const VIOLET_FX = [0xf2d4ff, 0xd17bff, 0xa23be8];
const DUST = [0x55695f, 0x3a4a45, 0x7d8f86];
const STONE_DUST = [0xb7c4bc, 0x8a9a90, 0x55695f];
const STEAM = [0xffffff, 0xd8e4e8, 0xa9bac0];
export const OWN_LIQUID: Record<Elem, Liquid> = { fire: 'lava', water: 'water' };
const DEADLY: Record<Elem, Liquid[]> = { fire: ['water', 'poison'], water: ['lava', 'poison'] };
const ELEMS: Elem[] = ['water', 'fire']; // draw order: she's behind him
/** The partner is shown this far in the past, smoothly blended (13.2). */
const INTERP_DELAY = 100;
const PARTNER_GAIN = 0.6;
/** Showing off (14.4): the most time between the two taps of a double tap on your character, in ms. */
const SHOW_TAP_MS = 350;
/** How long the special move plays; a double tap meanwhile is ignored. */
const SHOW_S = Math.max(IGNITE_S, FLIP_S);

/** `show`: a double tap on your own character played their special move (14.4): his ignite, her hair flip. Visual only. */
export type HeroEvent = { k: 'jump' } | { k: 'land'; v: number } | { k: 'turn' } | { k: 'show' };

/**
 * What the network sends ~30×/s about one character. p = platform stood on (-1 = none), b = push box stood on
 * (16.7), rx/ry = position on it.
 */
export interface Snapshot { x: number; y: number; vx: number; vy: number; g: 0 | 1; f: -1 | 1; p?: number; b?: number; rx?: number; ry?: number }

export interface StageHooks {
  /** A character simulated on this phone died. */
  localDeath?(elem: Elem, cause: DeathCause): void;
  /** A character simulated on this phone picked up gem number `index`. */
  localGem?(elem: Elem, index: number): void;
  /** Movement events to mirror on the partner's phone. */
  localEvent?(elem: Elem, ev: HeroEvent): void;
  /** A character simulated on this phone flipped lever `i`. */
  localLever?(i: number, on: boolean): void;
  /** A character simulated on this phone stepped onto symbol stone `i` (16.7). */
  localStone?(i: number): void;
  /** A character simulated on this phone stood on crumbling block `i`: it starts to shake (16.7, K5). */
  localCrumble?(i: number): void;
  /** A hero on this phone started pushing a box (`m.o` 1) or let go of it (`m.o` 0) (16.7, B6). */
  localBox?(m: BoxMsg): void;
  /** Host: both phones pushed the same box; `owner` started first and keeps it (B6). */
  boxVerdict?(i: number, owner: Elem): void;
  /**
   * Don't touch (16.7, T2): this phone sees its character clearly overlapping the partner (as shown here).
   * Called every step while it lasts; the online game asks the partner's phone whether it saw the same.
   */
  localTouch?(): void;
}

export interface StageOptions {
  /** Feel Lab: dead characters come back on their own, gems grow back. */
  sandbox: boolean;
  hooks?: StageHooks;
}

interface Hero {
  elem: Elem;
  body: Body;
  view: CharacterView;
  light: Sprite;
  status: Text;
  /** her hair, or the upper tail of his headband */
  hair: HairChain;
  /** the lower tail of his headband (null for her) */
  hair2: HairChain | null;
  hairG: Graphics;
  hairReset: boolean;
  local: boolean;
  alive: boolean;
  dying: DeathCause | null;
  deadT: number;
  sx: number; sy: number; vsx: number; vsy: number;
  whiten: number;
  excite: number;
  danger: number;
  runPhase: number;
  idle: number;
  time: number;
  ownPrev: number;
  auraT: number;
  lastGemT: number;
  combo: number;
  arcFull: number[];
  arcTap: number[];
  victory: number;
  /** seconds since a double tap played the special move (14.4: his ignite, her hair flip), or -1. Visual only. */
  show: number;
  /** 0..1 leaning into a box this hero pushes (16.7), smoothed: drawing only */
  push: number;
  /** partner only: received snapshots and events, played back INTERP_DELAY ms late */
  buf: { t: number; s: Snapshot }[];
  queue: { t: number; run: () => void }[];
}

interface GemState extends Gem { alive: boolean; respawn: number; glow: Sprite; phase: number }
interface DoorState { elem: Elem; x: number; y: number; glow: Sprite; near: number; open: number }

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const PLAT_H = 0.5;
const feetOf = (b: Body): Feet => ({ left: b.left, right: b.right, y: b.y, vx: b.vx, grounded: b.grounded });

function drawRune(g: Graphics, rune: Rune, x: number, y: number, r: number, color: number, alpha: number): void {
  const st = { width: 1.6, color, alpha };
  if (rune === 'circle') {
    g.circle(x, y, r).stroke(st);
    g.circle(x, y, r * 0.3).fill({ color, alpha });
  } else if (rune === 'triangle') g.poly([x, y - r, x + r * 0.95, y + r * 0.7, x - r * 0.95, y + r * 0.7]).stroke(st);
  else if (rune === 'square') g.rect(x - r * 0.8, y - r * 0.8, r * 1.6, r * 1.6).stroke(st);
  else {
    const pts: number[] = [];
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      const rr = i % 2 ? r * 0.45 : r;
      pts.push(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    }
    g.poly(pts).stroke(st);
  }
}

export async function createApp(): Promise<Application> {
  const app = new Application();
  const host = document.getElementById('app')!;
  // Sized from the full-screen #app box, not from window.innerWidth: right after the phone turns, an iPhone
  // home-screen app can still report the upright width, and the picture then stayed that narrow (2026-12-09).
  await app.init({
    resizeTo: host,
    background: '#050a09',
    antialias: true,
    resolution: Math.min(window.devicePixelRatio || 1, 2),
    autoDensity: true,
    preference: 'webgl',
  });
  host.appendChild(app.canvas);
  // Measure again whenever the box changes size, and once more after a turn has settled.
  const refit = (): void => app.queueResize();
  new ResizeObserver(refit).observe(host);
  window.visualViewport?.addEventListener('resize', refit);
  window.addEventListener('orientationchange', () => {
    refit();
    setTimeout(refit, 250);
    setTimeout(refit, 800);
  });
  return app;
}

export class Stage {
  readonly controls: Controls;
  level!: Level;
  phys!: Phys;
  stats!: JumpStats;
  /** Which character the thumbs drive on this phone (null = none). */
  controlled: Elem | null = 'fire';
  /** Whose eyes this phone sees with (Different eyes, 16.7): things only the other player sees aren't drawn. null = see everything. */
  private viewer: Elem | null = null;
  /** Cells and gates that killed this phone's player while hidden from them: shown until the restart (E3). */
  private revealed = new Set<number>();
  private revealedGates = new Set<number>();
  private revealT = 0;
  private revealBox: Rect | null = null;
  /** False while a menu is open or the app is in the background: your character stands still. */
  inputEnabled = true;
  showHints = false;
  /** Level designer: physics stops, characters wait at their start spots. */
  paused = false;
  /** Level designer: room kept free on the left/right for toolbars (CSS px). */
  insets = { left: 0, right: 0 };
  /** Level designer: zoom (1 = whole level) and pan offset in screen px. */
  view = { zoom: 1, panX: 0, panY: 0 };
  /** Drawn on top of the level, in world coordinates (T px per tile). */
  readonly overlay = new Graphics();
  /** Seconds since the level (re)started; stops when it's completed. */
  levelTime = 0;
  completed = false;
  /** when the last tap on your own character landed (performance.now ms), for the double tap (14.4) */
  private showTapT = -1e9;
  fps = 0;
  /** The ending (16.12): 0..1, how lit the heart of the temple is behind the last level. */
  private heartGlow = 0;
  private heartTarget = 0;
  /** Don't touch (16.7, T3): 0..1, how close the two are (1 = touching), for the hiss and steam. */
  private steamNear = 0;
  private steamT = 0;

  private readonly glowTex = makeGlowTexture(64);
  private readonly margins = new Graphics();
  private readonly world = new Container();
  private readonly bg = new Graphics();
  /** The chapter's look (9.3): moving scenery and the air layer sit between the back wall and the level. */
  private theme: Theme = THEMES[0];
  private readonly scenery = new Graphics();
  private readonly air = new ParticleSystem(this.glowTex, 200, 'normal');
  private airDue = 0;
  private readonly tiles = new Graphics();
  private readonly lights = new Container();
  private readonly levelLights = new Container();
  private readonly trails = new ParticleSystem(this.glowTex, 1500);
  private readonly doorsG = new Graphics();
  private readonly mechG = new Graphics();
  mech: Mechanisms = new Mechanisms([]);
  private readonly flamesG = new Graphics();
  private flames: { x: number; y: number; age: number; life: number; seed: number }[] = [];
  private readonly gemsG = new Graphics();
  private readonly heroesLayer = new Container();
  private readonly dust = new ParticleSystem(this.glowTex, 800, 'normal');
  private readonly poolsG = new Graphics();
  /** Push boxes in a pool (16.7, B3): their top and outline, drawn over the liquid so a sunk box stays readable (D6). */
  private readonly boxWetG = new Graphics();
  /** Push boxes (16.7): one Graphics each, so a box can squash when it lands and wobble when it bumps (visual only). */
  private readonly boxesLayer = new Container();
  /** per box: `sq` landing squash 0..1, `wob` bump wobble 0..1, `dir` which way it was going */
  private boxFx: { sq: number; wob: number; dir: number }[] = [];
  /** The rising tide (16.7): drawn over the characters, like the pools. */
  private readonly tideG = new Graphics();
  private tideBubbleT = 0;
  private readonly revealG = new Graphics();
  private readonly fx = new ParticleSystem(this.glowTex, 4000);
  private readonly debug = new Graphics();
  private readonly screenFx = new Graphics();
  private readonly hints = new Graphics();
  private pools!: Pools;
  private liquidGlows: { s: Sprite; kind: Liquid; seed: number }[] = [];
  private gems: GemState[] = [];
  private doors: DoorState[] = [];
  readonly heroes: Record<Elem, Hero>;

  private scale = 1;
  private baseX = 0;
  private baseY = 0;
  private shakeT = 0;
  private shakeDur = 1;
  private shakePow = 0;
  private bumpY = 0;
  private zoomK = 0;
  private flashA = 0;
  private hitStop = 0;
  private slowMo = 0;
  private simTime = 0;
  private acc = 0;
  private markerT = 0;
  private firstActivity = 0;
  private frames = 0;
  private fpsT = performance.now();

  constructor(readonly app: Application, readonly settings: Settings, level: LevelData, private opts: StageOptions) {
    this.controls = new Controls(app.canvas, { deadZone: settings.deadZone, anchorFollows: settings.anchorFollows, anchorLeash: settings.anchorLeash });
    app.canvas.addEventListener('pointerdown', this.onShowTap);
    this.lights.addChild(this.levelLights);
    this.world.addChild(this.bg, this.scenery, this.air.view, this.tiles, this.lights, this.trails.view, this.doorsG, this.mechG, this.boxesLayer, this.flamesG, this.gemsG, this.heroesLayer, this.dust.view, this.poolsG, this.boxWetG, this.tideG, this.revealG, this.fx.view, this.debug, this.overlay);
    app.stage.addChild(this.margins, this.world, this.screenFx, this.hints);
    drawBackground(this.bg, this.theme);
    this.heroes = { water: this.makeHero('water'), fire: this.makeHero('fire') };
    this.setLevel(level);
    this.applySettings();
    this.layout();
    app.renderer.on('resize', this.layout);
    app.ticker.add(this.tick);
  }

  // ================================================================ setup

  /** Sandbox: dead characters come back by themselves (Feel Lab, trying a level alone). */
  setSandbox(on: boolean): void {
    this.opts = { ...this.opts, sandbox: on };
  }

  /** Screen point (CSS px) → tile coordinates. */
  toTile(px: number, py: number): { x: number; y: number } {
    const k = this.world.scale.x * T;
    return { x: (px - this.world.position.x) / k, y: (py - this.world.position.y) / k };
  }

  /** Size of one tile on screen (CSS px). */
  get tilePx(): number {
    return this.scale * T * this.view.zoom;
  }

  relayout(): void {
    this.layout();
  }

  /** The main screen draws its own scene (render/title.ts): the level is hidden and isn't drawn meanwhile. */
  setVisible(on: boolean): void {
    this.margins.visible = this.world.visible = this.screenFx.visible = this.hints.visible = on;
  }

  /** `quiet`: no spawn sparkle (the level designer redraws on every brush stroke). */
  setLevel(data: LevelData, quiet = false): void {
    this.quiet = quiet;
    this.level = new Level(data);
    const theme = themeFor(data.theme);
    if (theme !== this.theme) {
      this.theme = theme;
      music.setChapter(theme.chapter);
      drawBackground(this.bg, theme);
      this.air.clear();
      this.layout();
    }
    this.mech = new Mechanisms(data.mechs, data.pattern, data.tide);
    this.mech.boxSpeed = this.settings.boxSpeed;
    this.level.dynamic = this.mech.solids;
    this.revealed.clear();
    this.revealedGates.clear();
    this.revealBox = null;
    this.pools = new Pools(this.level, this.poolsG, this.sees);
    for (const c of this.levelLights.removeChildren()) c.destroy();
    this.liquidGlows = [];
    this.drawWorld();
    this.gems = data.gems.map((g, i) => {
      const glow = this.glow(g.elem === 'fire' ? 0xffb02e : 0x7adfff, 1.6);
      glow.position.set(g.x * T, g.y * T);
      return { ...g, alive: true, respawn: 0, glow, phase: i * 1.3 };
    });
    this.doors = [];
    for (const elem of ['fire', 'water'] as Elem[]) {
      const d = data.doors[elem];
      if (!d) continue;
      const glow = this.glow(elem === 'fire' ? 0xff8a2a : 0x3fb8ff, 3);
      glow.position.set(d.x * T, (d.y - 1.1) * T);
      this.doors.push({ elem, x: d.x, y: d.y, glow, near: 0, open: 0 });
    }
    this.fx.clear();
    this.dust.clear();
    this.restart();
    this.quiet = false;
  }
  private quiet = false;

  /** See the level through one player's eyes (null = everything). */
  setViewer(v: Elem | null): void {
    if (v === this.viewer) return;
    this.viewer = v;
    this.drawWorld();
  }

  /** Can this phone's player see the tile at (x, y)? */
  private sees = (x: number, y: number): boolean => {
    const who = this.level.seenBy(x, y);
    return !who || !this.viewer || who === this.viewer || this.revealed.has(y * COLS + x);
  };

  private seesThing(seen: Elem | undefined): boolean {
    return !seen || !this.viewer || seen === this.viewer;
  }

  private seesMech(def: MechDef, gate = -1): boolean {
    return this.seesThing(def.seen) || (gate >= 0 && this.revealedGates.has(gate));
  }

  /** Stone and the liquid glows: everything that changes when the viewer (or what's revealed) changes. */
  private drawWorld(): void {
    drawTiles(this.tiles, this.level, this.sees, this.theme);
    for (const lg of this.liquidGlows) lg.s.destroy();
    this.liquidGlows = [];
    for (const pool of this.level.pools(this.sees)) {
      for (let x = pool.x0; x < pool.x1; x++) {
        const s = this.glow(pool.kind === 'lava' ? 0xff6a1a : pool.kind === 'water' ? 0x1fa3ff : 0xa23be8, 2.6);
        s.position.set((x + 0.5) * T, (pool.y + 0.1) * T);
        this.liquidGlows.push({ s, kind: pool.kind, seed: Math.random() * 10 });
      }
    }
  }

  /**
   * E3: this phone's player died in something they couldn't see. Only that one thing (the whole pool,
   * or the gate) flashes into view, and stays until the restart.
   */
  private revealKiller(h: Hero, cause: DeathCause, gate: number): void {
    if (!this.viewer || h.elem !== this.viewer || cause === 'steam') return; // the partner is never hidden (E2)
    if (cause === 'crush') {
      const d = this.mech.gates[gate]?.def;
      if (!d || this.seesMech(d, gate)) return;
      this.revealedGates.add(gate);
      this.revealBox = { x0: d.x, y0: d.y, x1: d.x + d.w, y1: d.y + d.h };
    } else {
      const b = h.body;
      const ty = Math.floor(b.y - LIQUID_DEPTH + 0.02);
      let x0 = -1, x1 = -1;
      for (let tx = Math.floor(b.left); tx <= Math.floor(b.right - 1e-9); tx++) {
        if (this.level.tile(tx, ty) === cause && !this.sees(tx, ty)) { if (x0 < 0) x0 = tx; x1 = tx; }
      }
      if (x0 < 0) return;
      // the whole hidden pool, not just the cells under the feet
      while (this.level.tile(x0 - 1, ty) === cause && !this.sees(x0 - 1, ty)) x0--;
      while (this.level.tile(x1 + 1, ty) === cause && !this.sees(x1 + 1, ty)) x1++;
      for (let tx = x0; tx <= x1; tx++) this.revealed.add(ty * COLS + tx);
      this.revealBox = { x0, y0: ty, x1: x1 + 1, y1: ty + 1 };
      this.drawWorld();
    }
    this.revealT = 1;
  }

  /** The reveal flash: a bright outline pulses around what killed you, then settles (E3). */
  private drawReveal(dt: number): void {
    const g = this.revealG.clear();
    const r = this.revealBox;
    if (!r) return;
    this.revealT = Math.max(0, this.revealT - dt * 0.8);
    const a = 0.35 + 0.65 * this.revealT * (0.6 + 0.4 * Math.sin(this.simTime * 18));
    const pad = 3 + this.revealT * 6;
    g.roundRect(r.x0 * T - pad, r.y0 * T - pad, (r.x1 - r.x0) * T + pad * 2, (r.y1 - r.y0) * T + pad * 2, 6).stroke({ width: 3, color: 0xffffff, alpha: a });
  }

  private glow(tint: number, sizeTiles: number): Sprite {
    const s = new Sprite({ texture: this.glowTex, anchor: 0.5, blendMode: 'add' });
    s.tint = tint;
    s.scale.set((sizeTiles * T) / 64);
    this.levelLights.addChild(s);
    return s;
  }

  private makeHero(elem: Elem): Hero {
    const hairG = new Graphics();
    const view = new CharacterView(elem);
    this.heroesLayer.addChild(hairG, view);
    const light = new Sprite({ texture: this.glowTex, anchor: 0.5, blendMode: 'add' });
    light.tint = elem === 'fire' ? 0xff8a2a : 0x3fb8ff;
    this.lights.addChild(light);
    const status = new Text({ text: '', style: { fontSize: 22, fill: 0xffffff } });
    status.anchor.set(0.5, 1);
    this.heroesLayer.addChild(status);
    const h: Hero = {
      elem, body: new Body(), view, light, status, hair: new HairChain(elem === 'water' ? COOL_HAIR : HOT_BAND), hair2: elem === 'water' ? null : new HairChain(HOT_BAND_LOW), hairG, hairReset: true, local: true, alive: true, dying: null, deadT: 0,
      sx: 1, sy: 1, vsx: 0, vsy: 0, whiten: 0, excite: 0, danger: 0, runPhase: 0, idle: 0, time: Math.random() * 10,
      ownPrev: 0, auraT: 0, lastGemT: -10, combo: 0, arcFull: [], arcTap: [], victory: -1, show: -1, push: 0, buf: [], queue: [],
    };
    h.body.events = {
      jump: () => this.onJump(h),
      land: (v) => this.onLand(h, v),
      turn: () => this.onTurn(h),
      nudge: (kind, x, y) => this.onNudge(kind, x, y),
    };
    return h;
  }

  /** A character's outfit skin (12.7): looks only. */
  setOutfit(elem: Elem, outfit: Outfit): void {
    this.heroes[elem].view.outfit = outfit;
  }

  /** A character's hairstyle skin (12.7). */
  setHair(elem: Elem, hair: HairStyle): void {
    const h = this.heroes[elem];
    if (h.view.hair === hair) return;
    h.view.hair = hair;
    if (elem === 'water') { // her trailing hair follows the style: long hair, a ponytail, two tails, or none (curly)
      [h.hair, h.hair2] = coolHairChains(hair);
      h.hairReset = true;
    }
  }

  /** Which characters this phone simulates (the rest are driven by the network). */
  setLocal(local: Record<Elem, boolean>): void {
    for (const e of ELEMS) {
      this.heroes[e].local = local[e];
      this.heroes[e].buf = [];
      this.heroes[e].queue = [];
    }
  }

  applySettings(): void {
    const s = this.settings;
    const d = derive(s);
    this.phys = d.phys;
    this.stats = d.stats;
    if (this.mech) this.mech.boxSpeed = s.boxSpeed;
    this.controls.opts = { deadZone: s.deadZone, anchorFollows: s.anchorFollows, anchorLeash: s.anchorLeash };
    sfx.configure(s.sound, s.volume);
    this.tiles.tint = s.lighting ? 0x8d9a9c : 0xffffff;
    this.bg.tint = this.scenery.tint = s.lighting ? 0xb0bcbd : 0xffffff;
    if (!s.scenery) { this.scenery.clear(); this.air.clear(); }
    if (!s.trails) this.trails.clear();
  }

  /** Back to the start of the level: everyone alive at their start, gems back, timer at 0. */
  restart(): void {
    for (const e of ELEMS) {
      const h = this.heroes[e];
      const sp = this.level.data.spawn[e];
      h.body.place(sp.x, sp.y);
      h.hairReset = true;
      h.alive = true;
      h.dying = null;
      h.sx = h.sy = 1;
      h.vsx = h.vsy = 0;
      h.ownPrev = 0;
      h.danger = 0;
      h.victory = -1;
      h.show = -1;
      h.combo = 0;
      h.buf = [];
      h.queue = [];
      if (this.settings.blink) h.whiten = 0.6;
      if (this.settings.jumpFx && !this.quiet) this.burst(sp.x * T, (sp.y - 0.7) * T, e === 'fire' ? FIRE_FX : WATER_FX);
    }
    for (const g of this.gems) g.alive = true;
    for (const d of this.doors) d.open = 0;
    if (this.revealBox) {
      // the killer hides again (E3)
      this.revealed.clear();
      this.revealedGates.clear();
      this.revealBox = null;
      this.drawWorld();
    }
    this.mech.reset();
    this.level.dynamic = this.mech.solids;
    this.boxFx = [];
    for (const e of ELEMS) this.heroes[e].push = 0;
    this.trails.clear();
    this.levelTime = 0;
    this.completed = false;
    this.heartTarget = 0;
    this.slowMo = 0;
    this.controls.reset();
  }

  hintZones(): void {
    this.showHints = true;
    this.firstActivity = 0;
  }

  showMarker(): void {
    this.markerT = 1.6;
    const h = this.controlled ? this.heroes[this.controlled] : null;
    if (h && this.settings.squash && h.alive) { h.sy = 1 + 0.2 * this.settings.squashAmount; h.sx = 1 - 0.12 * this.settings.squashAmount; }
  }

  // ================================================================ network side

  /** Latest state of the partner's character. */
  pushSnapshot(elem: Elem, s: Snapshot): void {
    const h = this.heroes[elem];
    if (h.local) return;
    h.buf.push({ t: performance.now(), s });
    if (h.buf.length > 60) h.buf.splice(0, h.buf.length - 60);
  }

  /** A jump / land / turn on the partner's phone: play its effects when their character gets there. */
  remoteEvent(elem: Elem, ev: HeroEvent): void {
    const h = this.heroes[elem];
    this.later(h, () => {
      if (!h.alive) return;
      if (ev.k === 'jump') this.onJump(h);
      else if (ev.k === 'land') this.onLand(h, ev.v);
      else if (ev.k === 'show') this.startShow(h);
      else this.onTurn(h);
    });
  }

  /** Don't touch (16.7, T2): both phones saw the touch, so this phone's character bursts into steam. */
  touchDeath(): void {
    for (const e of ELEMS) if (this.heroes[e].local) this.die(this.heroes[e], 'steam');
  }

  remoteDeath(elem: Elem, cause: DeathCause): void {
    const h = this.heroes[elem];
    this.later(h, () => this.die(h, cause));
  }

  remoteGem(index: number): void {
    const gem = this.gems[index];
    if (!gem?.alive) return;
    const h = this.heroes[gem.elem];
    this.later(h, () => { if (gem.alive) this.pickGem(h, gem, index); });
  }

  setPartnerStatus(elem: Elem, status: '' | 'menu' | 'away'): void {
    this.heroes[elem].status.text = status === 'menu' ? '⏸️' : status === 'away' ? '💤' : '';
  }

  private later(h: Hero, run: () => void): void {
    if (h.local) run();
    else h.queue.push({ t: performance.now(), run });
  }

  snapshot(elem: Elem): Snapshot {
    const b = this.heroes[elem].body;
    const r = (v: number) => Math.round(v * 1000) / 1000;
    const snap: Snapshot = { x: r(b.x), y: r(b.y), vx: r(b.vx), vy: r(b.vy), g: b.grounded ? 1 : 0, f: b.facing };
    const p = this.mech.platformUnder(feetOf(b));
    const bx = p < 0 ? this.mech.boxUnder(feetOf(b)) : -1;
    if (p >= 0) {
      // Riding a platform: send the position on it, so the partner sees us glued to it (13.2).
      const rect = this.mech.platforms[p].rect;
      snap.p = p;
      snap.rx = r(b.x - rect.x0);
      snap.ry = r(b.y - rect.y0);
    } else if (bx >= 0) {
      // Standing on a push box: glued to it as the partner's phone shows it (it may ride a lift, 16.7)
      const box = this.mech.boxes[bx];
      snap.b = bx;
      snap.rx = r(b.x - box.x);
      snap.ry = r(b.y - box.y);
    }
    return snap;
  }

  /** Push boxes a hero on this phone pushes now: where they are, for the partner's phone (16.7, B6). */
  boxMsgs(elem: Elem): BoxMsg[] {
    return this.mech.boxMsgs(elem, performance.now());
  }

  /** The partner's phone moves a box (B6). `oneWay`: about how long a message takes, ms. */
  remoteBox(m: BoxMsg, elem: Elem, host: boolean, oneWay: number): void {
    const events: MechEvent[] = [];
    this.mech.remoteBox(m, elem, performance.now(), host, oneWay, events);
    this.mechEvents(events);
  }

  /** The host settled who keeps box `i` (B6). */
  verdictBox(i: number, owner: Elem): void {
    const events: MechEvent[] = [];
    this.mech.verdictBox(i, owner, ELEMS.filter((e) => this.heroes[e].local), performance.now(), events);
    this.mechEvents(events);
  }

  /** Partner's phone flipped a lever. */
  remoteLever(i: number, on: boolean): void {
    if (this.mech.setLever(i, on)) sfx.lever(this.panX(this.mech.levers[i].def.x));
  }

  /** Host: the guest stepped onto symbol stone `i`. Applied right away: the host's word on the password is final (13.1). */
  remoteStone(i: number): void {
    const events: MechEvent[] = [];
    this.mech.pressStone(i, events);
    this.mechEvents(events);
  }

  /** The partner's character stood on crumbling block `i`: it starts to shake here too (16.7, K5). */
  remoteCrumble(i: number): void {
    const events: MechEvent[] = [];
    this.mech.shakeCrumble(i, events);
    this.mechEvents(events);
  }

  mechState(): MechSync {
    return this.mech.state();
  }

  correctMech(s: MechSync): void {
    const events: MechEvent[] = [];
    this.mech.correct(s, performance.now(), events, ELEMS.filter((e) => this.isAlive(e)).map((e) => this.heroes[e].body), ELEMS.filter((e) => this.heroes[e].local), this.level);
    this.mechEvents(events);
  }

  /** 0..1 how much a character is moving (drives their music layer). */
  movement(elem: Elem): number {
    const h = this.heroes[elem];
    if (!this.isAlive(elem)) return 0;
    return h.body.grounded ? Math.min(1, Math.abs(h.body.vx) / this.phys.run) : 1;
  }

  isAlive(elem: Elem): boolean {
    return this.heroes[elem].alive && !this.heroes[elem].dying;
  }

  /** Standing in your own door (10.2). */
  atDoor(elem: Elem): boolean {
    const d = this.doors.find((o) => o.elem === elem);
    const h = this.heroes[elem];
    if (!d || !this.isAlive(elem)) return false;
    return h.body.grounded && Math.abs(h.body.x - d.x) < 0.45 && Math.abs(h.body.y - d.y) < 0.15;
  }

  gemCount(): { got: number; total: number } {
    return { got: this.gems.filter((g) => !g.alive).length, total: this.gems.length };
  }

  /**
   * Both are in their doors: slow-motion moment, doors burst with light, victory poses (8.2, 14.4).
   * `finale`: the last level of the game (16.12): the heart behind it lights up and fire and water sparks swirl together.
   */
  celebrate(finale = false): void {
    if (this.completed) return;
    this.completed = true;
    if (finale) {
      this.heartTarget = 1;
      const ds = this.doors;
      const mx = ds.length ? (ds.reduce((a, d) => a + d.x, 0) / ds.length) * T : (COLS / 2) * T;
      const my = ds.length ? (ds.reduce((a, d) => a + d.y, 0) / ds.length - 1.2) * T : (ROWS / 2) * T;
      for (let k = 0; k < 2; k++) {
        this.fx.emit({ x: mx, y: my, count: 70, colors: k ? WATER_FX : FIRE_FX, speed: [120, 380], life: [1, 2], size: [3, 8], angle: k ? -Math.PI / 4 : (-3 * Math.PI) / 4, spread: 0.9, gravity: -40, drag: 0.35 });
      }
      this.fx.emit({ x: mx, y: my, count: 40, colors: STEAM, speed: [20, 120], life: [1.2, 2.2], size: [12, 28], angle: -Math.PI / 2, spread: 1.2, gravity: -60, drag: 0.3, alpha: 0.35 });
    }
    this.slowMo = 0.9;
    if (this.settings.flash) this.flashA = 0.35;
    if (this.settings.zoomPulse) this.zoomK = 0.03;
    for (const d of this.doors) {
      this.fx.emit({ x: d.x * T, y: (d.y - 1) * T, count: 50, colors: d.elem === 'fire' ? FIRE_FX : WATER_FX, speed: [80, 320], life: [0.5, 1.2], size: [4, 11], spread: Math.PI, gravity: 60, drag: 0.2 });
    }
    for (const e of ELEMS) {
      const h = this.heroes[e];
      h.victory = 0;
      sfx.victory(e, this.pan(h), h.local ? 1 : PARTNER_GAIN);
    }
    this.haptic(30);
  }

  // ================================================================ effects

  private haptic(ms: number): void {
    if (this.settings.haptics) device.haptic(ms);
  }

  private pan(h: Hero): number {
    return (h.body.x / COLS) * 1.4 - 0.7;
  }

  private gain(h: Hero): number {
    return h.local && (this.controlled === h.elem || this.opts.sandbox) ? 1 : PARTNER_GAIN;
  }

  private mine(h: Hero): boolean {
    return h.elem === this.controlled;
  }

  private shake(power: number, dur: number): void {
    if (!this.settings.shake) return;
    if (power >= this.shakePow * (this.shakeT / this.shakeDur)) { this.shakePow = power; this.shakeDur = this.shakeT = dur; }
  }

  private feet(h: Hero) {
    return { x: h.body.x * T, y: h.body.y * T };
  }

  private burst(x: number, y: number, colors: number[]): void {
    this.fx.emit({ x, y, count: 20, colors, speed: [60, 140], life: [0.25, 0.45], size: [4, 8], spread: Math.PI, drag: 0.05 });
  }

  /**
   * Showing off (14.4): two taps right on your own character within SHOW_TAP_MS play their special move.
   * The taps still walk or jump as usual (the Controls see them too); nothing here touches physics.
   */
  private onShowTap = (e: PointerEvent): void => {
    const h = this.controlled ? this.heroes[this.controlled] : null;
    if (!h || !h.local || !h.alive || h.dying || this.completed || !this.inputEnabled || this.paused || !this.world.visible) return;
    const p = this.toTile(e.clientX, e.clientY);
    const b = h.body;
    const hit = Math.abs(p.x - b.x) < 0.95 && p.y < b.y + 0.35 && p.y > b.y - HITBOX_H - 0.6;
    const now = performance.now();
    if (!hit) { this.showTapT = -1e9; return; }
    if (now - this.showTapT > SHOW_TAP_MS) { this.showTapT = now; return; }
    this.showTapT = -1e9;
    if (h.show >= 0) return; // still playing: no restart (no other waiting time)
    this.startShow(h);
    this.haptic(15);
    this.opts.hooks?.localEvent?.(h.elem, { k: 'show' });
  };

  /** His ignite / her hair flip with the sunglasses (14.4), as on the main screen (render/title.ts tap()). */
  private startShow(h: Hero): void {
    if (!h.alive || h.dying || this.completed || h.show >= 0) return;
    h.show = 0;
    h.idle = 0;
    const s = this.settings;
    const v = h.view;
    if (h.elem === 'fire') {
      if (s.squash) { h.sy = 1 + 0.15 * s.squashAmount; h.sx = 1 - 0.12 * s.squashAmount; h.vsx = h.vsy = 0; }
      const top = v.headPoint(0, -12);
      if (s.jumpFx) this.fx.emit({ x: top.x, y: top.y, count: 26, colors: FIRE_FX, speed: [80, 260], life: [0.3, 0.8], size: [3, 8], angle: -Math.PI / 2, spread: 0.9, gravity: 120, drag: 0.1 });
      sfx.jump('fire', this.pan(h), this.gain(h));
    } else {
      if (s.hairTrail) h.hair.fling(-v.facing * 160, -420); // the flip: her hair swings up and back
      if (s.jumpFx) this.fx.emit({ x: v.x, y: v.y - 1.2 * T, count: 12, colors: WATER_FX, speed: [40, 140], life: [0.3, 0.6], size: [2, 5], spread: Math.PI, gravity: 300, drag: 0.1 });
      sfx.jump('water', this.pan(h), this.gain(h));
      const g = this.gain(h);
      setTimeout(() => { if (h.show >= 0) sfx.chime([1046.5, 1318.5], 0.07, 0.07 * g); }, 330); // the sunglasses drop 😎
    }
  }

  private onJump(h: Hero): void {
    const s = this.settings;
    if (s.squash) { h.sy = 1 + 0.32 * s.squashAmount; h.sx = 1 - 0.22 * s.squashAmount; h.vsx = h.vsy = 0; }
    const { x, y } = this.feet(h);
    if (s.jumpFx) {
      if (h.elem === 'fire') this.fx.emit({ x, y, count: 16, colors: FIRE_FX, speed: [60, 260], life: [0.2, 0.5], size: [4, 10], angle: Math.PI / 2, spread: 1.3, gravity: -200, drag: 0.08 });
      else this.fx.emit({ x, y, count: 14, colors: WATER_FX, speed: [70, 190], life: [0.3, 0.55], size: [3, 7], angle: -Math.PI / 2, spread: 1.35, gravity: 700, drag: 0.4 });
      this.dust.emit({ x, y, count: 5, colors: DUST, speed: [20, 70], life: [0.25, 0.45], size: [6, 12], angle: -Math.PI / 2, spread: 1.4, gravity: -30, drag: 0.1, alpha: 0.5 });
    }
    sfx.jump(h.elem, this.pan(h), this.gain(h));
    if (this.mine(h)) this.haptic(8);
    if (h.local) this.opts.hooks?.localEvent?.(h.elem, { k: 'jump' });
  }

  private onLand(h: Hero, impact: number): void {
    if (impact < 2) return;
    const s = this.settings;
    const n = clamp((impact - 4) / 18, 0, 1);
    if (s.squash) { h.sx = 1 + (0.15 + 0.35 * n) * s.squashAmount; h.sy = 1 - (0.12 + 0.3 * n) * s.squashAmount; h.vsx = h.vsy = 0; }
    const { x, y } = this.feet(h);
    const onOwnLiquid = this.level.liquidUnder(h.body.left, h.body.right, h.body.y)[OWN_LIQUID[h.elem]] > 0.05;
    if (s.jumpFx && !onOwnLiquid) {
      for (const dir of [0, Math.PI]) {
        this.dust.emit({ x, y: y - 2, count: 3 + Math.round(6 * n), colors: DUST, speed: [30, 90 + 160 * n], life: [0.3, 0.6], size: [6, 13], angle: dir, spread: 0.35, gravity: -20, drag: 0.05, alpha: 0.55 });
        if (h.elem === 'fire') this.fx.emit({ x, y: y - 2, count: 4 + Math.round(10 * n), colors: FIRE_FX, speed: [80, 200 + 200 * n], life: [0.15, 0.4], size: [3, 7], angle: dir + (dir ? 0.35 : -0.35), spread: 0.4, gravity: 600 });
        else this.fx.emit({ x, y: y - 2, count: 3 + Math.round(6 * n), colors: WATER_FX, speed: [50, 120 + 120 * n], life: [0.25, 0.5], size: [3, 6], angle: dir + (dir ? 0.6 : -0.6), spread: 0.3, gravity: 700 });
      }
    }
    if (h.elem === 'fire' && s.stepFire && !onOwnLiquid) for (let i = 0; i < 2 + Math.round(n * 3); i++) this.addFlame(x + (Math.random() - 0.5) * 22, y);
    sfx.land(h.elem, n, this.pan(h), this.gain(h));
    if (this.mine(h)) {
      this.haptic(Math.round(6 + 16 * n));
      if (n > 0.45 && s.bump) this.bumpY += n * T * this.scale * 0.12 * s.shakeAmount;
      if (n > 0.8) this.shake(0.18, 0.12);
    }
    if (h.local) this.opts.hooks?.localEvent?.(h.elem, { k: 'land', v: Math.round(impact * 10) / 10 });
  }

  private onTurn(h: Hero): void {
    const s = this.settings;
    if (s.squash) { h.sx = 1 - 0.15 * s.squashAmount; h.vsx = 0; }
    if (s.jumpFx) {
      const { x, y } = this.feet(h);
      this.dust.emit({ x: x - h.body.facing * 6, y: y - 2, count: 4, colors: DUST, speed: [30, 80], life: [0.2, 0.4], size: [5, 10], angle: h.body.facing > 0 ? Math.PI : 0, spread: 0.5, gravity: -40, alpha: 0.5 });
    }
    sfx.turn(h.elem, this.pan(h), this.gain(h));
    if (h.local) this.opts.hooks?.localEvent?.(h.elem, { k: 'turn' });
  }

  private onNudge(kind: 'ledge' | 'head' | 'step', x: number, y: number): void {
    if (!this.settings.nudgeFx) return;
    if (kind === 'step') {
      this.dust.emit({ x: x * T, y: y * T, count: 2, colors: DUST, speed: [10, 40], life: [0.2, 0.3], size: [4, 8], angle: -Math.PI / 2, spread: 1, alpha: 0.4 });
      return;
    }
    this.fx.emit({ x: x * T, y: y * T, count: 8, colors: [0xffffff, 0xf1e6c8], speed: [30, 110], life: [0.15, 0.3], size: [3, 6], angle: kind === 'head' ? Math.PI / 2 : -Math.PI / 2, spread: 1.2, alpha: 0.7 });
    sfx.nudge(0);
  }

  private footstep(h: Hero): void {
    const s = this.settings;
    const { x, y } = this.feet(h);
    const inOwn = this.level.liquidUnder(h.body.left, h.body.right, h.body.y)[OWN_LIQUID[h.elem]] > 0.05;
    sfx.step(h.elem, this.pan(h), this.gain(h));
    if (inOwn) {
      if (s.splash) {
        this.pools.splash(h.body.x, 0.35);
        this.fx.emit({ x, y: y - 3, count: 3, colors: h.elem === 'fire' ? FIRE_FX : WATER_FX, speed: [40, 110], life: [0.2, 0.4], size: [3, 6], angle: -Math.PI / 2, spread: 0.8, gravity: 600 });
      }
      return;
    }
    if (!s.trails) return;
    if (h.elem === 'fire') {
      if (s.stepFire) this.addFlame(x + (Math.random() - 0.5) * 6, y);
      this.trails.emit({ x: x + (Math.random() - 0.5) * 6, y: y - 1, count: 1, colors: [0xff6a1a, 0xb8320c], speed: [0, 0], life: [1.2, 1.8], size: [10, 14], alpha: 0.7 }); // scorch mark
      this.fx.emit({ x, y: y - 2, count: 1, colors: FIRE_FX, speed: [20, 60], life: [0.3, 0.6], size: [3, 5], angle: -Math.PI / 2, spread: 0.6, gravity: -80 });
    } else {
      this.trails.emit({ x: x + (Math.random() - 0.5) * 6, y: y - 1, count: 1, colors: [0x7adfff, 0xe4faff], speed: [0, 0], life: [0.8, 1.2], size: [7, 10], alpha: 0.55 }); // wet, shiny
    }
  }

  private enterOwnLiquid(h: Hero): void {
    if (!this.settings.splash) return;
    this.pools.splash(h.body.x, 1);
    const { x, y } = this.feet(h);
    this.fx.emit({ x, y: y - 3, count: 12, colors: h.elem === 'fire' ? FIRE_FX : WATER_FX, speed: [60, 200], life: [0.25, 0.5], size: [3, 7], angle: -Math.PI / 2, spread: 0.9, gravity: 700 });
    sfx.splash(OWN_LIQUID[h.elem], this.pan(h), this.gain(h));
  }

  private die(h: Hero, cause: DeathCause, gate = -1): void {
    if (!h.alive || h.dying || this.completed) return;
    const s = this.settings;
    h.dying = cause;
    h.show = -1;
    this.revealKiller(h, cause, gate);
    h.body.vx = h.body.vy = 0;
    if (cause === 'crush') { h.sy = 0.35; h.sx = 1.6; h.vsx = h.vsy = 0; } // flattened by the gate
    if (s.blink) h.whiten = 1;
    if (s.hitStop) this.hitStop = s.hitStopMs / 1000;
    if (s.flash) this.flashA = 0.32;
    if (s.zoomPulse) this.zoomK = 0.035;
    this.shake(0.55, 0.3);
    this.haptic(45);
    sfx.death(h.elem, cause, this.pan(h), this.gain(h));
    if (h.local) this.opts.hooks?.localDeath?.(h.elem, cause);
  }

  private explode(h: Hero, cause: DeathCause): void {
    const s = this.settings;
    const x = h.body.x * T, y = (h.body.y - 0.6) * T;
    if (s.splash && cause !== 'crush') this.pools.splash(h.body.x, 1.6);
    if (s.deathFx) {
      const fx = this.fx;
      if (cause === 'steam') {
        // fire met water (16.7, T1): a big cloud of steam, plus a puff of the character's own color
        fx.emit({ x, y, count: 50, colors: STEAM, speed: [30, 170], life: [0.8, 1.6], size: [12, 30], angle: -Math.PI / 2, spread: 1.3, gravity: -140, drag: 0.25, alpha: 0.5 });
        fx.emit({ x, y, count: 24, colors: h.elem === 'fire' ? FIRE_FX : WATER_FX, speed: [80, 260], life: [0.3, 0.7], size: [3, 8], spread: Math.PI, gravity: 400 });
      } else if (cause === 'crush') {
        // squashed by a gate: stone dust bursts out sideways, plus a puff of the character's own color
        const fy = h.body.y * T - 4;
        fx.emit({ x, y: fy, count: 40, colors: STONE_DUST, speed: [60, 260], life: [0.4, 0.9], size: [4, 10], angle: 0, spread: 0.5, gravity: 200, drag: 0.2, alpha: 0.7 });
        fx.emit({ x, y: fy, count: 40, colors: STONE_DUST, speed: [60, 260], life: [0.4, 0.9], size: [4, 10], angle: Math.PI, spread: 0.5, gravity: 200, drag: 0.2, alpha: 0.7 });
        fx.emit({ x, y: fy, count: 24, colors: h.elem === 'fire' ? FIRE_FX : WATER_FX, speed: [80, 240], life: [0.3, 0.7], size: [3, 8], angle: -Math.PI / 2, spread: 1.4, gravity: 500 });
      } else if (cause === 'poison') {
        fx.emit({ x, y, count: 60, colors: VIOLET_FX, speed: [40, 320], life: [0.4, 1.0], size: [4, 11], spread: Math.PI, gravity: 120, drag: 0.15 });
      } else if (h.elem === 'fire') {
        // Hot Boy hisses into steam in the water
        fx.emit({ x, y, count: 45, colors: STEAM, speed: [20, 130], life: [0.7, 1.4], size: [10, 26], angle: -Math.PI / 2, spread: 0.9, gravity: -160, drag: 0.25, alpha: 0.45 });
        fx.emit({ x, y, count: 14, colors: FIRE_FX, speed: [60, 200], life: [0.2, 0.5], size: [3, 7], spread: Math.PI, gravity: 300 });
        fx.emit({ x, y: y + 16, count: 16, colors: WATER_FX, speed: [80, 220], life: [0.3, 0.6], size: [3, 7], angle: -Math.PI / 2, spread: 0.9, gravity: 800 });
      } else {
        // Cool Girl boils into vapor on the lava
        fx.emit({ x, y, count: 40, colors: [...STEAM, 0x7adfff], speed: [20, 110], life: [0.8, 1.5], size: [10, 24], angle: -Math.PI / 2, spread: 0.7, gravity: -200, drag: 0.3, alpha: 0.45 });
        fx.emit({ x, y, count: 24, colors: WATER_FX, speed: [40, 160], life: [0.3, 0.8], size: [4, 9], angle: -Math.PI / 2, spread: 1.2, gravity: -60 });
        fx.emit({ x, y: y + 16, count: 16, colors: FIRE_FX, speed: [80, 220], life: [0.3, 0.6], size: [3, 7], angle: -Math.PI / 2, spread: 0.8, gravity: 800 });
      }
    }
    h.alive = false;
    h.dying = null;
    h.deadT = 0;
  }

  /** Feel Lab only: bring one character back by itself. */
  private respawnOne(h: Hero): void {
    const sp = this.level.data.spawn[h.elem];
    h.body.place(sp.x, sp.y);
    this.mech.resetTide(); // Feel Lab: the tide sinks back, so you can try again
    h.hairReset = true;
    h.alive = true;
    h.ownPrev = 0;
    h.danger = 0;
    if (this.settings.blink) h.whiten = 0.7;
    if (this.settings.squash) { h.sy = 1 + 0.25 * this.settings.squashAmount; h.sx = 1 - 0.15 * this.settings.squashAmount; }
    if (this.settings.jumpFx) this.burst(sp.x * T, (sp.y - 0.7) * T, h.elem === 'fire' ? FIRE_FX : WATER_FX);
    sfx.respawn(h.elem, this.pan(h));
  }

  private pickGem(h: Hero, gem: GemState, index: number): void {
    const s = this.settings;
    gem.alive = false;
    gem.respawn = 4;
    const quick = this.simTime - h.lastGemT < 1.4;
    h.combo = s.gemCombo && quick ? h.combo + 1 : 0;
    h.lastGemT = this.simTime;
    const colors = gem.elem === 'fire' ? FIRE_FX : WATER_FX;
    if (s.gemFx) {
      this.fx.emit({ x: gem.x * T, y: gem.y * T, count: 1, colors: [0xffffff], speed: [0, 0], life: [0.12, 0.15], size: [60, 70], alpha: 0.6 });
      this.fx.emit({ x: gem.x * T, y: gem.y * T, count: 18, colors: [...colors, 0xffffff], speed: [140, 220], life: [0.2, 0.35], size: [4, 8], spread: Math.PI, drag: 0.02 });
      this.fx.emit({ x: gem.x * T, y: gem.y * T, count: 10, colors: [0xffffff, colors[0]], speed: [10, 50], life: [0.5, 1.0], size: [3, 6], spread: Math.PI, gravity: -30 });
    }
    if (s.blink) h.whiten = Math.max(h.whiten, 0.45);
    sfx.gem(gem.elem, h.combo, this.pan(h), this.gain(h));
    if (this.mine(h)) this.haptic(6);
    if (h.local) this.opts.hooks?.localGem?.(h.elem, index);
  }

  // ================================================================ simulation (fixed 120 Hz)

  private stepSim(): void {
    this.simTime += STEP;
    if (!this.completed) this.levelTime += STEP;
    const jumpPressed = this.controls.consumeJump();
    const now = performance.now();
    this.stepMechanisms();
    for (const e of ELEMS) {
      const h = this.heroes[e];
      h.time += STEP;
      if (h.victory >= 0) h.victory += STEP;
      if (h.show >= 0 && (h.show += STEP) >= SHOW_S) h.show = -1;
      // partner's delayed events
      while (h.queue.length && h.queue[0].t <= now - INTERP_DELAY) h.queue.shift()!.run();
      if (h.dying) this.explode(h, h.dying);
      if (!h.alive) {
        h.deadT += STEP;
        if (this.opts.sandbox && h.deadT > 0.9) this.respawnOne(h);
        continue;
      }
      const b = h.body;
      if (h.local) {
        const mine = e === this.controlled && this.inputEnabled && !this.completed;
        const input = mine ? { dir: this.controls.dir, jumpPressed, jumpHeld: this.controls.jumpHeld } : NO_INPUT;
        b.step(input, this.level, this.phys);
        // push boxes (16.7, B1, B6): walking into a box's side pushes it, on the pusher's own phone at once
        if (this.mech.boxes.length) {
          const events: MechEvent[] = [];
          const other = this.heroes[e === 'fire' ? 'water' : 'fire'];
          this.mech.push(e, b, this.completed ? 0 : input.dir, this.level, this.isAlive(other.elem) ? [other.body] : [], STEP, now, events);
          this.mechEvents(events);
        }
      } else this.sampleRemote(h, now - INTERP_DELAY);

      // run cycle + footsteps
      const sp = Math.abs(b.vx);
      if (b.grounded && sp > 0.4) {
        const before = h.runPhase;
        h.runPhase += sp * STEP * 2.6;
        if (Math.floor(before / Math.PI) !== Math.floor(h.runPhase / Math.PI)) this.footstep(h);
        h.idle = 0;
      } else if (b.grounded) h.idle += STEP;
      else h.idle = 0;

      // liquids: your own is safe (splash), the others kill when you're clearly inside (7.4)
      if (b.grounded) {
        const under = this.level.liquidUnder(b.left, b.right, b.y);
        if (h.local && !this.completed) {
          let cause: Liquid | null = null;
          let most = 0;
          for (const k of DEADLY[e]) if (under[k] > most) { most = under[k]; cause = k; }
          if (cause && most >= HITBOX_W * 0.35) { this.die(h, cause); continue; }
        }
        const own = under[OWN_LIQUID[e]];
        if (own > 0.05 && h.ownPrev <= 0.05) this.enterOwnLiquid(h);
        h.ownPrev = own;
      } else h.ownPrev = 0;
      if (h.local && b.y > ROWS + 2) {
        if (this.opts.sandbox) this.respawnOne(h);
        else this.die(h, 'poison');
        continue;
      }

      // near danger (14.4)
      const dist = this.settings.nearDanger ? this.level.distanceToLiquid(b.x, b.y - 0.4, DEADLY[e], 2.5, this.sees) : Infinity; // a hidden danger gives no hint (E3)
      const tideGap = this.mech.tide && this.settings.nearDanger ? this.mech.tide.y - b.y : Infinity; // how far the tide is below the feet
      const target = Math.max(clamp(1 - (Math.min(dist, tideGap) - 0.3) / 1.7, 0, 1), this.settings.nearDanger ? this.steamNear : 0);
      h.danger += (target - h.danger) * Math.min(1, STEP * 8);

      // gems (each player only their own color)
      if (h.local) {
        this.gems.forEach((gem, i) => {
          if (!gem.alive || gem.elem !== e) return;
          const cx = clamp(gem.x, b.left, b.right), cy = clamp(gem.y, b.top, b.y);
          if (Math.hypot(gem.x - cx, gem.y - cy) < 0.4) this.pickGem(h, gem, i);
        });
      }

      // squash & stretch spring
      if (this.settings.squash) {
        h.vsx += ((1 - h.sx) * 520 - h.vsx * 20) * STEP;
        h.vsy += ((1 - h.sy) * 520 - h.vsy * 20) * STEP;
        h.sx += h.vsx * STEP;
        h.sy += h.vsy * STEP;
      } else h.sx = h.sy = 1;
      h.whiten = Math.max(0, h.whiten - STEP * 4);
      let excite = h.victory >= 0 ? 1 : b.grounded ? Math.min(1, sp / this.phys.run) * 0.8 : 1;
      if (h.elem === 'fire' && h.show >= 0) excite = Math.max(excite, igniteFlare(h.show)); // his light blazes with the ignite
      h.excite += (excite - h.excite) * Math.min(1, STEP * 6);
    }
    this.stepApart();
    // levers: flipped by characters on this phone walking into them
    const events: MechEvent[] = [];
    this.mech.updateLevers(ELEMS.filter((e) => this.heroes[e].local && this.isAlive(e)).map((e) => ({ key: e, feet: feetOf(this.heroes[e].body) })), now, events);
    // symbol stones: only steps of characters on this phone count; the partner's arrive over the network
    if (this.mech.stones.length && !this.completed) {
      this.mech.updateStones(ELEMS.filter((e) => this.heroes[e].local && this.isAlive(e)).map((e) => ({ key: e, feet: feetOf(this.heroes[e].body) })), now, events);
    }
    this.mechEvents(events);
    if (this.opts.sandbox) {
      for (const gem of this.gems) {
        if (gem.alive) continue;
        gem.respawn -= STEP;
        if (gem.respawn <= 0) {
          gem.alive = true;
          if (this.settings.gemFx) this.fx.emit({ x: gem.x * T, y: gem.y * T, count: 8, colors: [0xffffff], speed: [20, 60], life: [0.2, 0.4], size: [3, 6], spread: Math.PI });
        }
      }
    }
  }

  /**
   * Don't touch (16.7): within TOUCH_NEAR both hiss and steam (T3); a clear overlap bursts both (T1).
   * With both characters on this phone (Feel Lab) the overlap is final; online, the partner's phone must agree (T2).
   */
  private stepApart(): void {
    const f = this.heroes.fire, w = this.heroes.water;
    const live = this.level.data.apart && !this.completed && f.alive && w.alive && !f.dying && !w.dying;
    const d = live ? Math.hypot(f.body.x - w.body.x, (f.body.y - w.body.y) * 0.8) : Infinity;
    this.steamNear = clamp(1 - (d - 0.5) / (TOUCH_NEAR - 0.5), 0, 1);
    if (!live) return;
    this.steamT -= STEP;
    if (this.steamNear > 0.05 && this.steamT <= 0) {
      const n = this.steamNear;
      this.steamT = 0.2 - n * 0.13;
      const mx = (f.body.x + w.body.x) / 2 * T, my = ((f.body.y + w.body.y) / 2 - 0.75) * T;
      if (this.settings.nearDanger) {
        this.fx.emit({ x: mx + (Math.random() - 0.5) * 12, y: my, count: 1 + Math.round(n * 3), colors: STEAM, speed: [20, 70], life: [0.4, 0.9], size: [6, 14], angle: -Math.PI / 2, spread: 0.7, gravity: -90, alpha: 0.25 + 0.35 * n });
      }
      sfx.sizzle(n, this.panX(mx / T));
    }
    if (!touching(f.body, w.body)) return;
    if (f.local && w.local) { this.die(f, 'steam'); this.die(w, 'steam'); }
    else if (f.local || w.local) this.opts.hooks?.localTouch?.();
  }

  /** Buttons, platforms and gates move; riders are carried; nobody gets stuck inside a platform. */
  private stepMechanisms(): void {
    const m = this.mech;
    if (!m.buttons.length && !m.platforms.length && !m.gates.length && !m.stones.length && !m.crumbles.length && !m.timers.length && !m.tide && !m.boxes.length) return;
    const events: MechEvent[] = [];
    const alive = ELEMS.filter((e) => this.isAlive(e)).map((e) => this.heroes[e]);
    // the rising tide starts when the first character moves away from the start (V2); it stops for the celebration
    if (m.tide && !m.tide.running && !this.completed) {
      const sp = this.level.data.spawn;
      if (alive.some((h) => Math.abs(h.body.x - sp[h.elem].x) > 0.05 || h.body.y < sp[h.elem].y - 0.1)) m.startTide(events);
    }
    if (m.tide && this.completed) m.tide.running = false;
    const locals = alive.filter((h) => h.local);
    const localKeys = ELEMS.filter((e) => this.heroes[e].local);
    // boxes the partner pushes follow their phone, a little late (B6)
    if (m.boxes.length) m.sampleBoxes(performance.now(), localKeys, this.level, events);
    m.updateButtons(alive.map((h) => feetOf(h.body)), events);
    // crumbling stones: only this phone's characters start a shake; a block never grows back inside anyone
    if (m.crumbles.length) m.updateCrumbles(this.completed ? [] : locals.map((h) => feetOf(h.body)), alive.map((h) => h.body), STEP, performance.now(), events);
    const riding = locals.map((h) => m.platformUnder(feetOf(h.body)));
    const onBox = locals.map((h) => m.boxUnder(feetOf(h.body)));
    // A closing gate crushes whoever is under any part of it the moment it reaches their head: even a little under
    // its edge is deadly, never pushed aside (owner's rule, 2026-11-10). Only standing right beside it is safe.
    const crushed = new Map<Hero, number>();
    const crush = (r: Rect, gate: number) => {
      if (this.completed) return;
      for (const h of locals) if (r.x0 < h.body.right && r.x1 > h.body.left && r.y0 < h.body.y && r.y1 > h.body.top) crushed.set(h, gate);
    };
    m.update(STEP, crush, events);
    for (const [h, gate] of crushed) this.die(h, 'crush', gate);
    // push boxes (B1, B3): this phone moves the boxes nobody pushes and the ones its own heroes push; riders go along
    if (m.boxes.length) {
      m.updateBoxes(this.level, STEP, localKeys, alive.map((h) => h.body), events);
      m.carryOnBoxes(locals.filter((h) => !crushed.has(h)).map((h) => h.body), onBox.filter((_, i) => !crushed.has(locals[i])), this.level);
    }
    // the tide catches a character whose feet are clearly under its surface (V4)
    if (m.tide && !this.completed) {
      for (const h of locals) {
        if (crushed.has(h) || !m.tideCovers(h.body.y)) continue;
        this.die(h, 'poison');
        crushed.set(h, -1);
      }
    }
    locals.forEach((h, i) => {
      if (crushed.has(h)) return;
      const b = h.body;
      const pi = riding[i];
      if (pi >= 0) {
        const pl = m.platforms[pi];
        if ((pl.dx || pl.dy) && this.level.free(b.left + pl.dx, b.top + pl.dy, b.right + pl.dx, pl.rect.y0 - 1e-4)) {
          b.x += pl.dx;
          b.prevX += pl.dx;
          b.y = pl.rect.y0 - 1e-4;
          b.prevY += pl.dy;
        }
      }
      // pushed by a platform it isn't riding: move out of the way (up onto it, or down below it)
      for (const pl of m.platforms) {
        const r = pl.rect;
        if (!(r.x0 < b.right && r.x1 > b.left && r.y0 < b.y && r.y1 > b.top)) continue;
        if (b.y - HITBOX_H / 2 < (r.y0 + r.y1) / 2) b.y = r.y0 - 1e-4;
        else b.y = r.y1 + HITBOX_H + 1e-4;
        b.prevY = b.y;
      }
    });
    this.mechEvents(events);
  }

  private panX(xTiles: number): number {
    return (xTiles / COLS) * 1.4 - 0.7;
  }

  private mechEvents(events: MechEvent[]): void {
    for (const ev of events) {
      // A mechanism you can't see makes no sound or buzz for you either (E3: nothing hidden is hinted).
      if (ev.k === 'button') {
        const d = this.mech.buttons[ev.i].def;
        if (!this.seesMech(d)) continue;
        sfx.button(ev.down, this.panX(d.x));
        const me = this.controlled ? this.heroes[this.controlled] : null;
        if (ev.down && me?.local && Math.abs(me.body.x - (d.x + 0.5)) < 0.9) this.haptic(15);
      } else if (ev.k === 'lever') {
        if (ev.local) this.opts.hooks?.localLever?.(ev.i, ev.on);
        if (!this.seesMech(this.mech.levers[ev.i].def)) continue;
        sfx.lever(this.panX(this.mech.levers[ev.i].def.x));
        this.haptic(20);
      } else if (ev.k === 'platform') {
        if (this.seesMech(this.mech.platforms[ev.i].def)) sfx.grind(ev.start, this.panX(this.mech.platforms[ev.i].rect.x0));
      } else if (ev.k === 'stone') {
        // sink, glow and chime; a wrong one thuds and every stone pops back up (G7, G13)
        if (ev.local) this.opts.hooks?.localStone?.(ev.i);
        const d = this.mech.stones[ev.i]?.def;
        if (d && !this.seesMech(d)) continue;
        sfx.stone(ev.ok, ev.n, d ? this.panX(d.x) : 0);
        if (ev.local) this.haptic(ev.ok ? 15 : 45);
        if (d && ev.ok && ev.n > 0) this.burst((d.x + 0.5) * T, (d.y + 0.2) * T, [0xffffff, 0xf1e6c8, 0xe3b04b]);
        if (!ev.ok) this.shake(0.15, 0.2);
      } else if (ev.k === 'crumble') {
        // crackle and dust while it shakes, a rumble and falling rubble when it goes, a soft knock when it is back
        if (ev.local) this.opts.hooks?.localCrumble?.(ev.i);
        const c = this.mech.crumbles[ev.i];
        if (!this.seesMech(c.def)) continue;
        sfx.crumble(ev.what, this.panX(c.x));
        const x = (c.x + 0.5) * T, y = c.y * T;
        if (ev.what === 'shake') {
          if (ev.local) this.haptic(12);
          this.fx.emit({ x, y: y + T, count: 5, colors: STONE_DUST, speed: [10, 50], life: [0.3, 0.7], size: [2, 4], angle: Math.PI / 2, spread: 0.6, gravity: 300, alpha: 0.7 });
        } else if (ev.what === 'fall') {
          this.fx.emit({ x, y: y + T / 2, count: 14, colors: [0x2e3d39, 0x55695f, 0x3a4a45], speed: [20, 110], life: [0.5, 1], size: [5, 11], angle: Math.PI / 2, spread: 0.9, gravity: 620, alpha: 1 });
          this.fx.emit({ x, y: y + T / 2, count: 8, colors: STONE_DUST, speed: [15, 60], life: [0.5, 1], size: [5, 10], spread: Math.PI, gravity: -20, drag: 0.5, alpha: 0.35 });
          this.fx.emit({ x, y: y + T / 2, count: 3, colors: [0xe3b04b, 0xf1e6c8], speed: [40, 120], life: [0.3, 0.6], size: [2, 3], spread: Math.PI, gravity: 400 });
        } else this.fx.emit({ x, y: y + T / 2, count: 6, colors: [0xf1e6c8, 0xe3b04b], speed: [10, 40], life: [0.3, 0.6], size: [2, 3], spread: Math.PI });
      } else if (ev.k === 'timer') {
        // a click going down, ticking while its time runs (faster near the end), a clunk when it runs out (S3)
        const d = this.mech.timers[ev.i].def;
        if (!this.seesMech(d)) continue;
        sfx.timer(ev.what, ev.left, this.panX(d.x));
        const me = this.controlled ? this.heroes[this.controlled] : null;
        if (ev.what === 'down' && me?.local && Math.abs(me.body.x - (d.x + 0.5)) < 0.9) this.haptic(15);
        if (ev.what === 'out') this.fx.emit({ x: (d.x + 0.5) * T, y: (d.y + 0.8) * T, count: 5, colors: [0xe3b04b, 0x8a6a2a], speed: [20, 60], life: [0.2, 0.5], size: [2, 3], angle: -Math.PI / 2, spread: 0.8, gravity: 300 });
      } else if (ev.k === 'box') {
        this.boxEvent(ev);
      } else if (ev.k === 'tide') {
        // the poison wakes up: a deep rumble and a small shake
        sfx.tide();
        this.shake(0.2, 0.5);
        this.haptic(30);
      } else if (ev.k === 'solved') {
        sfx.solved(0);
        this.haptic(40);
        for (const s of this.mech.stones) if (this.seesMech(s.def)) this.burst((s.def.x + 0.5) * T, (s.def.y - 0.2) * T, [0xffffff, 0xf1e6c8, 0xe3b04b]);
      } else if (this.seesMech(this.mech.gates[ev.i].def, ev.i)) {
        sfx.gate(ev.opening, this.panX(this.mech.gates[ev.i].def.x));
      }
    }
  }

  /** Push boxes (16.7, B6): tell the partner's phone about this phone's pushes; scrape, thud and splash. */
  private boxEvent(ev: Extract<MechEvent, { k: 'box' }>): void {
    const b = this.mech.boxes[ev.i];
    if (!b) return;
    if (ev.what === 'claim' || ev.what === 'release') {
      if (ev.local) this.opts.hooks?.localBox?.(this.mech.boxMsg(ev.i, performance.now()));
      return;
    }
    if (ev.what === 'bump' && ev.local) this.opts.hooks?.localBox?.({ ...this.mech.boxMsg(ev.i, performance.now()), bp: 1 }); // the partner's phone wobbles it too
    if (ev.what === 'verdict') { this.opts.hooks?.boxVerdict?.(ev.i, ev.owner as Elem); return; }
    if (ev.what === 'yield' || !this.seesMech(b.def)) return;
    const x = (b.x + 0.5) * T, y = (b.y + 1) * T, pan = this.panX(b.x + 0.5);
    const fx = this.boxFx[ev.i] ?? (this.boxFx[ev.i] = { sq: 0, wob: 0, dir: 1 });
    if (ev.what === 'bump') {
      // a knock and a wobble when a push runs into a wall or another box
      sfx.box('bump', 0, pan);
      fx.wob = 1;
      fx.dir = b.owner ? this.heroes[b.owner as Elem].body.facing : 1;
      if (this.settings.jumpFx) this.dust.emit({ x: x + fx.dir * T * 0.5, y: y - T / 2, count: 4, colors: STONE_DUST, speed: [10, 40], life: [0.2, 0.5], size: [2, 4], spread: Math.PI, gravity: 150, alpha: 0.6 });
    } else if (ev.what === 'scrape') {
      sfx.box('scrape', 0, pan);
      if (this.settings.jumpFx) this.dust.emit({ x, y: y - 2, count: 3, colors: STONE_DUST, speed: [10, 40], life: [0.3, 0.6], size: [2, 4], angle: -Math.PI / 2, spread: 1.4, gravity: 120, alpha: 0.6 });
    } else if (ev.what === 'land') {
      const v = ev.v ?? 5;
      sfx.box('land', v, pan);
      fx.sq = Math.min(1, 0.35 + v / 14); // it squashes as it lands
      this.dust.emit({ x, y: y - 2, count: 6 + Math.round(v), colors: STONE_DUST, speed: [20, 40 + v * 6], life: [0.3, 0.7], size: [3, 7], angle: -Math.PI / 2, spread: 1.5, gravity: 200, alpha: 0.7 });
      if (v > 9) this.shake(0.12, 0.15);
    } else if (ev.what === 'splash' && ev.liquid) {
      sfx.splash(ev.liquid, pan);
      this.pools.splash(b.x + 0.5, 1.4);
      const colors = ev.liquid === 'lava' ? FIRE_FX : ev.liquid === 'water' ? WATER_FX : VIOLET_FX;
      if (this.settings.splash) this.fx.emit({ x, y: (b.y + 0.6) * T, count: 16, colors, speed: [60, 200], life: [0.3, 0.7], size: [2, 5], angle: -Math.PI / 2, spread: 1.1, gravity: 600 });
    }
  }

  /** Place the partner's character at where it was INTERP_DELAY ago, blending between snapshots. */
  private sampleRemote(h: Hero, t: number): void {
    const buf = h.buf;
    if (!buf.length) return;
    while (buf.length > 2 && buf[1].t <= t) buf.shift();
    const a = buf[0];
    const b = buf[1];
    const b0 = h.body;
    let s = a.s;
    if (b && t > a.t) {
      const k = clamp((t - a.t) / Math.max(1, b.t - a.t), 0, 1);
      s = { ...b.s, x: a.s.x + (b.s.x - a.s.x) * k, y: a.s.y + (b.s.y - a.s.y) * k, vx: a.s.vx + (b.s.vx - a.s.vx) * k, vy: a.s.vy + (b.s.vy - a.s.vy) * k };
      if (k < 0.5) s = { ...s, g: a.s.g, f: a.s.f };
    }
    const onPlat = s.p !== undefined && s.p >= 0 ? this.mech.platforms[s.p] : undefined;
    const onBox = !onPlat && s.b !== undefined && s.b >= 0 ? this.mech.boxes[s.b] : undefined;
    if (onBox) {
      // glued to the box as it is on this phone right now
      const same = b && a.s.b === b.s.b;
      const k = same ? clamp((t - a.t) / Math.max(1, b.t - a.t), 0, 1) : 0;
      const src = same ? a.s : s, dst = same ? b.s : s;
      s = { ...s, x: onBox.x + (src.rx ?? 0) + ((dst.rx ?? 0) - (src.rx ?? 0)) * k, y: onBox.y + (src.ry ?? 0) + ((dst.ry ?? 0) - (src.ry ?? 0)) * k };
    }
    if (onPlat) {
      // glued to the platform as it is on this phone right now
      const same = b && a.s.p === b.s.p;
      const k = same ? clamp((t - a.t) / Math.max(1, b.t - a.t), 0, 1) : 0;
      const src = same ? a.s : s;
      const dst = same ? b.s : s;
      s = { ...s, x: onPlat.rect.x0 + (src.rx ?? 0) + ((dst.rx ?? 0) - (src.rx ?? 0)) * k, y: onPlat.rect.y0 + (src.ry ?? 0) + ((dst.ry ?? 0) - (src.ry ?? 0)) * k };
    }
    b0.prevX = b0.x = s.x;
    b0.prevY = b0.y = s.y;
    b0.vx = s.vx;
    b0.vy = s.vy;
    b0.grounded = s.g === 1;
    b0.facing = s.f;
  }

  // ================================================================ per-frame drawing

  private drawHero(h: Hero, alpha: number, dt: number): void {
    const b = h.body;
    const s = this.settings;
    const show = h.alive || h.dying !== null;
    h.view.visible = show;
    h.light.visible = show && s.lighting;
    h.status.visible = show && h.status.text !== '';
    h.hairG.visible = show;
    if (!show) return;
    const x = (b.prevX + (b.x - b.prevX) * alpha) * T;
    const y = (b.prevY + (b.y - b.prevY) * alpha) * T;
    h.view.position.set(x, y);
    h.status.position.set(x, y - (HITBOX_H + 0.35) * T + Math.sin(this.simTime * 3) * 2);
    h.view.facing = b.facing;
    h.view.sx = h.sx;
    h.view.sy = h.sy;
    const pose: Pose = {
      time: h.time, speed: Math.min(1, Math.abs(b.vx) / this.phys.run), grounded: b.grounded, vy: b.vy, runPhase: h.runPhase,
      idle: h.idle, animate: s.animations, danger: h.danger, whiten: h.whiten, excite: h.excite, victory: h.victory,
      ignite: h.elem === 'fire' && h.show >= 0 ? igniteFlare(h.show) : 0, flip: h.elem === 'water' ? h.show : -1,
      push: h.push,
    };
    // leaning into a box while pushing it (16.7): on the partner's phone too, since the box knows who pushes it
    h.push += ((this.mech.boxes.some((x) => x.owner === h.elem) && b.grounded ? 1 : 0) - h.push) * Math.min(1, dt * 12);
    h.view.trailHair = s.hairTrail;
    h.view.draw(pose);
    this.drawHair(h, dt, pose);

    // own light: he pulses with excitement, she shimmers steadily (14.5)
    const r = (4.6 * T * s.lightRadius) / 64;
    if (h.elem === 'fire') {
      const flick = Math.sin(h.time * 13) * 0.04 + Math.sin(h.time * 29) * 0.03;
      h.light.scale.set(r * (1 + h.excite * 0.2 + flick));
      h.light.alpha = 0.36 + h.excite * 0.14 + flick;
    } else {
      h.light.scale.set(r * (1 + Math.sin(h.time * 2.2) * 0.03));
      h.light.alpha = 0.3 + Math.sin(h.time * 5.1) * 0.02;
    }
    h.light.position.set(x, y - 0.75 * T);

    // floating embers / droplets, and the near-danger reaction
    if (!h.alive) return;
    h.auraT -= dt;
    if (h.auraT > 0) return;
    const hx = x - b.facing * 4, hy = y - 1.35 * T;
    const tip = s.hairTrail && h.elem === 'water' && h.view.hair !== 'curly' ? h.hair.tip() : null; // her trailing hair drops water; his embers rise from his flame hair
    if (h.elem === 'fire') {
      h.auraT = 0.13 - h.excite * 0.08;
      if (s.aura && h.danger < 0.6) this.fx.emit({ x: hx + (Math.random() - 0.5) * 14, y: hy - 8, count: 1, colors: FIRE_FX, speed: [20, 50], life: [0.4, 0.9], size: [3, 6], angle: -Math.PI / 2, spread: 0.5, gravity: -60 });
      if (s.nearDanger && h.danger > 0.25) this.dust.emit({ x: hx, y: hy, count: 1, colors: [0x7d8b8f, 0x5a6669], speed: [15, 40], life: [0.5, 0.9], size: [6, 11], angle: -Math.PI / 2, spread: 0.4, gravity: -50, alpha: 0.45 * h.danger }); // sputter smoke
      if (h.show >= 0 && s.aura) {
        // the ignite: embers shoot up from the tall flame on his head (as on the main screen)
        const ig = igniteFlare(h.show);
        const tip = h.view.headPoint((Math.random() - 0.5) * 14, -14 - ig * 14);
        h.auraT = 0.03;
        this.fx.emit({ x: tip.x, y: tip.y, count: 1, colors: FIRE_FX, speed: [60, 140], life: [0.5, 1.1], size: [3, 6], angle: -Math.PI / 2, spread: 0.5, gravity: -60 });
      }
      if (h.victory >= 0) this.fx.emit({ x: hx, y: hy - 6, count: 3, colors: FIRE_FX, speed: [80, 200], life: [0.3, 0.7], size: [3, 7], angle: -Math.PI / 2, spread: 0.7, gravity: 200 }); // his fireworks
    } else {
      h.auraT = tip && h.excite > 0.3 ? 0.07 : 0.16;
      if (s.aura) this.fx.emit({ x: tip ? tip.x : x - b.facing * (10 + Math.random() * 14), y: tip ? tip.y : hy + 8 + Math.random() * 10, count: 1, colors: WATER_FX, speed: [5, 20], life: [0.4, 0.8], size: [2, 4], angle: Math.PI / 2, spread: 0.6, gravity: 140, alpha: 0.8 });
      if (s.nearDanger && h.danger > 0.25) {
        this.fx.emit({ x: x + (Math.random() - 0.5) * 16, y: hy, count: 1 + Math.round(h.danger * 2), colors: STEAM, speed: [20, 60], life: [0.4, 0.8], size: [5, 10], angle: -Math.PI / 2, spread: 0.5, gravity: -80, alpha: 0.35 * h.danger }); // steam
        this.fx.emit({ x: x + (Math.random() - 0.5) * 18, y: y - Math.random() * 30, count: 1, colors: [0xe4faff], speed: [10, 30], life: [0.2, 0.4], size: [2, 4], angle: -Math.PI / 2, spread: 0.6, gravity: -100 }); // bubbles
      }
    }
  }

  /** Trailing hair (render/hair.ts): her long water ribbon, his two headband tails. */
  private drawHair(h: Hero, dt: number, p: Pose): void {
    const g = h.hairG.clear();
    if (!this.settings.hairTrail) return;
    const v = h.view;
    const C = (c: number) => lerpColor(c, 0xffffff, h.whiten);
    if (h.elem === 'water') {
      drawCoolHair(v.hair, h.hair, h.hair2, v, h.hairReset, dt, h.time, p.speed, [g], C);
    } else if (h.hair2) {
      drawBand(h.hair, h.hair2, v, h.hairReset, dt, h.time, p.speed, g, C);
    }
    h.hairReset = false;
  }

  private addFlame(x: number, y: number): void {
    if (this.flames.length > 40) this.flames.shift();
    this.flames.push({ x, y, age: 0, life: 0.55 + Math.random() * 0.35, seed: Math.random() * 10 });
  }

  /** Small fires left behind in Hot Boy's footsteps: they flicker, shrink and go out. */
  private drawFlames(dt: number): void {
    const g = this.flamesG.clear();
    this.flames = this.flames.filter((f) => (f.age += dt) < f.life);
    for (const f of this.flames) {
      const k = 1 - f.age / f.life;
      const flick = 0.85 + 0.25 * Math.sin(this.simTime * 30 + f.seed) + 0.1 * Math.sin(this.simTime * 47 + f.seed * 2);
      const hgt = (6 + 5 * Math.sqrt(k)) * Math.sqrt(k) * flick;
      const w = 3.6 * Math.sqrt(k);
      const sway = Math.sin(this.simTime * 9 + f.seed) * 1.2;
      const shape = (hh: number, ww: number) => [f.x + sway, f.y - hh, f.x + ww, f.y - hh * 0.4, f.x + ww * 0.55, f.y, f.x - ww * 0.55, f.y, f.x - ww, f.y - hh * 0.4];
      g.poly(shape(hgt, w)).fill({ color: 0xff6a1a, alpha: 0.85 * Math.min(1, k * 2) });
      g.poly(shape(hgt * 0.62, w * 0.6)).fill({ color: 0xffb02e, alpha: 0.9 * Math.min(1, k * 2) });
      g.poly(shape(hgt * 0.3, w * 0.3)).fill({ color: 0xfff0c2, alpha: Math.min(1, k * 2) });
    }
  }

  private drawGems(): void {
    const g = this.gemsG.clear();
    const t = this.simTime;
    for (const gem of this.gems) {
      const shown = gem.alive && this.seesThing(gem.seen);
      gem.glow.visible = shown && this.settings.lighting;
      if (!shown) continue;
      const bob = Math.sin(t * 2.6 + gem.phase) * 2.5;
      const x = gem.x * T, y = gem.y * T + bob;
      gem.glow.y = y;
      gem.glow.alpha = 0.32 + Math.sin(t * 3 + gem.phase) * 0.06;
      const [hi, mid, lo] = gem.elem === 'fire' ? [0xfff0c2, 0xffb02e, 0xff6a1a] : [0xe4faff, 0x7adfff, 0x1fa3ff];
      if (gem.elem === 'fire') {
        // flame-shaped crystal
        g.poly([x, y - 10, x + 6.5, y - 1, x + 4.5, y + 7, x - 4.5, y + 7, x - 6.5, y - 1]).fill(lo);
        g.poly([x, y - 10, x + 6.5, y - 1, x, y + 2, x - 6.5, y - 1]).fill(mid);
        g.poly([x, y - 10, x + 2.5, y - 2, x, y + 2, x - 2.5, y - 2]).fill(hi);
      } else {
        // drop-shaped crystal
        g.poly([x, y - 10, x + 4.5, y - 3, x + 6.5, y + 2, x + 4, y + 6.5, x, y + 8, x - 4, y + 6.5, x - 6.5, y + 2, x - 4.5, y - 3]).fill(lo);
        g.poly([x, y - 10, x + 4.5, y - 3, x + 3, y + 3, x - 3, y + 3, x - 4.5, y - 3]).fill(mid);
        g.poly([x, y - 10, x + 1.8, y - 3, x, y + 1, x - 1.8, y - 3]).fill(hi);
      }
      // shine sweeping across every couple of seconds
      const sweep = ((t * 0.6 + gem.phase * 0.17) % 1.6) - 0.3;
      if (sweep > 0 && sweep < 1) {
        const sx = x - 7 + sweep * 14;
        g.moveTo(sx - 2, y + 5).lineTo(sx + 2, y - 7).stroke({ width: 2, color: 0xffffff, alpha: 0.75 * Math.sin(sweep * Math.PI) });
      }
    }
  }

  /** Stone arches with the player's symbol; they glow brighter as their player gets close (8.2, 14.6). */
  private drawDoors(dt: number): void {
    const g = this.doorsG.clear();
    for (const d of this.doors) {
      const h = this.heroes[d.elem];
      const dist = h.alive ? Math.hypot(h.body.x - d.x, (h.body.y - d.y) * 1.5) : 99;
      d.near += (clamp(1 - (dist - 0.5) / 5, 0, 1) - d.near) * Math.min(1, dt * 5);
      const inside = this.atDoor(d.elem) || this.completed;
      d.open += ((inside ? 1 : 0) - d.open) * Math.min(1, dt * 6);
      const [hi, mid, lo] = d.elem === 'fire' ? [0xfff0c2, 0xffb02e, 0xff6a1a] : [0xe4faff, 0x7adfff, 0x1fa3ff];
      const x = d.x * T, y = d.y * T;
      const w = 1.25 * T, hgt = 2.05 * T;
      // frame
      g.roundRect(x - w / 2 - 5, y - hgt - 5, w + 10, hgt + 5, w / 2 + 5).fill(0x2e3d39);
      g.roundRect(x - w / 2 - 5, y - hgt - 5, w + 10, 4, 2).fill({ color: 0x55695f, alpha: 0.6 });
      // the opening: dark, filling with light as the player gets close / steps in
      g.roundRect(x - w / 2, y - hgt, w, hgt, w / 2).fill(0x070d0c);
      const glowA = 0.15 + d.near * 0.35 + d.open * 0.5;
      g.roundRect(x - w / 2 + 3, y - hgt + 3, w - 6, hgt - 3, w / 2 - 3).fill({ color: lo, alpha: glowA * 0.7 });
      g.roundRect(x - w / 2 + 8, y - hgt + 10, w - 16, hgt - 10, w / 2 - 8).fill({ color: mid, alpha: glowA * 0.5 });
      if (d.open > 0.05) g.roundRect(x - w / 2 + 12, y - hgt + 16, w - 24, hgt - 16, 6).fill({ color: hi, alpha: d.open * 0.6 });
      // symbol above the arch
      const sy = y - hgt - 14;
      const pulse = 1 + Math.sin(this.simTime * 4) * 0.05 * (0.3 + d.near);
      const sa = 0.55 + d.near * 0.45;
      if (d.elem === 'fire') g.poly([x, sy - 9 * pulse, x + 6 * pulse, sy + 3, x, sy + 7 * pulse, x - 6 * pulse, sy + 3]).fill({ color: mid, alpha: sa });
      else g.poly([x, sy - 9 * pulse, x + 5 * pulse, sy, x + 5 * pulse, sy + 4, x, sy + 7 * pulse, x - 5 * pulse, sy + 4, x - 5 * pulse, sy]).fill({ color: mid, alpha: sa });
      d.glow.visible = this.settings.lighting;
      d.glow.alpha = 0.12 + d.near * 0.25 + d.open * 0.35;
    }
  }

  /**
   * The rising tide (16.7, V1): violet poison in every open cell under its surface, with a slow, heavy surface and
   * popping bubbles (4.4: a darker body, bright bubbles). Always seen by both players.
   */
  private drawTide(dt: number): void {
    const g = this.tideG.clear();
    const tide = this.mech.tide;
    if (!tide) return;
    const y = tide.y, t = this.simTime;
    const open = (tx: number, ty: number) => this.level.tile(tx, ty) !== 'stone';
    const runs: [number, number][] = []; // open stretches of the surface row
    for (let ty = Math.max(0, Math.floor(y)); ty < ROWS; ty++) {
      for (let x = 0; x < COLS; x++) {
        if (!open(x, ty)) continue;
        let e = x;
        while (e + 1 < COLS && open(e + 1, ty)) e++;
        const top = Math.max(ty, y) * T;
        g.rect(x * T, top, (e + 1 - x) * T, (ty + 1) * T - top).fill({ color: 0x4e1677, alpha: 0.9 });
        if (ty === Math.floor(y)) runs.push([x, e + 1]);
        x = e;
      }
    }
    const wave = (px: number) => Math.sin(px * 0.045 + t * 1.6) * 1.6 + Math.sin(px * 0.11 - t * 1.1) * 0.8;
    for (const [x0, x1] of runs) {
      const pts: number[] = [];
      for (let px = x0 * T; px <= x1 * T; px += 6) pts.push(px, y * T + wave(px));
      pts.push(x1 * T, y * T + wave(x1 * T));
      g.poly([...pts, x1 * T, y * T + 7, x0 * T, y * T + 7]).fill({ color: 0xa23be8, alpha: 0.55 });
      g.moveTo(pts[0], pts[1]);
      for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]);
      g.stroke({ width: 2, color: 0xd17bff, alpha: tide.running ? 1 : 0.8 });
    }
    // bubbles pop along the surface: a few while it rests, many while it climbs
    this.tideBubbleT -= dt;
    if (runs.length && this.tideBubbleT <= 0) {
      const rising = tide.running && y > tide.def.to;
      this.tideBubbleT = rising ? 0.07 : 0.35;
      const [x0, x1] = runs[Math.floor(Math.random() * runs.length)];
      this.fx.emit({ x: (x0 + Math.random() * (x1 - x0)) * T, y: y * T, count: 1, colors: VIOLET_FX, speed: [10, rising ? 60 : 30], life: [0.4, 0.9], size: [2, 5], angle: -Math.PI / 2, spread: 0.5, gravity: 60 });
    }
  }

  /** Brass and gold mechanisms with their linking rune (10.1, 14.6). */
  private drawMechs(dt: number): void {
    const g = this.mechG.clear();
    const m = this.mech;
    const GOLD = 0xe3b04b, BRASS = 0x8a6a2a, IVORY = 0xf1e6c8;
    const WALL = 0x16211f, EDGE = 0x55695f;
    const lit = (rune: Rune) => (m.powered(rune) ? 1 : 0);
    // Timed switches (16.7, S3): a gold ring around a rune drains as the time runs out, and blinks in the last quarter.
    const ring = (cx: number, cy: number, r: number, f: number, width = 2) => {
      const a = f < 0.25 ? 0.55 + 0.45 * Math.sin(this.simTime * 26) : 1;
      g.circle(cx, cy, r).stroke({ width, color: BRASS, alpha: 0.45 });
      if (f > 0.001) g.moveTo(cx, cy - r).arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, f)).stroke({ width, color: f < 0.25 ? IVORY : GOLD, alpha: a, cap: 'round' });
    };
    const clock = (rune: Rune, cx: number, cy: number, r: number) => { const f = m.runeClock(rune); if (f !== null) ring(cx, cy, r, f); };
    // Carvings (G9): faint on the back wall; gold with a soft chime when either player comes near.
    for (const c of m.carvings) {
      const d = c.def;
      if (!this.seesMech(d)) continue;
      const cx = (d.x + 0.5) * T, cy = (d.y + 0.45) * T;
      let dist = Infinity;
      for (const e of ELEMS) {
        const b = this.heroes[e].body;
        if (this.isAlive(e)) dist = Math.min(dist, carvingDistance(d, b.x, b.y));
      }
      const wasLit = c.lit;
      c.lit = dist < (c.lit ? CARVING_DARK : CARVING_LIGHT); // a little hysteresis, so it doesn't flicker at the edge
      if (c.lit && !wasLit && !this.paused) {
        sfx.carving(this.panX(d.x));
        if (this.settings.gemFx) this.fx.emit({ x: cx, y: cy, count: 10, colors: [0xffffff, IVORY, GOLD], speed: [15, 50], life: [0.4, 0.8], size: [2, 4], spread: Math.PI });
      }
      c.near += ((c.lit ? 1 : 0) - c.near) * Math.min(1, dt * (c.lit ? 6 : 1.5));
      const a = c.near;
      if (a > 0.02) {
        g.circle(cx, cy + 0.2 * T, 1.15 * T).fill({ color: GOLD, alpha: 0.07 * a });
        g.circle(cx, cy + 0.2 * T, 0.75 * T).fill({ color: GOLD, alpha: 0.09 * a });
      }
      g.roundRect(cx - 0.72 * T, cy - 0.7 * T, 1.44 * T, 1.82 * T, 5).fill({ color: 0x0f1a18, alpha: 0.75 }).stroke({ width: 1.5, color: a > 0.5 ? GOLD : EDGE, alpha: 0.35 + 0.5 * a });
      // From far away it is a blank stone plaque: the animal and its dots appear only while someone is near, so a
      // carving has to be found, not read from across the screen (16.7, H2).
      g.roundRect(cx - 0.5 * T, cy - 0.45 * T, T, 1.25 * T, 4).stroke({ width: 1, color: EDGE, alpha: 0.35 * (1 - a) });
      if (a > 0.02) {
        drawAnimal(g, d.animal, cx, cy, 1.25 * T, GOLD, a, WALL);
        const n = Math.max(1, Math.min(4, d.dots));
        for (let k = 0; k < n; k++) {
          const dx = (k - (n - 1) / 2) * 0.3 * T;
          g.circle(cx + dx, cy + 0.88 * T, 0.08 * T).fill({ color: IVORY, alpha: a });
        }
      }
    }
    // Symbol stones (G2, G13): a carved plaque over a floor slab that sinks, glows and chimes; a wrong one flashes white.
    const solved = !!m.vault?.solved;
    m.stones.forEach((s, i) => {
      if (!this.seesMech(s.def)) return;
      const x = s.def.x * T, floor = (s.def.y + 1) * T, cx = x + T / 2, py = floor - 1.05 * T;
      const down = m.stoneDown(i) || solved;
      const pulse = solved ? 0.75 + 0.25 * Math.sin(this.simTime * 3 + i) : 1;
      if (down) g.circle(cx, floor - 0.4 * T, 0.9 * T).fill({ color: GOLD, alpha: 0.12 * pulse });
      g.roundRect(cx - 0.56 * T, py - 0.62 * T, 1.12 * T, 1.08 * T, 4).fill(0x2e3d39).stroke({ width: 1.5, color: down ? IVORY : BRASS, alpha: 0.9 });
      drawAnimal(g, s.def.animal, cx, py - 0.08 * T, 0.98 * T, down ? IVORY : GOLD, down ? pulse : 0.85, 0x2e3d39);
      g.roundRect(x + 1, floor - 4, T - 2, 4, 1.5).fill(BRASS);
      const top = floor - 9 + s.sink * 5;
      g.roundRect(x + 3, top, T - 6, floor - 4 - top + 1, 2).fill(down ? IVORY : GOLD);
      if (s.flash > 0) {
        g.roundRect(cx - 0.56 * T, py - 0.62 * T, 1.12 * T, 1.08 * T, 4).fill({ color: 0xffffff, alpha: 0.7 * s.flash });
        g.roundRect(x + 3, top, T - 6, floor - 4 - top + 1, 2).fill({ color: 0xffffff, alpha: 0.7 * s.flash });
      }
    });
    // Crumbling stones (16.7, K4): a stone block with gold cracks. It shakes and its cracks widen before it falls;
    // while it is gone a faint outline shows where it will grow back, filling in over the last second.
    for (const c of m.crumbles) {
      if (!this.seesMech(c.def)) continue;
      const gone = c.t >= CRUMBLE_SHAKE;
      const x0 = c.x * T, y0 = c.y * T;
      if (gone) {
        const left = CRUMBLE_SHAKE + CRUMBLE_BACK - c.t; // seconds until it may grow back (below 0: someone is in the way)
        const soon = clamp(1 - left, 0, 1);
        const a = left < 0 ? 0.3 + 0.2 * Math.sin(this.simTime * 10) : 0.16 + 0.3 * soon;
        const k = T * 0.28;
        for (const [cx, cy, sx, sy] of [[x0 + 2, y0 + 2, 1, 1], [x0 + T - 2, y0 + 2, -1, 1], [x0 + 2, y0 + T - 2, 1, -1], [x0 + T - 2, y0 + T - 2, -1, -1]]) {
          g.moveTo(cx + sx * k, cy).lineTo(cx, cy).lineTo(cx, cy + sy * k).stroke({ width: 1.5, color: GOLD, alpha: a });
        }
        if (soon > 0 && left >= 0) g.roundRect(x0 + 2, y0 + 2 + (T - 4) * (1 - soon), T - 4, (T - 4) * soon, 2).fill({ color: this.theme.stone.light, alpha: 0.35 * soon });
        continue;
      }
      const s = c.t < 0 ? 0 : c.t / CRUMBLE_SHAKE; // 0..1 through the shake
      const amp = s > 0 ? 0.8 + 2.2 * s : 0;
      const x = x0 + Math.sin(this.simTime * 71 + c.x * 5) * amp, y = y0 + Math.cos(this.simTime * 53 + c.x * 3) * amp * 0.6 + s * s * 2;
      // the chapter's own stone (9.3), a touch lighter, so it reads as a block of the level and not as scenery
      const st = this.theme.stone;
      g.roundRect(x + 0.5, y + 0.5, T - 1, T - 1, 3).fill(lerpColor(st.mid, st.light, 0.12)).stroke({ width: 1, color: st.light, alpha: 0.7 });
      g.rect(x + 3, y + 1, T - 6, 2).fill({ color: st.light, alpha: 0.5 });
      // the cracks: the same on both phones (from the cell), brighter and wider as it shakes
      const r = (n: number) => { const v = Math.sin((c.x * 12.9898 + c.y * 78.233 + n * 37.719)) * 43758.5453; return v - Math.floor(v); };
      const col = s > 0 ? lerpColor(GOLD, IVORY, s) : GOLD, wdt = 1.2 + 1.6 * s, al = 0.7 + 0.3 * s;
      const mx = x + T * (0.35 + 0.3 * r(1)), my = y + T * (0.4 + 0.25 * r(2));
      g.moveTo(x + T * (0.15 + 0.2 * r(3)), y + 1).lineTo(mx - T * 0.1, y + T * 0.25).lineTo(mx, my).lineTo(mx + T * 0.12, my + T * 0.2).lineTo(x + T * (0.6 + 0.25 * r(4)), y + T - 1).stroke({ width: wdt, color: col, alpha: al });
      g.moveTo(mx, my).lineTo(mx + T * 0.2, my - T * 0.08).lineTo(x + T - 1, y + T * (0.25 + 0.3 * r(5))).stroke({ width: wdt * 0.8, color: col, alpha: al * 0.85 });
      if (s > 0.35) g.moveTo(mx - T * 0.1, y + T * 0.25).lineTo(x + 1, y + T * (0.45 + 0.3 * r(6))).stroke({ width: wdt * 0.7, color: col, alpha: al * s });
    }
    for (const pl of m.platforms) {
      const d = pl.def;
      if (!this.seesMech(d)) continue;
      // dotted guide: where it goes
      const sx = (d.x + d.w / 2) * T, sy = (d.y + PLAT_H / 2) * T, ex = (d.to[0] + d.w / 2) * T, ey = (d.to[1] + PLAT_H / 2) * T;
      const len = Math.hypot(ex - sx, ey - sy);
      for (let t = 0; t <= len; t += 10) g.circle(sx + ((ex - sx) * t) / len, sy + ((ey - sy) * t) / len, 1.3).fill({ color: GOLD, alpha: 0.22 });
      const r = pl.rect;
      const x = r.x0 * T, y = r.y0 * T, w = (r.x1 - r.x0) * T, h = (r.y1 - r.y0) * T;
      g.roundRect(x, y, w, h, 4).fill(0x3a4a45);
      g.rect(x + 2, y, w - 4, 3).fill(GOLD);
      g.rect(x + 2, y + h - 3, w - 4, 2).fill({ color: BRASS, alpha: 0.8 });
      drawRune(g, d.rune, x + w / 2, y + h / 2 + 1, 4.5, lit(d.rune) ? IVORY : GOLD, 0.6 + 0.4 * lit(d.rune));
      clock(d.rune, x + w / 2, y - 12, 7);
    }
    m.gates.forEach((gt, gi) => {
      const d = gt.def;
      if (!this.seesMech(d, gi)) return;
      const x = d.x * T, y = d.y * T, w = d.w * T, bottom = gt.rect.y1 * T;
      // lintel; a flat gate (trapdoor) gets only end posts, so its open hole doesn't look bridged
      if (d.w > d.h) g.rect(x - 2, y - 4, 6, 10).fill(BRASS).rect(x + w - 4, y - 4, 6, 10).fill(BRASS);
      else g.rect(x, y - 4, w, 6).fill(BRASS);
      if (bottom > y + 1) {
        for (let bx = x + 5; bx < x + w - 2; bx += 8) g.rect(bx, y, 4, bottom - y).fill(0x9a7a38);
        g.rect(x, bottom - 5, w, 5).fill(GOLD);
        for (let bx = x + 3; bx < x + w - 2; bx += 8) g.poly([bx, bottom, bx + 4, bottom, bx + 2, bottom + 4]).fill(GOLD);
        drawRune(g, d.rune, x + w / 2, Math.min(bottom - 14, y + 14), 6, lit(d.rune) ? IVORY : GOLD, 0.85);
      } else drawRune(g, d.rune, x + w / 2, y - 12, 5, IVORY, 0.9);
      // on a timed rune the countdown is drawn on the gate itself, so the runner never has to look back (S3)
      if (d.w > d.h) clock(d.rune, x + w / 2, y - 14, 9);
      else clock(d.rune, x + w / 2, bottom > y + 1 ? Math.min(bottom - 14, y + 14) : y - 12, 10);
    });
    m.timers.forEach((t) => {
      const d = t.def;
      if (!this.seesMech(d)) return;
      // a wide brass switch with two posts (so it never looks like a plain button), its rune inside the clock ring
      const x = d.x * T, floor = (d.y + 1) * T, cx = x + T / 2;
      g.roundRect(x + 1, floor - 4, T - 2, 4, 1.5).fill(BRASS);
      g.rect(x + 1, floor - 9, 3, 6).fill(BRASS).rect(x + T - 4, floor - 9, 3, 6).fill(BRASS);
      const top = floor - 9 + t.sink * 5;
      g.roundRect(x + 5, top, T - 10, floor - 4 - top + 1, 2).fill(t.pressed ? IVORY : GOLD);
      const on = t.pressed || t.left > 0;
      const f = t.pressed ? 1 : t.left / (m.timerSecs(t) || 1);
      const ry = floor - 0.95 * T;
      g.circle(cx, ry, 9).fill({ color: 0x0f1a18, alpha: 0.6 });
      ring(cx, ry, 9, on ? f : 0, 2.5);
      drawRune(g, d.rune, cx, ry, 4.2, on ? IVORY : GOLD, on ? 1 : 0.6);
    });
    for (const b of m.buttons) {
      if (!this.seesMech(b.def)) continue;
      const x = b.def.x * T, floor = (b.def.y + 1) * T;
      g.roundRect(x + 3, floor - 4, T - 6, 4, 1.5).fill(BRASS);
      const top = floor - 8 + b.sink * 4;
      g.roundRect(x + 6, top, T - 12, floor - 4 - top + 1, 2).fill(b.pressed ? IVORY : GOLD);
      drawRune(g, b.def.rune, x + T / 2, floor - 0.75 * T, 4.5, b.pressed ? IVORY : GOLD, 0.45 + 0.55 * b.sink);
    }
    for (const l of m.levers) {
      if (!this.seesMech(l.def)) continue;
      const cx = (l.def.x + 0.5) * T, floor = (l.def.y + 1) * T;
      const ang = l.angle * 0.65; // tilted left (off) or right (on)
      const px = cx, py = floor - 6;
      g.moveTo(px, py).lineTo(px + Math.sin(ang) * 20, py - Math.cos(ang) * 20).stroke({ width: 3, color: 0x9a7a38, cap: 'round' });
      g.circle(px + Math.sin(ang) * 20, py - Math.cos(ang) * 20, 3.6).fill(l.on ? IVORY : GOLD);
      g.ellipse(cx, floor - 2, 10, 6).fill(0x3a4a45);
      g.rect(cx - 10, floor - 3, 20, 3).fill(BRASS);
      drawRune(g, l.def.rune, cx, floor - 0.95 * T - 4, 4.5, l.on ? IVORY : GOLD, l.on ? 1 : 0.6);
    }
    this.drawBoxes(dt);
  }

  /**
   * Push boxes (16.7, B1): a carved temple stone with brass corners and a gold ⇆ on its face (gold = you can use
   * this, 4.2). The brass corners keep it apart from a crumbling stone (gold cracks, no corners). While someone
   * pushes it the arrows light up. A box in a pool (B3) also gets its top lip and a gold outline drawn over the
   * liquid, so a stepping stone reads as one and a lost box is easy to see (D6).
   */
  private drawBoxes(dt: number): void {
    const w = this.boxWetG.clear();
    const GOLD = 0xe3b04b, BRASS = 0x8a6a2a, IVORY = 0xf1e6c8;
    const st = this.theme.stone;
    const views = this.boxesLayer.children as Graphics[];
    while (views.length < this.mech.boxes.length) this.boxesLayer.addChild(new Graphics());
    views.forEach((v, i) => { v.visible = i < this.mech.boxes.length; });
    this.mech.boxes.forEach((b, i) => {
      const g = views[i].clear();
      if (!this.seesMech(b.def)) return;
      // landing squash and bump wobble (the owner's wish, 2026-12-19): drawing only, the box itself never tilts
      const fx = this.boxFx[i] ?? (this.boxFx[i] = { sq: 0, wob: 0, dir: 1 });
      fx.sq = Math.max(0, fx.sq - dt * 4);
      fx.wob = Math.max(0, fx.wob - dt * 3);
      const k = fx.sq * fx.sq;
      views[i].pivot.set(T / 2, T);
      views[i].position.set((b.x + 0.5) * T, (b.y + 1) * T);
      views[i].scale.set(1 + 0.16 * k, 1 - 0.2 * k);
      views[i].rotation = fx.wob * fx.wob * 0.09 * Math.sin((1 - fx.wob) * 26) * fx.dir;
      const x = 0, y = 0, cx = T / 2, cy = T / 2;
      const lit = b.owner !== null;
      // the stone: lighter than the walls, a carved face set into it
      g.roundRect(x + 0.5, y + 0.5, T - 1, T - 1, 3).fill(lerpColor(st.mid, st.light, 0.55)).stroke({ width: 1, color: st.dark, alpha: 0.9 });
      g.rect(x + 3, y + 1.5, T - 6, 1.5).fill({ color: lerpColor(st.light, IVORY, 0.3), alpha: 0.55 });
      g.roundRect(x + 5, y + 5, T - 10, T - 10, 2).fill(lerpColor(st.mid, st.light, 0.25));
      g.moveTo(x + 5, y + T - 5).lineTo(x + 5, y + 5).lineTo(x + T - 5, y + 5).stroke({ width: 1.2, color: st.dark, alpha: 0.8 });
      g.moveTo(x + T - 5, y + 5).lineTo(x + T - 5, y + T - 5).lineTo(x + 5, y + T - 5).stroke({ width: 1, color: st.light, alpha: 0.7 });
      // brass corners with a gold rivet
      for (const [sx, sy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
        const ox = sx > 0 ? x + 1 : x + T - 1, oy = sy > 0 ? y + 1 : y + T - 1;
        g.poly([ox, oy, ox + sx * 9, oy, ox + sx * 9, oy + sy * 3, ox + sx * 3, oy + sy * 3, ox + sx * 3, oy + sy * 9, ox, oy + sy * 9]).fill(BRASS);
        g.circle(ox + sx * 2.6, oy + sy * 2.6, 1.3).fill(GOLD);
      }
      // the gold ⇆: push either way
      this.boxArrows(g, cx, cy, lit ? IVORY : GOLD, lit ? 1 : 0.9);
      if (lit) g.roundRect(x - 1, y - 1, T + 2, T + 2, 4).stroke({ width: 1.5, color: GOLD, alpha: 0.35 + 0.15 * Math.sin(this.simTime * 10) });
      if (!b.wet) return;
      // in a pool: the surface of the pool it is in (drawn in world space, over the liquid)
      const wx = b.x * T, wy = b.y * T;
      const col = Math.floor(b.x + 0.5);
      let row = Math.floor(b.y + 0.5);
      while (row > 0 && this.level.tile(col, row - 1) === b.wet) row--;
      const surf = (row + LIQUID_DEPTH - 0.1) * T;
      if (wy < surf) {
        // the lip above the surface: a stepping stone
        w.rect(wx + 0.5, wy + 0.5, T - 1, Math.min(T - 1, surf - wy + 1)).fill(lerpColor(st.mid, st.light, 0.55));
        w.rect(wx + 3, wy + 1.5, T - 6, 1.5).fill({ color: lerpColor(st.light, IVORY, 0.3), alpha: 0.7 });
        w.rect(wx + 1, wy + 1, 9, 2.5).fill(BRASS).rect(wx + T - 10, wy + 1, 9, 2.5).fill(BRASS);
      }
      w.roundRect(wx + 0.5, wy + 0.5, T - 1, T - 1, 3).stroke({ width: 1.5, color: GOLD, alpha: 0.55 });
      this.boxArrows(w, wx + T / 2, wy + T / 2, GOLD, 0.35);
    });
  }

  private boxArrows(g: Graphics, cx: number, cy: number, color: number, alpha: number): void {
    const st = { width: 2, color, alpha, cap: 'round' as const };
    g.moveTo(cx - 7, cy - 3.5).lineTo(cx + 6, cy - 3.5).stroke(st);
    g.poly([cx + 5, cy - 7, cx + 9.5, cy - 3.5, cx + 5, cy]).fill({ color, alpha });
    g.moveTo(cx + 7, cy + 3.5).lineTo(cx - 6, cy + 3.5).stroke(st);
    g.poly([cx - 5, cy, cx - 9.5, cy + 3.5, cx - 5, cy + 7]).fill({ color, alpha });
  }

  private computeArc(h: Hero, hold: boolean): number[] {
    const src = h.body;
    const b = new Body();
    b.place(src.x, src.y);
    b.vx = src.facing * this.phys.run;
    b.grounded = true;
    const pts: number[] = [];
    for (let i = 0; i < 300; i++) {
      b.step({ dir: src.facing, jumpPressed: i === 0, jumpHeld: hold }, null, this.phys);
      if (!this.level.free(b.left, b.top, b.right, b.y)) break;
      if (i % 3 === 0) pts.push(b.x * T, b.y * T);
      if (b.vy > 0 && b.y > src.y + 4) break;
    }
    return pts;
  }

  private drawDebug(dt: number, alpha: number): void {
    const g = this.debug.clear();
    const s = this.settings;
    if (s.grid) {
      for (let x = 0; x <= COLS; x++) g.moveTo(x * T, 0).lineTo(x * T, ROWS * T);
      for (let y = 0; y <= ROWS; y++) g.moveTo(0, y * T).lineTo(COLS * T, y * T);
      g.stroke({ width: 1, color: 0xffffff, alpha: 0.12 });
    }
    const me = this.controlled ? this.heroes[this.controlled] : null;
    if (s.jumpArc && me?.alive && me.local) {
      if (me.body.grounded) { me.arcFull = this.computeArc(me, true); me.arcTap = this.computeArc(me, false); }
      const path = (pts: number[], width: number, a: number) => {
        if (pts.length < 4) return;
        g.moveTo(pts[0], pts[1]);
        for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]);
        g.stroke({ width, color: 0xf1e6c8, alpha: a });
        for (let i = 0; i < pts.length; i += 6) g.circle(pts[i], pts[i + 1], width * 1.4).fill({ color: 0xf1e6c8, alpha: a });
      };
      path(me.arcTap, 1.5, 0.35);
      path(me.arcFull, 2.2, 0.8);
    }
    if (s.hitboxes) {
      for (const e of ELEMS) {
        const h = this.heroes[e];
        if (!h.alive) continue;
        const b = h.body;
        const x = b.prevX + (b.x - b.prevX) * alpha, y = b.prevY + (b.y - b.prevY) * alpha;
        g.rect((x - HITBOX_W / 2) * T, (y - HITBOX_H) * T, HITBOX_W * T, HITBOX_H * T).stroke({ width: 1.5, color: e === 'fire' ? 0xffb02e : 0x7adfff });
      }
      for (const gem of this.gems) if (gem.alive && this.seesThing(gem.seen)) g.circle(gem.x * T, gem.y * T, 0.4 * T).stroke({ width: 1, color: 0xffffff, alpha: 0.5 });
    }
    // "this one is you": a small arrow over your character for a moment
    this.markerT = Math.max(0, this.markerT - dt);
    if (this.markerT > 0 && me?.alive) {
      const x = me.body.x * T, y = (me.body.y - HITBOX_H - 0.55) * T + Math.sin(this.simTime * 8) * 2;
      g.poly([x - 6, y - 6, x + 6, y - 6, x, y + 2]).fill({ color: 0xffffff, alpha: Math.min(1, this.markerT) });
    }
  }

  private drawHints(): void {
    const g = this.hints.clear();
    const W = this.app.screen.width, H = this.app.screen.height;
    const m = this.controls.move;
    if (m && this.inputEnabled) {
      // the ring under the left thumb (6.2)
      g.circle(m.anchorX, m.anchorY, 28).stroke({ width: 2, color: 0xffffff, alpha: 0.28 });
      const dx = clamp(m.x - m.anchorX, -28, 28);
      g.circle(m.anchorX + dx, m.anchorY, 10).fill({ color: 0xffffff, alpha: this.controls.dir ? 0.35 : 0.18 });
    }
    // zone hints: shown until 3 s after the first touch, then fade out (6.3)
    if (!this.showHints || !this.settings.showZones) return;
    if (this.controls.lastActivity && !this.firstActivity) this.firstActivity = this.controls.lastActivity;
    const v = this.firstActivity ? clamp(1 - ((performance.now() - this.firstActivity) / 1000 - 3), 0, 1) : 1;
    if (v <= 0) { this.showHints = false; return; }
    g.rect(0, 0, W * 0.4, H).fill({ color: 0xffffff, alpha: 0.035 * v });
    g.rect(W * 0.6, 0, W * 0.4, H).fill({ color: 0xffffff, alpha: 0.035 * v });
    const y = H * 0.82, cx = W * 0.2;
    g.moveTo(cx - 34, y).lineTo(cx + 34, y).stroke({ width: 3, color: 0xffffff, alpha: 0.4 * v });
    g.poly([cx - 44, y, cx - 32, y - 8, cx - 32, y + 8]).fill({ color: 0xffffff, alpha: 0.4 * v });
    g.poly([cx + 44, y, cx + 32, y - 8, cx + 32, y + 8]).fill({ color: 0xffffff, alpha: 0.4 * v });
    const jx = W * 0.8;
    g.poly([jx, y - 26, jx - 16, y - 6, jx + 16, y - 6]).fill({ color: 0xffffff, alpha: 0.4 * v });
    g.circle(jx, y + 12, 12).stroke({ width: 3, color: 0xffffff, alpha: 0.4 * v });
  }

  private layout = (): void => {
    const W = this.app.screen.width, H = this.app.screen.height;
    const { left, right } = this.insets;
    this.scale = Math.min((W - left - right) / (COLS * T), H / (ROWS * T));
    this.baseX = left + (W - left - right - COLS * T * this.scale) / 2;
    this.baseY = (H - ROWS * T * this.scale) / 2;
    const [outside, column, band] = this.theme.margin;
    const m = this.margins.clear().rect(0, 0, W, H).fill(this.theme.sky[1]);
    // simple temple columns in the side margins (where the thumbs rest), in the chapter's colors (9.3)
    const mw = this.baseX;
    if (mw > 8) {
      for (const side of [0, 1]) {
        const x0 = side ? W - mw : 0;
        m.rect(x0, 0, mw, H).fill(outside);
        const colX = side ? x0 + mw * 0.25 : x0 + mw * 0.35;
        m.rect(colX, 0, mw * 0.4, H).fill(column);
        m.rect(side ? colX : colX + mw * 0.4 - 3, 0, 3, H).fill({ color: this.theme.stone.mid, alpha: 0.6 });
        for (let y = 0; y < H; y += 46) m.rect(colX - 3, y, mw * 0.4 + 6, 5).fill(band);
      }
    }
  };

  // ================================================================ main loop

  private tick = (ticker: { deltaMS: number }): void => {
    if (!this.world.visible) return;
    const s = this.settings;
    const realDt = Math.min(ticker.deltaMS / 1000, 0.1);
    let simDt = realDt * s.timeScale;
    if (this.slowMo > 0) {
      this.slowMo -= realDt;
      simDt *= 0.35;
    }
    if (this.hitStop > 0) {
      this.hitStop -= realDt;
      simDt = 0;
    }
    this.acc += simDt;
    let steps = 0;
    if (this.paused) this.acc = 0;
    while (this.acc >= STEP && steps < 12) {
      this.stepSim();
      this.acc -= STEP;
      steps++;
    }
    if (steps === 12) this.acc = 0;
    const alpha = this.acc / STEP;

    this.pools.update(simDt, this.simTime);
    this.drawDoors(simDt);
    this.drawMechs(simDt);
    this.drawTide(simDt);
    this.drawGems();
    this.drawReveal(realDt);
    for (const e of ELEMS) this.drawHero(this.heroes[e], alpha, simDt);
    this.drawFlames(simDt);
    this.trails.update(simDt);
    this.dust.update(simDt);
    if (s.scenery) {
      this.heartGlow += (this.heartTarget - this.heartGlow) * Math.min(1, realDt * 1.5);
      drawScenery(this.scenery, this.theme, this.simTime, this.heartGlow);
      for (this.airDue += realDt * this.theme.air.rate; this.airDue >= 1; this.airDue--) this.air.emit(airParticle(this.theme));
      this.air.update(realDt);
    }
    this.fx.update(simDt);
    for (const lg of this.liquidGlows) {
      lg.s.visible = s.lighting && s.liquidGlow;
      const base = lg.kind === 'lava' ? 0.42 : lg.kind === 'water' ? 0.2 : 0.3;
      lg.s.alpha = base + Math.sin(this.simTime * (lg.kind === 'lava' ? 1.7 : 3) + lg.seed) * 0.05;
    }
    this.drawDebug(realDt, alpha);

    // camera: shake, landing kick, zoom pulse (kept small: the whole level must stay visible)
    let ox = 0, oy = 0;
    if (this.shakeT > 0) {
      this.shakeT -= realDt;
      const amp = this.shakePow * T * this.scale * 0.35 * s.shakeAmount * Math.max(0, this.shakeT / this.shakeDur);
      ox = (Math.random() * 2 - 1) * amp;
      oy = (Math.random() * 2 - 1) * amp;
    }
    this.bumpY *= Math.exp(-realDt * 16);
    this.zoomK *= Math.exp(-realDt * 7);
    const z = 1 + this.zoomK;
    this.world.scale.set(this.scale * z);
    this.world.position.set(this.baseX - (COLS * T * this.scale * (z - 1)) / 2 + ox, this.baseY - (ROWS * T * this.scale * (z - 1)) / 2 + oy + this.bumpY);
    if (this.view.zoom !== 1 || this.view.panX || this.view.panY) {
      const zs = this.scale * this.view.zoom;
      this.world.scale.set(zs);
      this.world.position.set(this.baseX - (COLS * T * this.scale * (this.view.zoom - 1)) / 2 + this.view.panX, this.baseY - (ROWS * T * this.scale * (this.view.zoom - 1)) / 2 + this.view.panY);
    }
    if (s.closeup && this.controlled) {
      // debug only: 4× zoom centered on your character
      const me = this.heroes[this.controlled].view;
      const zs = this.scale * 4;
      this.world.scale.set(zs);
      this.world.position.set(this.app.screen.width / 2 - me.x * zs + ox, this.app.screen.height * 0.62 - me.y * zs + oy);
    }

    const W = this.app.screen.width, H = this.app.screen.height;
    this.flashA = Math.max(0, this.flashA - realDt * 1.6);
    this.screenFx.clear();
    if (this.flashA > 0) this.screenFx.rect(0, 0, W, H).fill({ color: 0xffffff, alpha: this.flashA });
    this.drawHints();

    this.frames++;
    const now = performance.now();
    if (now - this.fpsT >= 500) {
      this.fps = (this.frames * 1000) / (now - this.fpsT);
      this.frames = 0;
      this.fpsT = now;
    }
  };

  get particleCount(): number {
    return this.fx.count + this.dust.count + this.trails.count;
  }
}
