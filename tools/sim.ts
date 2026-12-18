// A headless copy of one level being played: the real physics (body.ts) and mechanisms
// (mechanisms.ts), stepped in the same order as src/play/stage.ts, with no drawing.
// Both characters are driven by a written solution (tools/routes.ts), so `npm run check:routes`
// proves every level can be won (decision log 2026-10-21: the checker alone can't see that).
import { Body, HITBOX_H, HITBOX_W, NO_INPUT, STEP, derive, touching, type Input } from '../src/game/body.ts';
import { ROWS, Level, parseLevel, type Elem, type Liquid, type Rect } from '../src/game/level.ts';
import { CARVING_LIGHT, Mechanisms, carvingDistance, type MechDef, type MechEvent, type Pattern, type Tide } from '../src/game/mechanisms.ts';
import { defaults } from '../src/game/settings.ts';

const { phys } = derive(defaults());
const ELEMS: Elem[] = ['fire', 'water'];
const DEADLY: Record<Elem, Liquid[]> = { fire: ['water', 'poison'], water: ['lava', 'poison'] };
const feetOf = (b: Body) => ({ left: b.left, right: b.right, y: b.y, vx: b.vx, grounded: b.grounded });

export class World {
  readonly level: Level;
  readonly mech: Mechanisms;
  readonly body: Record<Elem, Body> = { fire: new Body(), water: new Body() };
  readonly doors: Partial<Record<Elem, { x: number; y: number }>>;
  gems: { x: number; y: number; elem: Elem; alive: boolean }[];
  time = 0;
  dead: string | null = null;
  flags = new Set<string>();

  /** Every symbol stone stepped on, in order (for traces). */
  stoneLog: string[] = [];
  /** Which carvings lit up (someone came close enough), by index in mech.carvings. */
  carvingsSeen = new Set<number>();
  /** Don't touch (16.7): a clear overlap bursts both. One "screen" here, so the true overlap counts (T2). */
  apart = false;

  private readonly spawn: Record<Elem, { x: number; y: number }>;

  constructor(rows: readonly string[], mechs: MechDef[], pattern?: Pattern, tide?: Tide) {
    const data = parseLevel(rows, mechs, undefined, pattern);
    this.spawn = data.spawn;
    this.level = new Level(data);
    this.mech = new Mechanisms(mechs, pattern, tide);
    this.level.dynamic = this.mech.solids;
    this.doors = data.doors;
    this.gems = data.gems.map((g) => ({ ...g, alive: true }));
    for (const e of ELEMS) this.body[e].place(data.spawn[e].x, data.spawn[e].y);
  }

  atDoor(e: Elem): boolean {
    const d = this.doors[e], b = this.body[e];
    return !!d && b.grounded && Math.abs(b.x - d.x) < 0.45 && Math.abs(b.y - d.y) < 0.15;
  }

  gate(i: number): number { return this.mech.gates[i].open; }
  /** How many animals of the password are entered so far. */
  entered(): number { return this.mech.vault?.entered.length ?? 0; }
  solved(): boolean { return !!this.mech.vault?.solved; }
  plat(i: number): number { return this.mech.platforms[i].p; }
  /** The rising tide (16.7): where its surface is now (y in tiles). */
  tideY(): number { return this.mech.tide!.y; }
  /** Timed switch `i` (16.7): seconds left on its clock (full while someone stands on it, 0 = off). */
  timer(i: number): number { return this.mech.timers[i].left; }
  /** Crumbling block `i` (16.7): fallen and not back yet? */
  gone(i: number): boolean { return this.mech.crumbleGone(i); }
  /** Push box `i` (16.7): its middle x, and the y of its bottom (= the floor it rests on). */
  box(i: number): { x: number; y: number; resting: boolean } { const b = this.mech.boxes[i]; return { x: b.x + 0.5, y: b.y + 1, resting: b.grounded }; }

