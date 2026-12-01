// The website's heroes (docs/WEBSITE_DESIGN.md section 5): Hot Boy and Cool Girl drawn by the game's own code
// (CharacterView, the hair chains and the main screen's portrait light), each into its own small canvas, so they
// look exactly as in the game. The 3D page puts each canvas on a card standing in its scene.
// Timing follows the main screen (src/render/title.ts): tap him and he ignites, tap her and she flips her hair.
import { Application, Container, Graphics } from 'pixi.js';
import type { Elem } from '../game/level';
import { CharacterView, IGNITE_S, igniteFlare, type Pose } from '../render/character';
import { COOL_HAIR, HOT_BAND, HOT_BAND_LOW, HairChain, drawBand } from '../render/hair';
import { ParticleSystem, makeGlowTexture } from '../render/particles';
import { portraitLight } from '../render/title';

const FIRE_FX = [0xfff0c2, 0xffb02e, 0xff6a1a];
const WATER_FX = [0xe4faff, 0x7adfff, 0x1fa3ff];
const FLIP_HOLD_S = 5;

/** The card's size in world px (the character is ~48 px tall) and where the feet are on it. */
export const CARD = { w: 100, h: 112, feetX: 50, feetY: 104 };

export class HeroCanvas {
  readonly app = new Application();
  private readonly holder = new Container();
  private readonly lit = new Container();
  private readonly view: CharacterView;
  private readonly hairG = new Graphics();
  private readonly hair: HairChain;
  private readonly hair2: HairChain | null;
  private readonly fx = new ParticleSystem(makeGlowTexture(64), 400);
  private time = Math.random() * 10;
  private idle = 0;
  private igniteT = -1;
  private victory = -1;
  private sx = 1;
  private sy = 1;
  private vsy = 0;
  private excite = 0;
  private auraT = 0;
  private hairReset = true;

  private constructor(readonly elem: Elem, k: number) {
    this.view = new CharacterView(elem);
    this.view.trailHair = true;
    this.view.facing = elem === 'fire' ? 1 : -1; // both face the middle
    this.hair = new HairChain(elem === 'water' ? COOL_HAIR : HOT_BAND);
    this.hair2 = elem === 'water' ? null : new HairChain(HOT_BAND_LOW);
    this.lit.addChild(this.hairG, this.view);
    const light = portraitLight([elem === 'fire' ? 1 : -1, -0.9], 0xffd9a0, elem === 'fire' ? 0xff8a2a : 0x5fd0ff);
    (light.resources.portrait as { uniforms: { uReach: number } }).uniforms.uReach = 5.5 * k;
    this.lit.filters = [light];
    this.holder.addChild(this.lit, this.fx.view);
    this.holder.scale.set(k);
    this.holder.position.set(CARD.feetX * k, CARD.feetY * k);
  }

  /** k = canvas px per world px. */
  static async create(elem: Elem, k = 4): Promise<HeroCanvas> {
    const h = new HeroCanvas(elem, k);
    await h.app.init({
      width: CARD.w * k, height: CARD.h * k, backgroundAlpha: 0, antialias: true, autoStart: false,
      preference: 'webgl', resolution: 1, preserveDrawingBuffer: true,
    });
    h.app.stage.addChild(h.holder);
    return h;
  }

  get canvas(): HTMLCanvasElement {
    return this.app.canvas;
  }

  /** Is he ignited / are her glasses down right now (0..1)? Lets the 3D scene light up with it. */
  get glow(): number {
    return this.excite;
  }

