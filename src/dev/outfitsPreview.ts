// Dev-only sheet: every outfit skin draft, big and at game size, standing, running and falling (not part of the build).
// ?who=fire or ?who=water shows one character only; ?t=2.4 freezes the sheet at that moment and ?res=2 draws it
// sharper (for pictures).
import { Application, Graphics, Text } from 'pixi.js';
import { CharacterView, COOL_OUTFITS, HOT_OUTFITS, type Outfit, type Pose } from '../render/character';
import type { Elem } from '../game/level';

const NAMES: Record<string, string> = {
  classic: 'Today', hoodie: 'Hoodie', jacket: 'Leather jacket', jersey: 'Sports jersey', explorer: 'Explorer', armor: 'Temple armor',
  dress: 'Dress', raincoat: 'Raincoat', sailor: 'Sailor top', robe: 'Water robe',
};
type Act = 'stand' | 'run' | 'fall';
const COL = 240, ROW = 520;
const q = new URLSearchParams(location.search);
const who = q.get('who');
const rows: [Elem, readonly Outfit[], string][] = [];
if (who !== 'water') rows.push(['fire', HOT_OUTFITS, 'Hot Boy: outfits']);
if (who !== 'fire') rows.push(['water', COOL_OUTFITS, 'Cool Girl: outfits']);
const W = COL * 6 + 40;

const app = new Application();
await app.init({ width: W, height: rows.length * ROW + 10, background: 0x0d1714, antialias: true, resolution: Number(q.get('res') ?? 1), autoDensity: true, preserveDrawingBuffer: true });
document.body.appendChild(app.canvas);

const views: { v: CharacterView; act: Act }[] = [];
const label = (s: string, x: number, y: number, size = 18, color = 0xe8f2ee) => {
  const t = new Text({ text: s, style: { fill: color, fontSize: size, fontFamily: 'system-ui, sans-serif', fontWeight: '600' } });
  t.anchor.set(0.5, 0); t.position.set(x, y); app.stage.addChild(t);
};
function row(elem: Elem, fits: readonly Outfit[], y0: number, title: string) {
  label(title, W / 2, y0, 22, elem === 'fire' ? 0xffb02e : 0x7adfff);
  fits.forEach((st, i) => {
    const cx = 20 + COL * i + COL / 2;
    app.stage.addChild(new Graphics().roundRect(cx - COL / 2 + 6, y0 + 36, COL - 12, ROW - 50, 14).fill(0x16241f));
    label(NAMES[st], cx, y0 + 46, 17, st === 'classic' ? 0x9fb3ab : 0xffffff);
    const mk = (x: number, y: number, s: number, act: Act) => {
      const v = new CharacterView(elem); v.outfit = st; v.sx = v.sy = s; v.position.set(x, y);
      app.stage.addChild(v); views.push({ v, act });
    };
    mk(cx - 58, y0 + 290, 2.8, 'run'); // big (running on the left: her hair trails off the card, not over her)
    mk(cx + 58, y0 + 290, 2.8, 'stand');
    label('run                  stand', cx, y0 + 300, 12, 0x7d918a);
    app.stage.addChild(new Graphics().rect(cx - COL / 2 + 16, y0 + 326, COL - 32, 1).fill(0x2c3f38));
    label('game size', cx, y0 + 334, 12, 0x7d918a);
    mk(cx - 66, y0 + 440, 1.5, 'run'); // phone size
    mk(cx + 2, y0 + 440, 1.5, 'stand');
    mk(cx + 66, y0 + 430, 1.5, 'fall');
    label('run        stand        fall', cx, y0 + 450, 12, 0x7d918a);
  });
}
rows.forEach(([elem, fits, title], i) => row(elem, fits, 10 + i * ROW, title));

let time = 0;
const draw = () => {
  for (const { v, act } of views) {
    const run = act === 'run', fall = act === 'fall';
    const pose: Pose = {
      time, speed: run ? 1 : fall ? 0.5 : 0, grounded: !fall, vy: fall ? 9 : 0, runPhase: time * 12, idle: run ? 0 : 0.2,
      animate: true, danger: 0, whiten: 0, excite: run ? 1 : 0, victory: -1,
    };
    v.draw(pose);
  }
};
app.ticker.add((t) => { time += t.deltaMS / 1000; draw(); });
/** Stops at moment s: plays the last 1.5 s in small steps first, so the cloth's springs are where they'd really be. */
const freeze = (s: number) => {
  app.ticker.stop();
  for (time = Math.max(0, s - 1.5); time < s; time += 1 / 60) draw();
  time = s; draw(); app.render();
};
(window as unknown as { freeze: (s: number) => void }).freeze = freeze;
const t0 = q.get('t');
if (t0 !== null) freeze(Number(t0));