  step(input: Record<Elem, Input>): void {
    this.time += STEP;
    this.stepMechanisms();
    if (this.dead) return;
    for (const e of ELEMS) {
      const b = this.body[e];
      b.step(input[e], this.level, phys);
      // push boxes (16.7, B1): walking into a box's side pushes it, right after the hero's own step (as in stage.ts)
      if (this.mech.boxes.length) this.mech.push(e, b, input[e].dir, this.level, [this.body[e === 'fire' ? 'water' : 'fire']], STEP, this.time * 1000, []);
      if (b.grounded) {
        const under = this.level.liquidUnder(b.left, b.right, b.y);
        for (const k of DEADLY[e]) if (under[k] >= HITBOX_W * 0.35) return this.die(e, `fell in ${k} at x ${b.x.toFixed(1)}`);
      }
      if (b.y > ROWS + 2) return this.die(e, 'fell out of the level');
      if (this.mech.tideCovers(b.y)) return this.die(e, `was caught by the rising tide at x ${b.x.toFixed(1)}`);
      for (const g of this.gems) {
        if (!g.alive || g.elem !== e) continue;
        const cx = Math.min(Math.max(g.x, b.left), b.right), cy = Math.min(Math.max(g.y, b.top), b.y);
        if (Math.hypot(g.x - cx, g.y - cy) < 0.4) g.alive = false;
      }
    }
    if (this.apart && touching(this.body.fire, this.body.water)) {
      return this.die('fire', `touched Cool Girl at x ${this.body.fire.x.toFixed(1)}: both burst into steam`);
    }
    this.mech.updateLevers(ELEMS.map((e) => ({ key: e, feet: feetOf(this.body[e]) })), this.time * 1000, []);
    this.mech.carvings.forEach((c, i) => {
      // a clear margin inside the real lighting distance, so a player a little off the robot's line still lights it
      if (ELEMS.some((e) => carvingDistance(c.def, this.body[e].x, this.body[e].y) < CARVING_LIGHT - 0.6)) this.carvingsSeen.add(i);
    });
    const events: MechEvent[] = [];
    this.mech.updateStones(ELEMS.map((e) => ({ key: e, feet: feetOf(this.body[e]) })), this.time * 1000, events);
    for (const ev of events) {
      if (ev.k === 'stone') this.stoneLog.push(`${this.mech.stones[ev.i].def.animal}${ev.ok ? '' : ' (wrong: reset)'}`);
    }
  }

  private stepMechanisms(): void {
    const m = this.mech;
    const events: MechEvent[] = [];
    const heroes = ELEMS.map((e) => this.body[e]);
    // the tide starts when the first character moves (V2)
    if (m.tide && !m.tide.running && ELEMS.some((e) => Math.abs(this.body[e].x - this.spawn[e].x) > 0.05 || this.body[e].y < this.spawn[e].y - 0.1)) m.startTide(events);
    m.updateButtons(heroes.map(feetOf), events);
    if (m.crumbles.length) m.updateCrumbles(this.dead ? [] : heroes.map(feetOf), heroes, STEP, this.time * 1000, events);
    const riding = heroes.map((b) => m.platformUnder(feetOf(b)));
    const onBox = heroes.map((b) => m.boxUnder(feetOf(b)));
    const crush = (r: Rect) => {
      ELEMS.forEach((e) => {
        const b = this.body[e];
        if (r.x0 < b.right && r.x1 > b.left && r.y0 < b.y && r.y1 > b.top) this.die(e, 'crushed by a gate');
      });
    };
    m.update(STEP, crush, events);
    m.updateBoxes(this.level, STEP, ELEMS, heroes, events);
    m.carryOnBoxes(heroes, onBox, this.level);
    heroes.forEach((b, i) => {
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
      for (const pl of m.platforms) {
        const r = pl.rect;
        if (!(r.x0 < b.right && r.x1 > b.left && r.y0 < b.y && r.y1 > b.top)) continue;
        if (b.y - HITBOX_H / 2 < (r.y0 + r.y1) / 2) b.y = r.y0 - 1e-4;
        else b.y = r.y1 + HITBOX_H + 1e-4;
        b.prevY = b.y;
      }
    });
  }

  private die(e: Elem, why: string): void {
    if (!this.dead) this.dead = `${e === 'fire' ? 'Hot Boy' : 'Cool Girl'} ${why} (t=${this.time.toFixed(2)})`;
  }
}

// ---------------------------------------------------------------- the solution language

/** One instruction for one character. `run` gives this step's input, or null when the instruction is done. */
export interface Cmd { what: string; run(w: World, b: Body, e: Elem): Input | null }

const idle = (): Input => NO_INPUT;
const toward = (b: Body, x: number, slack = 0.12): -1 | 0 | 1 => (Math.abs(x - b.x) <= slack ? 0 : x > b.x ? 1 : -1);