  /** He ignites, she flips her hair (as on the game's main screen). */
  tap(): void {
    this.idle = 0;
    if (this.elem === 'fire') {
      if (this.igniteT >= 0 && this.igniteT < 1) return;
      this.igniteT = 0;
      this.sy = 1.15; this.sx = 0.88; this.vsy = 0;
      this.excite = 1;
      const top = this.view.headPoint(0, -12);
      this.fx.emit({ x: top.x, y: top.y, count: 34, colors: FIRE_FX, speed: [120, 320], life: [0.3, 1.1], size: [3, 7], angle: -Math.PI / 2, spread: 0.7, gravity: 160 });
    } else {
      this.victory = 0;
      this.fx.emit({ x: 0, y: -30, count: 14, colors: WATER_FX, speed: [60, 190], life: [0.3, 0.8], size: [3, 7], angle: -Math.PI / 2, spread: 1.4, gravity: 240 });
    }
  }

  /** Move the animation on and draw it into the canvas. */
  update(dt: number): void {
    this.step(dt);
    this.draw(dt);
    this.fx.update(dt);
    this.app.render();
  }

  private step(dt: number): void {
    this.time += dt;
    this.excite = Math.max(0, this.excite - dt * 1.2);
    if (this.igniteT >= 0) {
      this.igniteT += dt;
      this.excite = Math.max(this.excite, igniteFlare(this.igniteT));
      if (this.igniteT >= IGNITE_S) { this.igniteT = -1; this.idle = 0; }
    } else this.idle += dt;
    if (this.victory >= 0) {
      this.victory += dt;
      if (this.victory > FLIP_HOLD_S) { this.victory = -1; this.idle = 0; }
    }
    this.vsy += (1 - this.sy) * 260 * dt;
    this.vsy *= Math.exp(-dt * 14);
    this.sy += this.vsy * dt;
    this.sx = 1 / Math.max(0.5, this.sy);
  }

  private draw(dt: number): void {
    const ignite = this.igniteT >= 0 ? igniteFlare(this.igniteT) : 0;
    const pose: Pose = {
      time: this.time, speed: 0, grounded: true, vy: 0, runPhase: 0, ignite,
      idle: this.idle, animate: true, danger: 0, whiten: 0, excite: this.excite,
      victory: this.victory < 0 ? -1 : Math.min(this.victory, 0.6), // hold the pose once the glasses are down
    };
    const v = this.view;
    v.sx = this.sx;
    v.sy = this.sy;
    v.draw(pose);
    if (this.elem === 'water') {
      const root = v.headPoint(-7.5, -2.5);
      if (this.hairReset) this.hair.reset(root.x, root.y, v.facing);
      this.hair.update(root.x, root.y, v.facing, dt, this.time, 0);
      const g = this.hairG.clear();
      this.hair.ribbon(g, 7.5, 1.6, 0x1fa3ff);
      this.hair.ribbon(g, 3, 0.6, 0x7adfff, 0.55);
      this.hair.line(g, 1, 8, 1.1, 0xe4faff, 0.7, 1.5);
    } else if (this.hair2) {
      drawBand(this.hair, this.hair2, v, this.hairReset, dt, this.time, 0, this.hairG.clear());
    }
    this.hairReset = false;
    // embers from his flame crown (thick while he ignites), droplets from the tip of her hair
    this.auraT -= dt;
    if (this.auraT > 0) return;
    const tip = this.elem === 'fire' ? v.headPoint((Math.random() - 0.5) * 14, -14 - ignite * 14) : this.hair.tip();
    if (this.elem === 'fire') {
      this.auraT = ignite > 0 ? 0.03 : 0.11;
      this.fx.emit({ x: tip.x, y: tip.y, count: 1, colors: FIRE_FX, speed: ignite > 0 ? [60, 140] : [20, 50], life: [0.5, 1.1], size: [3, 6], angle: -Math.PI / 2, spread: 0.5, gravity: -60 });
    } else {
      this.auraT = 0.14;
      this.fx.emit({ x: tip.x, y: tip.y, count: 1, colors: WATER_FX, speed: [5, 20], life: [0.5, 0.9], size: [2, 4], angle: Math.PI / 2, spread: 0.6, gravity: 140, alpha: 0.8 });
    }
  }
}
