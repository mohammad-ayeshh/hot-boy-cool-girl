// The website's 3D hero scene (docs/WEBSITE_DESIGN.md section 5): two floating temple stones, a turning gold rune,
// sparks on his side and droplets on hers, coloured light, and the game's own Hot Boy and Cool Girl (heroes.ts)
// standing on the stones as cards that always face you. Loaded only after the page's text and buttons are up.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { CARD, HeroCanvas } from './heroes';

const GOLD = 0xe3b04b;
const U = 2.0 / 48; // 3D units per game px: the ~48 px tall character is 2 units tall

export interface SceneOptions {
  /** The phone's "reduce motion" setting: no camera moves, no bobbing. */
  reduced: boolean;
  /** Keep full quality even when frames are slow (the story video recorder steps time by hand). */
  fixedQuality?: boolean;
  /** Highest pixel ratio to render at (default 2; the 2K story video uses more). */
  maxPixelRatio?: number;
  /** Canvas px per game px for the heroes' drawings (default 4; sharper for big video frames). */
  heroScale?: number;
}

/** Lets a page make the heroes react without a tap (the story video, docs/social/story-live.html). */
export interface SceneControls {
  /** 0 = Hot Boy ignites, 1 = Cool Girl flips her hair */
  tap(hero: 0 | 1): void;
}