/** Walk (or ride a fall) to x and stop there. */
export function to(x: number): Cmd {
  return {
    what: `walk to ${x}`,
    run: (_w, b) => {
      const dx = x - b.x;
      // stop early enough that braking lands us on the spot
      const brake = (b.vx * b.vx) / (2 * phys.decel) + 0.05;
      if (Math.abs(dx) < 0.15 && Math.abs(b.vx) < 0.3 && b.grounded) return null;
      if (Math.sign(dx) === Math.sign(b.vx) && Math.abs(dx) <= brake) return idle();
      return { dir: dx > 0 ? 1 : -1, jumpPressed: false, jumpHeld: false };
    },
  };
}

/**
 * Jump and steer toward x until landing. `at`: keep running toward x and take off once past `at`
 * (a running jump). `hold`: seconds the jump is held (default: the whole jump = full height).
 */
export function jump(x: number, opt: { at?: number; hold?: number } = {}): Cmd {
  let started = -1;
  let air = false;
  return {
    what: `jump to ${x}${opt.at !== undefined ? ` from ${opt.at}` : ''}`,
    run: (w, b) => {
      if (started < 0) {
        const dir = x > b.x ? 1 : -1;
        if (opt.at !== undefined && (dir > 0 ? b.x < opt.at : b.x > opt.at)) return { dir, jumpPressed: false, jumpHeld: false };
        if (!b.grounded) return idle();
        started = w.time;
        return { dir: toward(b, x), jumpPressed: true, jumpHeld: true };
      }
      if (!b.grounded) air = true;
      if (air && b.grounded) return null;
      if (!air && w.time - started > 0.3) return null; // never left the ground (bumped a ceiling?)
      const held = opt.hold === undefined || w.time - started < opt.hold;
      return { dir: toward(b, x), jumpPressed: false, jumpHeld: held };
    },
  };
}

/** Stand still until something is true. */
export function until(what: string, ok: (w: World) => boolean): Cmd {
  return { what: `wait until ${what}`, run: (w) => (ok(w) ? null : idle()) };
}
/** Stand still for a moment. */
export function pause(s: number): Cmd {
  let t0 = -1;
  return { what: `wait ${s}s`, run: (w) => { if (t0 < 0) t0 = w.time; return w.time - t0 >= s ? null : idle(); } };
}
/** Tell the partner something happened ("I'm on the button"). */
export function say(flag: string): Cmd {
  return { what: `say ${flag}`, run: (w) => { w.flags.add(flag); return null; } };
}
export const heard = (flag: string): Cmd => until(`heard "${flag}"`, (w) => w.flags.has(flag));
export const gateOpen = (i: number): Cmd => until(`gate ${i} open`, (w) => w.gate(i) >= 0.999);
export const gateShut = (i: number): Cmd => until(`gate ${i} shut`, (w) => w.gate(i) <= 0.001);
export const platAt = (i: number, p: 0 | 1): Cmd => until(`platform ${i} at ${p}`, (w) => w.plat(i) === p);
/**
 * Push box `i` (16.7, B1) until its middle reaches x: walk toward that side and keep walking into the box. Stand
 * on the far side of the box first (with `to`). Done when it gets there, or once it tips off a ledge or into a pool.
 */
export function push(i: number, x: number): Cmd {
  let dir = 0;
  return {
    what: `push box ${i} to ${x}`,
    run: (w) => {
      const b = w.box(i);
      if (!dir) dir = x > b.x ? 1 : -1;
      if ((dir > 0 ? b.x >= x - 0.015 : b.x <= x + 0.015) || !b.resting) return null;
      return { dir: dir as 1 | -1, jumpPressed: false, jumpHeld: false };
    },
  };
}
/** Wait until push box `i` rests with its middle near x (and, given y, its bottom on that floor). */
export const boxAt = (i: number, x: number, y?: number): Cmd =>
  until(`box ${i} rests at ${x}${y !== undefined ? `,${y}` : ''}`, (w) => { const b = w.box(i); return b.resting && Math.abs(b.x - x) < 0.05 && (y === undefined || Math.abs(b.y - y) < 0.05); });

/** Wait until `n` animals of the password are entered (taking turns at the vault, G8). */
export const enteredAt = (n: number): Cmd => until(`${n} animal(s) entered`, (w) => w.entered() >= n || w.solved());

