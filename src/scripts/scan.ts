import {
  ACESFilmicToneMapping, DirectionalLight, Group, Mesh, PerspectiveCamera, PlaneGeometry, PMREMGenerator,
  CanvasTexture, MeshBasicMaterial, Scene, ShadowMaterial, VSMShadowMap, WebGLRenderer, type MeshStandardMaterial,
} from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

const view = new URLSearchParams(location.search);
const cards = (id: string) => Array.from($(id).querySelectorAll<HTMLButtonElement>('.card'));
const selected = (id: string) => cards(id).filter(b => b.ariaPressed === 'true');
let lx = 0.74, ly = 0.2;
for (const link of document.querySelectorAll<HTMLAnchorElement>('.langs a[hreflang]')) {
  link.addEventListener('click', () => {
    link.search = new URLSearchParams({
      object: selected('objs')[0].dataset.o!, background: selected('bgs')[0].dataset.b!,
      film: selected('reel')[0].dataset.f!, scenes: selected('scenes').map(b => b.dataset.s).join(','),
      x: String(lx), y: String(ly),
    }).toString();
  });
}

function press(group: HTMLElement, on: HTMLElement) {
  group.querySelectorAll<HTMLElement>('.card').forEach((c) => c.setAttribute('aria-pressed', String(c === on)));
}
function picks(id: string, fn: (b: HTMLElement) => void) {
  const g = $(id);
  g.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('.card');
    if (b) fn(b);
  });
  return g;
}

/* ---- the bill ---- */
{
  const c = JSON.parse($('calc').textContent!);
  const p = c.price;
  const nf = new Intl.NumberFormat(c.locale);
  const fill = (s: string, n: string | number, h = '') => s.replace('{n}', String(n)).replace('{h}', h);
  const pack = (h: number) =>
    Math.min(
      p.pack3h + Math.max(0, Math.ceil((h - 3) * 4)) * p.extra15m,
      p.pack5h + Math.max(0, Math.ceil((h - 5) * 4)) * p.extra15m,
    );
  const cost = (n: number) => ({
    studio: pack(n * c.hours), movie: p.movie, stylist: p.stylist, backdrop: n * p.backdrop, edit: n * p.edit,
  });
  const total = (n: number) => Object.values(cost(n)).reduce((a, b) => a + b, 0);
  const box = $('scenes');
  const draw = () => {
    const n = box.querySelectorAll('[aria-pressed=true]').length;
    const v = cost(n);
    const hours = fill(c.s.hours, Math.max(3, n * c.hours));
    const q = { studio: hours, movie: c.s.once, stylist: c.s.once, backdrop: fill(c.s.times, n), edit: fill(c.s.clips, n) };
    for (const k of Object.keys(v) as (keyof typeof v)[]) {
      const r = document.querySelector(`[data-r=${k}]`)!;
      r.querySelector('.q')!.textContent = q[k];
      r.querySelector('.y')!.textContent = nf.format(v[k]);
    }
    const [a, b] = c.s.yen.split('{n}');
    $('sum').innerHTML = `${a}${nf.format(total(n))}<small>${b}</small>`;
    $('again').textContent = fill(c.s.againV, nf.format(total(1)));
    document.querySelectorAll<HTMLElement>('[data-v]').forEach((d) => (d.textContent = fill(c.s.vs[+d.dataset.v!], n, hours)));
  };
  picks('scenes', (b) => {
    const on = b.getAttribute('aria-pressed') === 'true';
    if (on && box.querySelectorAll('[aria-pressed=true]').length === 1) return;
    b.setAttribute('aria-pressed', String(!on));
    draw();
  });
  draw();
}