/** Starts the scene in `host` (which it fills). Resolves once the first frame is drawn. */
export async function startScene(host: HTMLElement, opts: SceneOptions): Promise<SceneControls> {
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  let ratio = Math.min(devicePixelRatio, opts.maxPixelRatio ?? 2);
  renderer.setPixelRatio(ratio);
  host.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0a1211);
  scene.fog = new THREE.Fog(0x0a1211, 9, 18);
  const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 50);

  // stepped cartoon shading: three light bands
  const steps = new THREE.DataTexture(new Uint8Array([90, 170, 255]), 3, 1, THREE.RedFormat);
  steps.minFilter = steps.magFilter = THREE.NearestFilter;
  steps.needsUpdate = true;
  const toon = (color: number, glow = 0) => new THREE.MeshToonMaterial({ color, gradientMap: steps, emissive: color, emissiveIntensity: glow });

  scene.add(new THREE.HemisphereLight(0x9fd8c8, 0x0a1211, 0.9));
  const key = new THREE.DirectionalLight(0xfff4e0, 1.4);
  key.position.set(1, 5, 6);
  scene.add(key);
  const warm = new THREE.PointLight(0xff7a2a, 9, 7, 1.6);
  warm.position.set(-1.6, 1.6, 1.0);
  const cool = new THREE.PointLight(0x3fb8ff, 9, 7, 1.6);
  cool.position.set(1.6, 1.6, 1.0);
  scene.add(warm, cool);

  // two floating temple stones
  const stone = (x: number, y: number) => {
    const g = new THREE.Group();
    const s = new THREE.Mesh(new RoundedBoxGeometry(1.7, 0.42, 1.3, 4, 0.1), toon(0x2e3d39));
    s.position.y = -0.21;
    const edge = new THREE.Mesh(new RoundedBoxGeometry(1.74, 0.06, 1.34, 2, 0.03), toon(0x55695f));
    edge.position.y = -0.02;
    const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.42, 32), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.45 }));
    shadow.rotation.x = -Math.PI / 2;
    shadow.scale.y = 0.45;
    shadow.position.y = 0.012;
    g.add(s, edge, shadow);
    g.position.set(x, y, 0);
    scene.add(g);
    return g;
  };
  const stones = [stone(-1.45, 0.45), stone(1.45, 0.3)];
  const stoneY = [0.45, 0.3];
  // the gold rune between them (the game's shared colour)
  const rune = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.035, 8, 40), toon(GOLD, 1.1));
  const runeIn = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.03, 3, 3), toon(GOLD, 1.1));
  rune.position.set(0, 1.9, -0.8);
  runeIn.position.copy(rune.position);
  scene.add(rune, runeIn);

  // the heroes, drawn by the game's own code
  const k = opts.heroScale ?? 4;
  const heroes = await Promise.all([HeroCanvas.create('fire', k), HeroCanvas.create('water', k)]);
  const cards = heroes.map((h) => {
    const tex = new THREE.CanvasTexture(h.canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false, depthWrite: false });
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(CARD.w * U, CARD.h * U), mat);
    plane.geometry.translate((CARD.w / 2 - CARD.feetX) * U, (CARD.feetY - CARD.h / 2) * U, 0); // feet at the card's origin
    scene.add(plane);
    return { plane, tex, hero: h };
  });

  // floating embers (his side), droplets (hers), gold dust (middle)
  const dot = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const x = c.getContext('2d')!;
    const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, '#fff');
    g.addColorStop(0.35, 'rgba(255,255,255,.8)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g;
    x.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  })();
  const cloud = (n: number, color: number, size: number, x0: number, w: number, vel: number) => {
    const pos = new Float32Array(n * 3), seed = Float32Array.from({ length: n }, Math.random);
    for (let i = 0; i < n; i++) {
      pos[i * 3] = x0 + Math.random() * w;
      pos[i * 3 + 1] = Math.random() * 4.5;
      pos[i * 3 + 2] = -1.5 + Math.random() * 2.5;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    scene.add(new THREE.Points(geo, new THREE.PointsMaterial({ color, size, map: dot, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })));
    return (t: number, dt: number) => {
      for (let i = 0; i < n; i++) {
        const k = i * 3;
        pos[k + 1] += vel * dt * (0.6 + seed[i]);
        pos[k] += Math.sin(t * 1.5 + seed[i] * 9) * dt * 0.15;
        if (pos[k + 1] > 4.6) pos[k + 1] = 0;
      }
      geo.attributes.position.needsUpdate = true;
    };
  };
  const air = [cloud(70, 0xff8a2a, 0.11, -3.8, 2.6, 0.6), cloud(50, 0xffd27a, 0.06, -3.6, 2.4, 0.9),
    cloud(70, 0x5fc8ff, 0.1, 1.2, 2.6, 0.35), cloud(30, 0xe4faff, 0.06, 1.2, 2.4, 0.5), cloud(40, GOLD, 0.05, -0.9, 1.8, 0.15)];

  // glow for the flames, the rune and the sparks (switched off on slow phones)
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.4, 0.45, 0.92);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  // sizing: the scene fills the host; on a tall phone screen the camera steps back to fit both heroes
  let tall = false;
  const resize = () => {
    const w = host.clientWidth, h = host.clientHeight;
    tall = w / h < 0.8;
    camera.aspect = w / h;
    camera.fov = tall ? 58 : 36;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
    composer.setSize(w, h);
  };
  new ResizeObserver(resize).observe(host);
  resize();

  // tapping a hero: he ignites, she flips her hair (only where the character is, not the empty card around it)
  const ray = new THREE.Raycaster(), ptr = new THREE.Vector2(), look = new THREE.Vector2();
  host.parentElement!.addEventListener('pointermove', (e) => {
    const r = host.getBoundingClientRect();
    look.set(((e.clientX - r.left) / r.width) * 2 - 1, ((e.clientY - r.top) / r.height) * 2 - 1);
  });
  host.parentElement!.addEventListener('pointerdown', (e) => {
    if ((e.target as HTMLElement).closest('a, button')) return;
    const r = host.getBoundingClientRect();
    ptr.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ptr, camera);
    const hit = ray.intersectObjects(cards.map((c) => c.plane))[0];
    if (!hit?.uv || Math.abs(hit.uv.x - CARD.feetX / CARD.w) > 0.25 || hit.uv.y < 0.05 || hit.uv.y > 0.6) return;
    cards.find((c) => c.plane === hit.object)?.hero.tap();
  });

  // runs only while the scene is on screen and the tab is visible (saves battery)
  const clock = new THREE.Clock();
  let onScreen = true, slow = 0, frames = 0, lowQuality = false;
  const tick = () => {
    const dt = Math.min(0.05, clock.getDelta()), t = clock.elapsedTime;
    // quality: if the phone can't keep up for a while, drop the glow and render fewer pixels
    if (!lowQuality && !opts.fixedQuality && ++frames > 30) {
      slow = slow * 0.95 + (dt > 0.028 ? 1 : 0) * 0.05;
      if (slow > 0.5) {
        lowQuality = true;
        bloom.enabled = false;
        ratio = Math.min(ratio, 1);
        renderer.setPixelRatio(ratio);
        resize();
      }
    }
    const m = opts.reduced ? 0 : 1;
    camera.position.set((look.x * 0.8 + Math.sin(t * 0.3) * 0.25) * m, 2.0 - look.y * 0.3 * m, tall ? 9.2 : 9.8);
    camera.lookAt(0, tall ? 1.35 : 1.25, 0);
    stones.forEach((s, i) => { s.position.set((i ? 1 : -1) * (tall ? 1.12 : 1.45), stoneY[i] + Math.sin(t * 1.1 + i * 1.6) * 0.08 * m, 0); }); // closer together on a tall screen
    rune.rotation.y = t * 0.8;
    runeIn.rotation.z = -t * 0.6;
    rune.position.y = runeIn.position.y = 1.9 + Math.sin(t * 1.4) * 0.1 * m;
    cards.forEach((c, i) => {
      c.plane.position.set(stones[i].position.x, stones[i].position.y, 0.1);
      c.plane.rotation.y = Math.atan2(camera.position.x - c.plane.position.x, camera.position.z - c.plane.position.z);
      c.hero.update(dt);
      c.tex.needsUpdate = true;
    });
    warm.intensity = 9 + heroes[0].glow * 25 + Math.sin(t * 13) * 1.2 * m;
    if (m) air.forEach((f) => f(t, dt));
    composer.render();
  };
  const run = () => renderer.setAnimationLoop(onScreen && !document.hidden ? tick : null);
  new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; clock.getDelta(); run(); }).observe(host);
  document.addEventListener('visibilitychange', () => { clock.getDelta(); run(); });
  tick();
  run();
  return { tap: (i) => heroes[i].tap() };
}