export type Route = Record<Elem, Cmd[]>;

export interface Result { won: boolean; time: number; gems: string; why: string; trace: string[]; world: World }

/** Play the level with the solution. Wins when both stand in their doors at the same time. */
export function play(rows: readonly string[], mechs: MechDef[], route: Route, opt: { trace?: boolean; limit?: number; pattern?: Pattern; apart?: boolean; goal?: (w: World) => boolean; cut?: number; tide?: Tide; rush?: number; boxSlow?: number; setup?: (w: World) => void } = {}): Result {
  const w = new World(rows, mechs, opt.pattern, opt.tide);
  opt.setup?.(w); // test rooms: put the heroes where a test starts
  w.mech.boxSpeed = defaults().boxSpeed * (opt.boxSlow ?? 1); // the slow-pusher test (16.7, B7): boxes this many times as fast
  w.mech.tideRush = opt.rush ?? 1; // the spare-time test (16.7, V5): the tide rises this many times faster
  w.apart = !!opt.apart;
  w.mech.timerCut = opt.cut ?? 0; // the lag test (16.7, S5): every timed switch runs this much short
  const pc: Record<Elem, number> = { fire: 0, water: 0 };
  const since: Record<Elem, number> = { fire: 0, water: 0 };
  const trace: string[] = [];
  const limit = opt.limit ?? 180;
  const gemText = () => `${w.gems.filter((g) => !g.alive).length}/${w.gems.length}`;
  const where = (e: Elem) => `${w.body[e].x.toFixed(2)},${w.body[e].y.toFixed(2)}`;
  let lastTrace = -1;
  while (w.time < limit) {
    const input = { fire: NO_INPUT, water: NO_INPUT } as Record<Elem, Input>;
    for (const e of ELEMS) {
      const list = route[e];
      for (let guard = 0; guard < 20 && pc[e] < list.length; guard++) {
        const got = list[pc[e]].run(w, w.body[e], e);
        if (got) { input[e] = got; break; }
        if (opt.trace) trace.push(`${w.time.toFixed(2)}  ${e} done: ${list[pc[e]].what}  @ ${where(e)}`);
        pc[e]++;
        since[e] = w.time;
      }
      if (pc[e] < list.length && w.time - since[e] > 20) {
        return { won: false, time: w.time, gems: gemText(), why: `${e} stuck on "${list[pc[e]].what}" at ${where(e)}`, trace, world: w };
      }
    }
    w.step(input);
    if (opt.trace && Math.floor(w.time * 4) !== lastTrace) {
      lastTrace = Math.floor(w.time * 4);
      trace.push(`${w.time.toFixed(2)}  fire ${where('fire')}  water ${where('water')}  gates ${w.mech.gates.map((g) => g.open.toFixed(2))}  plats ${w.mech.platforms.map((p) => p.p.toFixed(2))}${w.mech.tide ? `  tide ${w.mech.tide.y.toFixed(2)}` : ''}${w.mech.timers.length ? `  timers ${w.mech.timers.map((t) => t.left.toFixed(1))}` : ''}${w.mech.crumbles.length ? `  crumble ${w.mech.crumbles.map((c) => (c.t < 0 ? '#' : w.mech.crumbleGone(w.mech.crumbles.indexOf(c)) ? '.' : '~')).join('')}` : ''}${w.mech.boxes.length ? `  boxes ${w.mech.boxes.map((b) => `${b.x.toFixed(2)},${b.y.toFixed(2)}`).join(' ')}` : ''}${w.mech.vault ? `  code ${w.entered()}/${w.mech.vault.pattern.code.length} ${w.stoneLog.join(',')}` : ''}`);
    }
    if (w.dead) return { won: false, time: w.time, gems: gemText(), why: w.dead, trace, world: w };
    if (pc.fire >= route.fire.length && pc.water >= route.water.length && (opt.goal ? opt.goal(w) : w.atDoor('fire') && w.atDoor('water'))) {
      return { won: true, time: w.time, gems: gemText(), why: '', trace, world: w };
    }
  }
  return { won: false, time: w.time, gems: gemText(), why: `time ran out: fire step ${pc.fire}/${route.fire.length} @ ${where('fire')}, water step ${pc.water}/${route.water.length} @ ${where('water')}`, trace, world: w };
}