/* ---- the films: play while in view, unless the viewer paused ---- */
{
  const v = $<HTMLVideoElement>('film');
  let seen = false;
  const play = () => { if (seen && !calm) v.play().catch(() => {}); };
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; if (seen) play(); else v.pause(); }, { threshold: 0.35 }).observe(v);
  const g = picks('reel', (b) => {
    press(g, b);
    v.poster = `/scan/${b.dataset.s}.webp`;
    v.src = `/scan/${b.dataset.f}.mp4`;
    v.ariaLabel = b.textContent!.trim();
    v.play().catch(() => {});
  });
  const film = cards('reel').find(b => b.dataset.f === view.get('film'));
  if (film) {
    press(g, film);
    v.poster = `/scan/${film.dataset.s}.webp`;
    v.src = `/scan/${film.dataset.f}.mp4`;
    v.ariaLabel = film.textContent!.trim();
  }
  const scenes = view.get('scenes')?.split(',') ?? [];
  const wanted = cards('scenes').filter(b => scenes.includes(b.dataset.s!));
  if (wanted.length) {
    for (const b of wanted) if (b.ariaPressed !== 'true') b.click();
    for (const b of selected('scenes')) if (!wanted.includes(b)) b.click();
  }
}

/* ---- the stage ---- */
type Kind = 'bowl' | 'shoe';
const LOOK: Record<string, { sun: string; power: number; env: number; shade: number; mirror: number }> = {
  paper: { sun: '#fff1dc', power: 3.1, env: 0.55, shade: 0.34, mirror: 0 },
  ice: { sun: '#e2f3ff', power: 3.4, env: 0.34, shade: 0.45, mirror: 0.34 },
  dark: { sun: '#fff4e2', power: 3.8, env: 0.13, shade: 0.4, mirror: 0.42 },
  clay: { sun: '#ffe2bf', power: 3.4, env: 0.42, shade: 0.36, mirror: 0 },
};
const FIT: Record<Kind, { file: string; w: number; mid: number; foot: [number, number]; dir: [number, number, number] }> = {
  bowl: { file: '/scan/bowl.glb', w: 0.118, mid: 0.026, foot: [0.062, 0.062], dir: [0.1, 0.46, 0.88] },
  shoe: { file: '/scan/shoe.glb', w: 0.275, mid: 0.046, foot: [0.33, 0.13], dir: [0.5, 0.34, 0.8] },
};

type Shader = Parameters<MeshStandardMaterial['onBeforeCompile']>[0];
const strength = { value: 0 };
// same correction as shoe.yuxiangchen.dev: deepen the suede, leave the sole alone
const suede = (h: Shader) => {
  h.fragmentShader = h.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
{vec3 c=diffuseColor.rgb;float r=max(c.r,1e-4),a=smoothstep(.2,.45,(c.r-c.g)/r)*(1.-smoothstep(.13,.22,(c.g-c.b)/r));diffuseColor.rgb*=mix(vec3(1.),vec3(.62,.72,.82),a);}`);
};
function reflect(mat: MeshStandardMaterial, k: Kind) {
  mat.onBeforeCompile = (h) => {
    if (mat.name === 'shoe') suede(h);
    h.uniforms.strength = strength;
    h.vertexShader = h.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vDrop;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvDrop=-(modelMatrix*vec4(transformed,1.)).y;');
    h.fragmentShader = h.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vDrop;uniform float strength;')
      .replace('#include <dithering_fragment>', `#include <dithering_fragment>\ngl_FragColor.a*=strength*(1.-smoothstep(0.,${k === 'bowl' ? '.034' : '.06'},vDrop));`);
  };
}

