// Dev-only sheet: every hairstyle skin draft, big and at game size, standing and running (not part of the build).
import { Application, Graphics, Text } from 'pixi.js';
import { CharacterView, COOL_HAIRS, HOT_HAIRS, type HairStyle, type Pose } from '../render/character';
import type { Elem } from '../game/level';

const NAMES: Record<string, string> = {
  classic: 'Today', swept: 'Swept back', short: 'Short flames', curly: 'Curly', braid: 'Flame braid',
  ponytail: 'High ponytail', twintails: 'Twin tails', straight: 'Long straight',
};
const COL = 180, W = COL * 5 + 40;

const app = new Application();
await app.init({ width: W, height: 1100, background: 0x0d1714, antialias: true, resolution: 1 });
document.body.appendChild(app.canvas);

const views: { v: CharacterView; run: boolean }[] = [];
const label = (s: string, x: number, y: number, size = 18, color = 0xe8f2ee) => {
  const t = new Text({ text: s, style: { fill: color, fontSize: size, fontFamily: 'system-ui, sans-serif', fontWeight: '600' } });
  t.anchor.set(0.5, 0); t.position.set(x, y); app.stage.addChild(t);
};
function row(elem: Elem, styles: readonly HairStyle[], y0: number, title: string) {
  label(title, W / 2, y0, 22, elem === 'fire' ? 0xffb02e : 0x7adfff);
  styles.forEach((st, i) => {
    const cx = 20 + COL * i + COL / 2;
    const card = new Graphics().roundRect(cx - COL / 2 + 8, y0 + 36, COL - 16, 470, 14).fill(0x16241f);
    app.stage.addChild(card);
    label(NAMES[st], cx, y0 + 46, 17, st === 'classic' ? 0x9fb3ab : 0xffffff);
    const mk = (x: number, y: number, s: number, run: boolean) => {
      const v = new CharacterView(elem); v.hair = st; v.sx = v.sy = s; v.position.set(x, y);
      app.stage.addChild(v); views.push({ v, run }); return v;
    };
    mk(cx, y0 + 322, 3.7, false); // big, standing
    app.stage.addChild(new Graphics().rect(cx - COL / 2 + 16, y0 + 338, COL - 32, 1).fill(0x2c3f38));
    label('game size', cx, y0 + 346, 12, 0x7d918a);
    mk(cx - 40, y0 + 440, 1.5, false); // phone size, standing
    mk(cx + 40, y0 + 440, 1.5, true);  // phone size, running
    label('stand        run', cx, y0 + 450, 12, 0x7d918a);
  });
}
row('fire', HOT_HAIRS, 10, 'Hot Boy: hairstyles');
row('water', COOL_HAIRS, 560, 'Cool Girl: hairstyles');

let time = 0;
const draw = () => {
  for (const { v, run } of views) {
    const pose: Pose = {
      time, speed: run ? 1 : 0, grounded: true, vy: 0, runPhase: time * 12, idle: run ? 0 : 0.2, animate: true,
      danger: 0, whiten: 0, excite: run ? 1 : 0, victory: -1,
    };
    v.draw(pose);
  }
};
app.ticker.add((t) => { time += t.deltaMS / 1000; draw(); });
(window as unknown as { freeze: (s: number) => void }).freeze = (s: number) => { app.ticker.stop(); time = s; draw(); app.render(); };
