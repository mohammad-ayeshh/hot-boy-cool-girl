// The website about the game (about.html, docs/WEBSITE_DESIGN.md). The text and buttons show at once; the 3D scene
// loads afterwards in the background and fades in. Without WebGL, the glowing background stays on its own.
import '@fontsource/fredoka/500.css';
import '@fontsource/fredoka/600.css';
import './site.css';
import { FEEDBACK_FORM_URL } from './links';
import { flush, initStats, track, type StatEvent } from '../net/stats';

const root = document.documentElement;
// iPhone and iPad can't install an Android APK: "Play in your browser" becomes the main button there
const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
root.classList.toggle('ios', ios);

const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const host = document.getElementById('scene')!;
const webgl = (() => {
  try {
    return !!document.createElement('canvas').getContext('webgl2');
  } catch {
    return false;
  }
})();

const start = () =>
  import('./scene')
    .then((m) => m.startScene(host, { reduced }))
    .then(() => root.classList.add('scene-ready'))
    .catch((err) => console.warn('3D scene off:', err));

if (webgl) {
  // after the first paint, so the title and buttons never wait for the 3D
  if (document.readyState === 'complete') requestAnimationFrame(() => setTimeout(start, 0));
  else addEventListener('load', () => setTimeout(start, 0), { once: true });
}

// ---------------------------------------------------------------- sections 2–9

// pop things in as they scroll into view (once)
document.querySelectorAll<HTMLElement>('.chapters li').forEach((li, i) => li.style.setProperty('--i', String(i)));
const reveal = new IntersectionObserver((entries) => {
  for (const e of entries) {
    if (!e.isIntersecting) continue;
    e.target.classList.add('in');
    reveal.unobserve(e.target);
    e.target.querySelectorAll<HTMLElement>('[data-count]').forEach(countUp);
  }
}, { rootMargin: '0px 0px -12% 0px' });
document.querySelectorAll('.reveal, .chapters').forEach((el) => reveal.observe(el));

/** 0 → 100 levels, 0 → 13 chapters */
function countUp(el: HTMLElement): void {
  const to = Number(el.dataset.count);
  if (reduced) return;
  const t0 = performance.now(), dur = 1100;
  const step = (t: number) => {
    const u = Math.min(1, (t - t0) / dur);
    el.textContent = String(Math.round(to * (1 - (1 - u) ** 3)));
    if (u < 1) requestAnimationFrame(step);
  };
  el.textContent = '0';
  requestAnimationFrame(step);
}

// "He's fire. She's water.": the game's own heroes, drawn live while the section is on screen; tap them too
const minis = [...document.querySelectorAll<HTMLElement>('.mini[data-hero]')];
if (webgl && minis.length) {
  let heroes: { tap(): void; update(dt: number): void }[] = [];
  let visible = false, raf = 0, last = 0, loading: Promise<void> | null = null;
  const loop = (t: number) => {
    const dt = Math.min(0.05, (t - last) / 1000 || 0);
    last = t;
    heroes.forEach((h) => h.update(dt));
    raf = visible && !document.hidden ? requestAnimationFrame(loop) : 0;
  };
  const wake = () => { if (visible && !raf && heroes.length) { last = performance.now(); raf = requestAnimationFrame(loop); } };
  const load = () =>
    (loading ??= import('./heroes').then(async ({ HeroCanvas }) => {
      heroes = await Promise.all(minis.map(async (m) => {
        const h = await HeroCanvas.create(m.dataset.hero === 'fire' ? 'fire' : 'water', 4);
        m.appendChild(h.canvas);
        m.addEventListener('pointerdown', () => h.tap());
        return h;
      }));
      wake();
    }).catch((err) => console.warn('heroes off:', err)));
  new IntersectionObserver(([e]) => {
    visible = e.isIntersecting;
    if (visible) void load();
    wake();
  }, { rootMargin: '200px 0px' }).observe(minis[0].closest('.duo')!);
  document.addEventListener('visibilitychange', wake);
}

// screenshots: each tilts a little in 3D as it moves away from the middle
const shots = document.querySelector<HTMLElement>('.shots');
if (shots && !reduced) {
  const figs = [...shots.querySelectorAll<HTMLElement>('figure')];
  const tilt = () => {
    const mid = shots.scrollLeft + shots.clientWidth / 2;
    for (const f of figs) {
      const d = (f.offsetLeft + f.offsetWidth / 2 - mid) / f.offsetWidth; // -1 … 1 = one picture away
      const c = Math.max(-1, Math.min(1, d));
      f.style.setProperty('--tilt', `${(-c * 18).toFixed(1)}deg`);
      f.style.setProperty('--sc', (1 - Math.abs(c) * 0.08).toFixed(3));
    }
  };
  shots.addEventListener('scroll', () => requestAnimationFrame(tilt), { passive: true });
  addEventListener('resize', tilt);
  tilt();
}

// feedback: the owner's Google Form, once its link is set
const fb = document.getElementById('feedback-btn') as HTMLAnchorElement | null;
if (fb && FEEDBACK_FORM_URL) {
  fb.href = FEEDBACK_FORM_URL;
  fb.hidden = false;
}

// anonymous play stats (design doc 13.9): the visit and which button was pressed. Sent at once on a click,
// because the click usually leaves the page.
initStats({ app: 'site' });
track('open');
const clicks: [string, StatEvent][] = [['.play', 'site_play'], ['.dl', 'site_apk'], ['#feedback-btn', 'site_feedback']];
for (const [sel, ev] of clicks)
  document.querySelectorAll(sel).forEach((b) => b.addEventListener('click', () => { track(ev); flush(true); }));