function stage() {
  const el = $('stage');
  const cv = $<HTMLCanvasElement>('cv');
  const R = new WebGLRenderer({ canvas: cv, antialias: true, alpha: true });
  R.setPixelRatio(Math.min(devicePixelRatio, 2));
  R.toneMapping = ACESFilmicToneMapping;
  R.shadowMap.enabled = true;
  R.shadowMap.type = VSMShadowMap;
  R.shadowMap.autoUpdate = false;
  let dirty = true;
  const sc = new Scene();
  sc.environment = new PMREMGenerator(R).fromScene(new RoomEnvironment(), 0.04).texture;
  const sun = new DirectionalLight('#fff', 3);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -0.35, right: 0.35, top: 0.35, bottom: -0.35, near: 0.05, far: 2 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.0008;
  sun.shadow.radius = 9;
  sun.shadow.blurSamples = 20;
  const shade = new ShadowMaterial({ opacity: 0.34 });
  const floor = new Mesh(new PlaneGeometry(4, 4), shade);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  // a soft contact shadow, so the product sits on the ground instead of floating
  const dab = document.createElement('canvas');
  dab.width = dab.height = 128;
  const pen = dab.getContext('2d')!;
  const fade = pen.createRadialGradient(64, 64, 8, 64, 64, 64);
  fade.addColorStop(0, 'rgba(20,16,12,1)');
  fade.addColorStop(0.55, 'rgba(20,16,12,.62)');
  fade.addColorStop(1, 'rgba(20,16,12,0)');
  pen.fillStyle = fade;
  pen.fillRect(0, 0, 128, 128);
  const touch = new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({ map: new CanvasTexture(dab), transparent: true, opacity: 0.6, depthWrite: false }));
  touch.rotation.x = -Math.PI / 2;
  touch.position.y = 0.0004;
  touch.visible = false;
  sc.add(sun, floor, touch);

  const cam = new PerspectiveCamera(26, 1, 0.02, 6);
  const ctl = new OrbitControls(cam, cv);
  Object.assign(ctl, { enableDamping: !calm, enablePan: false, enableZoom: false, minPolarAngle: 0.15, maxPolarAngle: 1.5, autoRotate: !calm, autoRotateSpeed: 0.9 });
  ctl.addEventListener('start', () => (ctl.autoRotate = false));
  cv.style.touchAction = 'pan-y';

  let kind: Kind = 'bowl';
  let bg = 'paper';
  const got: Partial<Record<Kind, Promise<{ g: Group; m: Group }>>> = {};
  let shown: { g: Group; m: Group } | null = null;

  const load = (k: Kind) =>
    (got[k] ??= new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(FIT[k].file).then(({ scene }) => {
      const g = new Group();
      if (k === 'bowl') scene.position.set(0.00439, 0.02719, -0.02048);
      g.add(scene);
      const m = new Group();
      for (const pass of [-2, -1]) {
        // the reflection: depth first, then colour, so its inside never shows through
        const c = g.clone(true);
        c.scale.y = -1;
        c.traverse((o) => {
          const x = o as Mesh;
          if (!x.isMesh) return;
          x.renderOrder = pass;
          const mat = (x.material as MeshStandardMaterial).clone();
          if (pass === -2) mat.colorWrite = false;
          else {
            mat.transparent = true;
            reflect(mat, k);
          }
          x.material = mat;
        });
        m.add(c);
      }
      g.traverse((o) => {
        const x = o as Mesh;
        if (!x.isMesh) return;
        x.castShadow = x.receiveShadow = true;
        const mat = x.material as MeshStandardMaterial;
        if (mat.map) mat.map.anisotropy = 8;
        if (mat.name === 'shoe') mat.onBeforeCompile = suede;
      });
      return { g, m };
    }));

  const frame = () => {
    const w = el.clientWidth, h = el.clientHeight, wide = w > 760;
    R.setSize(w, h, false);
    cam.aspect = w / h;
    // the model sits right of the text on a wide screen, under it on a phone
    cam.setViewOffset(w, h, wide ? -w * 0.15 : 0, wide ? h * 0.02 : -h * 0.06, w, h);
    const f = FIT[kind];
    const room = wide ? 0.38 : 0.72;
    const d = f.w / (2 * Math.tan((cam.fov * Math.PI) / 360) * Math.min(cam.aspect * room, 0.72));
    ctl.target.set(0, f.mid, 0);
    ctl.minDistance = ctl.maxDistance = d;
    ctl.update();
    dirty = true;
  };
  const dress = () => {
    const l = LOOK[bg];
    el.dataset.bg = bg;
    sun.color.set(l.sun);
    sun.intensity = l.power;
    sc.environmentIntensity = l.env;
    shade.opacity = l.shade;
    dirty = true;
    if (!shown) return;
    shown.m.visible = l.mirror > 0;
    strength.value = l.mirror;
  };
  const show = async (k: Kind) => {
    kind = k;
    const next = await load(k);
    if (kind !== k) return;
    if (shown) sc.remove(shown.g, shown.m);
    shown = next;
    sc.add(next.g, next.m);
    touch.visible = true;
    touch.scale.set(...FIT[k].foot, 1);
    cam.position.set(...FIT[k].dir).multiplyScalar(0.5);
    frame();
    dress();
    R.shadowMap.needsUpdate = true;
    el.classList.add('ready');
  };

  /* the lamp hangs from the rail: sideways moves the light, down lowers it */
  const lamp = $('lamp');
  if (view.has('x') && view.has('y')) {
    const x = Number(view.get('x')), y = Number(view.get('y'));
    if (x >= 0 && x <= 1 && y >= 0 && y <= 1) { lx = x; ly = y; }
  }
  const light = () => {
    lamp.style.left = `${lx * 100}%`;
    lamp.style.setProperty('--cord', `${(el.clientWidth > 760 ? 24 : 14) + ly * el.clientHeight * 0.36}px`);
    lamp.ariaValueNow = String(Math.round(lx * 100));
    // measured from where the model stands on screen
    const c = el.clientWidth > 760 ? 0.65 : 0.5;
    sun.position.set((lx - c) * 1.7, 0.62 - ly * 0.46, 0.4);
    R.shadowMap.needsUpdate = dirty = true;
  };
  let grab: [number, number, number, number] | null = null;
  lamp.addEventListener('pointerdown', (e) => { grab = [e.clientX, e.clientY, lx, ly]; lamp.setPointerCapture(e.pointerId); lamp.classList.add('on'); e.preventDefault(); lamp.focus({ preventScroll: true }); });
  lamp.addEventListener('pointermove', (e) => {
    if (!grab) return;
    lx = Math.min(0.96, Math.max(0.04, grab[2] + (e.clientX - grab[0]) / el.clientWidth));
    ly = Math.min(1, Math.max(0, grab[3] + (e.clientY - grab[1]) / (el.clientHeight * 0.36)));
    light();
  });
  for (const t of ['pointerup', 'pointercancel']) lamp.addEventListener(t, () => { grab = null; lamp.classList.remove('on'); });
  lamp.addEventListener('keydown', (e) => {
    const d = { ArrowLeft: [-0.04, 0], ArrowRight: [0.04, 0], ArrowUp: [0, -0.1], ArrowDown: [0, 0.1] }[e.key];
    if (!d) return;
    e.preventDefault();
    lx = Math.min(0.96, Math.max(0.04, lx + d[0]));
    ly = Math.min(1, Math.max(0, ly + d[1]));
    light();
  });

  const og = picks('objs', (b) => { press(og, b); show(b.dataset.o as Kind).catch(console.error); });
  const bgp = picks('bgs', (b) => { press(bgp, b); bg = b.dataset.b!; dress(); });

  let live = true;
  const loop = () => { if (!live) return; if (ctl.update() || dirty) { dirty = false; R.render(sc, cam); } requestAnimationFrame(loop); };
  new IntersectionObserver(([e]) => { const was = live; live = e.isIntersecting; if (live && !was) loop(); }).observe(el);
  new ResizeObserver(() => { frame(); light(); }).observe(el);
  light();
  dress();
  loop();
  cards('bgs').find(b => b.dataset.b === view.get('background'))?.click();
  const shoe = view.get('object') === 'shoe';
  if (shoe) press(og, cards('objs').find(b => b.dataset.o === 'shoe')!);
  return show(shoe ? 'shoe' : 'bowl').then(() => load(shoe ? 'bowl' : 'shoe'));
}
Promise.resolve().then(stage).catch(console.error);
