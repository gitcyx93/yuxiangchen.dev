// 和风小城（?review=cozy&village=wafu）：把独立的"和风小城"微景观整座搬进地图。
// 造景代码基本原样：瓦顶町家、神社鸟居、三重塔、朱红拱桥、小河和池塘、水田、竹林、松和樱、向日葵、薰衣草、
// 鹿、行人、鸭、鸟、炊烟、四季飘落物、萤火虫。改掉的只有和地图相接的部分：
//   · 地形：小城坐在地图地面之上的一块缓台上，外圈 42→56 单位渐渐落回地图地面，最外沿抖动淡出；
//   · 季节：四季权重来自地图（season-blend.js），颜色在这里按权重混好再刷到实例上；
//   · 夜晚：窗、灯笼、路灯跟 DAY_UNIFORMS.uLights；天空、远山、云、太阳都用地图的。
// 返回 {near, mid(), update(), focus}：mid 是自己派生的（材质带 onBeforeCompile，不能用通用的克隆）。
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { TOWN_LIFE } from '../motion-law.js';

const V3 = THREE.Vector3, PI = Math.PI;
const col = h => new THREE.Color(h);
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
function mulberry(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function makeNoise(rng) {
  const p = new Uint8Array(512); for (let i = 0; i < 256; i++) p[i] = i;
  for (let i = 255; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); const t = p[i]; p[i] = p[j]; p[j] = t; }
  for (let i = 0; i < 256; i++) p[i + 256] = p[i];
  const g = (i, j) => p[p[i & 255] + (j & 255)] / 255;
  return (x, y) => { const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    return lerp(lerp(g(xi, yi), g(xi + 1, yi), u), lerp(g(xi, yi + 1), g(xi + 1, yi + 1), u), v) * 2 - 1; };
}
const _q = new THREE.Quaternion(), _e = new THREE.Euler(), ONE = new V3(1, 1, 1);
function TRS(x = 0, y = 0, z = 0, rot, s) {
  _e.set(rot ? rot[0] : 0, rot ? rot[1] : 0, rot ? rot[2] : 0); _q.setFromEuler(_e);
  return new THREE.Matrix4().compose(new V3(x, y, z), _q, s ? (typeof s === 'number' ? new V3(s, s, s) : new V3(s[0], s[1], s[2])) : ONE);
}
function boxUV(g, w, h, d) { const uv = g.attributes.uv; const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) for (let i = 0; i < 4; i++) { const k = f * 4 + i; uv.setXY(k, uv.getX(k) * dims[f][0], uv.getY(k) * dims[f][1]); } return g; }
function scaleUV(g, su, sv) { const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv); return g; }
function swapUV(g) { const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i), uv.getX(i)); return g; }
function paint(g, c) { const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; }
function clean(g, matrix, c) { if (g.index) g = g.toNonIndexed(); if (matrix) g.applyMatrix4(matrix);
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) g.deleteAttribute(k);
  if (c || !g.attributes.color) paint(g, c || WHITE); g.clearGroups(); return g; }
const WHITE = col('#ffffff');
class Buckets { constructor() { this.map = new Map(); }
  add(key, g, matrix, c) { if (!this.map.has(key)) this.map.set(key, []); this.map.get(key).push(clean(g, matrix, c)); }
  merged(key) { const l = this.map.get(key); if (!l || !l.length) return null; const g = mergeGeometries(l); l.forEach(x => x.dispose()); return g; } }
class Builder { constructor(bk, base) { this.bk = bk; this.base = base; }
  sub(local) { return new Builder(this.bk, this.base.clone().multiply(local)); }
  add(key, g, local, c) { this.bk.add(key, g, local ? this.base.clone().multiply(local) : this.base, c); }
  box(key, w, h, d, x, y, z, c, rot) { this.add(key, boxUV(new THREE.BoxGeometry(w, h, d), w, h, d), TRS(x, y, z, rot), c); }
  pt(x, y, z) { return new V3(x, y, z).applyMatrix4(this.base); } }
function lumpy(detail, amp, freq = 3.1) { // 起伏的团块：树冠、灌木、云、羊毛
  let g = new THREE.IcosahedronGeometry(1, detail); g.deleteAttribute('uv'); g.deleteAttribute('normal'); g = mergeVertices(g, 1e-4);
  const p = g.attributes.position, v = new V3();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i);
    const n = Math.sin(v.x * freq + 1.3) * Math.sin(v.y * freq * 1.1 + 2.1) * Math.sin(v.z * freq * .9 + .7) + .5 * Math.sin(v.x * freq * 2.3 + v.z * 3.1) * Math.sin(v.y * freq * 2.1 + v.x * 1.7);
    v.multiplyScalar(1 + amp * n); p.setXYZ(i, v.x, v.y, v.z); }
  g.computeVertexNormals(); return g; }


const U = { time: { value: 0 }, snow: { value: 0 }, wind: { value: 1 }, flower: { value: 1 }, pumpkin: { value: 0 }, crop: { value: 1 }, grass: { value: 1 }, sunf: { value: 1 }, lav: { value: 1 }, sky: { value: col('#cfe8fa') } };
function enhance(mat, o = {}) {
  mat.customProgramCacheKey = () => 'e' + (o.snow ?? 0) + '|' + (o.wind ?? 0) + '|' + (o.grad ? o.grad.join() : '') + '|' + (o.growKey || '') + '|' + (o.leaf || 0) + '|' + (o.acc ? 1 : 0) + (o.noFlip ? 1 : 0) + (o.flutter ? 1 : 0) + (o.glow || '') + (o.rim ? o.rim.join() : '');
  mat.onBeforeCompile = sh => {
    sh.uniforms.uTime = U.time; sh.uniforms.uSnow = U.snow; sh.uniforms.uWind = U.wind; sh.uniforms.uGrow = o.grow || { value: 1 };
    sh.vertexShader = 'uniform float uTime,uWind,uGrow; varying float vSnowN; varying float vLy; varying vec3 vLp;\n' + sh.vertexShader
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vLy = position.y; vLp = position;
        ${o.grow ? 'transformed *= uGrow;' : ''}
        ${o.wind ? `
        #ifdef USE_INSTANCING
          vec3 ip = instanceMatrix[3].xyz;
        #else
          vec3 ip = vec3(0.);
        #endif
        float ph = ip.x*0.35 + ip.z*0.27;
        float hh = max(position.y + ${(o.windOff ?? 0).toFixed(2)}, 0.);
        float sw = sin(uTime*1.7 + ph + position.y*0.6)*0.6 + sin(uTime*2.9 + ph*1.7 + position.x*2.)*0.4;
        transformed.x += sw*uWind*${o.wind.toFixed(3)}*hh;
        transformed.z += cos(uTime*1.3 + ph*1.3 + position.z)*uWind*${(o.wind * .6).toFixed(3)}*hh;
        ${o.flutter ? 'transformed += normal*sin(uTime*3.1+position.x*9.+position.z*7.+ph)*.035*uWind;' : ''}` : ''}`)
      .replace('#include <defaultnormal_vertex>', `#include <defaultnormal_vertex>
        vSnowN = normalize(inverseTransformDirection(transformedNormal, viewMatrix)).y;`);
    if (o.acc) sh.vertexShader = 'attribute float aAc; attribute vec4 iAcc;\n' + sh.vertexShader.replace('#include <color_vertex>', '#include <color_vertex>\n vColor.rgb = mix(vColor.rgb, iAcc.rgb*(.8+.4*fract(aAc*7.3)), step(.4,aAc)*iAcc.a);');
    sh.fragmentShader = 'uniform float uSnow; varying float vSnowN; varying float vLy; varying vec3 vLp;\n' + sh.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        ${o.grad ? `diffuseColor.rgb *= mix(${o.grad[0].toFixed(2)}, ${o.grad[1].toFixed(2)}, smoothstep(${o.grad[2].toFixed(2)}, ${o.grad[3].toFixed(2)}, vLy));` : ''}
        ${o.leaf ? `{ vec3 q = vLp*${o.leaf.toFixed(1)}; float lf = sin(q.x+sin(q.y*1.3+q.z))*sin(q.y*1.1+sin(q.z*1.2+q.x*.7))*sin(q.z+sin(q.x*1.4+q.y*.6)); diffuseColor.rgb *= .86 + .3*smoothstep(-.3,.6,lf); }` : ''}
        ${o.snow ? `float sn = smoothstep(0.2, 0.7, vSnowN) * uSnow * ${o.snow.toFixed(2)}; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.92,0.95,1.0), sn);` : ''}`);
    if (o.glow) { sh.uniforms.uLights = U.lights; sh.fragmentShader = 'uniform float uLights;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += ' + o.glow + '*uLights;'); }
    if (o.rim) sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
        if (fract(52.9829189*fract(dot(gl_FragCoord.xy, vec2(.06711056,.00583715))) + .37) > 1. - smoothstep(${o.rim[0].toFixed(1)}, ${o.rim[1].toFixed(1)}, length(vLp.xz))) discard;`);
    // close views (cozy-lens.js): the air between the houses, and the sky's fill light brought down so shade stays shade
    sh.uniforms.uNear = U.near; sh.uniforms.uHaze = U.haze; sh.uniforms.uHazeK = U.hazeK; sh.uniforms.uAmb = U.amb;
    sh.vertexShader = 'varying float vHz;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n vHz = -mvPosition.z;');
    sh.fragmentShader = 'uniform float uNear, uHazeK, uAmb; uniform vec3 uHaze; varying float vHz;\n' + sh.fragmentShader
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n reflectedLight.indirectDiffuse *= mix(1., uAmb, uNear);')
      .replace('#include <fog_fragment>', '#include <fog_fragment>\n gl_FragColor.rgb = mix(gl_FragColor.rgb, uHaze * gl_FragColor.a, (1. - exp(-vHz * vHz * uHazeK)) * uNear);');
    if (o.noFlip) sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_maps>', 'normal = normalize(vNormal);\n#include <normal_fragment_maps>');
  };
  return mat;
}
const std = (o, e = { snow: 1 }) => enhance(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .9, ...o }), e);
U.pscale = { value: 800 }; U.lights = { value: 0 }; U.near = { value: 0 }; U.haze = { value: new THREE.Color(0xcfe8fa) }; U.hazeK = { value: .0144 }; U.amb = { value: .65 }; U.inv = { value: 1 / .035 };
function canvasTex(size, draw, repeat) { const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d'); draw(g, size);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.repeat.set(repeat, repeat); t.anisotropy = 8; return t; }
const gray = v => `rgb(${v | 0},${v | 0},${v | 0})`;
const TEX = {
  roof: canvasTex(256, (g, s) => { g.fillStyle = gray(110); g.fillRect(0, 0, s, s); const n = 8, tw = s / n, rows = 6, rh = s / rows;
    for (let i = 0; i < n; i++) for (let r = 0; r < rows; r++) { const x = i * tw, y = r * rh, b = 185 + Math.random() * 55; g.fillStyle = gray(b); g.fillRect(x + tw * .36, y, tw * .64, rh);
      const gr = g.createLinearGradient(x, 0, x + tw * .42, 0); gr.addColorStop(0, gray(b * .55)); gr.addColorStop(.45, gray(Math.min(255, b * 1.2))); gr.addColorStop(1, gray(b * .55)); g.fillStyle = gr; g.fillRect(x, y, tw * .42, rh);
      g.fillStyle = 'rgba(0,0,0,.3)'; g.fillRect(x, y + rh - 3, tw, 3); } }, .42),
  stone: canvasTex(256, (g, s) => { g.fillStyle = gray(120); g.fillRect(0, 0, s, s); const rows = 6, rh = s / rows;
    for (let r = 0; r < rows; r++) { let x = -Math.random() * 40; while (x < s) { const w = 34 + Math.random() * 38, b = 170 + Math.random() * 80;
      g.fillStyle = `rgb(${b | 0},${(b * .985) | 0},${(b * .95) | 0})`; g.beginPath(); g.roundRect(x + 2, r * rh + 2, w - 4, rh - 4, 5); g.fill(); x += w; } }
    for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(0,0,0,${Math.random() * .07})`; g.fillRect(Math.random() * s, Math.random() * s, 2, 2); } }, .42),
  wood: canvasTex(256, (g, s) => { g.fillStyle = gray(222); g.fillRect(0, 0, s, s);
    for (let i = 0; i < 150; i++) { g.fillStyle = `rgba(0,0,0,${.03 + Math.random() * .1})`; g.fillRect(Math.random() * s, 0, 1 + Math.random() * 3, s); }
    for (let i = 0; i < 4; i++) { g.fillStyle = 'rgba(0,0,0,.3)'; g.fillRect(i * 64, 0, 2, s); } }, .5),
  plaster: canvasTex(256, (g, s) => { g.fillStyle = gray(244); g.fillRect(0, 0, s, s);
    for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(90,70,40,${Math.random() * .045})`; g.beginPath(); g.arc(Math.random() * s, Math.random() * s, 6 + Math.random() * 26, 0, 7); g.fill(); }
    for (let i = 0; i < 700; i++) { g.fillStyle = `rgba(0,0,0,${Math.random() * .06})`; g.fillRect(Math.random() * s, Math.random() * s, 1.5, 1.5); } }, .3),
  cloth: canvasTex(64, (g, s) => { for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? '#f4ead6' : '#c8483a'; g.fillRect(i * 8, 0, 8, s); } }, .5),
};
const MAT = {
  plaster: std({ map: TEX.plaster, roughness: .95 }), stone: std({ map: TEX.stone, bumpMap: TEX.stone, bumpScale: 1.2 }), wood: std({ map: TEX.wood, roughness: .85 }),
  roof: std({ map: TEX.roof, bumpMap: TEX.roof, bumpScale: 1.6, roughness: .78 }), plain: std({ roughness: .8 }), cloth: std({ map: TEX.cloth, side: THREE.DoubleSide }),
  glassLit: enhance(new THREE.MeshStandardMaterial({ color: 0x2b3340, roughness: .22, metalness: .2 }), { glow: 'vec3(1.,.62,.26)*2.6' }),
  glassDark: new THREE.MeshStandardMaterial({ color: 0x27323f, roughness: .2, metalness: .3 }),
  lamp: enhance(new THREE.MeshStandardMaterial({ color: 0x8a7a5c }), { glow: 'vec3(1.,.72,.40)*4.' }),
  shoji: enhance(new THREE.MeshStandardMaterial({ color: 0xf2ead8, roughness: .9 }), { glow: 'vec3(1.,.70,.40)*1.4' }),
  chochin: enhance(new THREE.MeshStandardMaterial({ color: 0xd8402a, roughness: .7 }), { glow: 'vec3(1.,.28,.12)*2.' }),
  thatch: std({ map: TEX.wood, roughness: 1 }),
  bamboo: enhance(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: .85 }), { snow: .7, wind: .025, windOff: 0 }),
  critter: std({ roughness: .95 }, {}),
  foliage: enhance(new THREE.MeshStandardMaterial({ roughness: .95 }), { snow: .95, wind: .05, windOff: 1, grad: [.5, 1.12, -1, .9], leaf: 9 }),
  cone: enhance(new THREE.MeshStandardMaterial({ roughness: .95, flatShading: false }), { snow: 1, wind: .03, windOff: 0, grad: [.6, 1.1, 0, 1.2], leaf: 11 }),
  leaf: enhance(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: .85 }), { snow: .9, wind: .05, windOff: 1, grad: [.66, 1.1, -1, .9], acc: true, noFlip: true, flutter: true }),
  leafCone: enhance(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: .85 }), { snow: 1, wind: .03, windOff: 0, grad: [.72, 1.08, 0, 1.3], acc: true, noFlip: true, flutter: true }),
  sunf: enhance(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: .8 }), { snow: .6, wind: .06, windOff: 0, grow: U.sunf, growKey: 's' }),
  lav: enhance(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: .85 }), { snow: .6, wind: .14, windOff: 0, grow: U.lav, growKey: 'l' }),
  reed: enhance(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: .9 }), { snow: .8, wind: .1, windOff: 0 }),
  trunk: std({ map: TEX.wood, color: 0x6b4a34 }, { snow: .5 }),
  rock: enhance(new THREE.MeshStandardMaterial({ roughness: 1, flatShading: true }), { snow: 1 }),
  grass: enhance(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 1 }), { snow: 1, wind: .28, windOff: 0, grow: U.grass, growKey: 'g', noFlip: 1 }),
  crop: enhance(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 1 }), { snow: 1, wind: .2, windOff: 0, grow: U.crop, growKey: 'c', noFlip: 1 }),
  flower: enhance(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .8 }), { wind: .25, windOff: 0, grow: U.flower, growKey: 'f' }),
  pumpkin: enhance(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .6 }), { snow: .5, grow: U.pumpkin, growKey: 'p' }),
  cloud: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, fog: false, emissive: 0x8fa0c0, emissiveIntensity: .25 }),
  smoke: new THREE.MeshStandardMaterial({ color: 0xf2f0ee, roughness: 1, transparent: true, opacity: .38, depthWrite: false }),
  skirt: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: true }),
  terrain: std({ roughness: 1 }, { snow: .96, rim: [49, 56] }),
};
const GEO = {
  blob: lumpy(3, .13), bush: lumpy(2, .16, 2.6), puff: lumpy(2, .1, 2.2),
  rock: (() => { const g = new THREE.IcosahedronGeometry(1, 1); const p = g.attributes.position, v = new V3();
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); v.multiplyScalar(1 + .22 * Math.sin(v.x * 4.1 + v.y * 2.3) * Math.cos(v.z * 3.7 + v.x)); p.setXYZ(i, v.x, v.y * .75, v.z); } g.computeVertexNormals(); return g; })(),
  cone: (() => { const g = new THREE.ConeGeometry(1, 1.5, 10, 3); const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(z, x), k = 1 + .1 * Math.sin(a * 5 + y * 4); p.setXYZ(i, x * k, y + .75 + .06 * Math.sin(a * 5), z * k); } g.computeVertexNormals(); return g; })(),
  trunk: (() => { const g = new THREE.CylinderGeometry(.55, 1, 1, 7); g.translate(0, .5, 0); return clean(g); })(),
  tuft: (() => { const parts = []; for (let b = 0; b < 5; b++) { const a = b * 1.256 + .3, w = .07, h = .45 + (b % 3) * .16, lean = .16 + (b % 2) * .12, ox = Math.cos(a * 2.3) * .12, oz = Math.sin(a * 1.7) * .12;
      const dx = Math.cos(a), dz = Math.sin(a), px = -dz * w, pz = dx * w;
      const pos = [ox - px, 0, oz - pz, ox + px, 0, oz + pz, ox + dx * lean * .4 + px * .6, h * .55, oz + dz * lean * .4 + pz * .6, ox - px, 0, oz - pz, ox + dx * lean * .4 + px * .6, h * .55, oz + dz * lean * .4 + pz * .6, ox + dx * lean * .4 - px * .6, h * .55, oz + dz * lean * .4 - pz * .6,
        ox + dx * lean * .4 - px * .6, h * .55, oz + dz * lean * .4 - pz * .6, ox + dx * lean * .4 + px * .6, h * .55, oz + dz * lean * .4 + pz * .6, ox + dx * lean, h, oz + dz * lean];
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      const n = [], c = []; for (let i = 0; i < 9; i++) { n.push(0, 1, 0); const k = .84 + .38 * (pos[i * 3 + 1] / h); c.push(k, k, k); }
      g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); parts.push(g); }
    return mergeGeometries(parts); })(),
  flower: (() => { const s = clean(new THREE.BoxGeometry(.035, .34, .035).translate(0, .17, 0), null, col('#3a5a2a'));
    const h = clean(new THREE.IcosahedronGeometry(.16, 0).scale(1, .45, 1).translate(0, .36, 0), null, WHITE);
    const cgeo = clean(new THREE.IcosahedronGeometry(.06, 0).translate(0, .42, 0), null, col('#ffd24a')); return mergeGeometries([s, h, cgeo]); })(),
  pumpkin: (() => { const g = new THREE.SphereGeometry(.38, 14, 8); const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + .09 * Math.cos(Math.atan2(z, x) * 7); p.setXYZ(i, x * k, y * .72 + .26, z * k); } g.computeVertexNormals();
    return mergeGeometries([clean(g, null, WHITE), clean(new THREE.CylinderGeometry(.03, .05, .16, 5).translate(0, .58, 0), null, col('#4a6a2a'))]); })(),
};

// 叶片云：几百片小菱形叶子铺在树冠表面，法线朝外 → 受光柔和、轮廓细碎
function leafCloud(n, size, sampler, seed) { const r = mulberry(seed), pos = [], nor = [], cl = [], ac = [], c = new V3(), nn = new V3(), u = new V3(), v = new V3(), t = new V3();
  for (let i = 0; i < n; i++) { const sh = sampler(r, c, nn); t.set(r() - .5, r() - .5, r() - .5).multiplyScalar(1.6).add(nn).normalize(); u.set(r() - .5, r() - .5, r() - .5).cross(t).normalize(); v.crossVectors(t, u);
    const s = size * (.7 + r() * .6), a = r() < .16 ? .45 + r() * .55 : 0, b = sh * (.76 + r() * .46), P = [[-u.x * s * .5, -u.y * s * .5, -u.z * s * .5], [-v.x * s, -v.y * s, -v.z * s], [u.x * s * .5, u.y * s * .5, u.z * s * .5], [v.x * s, v.y * s, v.z * s]];
    for (const k of [0, 1, 2, 0, 2, 3]) { pos.push(c.x + P[k][0], c.y + P[k][1], c.z + P[k][2]); nor.push(nn.x, nn.y, nn.z); cl.push(b, b, b); ac.push(a); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(cl, 3)); g.setAttribute('aAc', new THREE.Float32BufferAttribute(ac, 1)); return g; }
const blobSampler = (amp, freq) => (r, c, nn) => { const th = r() * 6.2832, y = r() * 2 - 1, q = Math.sqrt(1 - y * y); c.set(Math.cos(th) * q, y, Math.sin(th) * q);
  const lump = 1 + amp * (Math.sin(c.x * freq + 1.3) * Math.sin(c.y * freq * 1.1 + 2.1) * Math.sin(c.z * freq * .9 + .7) + .5 * Math.sin(c.x * freq * 2.3 + c.z * 3.1) * Math.sin(c.y * freq * 2.1 + c.x * 1.7)), dp = 1 - .3 * r() * r();
  nn.copy(c).setY(c.y + .3).normalize(); const sh = lerp(.6, 1.1, c.y * .5 + .5) * lerp(.72, 1, (dp - .7) / .3); c.multiplyScalar(lump * dp * 1.03); return sh; };
const coneSampler = (r, c, nn) => { const h = Math.pow(r(), 1.5) * 1.44, a = r() * 6.2832, rad = (1 - h / 1.5) * 1.1 * (.8 + r() * .3) + .03; c.set(Math.cos(a) * rad, h + .04, Math.sin(a) * rad); nn.set(Math.cos(a), .6, Math.sin(a)).normalize(); return lerp(.72, 1.08, h / 1.5) * (.85 + .15 * r()); };
GEO.leafBig = leafCloud(900, .125, blobSampler(.13, 3.1), 11); GEO.leafSmall = leafCloud(430, .16, blobSampler(.13, 3.1), 12); GEO.leafBush = leafCloud(240, .2, blobSampler(.16, 2.6), 13); GEO.leafCone = leafCloud(260, .17, coneSampler, 14);

// 四棱台屋面：寄栋、入母屋下半、塔檐都用它
function frustum(w0, l0, w1, l1, h) { const Bq = [[-w0 / 2, l0 / 2], [w0 / 2, l0 / 2], [w0 / 2, -l0 / 2], [-w0 / 2, -l0 / 2]], Tq = [[-w1 / 2, l1 / 2], [w1 / 2, l1 / 2], [w1 / 2, -l1 / 2], [-w1 / 2, -l1 / 2]], pos = [], uv = [];
  for (let i = 0; i < 4; i++) { const a = Bq[i], b = Bq[(i + 1) % 4], c = Tq[(i + 1) % 4], d = Tq[i], e0 = Math.hypot(b[0] - a[0], b[1] - a[1]) / 2, e1 = Math.hypot(c[0] - d[0], c[1] - d[1]) / 2, s = Math.hypot(h, i % 2 ? (w0 - w1) / 2 : (l0 - l1) / 2);
    const Q = [[a[0], 0, a[1], -e0, 0], [b[0], 0, b[1], e0, 0], [c[0], h, c[1], e1, s], [d[0], h, d[1], -e1, s]]; for (const k of [0, 1, 2, 0, 2, 3]) { pos.push(Q[k][0], Q[k][1], Q[k][2]); uv.push(Q[k][3], Q[k][4]); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals(); return g; }
// 向日葵 / 薰衣草丛 / 香蒲 / 竹
function flat(pts, c, n = [0, 0, 1]) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts.flat(), 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(pts.flatMap(() => n), 3)); return clean(g, null, c); }
GEO.sunflower = (() => { const parts = [], G = col('#4f8a35'), Y = col('#ffc928'), Y2 = col('#f5a81c'), Bn = col('#4a2e18');
  parts.push(clean(new THREE.CylinderGeometry(.03, .045, 1.45, 5).translate(0, .725, 0), null, G));
  for (const [y, a, s] of [[.45, .4, .34], [.75, 2.6, .32], [1.02, 4.6, .26], [1.2, 1.5, .2]]) parts.push(flat([[0, 0, 0], [s * .5, .06, s * .3], [s, .02, 0], [0, 0, 0], [s, .02, 0], [s * .5, .06, -s * .3]], G, [0, 1, 0]).applyMatrix4(TRS(0, y, 0, [0, a, .3])));
  const hm = TRS(0, 1.47, .07, [-.28, 0, 0]), head = [clean(new THREE.CylinderGeometry(.15, .15, .06, 10).rotateX(PI / 2), null, Bn), clean(new THREE.CylinderGeometry(.17, .1, .08, 8).rotateX(PI / 2).translate(0, 0, -.06), null, G)];
  for (let i = 0; i < 16; i++) { const a = i / 16 * 6.283, r1 = .13, r2 = .35 + (i % 2) * .05, w = .06, ca = Math.cos(a), sa = Math.sin(a), px = -sa * w, py = ca * w, rm = (r1 + r2) / 2;
    head.push(flat([[ca * r1, sa * r1, 0], [ca * rm + px, sa * rm + py, .02], [ca * r2, sa * r2, -.02], [ca * r1, sa * r1, 0], [ca * r2, sa * r2, -.02], [ca * rm - px, sa * rm - py, .02]], i % 2 ? Y : Y2)); }
  head.forEach(h => parts.push(h.applyMatrix4(hm))); return mergeGeometries(parts); })();
GEO.lavender = (() => { const r = mulberry(77), parts = [], G = col('#7f9a6a'), P = ['#8a6ad8', '#a07ae6', '#7458c8', '#b08cf0'].map(col);
  parts.push(clean(new THREE.SphereGeometry(.36, 8, 5, 0, 6.283, 0, PI / 2).scale(1, .75, 1), null, col('#6f8a5c')));
  for (let i = 0; i < 26; i++) { const a = r() * 6.283, lean = r() * .6, h = .5 + r() * .38, m = TRS(Math.cos(a) * lean * .28, 0, Math.sin(a) * lean * .28, [0, -a, -lean]);
    parts.push(clean(new THREE.BoxGeometry(.02, h, .02).translate(0, h / 2, 0), m, G)); parts.push(clean(new THREE.ConeGeometry(.055, .32, 5).translate(0, h + .1, 0), m, P[i % 4])); }
  return mergeGeometries(parts); })();
GEO.reed = (() => { const r = mulberry(5), parts = [], G = col('#6f9a48'), G2 = col('#8ab058'), B = col('#5a3a22');
  for (let i = 0; i < 7; i++) { const h = 1.1 + r() * .8, w = .04, l = .12 + r() * .35, b0 = [-w, 0, 0], b1 = [w, 0, 0], m0 = [l * .4 - w * .7, h * .6, 0], m1 = [l * .4 + w * .7, h * .6, 0], tp = [l, h, 0];
    parts.push(flat([b0, b1, m1, b0, m1, m0, m0, m1, tp], i % 2 ? G : G2, [0, 1, 0]).applyMatrix4(TRS((r() - .5) * .25, 0, (r() - .5) * .25, [0, r() * 6.283, 0]))); }
  for (let i = 0; i < 2; i++) { const x = (r() - .5) * .2, z = (r() - .5) * .2, h = 1.5 + r() * .3; parts.push(clean(new THREE.CylinderGeometry(.014, .018, h, 4).translate(x, h / 2, z), null, G)); parts.push(clean(new THREE.CylinderGeometry(.05, .05, .3, 6).translate(x, h - .05, z), null, B)); }
  return mergeGeometries(parts); })();
GEO.bamboo = (() => { const r = mulberry(31), parts = [], G = col('#86b04e'), G2 = col('#6f9a40'), L1 = col('#a4cc5c'), L2 = col('#82b44a'), H0 = 6.5;
  parts.push(clean(new THREE.CylinderGeometry(.04, .07, H0, 6).translate(0, H0 / 2, 0), null, G)); for (let k = 1; k < 9; k++) parts.push(clean(new THREE.CylinderGeometry(.078 - k * .003, .078 - k * .003, .035, 6).translate(0, k * .7, 0), null, G2));
  for (let b = 0; b < 16; b++) { const y = 2.6 + r() * 3.8, a = r() * 6.283, len = .9 + r() * .9, droop = .15 + r() * .5, m = TRS(0, y, 0, [0, a, 0]);
    for (let q = 0; q < 6; q++) { const t = .3 + q * .13, bx = len * t, by = len * t * (.5 - droop * t), s = .36 + r() * .22, sd = q % 2 ? 1 : -1;
      parts.push(flat([[bx, by, 0], [bx + s * .5, by - s * .25, sd * (.06 + s * .2)], [bx + s, by - s * .7, sd * s * .35], [bx, by, 0], [bx + s, by - s * .7, sd * s * .35], [bx + s * .5, by - s * .35, sd * s * .05]], q % 2 ? L1 : L2, [0, 1, 0]).applyMatrix4(m)); } }
  return mergeGeometries(parts); })();
const PLANT = { sunf: [.4, 1, .85, 0], lav: [.75, 1, .55, 0] };


// 草叶：从根到尖一条弯的窄叶，根暗尖亮；法线朝上偏外，受光和地面一致，成片时是软的一层而不是一根根刺
function bladeSet(list, seed) { const r = mulberry(seed), pos = [], nor = [], colr = [];
  for (const o of list) for (let b = 0; b < o.n; b++) { const a = r() * 6.283, sp = o.spread * Math.sqrt(r()), ox = Math.cos(a * 1.7 + b) * sp, oz = Math.sin(a * 2.3 + b) * sp, dx = Math.cos(a), dz = Math.sin(a), h = o.h[0] + (o.h[1] - o.h[0]) * r(), w = o.w * (.8 + .4 * r()), lean = o.lean * (.5 + r()), seg = o.seg, k0 = .9 + .2 * r();
      const ring = i => { const u = i / seg, out = lean * h * u * u, ww = w * (1 - Math.pow(u, 1.6)); return [ox + dx * out, h * u * (1 - .12 * u * o.lean), oz + dz * out, ww, (o.base + (o.tip - o.base) * Math.pow(u, .8)) * k0]; };
      const P = (q, s) => [q[0] - dz * q[3] * s, q[1], q[2] + dx * q[3] * s], push = (p, c) => { pos.push(...p); colr.push(c * (o.tint?.[0] ?? 1), c * (o.tint?.[1] ?? 1), c * (o.tint?.[2] ?? 1)); const n = new V3(dx * .4, 1, dz * .4).normalize(); nor.push(n.x, n.y, n.z); };
      for (let i = 0; i < seg; i++) { const q0 = ring(i), q1 = ring(i + 1); push(P(q0, -1), q0[4]); push(P(q0, 1), q0[4]); push(P(q1, 1), q1[4]); if (i < seg - 1) { push(P(q0, -1), q0[4]); push(P(q1, 1), q1[4]); push(P(q1, -1), q1[4]); } } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(colr, 3)); return g; }
GEO.tuft = bladeSet([{ n: 6, spread: .2, h: [.26, .5], w: .085, lean: .5, seg: 2, base: .7, tip: 1.1 }], 11);
GEO.meadow = bladeSet([{ n: 7, spread: .2, h: [.6, 1.15], w: .055, lean: .42, seg: 3, base: .58, tip: 1.14 }], 12);
GEO.susuki = bladeSet([{ n: 14, spread: .12, h: [1.3, 2.2], w: .05, lean: .5, seg: 4, base: .6, tip: 1.08 }], 13);
// 芒草的穗：秋天才抽出来（uGrow = 秋）
GEO.plume = (() => { const r = mulberry(14), parts = []; for (let i = 0; i < 6; i++) { const a = i * 1.05 + r(), l = .45 + .2 * r(), g = new THREE.ConeGeometry(.085, l, 5, 1); g.translate(0, l / 2, 0); g.rotateZ(-.75 - .35 * r()); g.translate(.12 + .1 * r(), 1.8 + .45 * r(), 0); g.rotateY(a); parts.push(clean(g, null, col('#dccb9c').multiplyScalar(.92 + .14 * r()))); } return mergeGeometries(parts); })();
// 稻株：一蔸直立的叶，尖上向外垂（熟了像穗）
GEO.rice = bladeSet([{ n: 9, spread: .09, h: [.75, 1.0], w: .045, lean: .22, seg: 3, base: .62, tip: 1.12 }], 15);
// 挂在稻架上的稻把：根朝上搭在横杆上，穗朝下
GEO.sheaf = (() => { const g = new THREE.CylinderGeometry(.06, .17, .62, 7, 2), p = g.attributes.position; for (let i = 0; i < p.count; i++) if (p.getY(i) < -.2) p.setY(i, p.getY(i) - .07 * Math.sin(i * 2.4)); g.translate(0, -.3, 0); g.scale(1, 1, .7); const top = clean(new THREE.SphereGeometry(.075, 6, 4).translate(0, .01, 0), null, col('#b99644')); return mergeGeometries([clean(g, null, col('#dcb856')), top]); })();
MAT.plume = enhance(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 1 }), { snow: .6, wind: .2, windOff: 0, grow: U.pumpkin, growKey: 'p' });
MAT.sheaf = enhance(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 1 }), { snow: .5, grow: U.pumpkin, growKey: 'p' });

const SEASONS = [
  { n: '春', grass: ['#8fd058', '#b9e474'], acc: ['#ffc2da', '#ffffff', '#ffe6a0'], accK: 1, fol: ['#f8b6cf', '#f7a6c4', '#b6e27a', '#fde0ea', '#84c654'], con: '#3b8050', snow: 0, flower: 1, pumpkin: 0, crop: '#8ad45c', cropH: .55, grassH: 1, water: '#3fa9c4', pc: '#ffc4d8', ps: .17, pv: 1.3, pa: .9, fire: .5, wind: 1 },
  { n: '夏', grass: ['#72ba48', '#9ad45e'], acc: ['#a6d868', '#c6e47e', '#f6c8e0'], accK: .7, fol: ['#4a8f3c', '#5f9f48', '#3d7d3e', '#78ae52', '#52964a'], con: '#2c6c44', snow: 0, flower: .8, pumpkin: 0, crop: '#79bd46', cropH: 1, grassH: 1.15, water: '#2f9fc0', pc: '#fff4b8', ps: .08, pv: .2, pa: .5, fire: 1, wind: .8 },
  { n: '秋', grass: ['#93ad4c', '#b3c45e'], acc: ['#f8d44a', '#ec6e30', '#ffe896'], accK: .85, fol: ['#d8472a', '#c23a2c', '#eab544', '#e2702e', '#d49a3a'], con: '#2f6444', snow: 0, flower: .25, pumpkin: 1, crop: '#e6bf4e', cropH: 1.05, grassH: .95, water: '#3a93ae', pc: '#ee8a2a', ps: .2, pv: 2.0, pa: .9, fire: .15, wind: 1.3 },
  { n: '冬', grass: ['#b9c2b4', '#d5dcd0'], acc: ['#ffffff', '#e6eef4', '#ffffff'], accK: .5, fol: ['#8f8478', '#a39a8e', '#7d766c', '#b0a79a', '#978c80'], con: '#356654', snow: 1, flower: 0, pumpkin: 0, crop: '#cfc9a8', cropH: 0, grassH: .5, water: '#bfdde8', pc: '#ffffff', ps: .15, pv: 2.2, pa: .95, fire: 0, wind: .6 },
].map(s => ({ ...s, grass: s.grass.map(col), acc: s.acc.map(col), fol: s.fol.map(col), con: col(s.con), crop: col(s.crop), water: col(s.water), pc: col(s.pc) }));
const SS = { acc: [col(0), col(0), col(0)], grass: [col(0), col(0)], fol: [0, 1, 2, 3, 4].map(() => col(0)), con: col(0), crop: col(0), water: col(0), pc: col(0) };

function buildWorld(seed, surf) {
  let world_spots = null;
  const rng = mulberry(seed), noise = makeNoise(rng), R = 42, RT = 56;
  const fbm = (x, y) => { let a = 0, f = 1, s = 0, m = 1; for (let i = 0; i < 4; i++) { a += noise(x * f, y * f) * m; s += m; f *= 2.03; m *= .5; } return a / s; };
  const rr = (a, b) => a + (b - a) * rng(), pick = a => a[Math.floor(rng() * a.length)], mx = rng() < .5 ? -1 : 1, j = () => rr(-2.5, 2.5);
  const group = new THREE.Group(), ticks = [], recolor = [], bk = new Buckets(), lamps = [], chimneys = [], extraFlowers = [];
  const smooth = (pts, n) => new THREE.CatmullRomCurve3(pts.map(p => new V3(p[0], 0, p[1]))).getSpacedPoints(n).map(p => [p.x, p.z]);
  function distPoly(P, x, z) { let best = 1e9; for (let i = 0; i < P.length - 1; i++) { const ax = P[i][0], az = P[i][1], dx = P[i + 1][0] - ax, dz = P[i + 1][1] - az;
      const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1), ex = x - ax - dx * t, ez = z - az - dz * t, d = ex * ex + ez * ez; if (d < best) best = d; } return Math.sqrt(best); }

  // 水系：泉眼池塘 → 小河 → 从岛沿跌落的瀑布
  const rc = [[15 + j(), -21 + j()], [20 + j(), -9], [14 + j(), 3], [20 + j(), 15], [16 + j() * .5, 24], [13, 31]].map(p => [p[0] * mx, p[1]]);
  const river = smooth(rc, 120), pond = { x: rc[0][0], z: rc[0][1], r: rr(5.5, 7) }, pond2 = { x: rc[rc.length - 1][0], z: rc[rc.length - 1][1], r: 4.6 };
  const waterDist = (x, z) => Math.min(distPoly(river, x, z) - 2.3, Math.hypot(x - pond.x, z - pond.z) - pond.r, Math.hypot(x - pond2.x, z - pond2.z) - pond2.r);
  // 聚落骨架
  const Vc = { x: -4 * mx + j() * .6, z: 2 + j() * .6 }, Hc = { x: -24 * mx, z: -15 + j() }, H2 = { x: 3 * mx, z: -33 };
  let bi = 0; for (let i = 0; i < river.length; i++) if (Math.abs(river[i][1] - (Vc.z + 2)) < Math.abs(river[bi][1] - (Vc.z + 2))) bi = i;
  const Bc = { x: river[bi][0], z: river[bi][1] }; let tx = river[bi + 1][0] - river[bi - 1][0], tz = river[bi + 1][1] - river[bi - 1][1]; const tl = Math.hypot(tx, tz); tx /= tl; tz /= tl;
  let nx = -tz, nz = tx; if (nx * mx < 0) { nx = -nx; nz = -nz; } // 桥朝向：远离村子
  const SPAN = 14;
  const farm = { x: 31 * mx, z: -1 }, field = { x: 30.5 * mx, z: 11.5, hx: 4.5, hz: 6 }, pen = { x: -21 * mx, z: 21, r: 6 };
  const roads = [
    smooth([[Vc.x, Vc.z], [Bc.x - nx * 9, Bc.z - nz * 9], [Bc.x - nx * 5, Bc.z - nz * 5], [Bc.x + nx * 5, Bc.z + nz * 5], [Bc.x + nx * 9, Bc.z + nz * 9], [farm.x - 4 * mx, farm.z + 3.5]], 60),
    smooth([[Vc.x, Vc.z], [-12 * mx, -5], [-19 * mx, -10], [Hc.x + 3.5 * mx, Hc.z + 3]], 40),
    smooth([[Vc.x, Vc.z], [-6 * mx, 13], [-11 * mx, 24], [-9 * mx, 33]], 40)];
  const roadDist = (x, z) => Math.min(distPoly(roads[0], x, z), distPoly(roads[1], x, z), distPoly(roads[2], x, z));
  const baseH = (x, z) => 1.2 + 3.2 * Math.pow(fbm(x * .03 + 7, z * .03 + 3) * .5 + .5, 1.3) + 8.5 * Math.exp(-((x - Hc.x) ** 2 + (z - Hc.z) ** 2) / 150) + 5.5 * Math.exp(-((x - H2.x) ** 2 + (z - H2.z) ** 2) / 120);
  const plazaH = baseH(Vc.x, Vc.z);
  function H(x, z) { let h = baseH(x, z); h = lerp(plazaH, h, sstep(9, 21, Math.hypot(x - Vc.x, z - Vc.z)));
    const fd = Math.max(Math.abs(x - field.x) - field.hx, Math.abs(z - field.z) - field.hz); if (fd < 4) h = lerp(fieldH, h, sstep(0, 4, fd));
    const wd = waterDist(x, z), bw = 7 + sstep(50, 150, Math.hypot(x, z)) * 30; if (wd < bw) { h = lerp(h, .3, sstep(bw, 1.3, wd)); h -= 1.9 * sstep(1.1, -1.2, wd); } const rim = sstep(42, 56, Math.hypot(x, z)); return rim > 0 ? lerp(h, surf(x, z), rim) : h; }
  let fieldH = 0; fieldH = baseH(field.x, field.z);
  const bridgeY0 = (H(Bc.x - nx * SPAN / 2, Bc.z - nz * SPAN / 2) + H(Bc.x + nx * SPAN / 2, Bc.z + nz * SPAN / 2)) / 2;
  function groundY(x, z) { const h = H(x, z), u = (x - Bc.x) * nx + (z - Bc.z) * nz, v = (x - Bc.x) * tx + (z - Bc.z) * tz;
    if (Math.abs(u) < SPAN / 2 && Math.abs(v) < 1.7) { const t = (u + SPAN / 2) / SPAN; return Math.max(h, bridgeY0 + 5.2 * t * (1 - t) + .05); } return h; }
  const NR = 104, NS = 300, ringR = i => i / NR * RT;

  // ── 地形（极坐标网格）
  const tp = [], tIdx = [], tMask = [];
  for (let i = 0; i <= NR; i++) for (let s = 0; s <= NS; s++) { const th = s / NS * PI * 2, r = ringR(i), x = Math.cos(th) * r, z = Math.sin(th) * r, h = H(x, z); tp.push(x, h, z);
    const rd = roadDist(x, z) + fbm(x * .4, z * .4) * .6, wd = waterDist(x, z);
    const fx = Math.abs(x - field.x), fz = Math.abs(z - field.z), inField = fx < field.hx + .6 && fz < field.hz + .6;
    tMask.push({ n: fbm(x * .09 + 40, z * .09) * .5 + .5, n2: fbm(x * .33 + 7, z * .33) * .5 + .5, md: sstep(.02, .3, fbm(x * .07 + 11, z * .07)), path: sstep(1.8, .9, rd), plaza: sstep(7, 5, Math.hypot(x - Vc.x, z - Vc.z) + fbm(x * .5, z * .5)), sand: sstep(1.9, .9, wd), bed: sstep(.2, -.8, h), field: inField ? (.75 + .25 * Math.sin(x * 4.2)) : 0 }); }
  for (let i = 0; i < NR; i++) for (let s = 0; s < NS; s++) { const a = i * (NS + 1) + s, b = a + NS + 1; tIdx.push(a, a + 1, b, b, a + 1, b + 1); }
  const tg = new THREE.BufferGeometry(); tg.setAttribute('position', new THREE.Float32BufferAttribute(tp, 3)); tg.setIndex(tIdx); tg.computeVertexNormals();
  const tcol = new Float32Array(tp.length); tg.setAttribute('color', new THREE.BufferAttribute(tcol, 3));
  { const p = tg.attributes.normal; for (let s = 0; s <= NS; s++) p.setXYZ(s, 0, 1, 0); for (let i = 0; i <= NR; i++) { const a = i * (NS + 1), b = a + NS; const x = (p.getX(a) + p.getX(b)) / 2, y = (p.getY(a) + p.getY(b)) / 2, z = (p.getZ(a) + p.getZ(b)) / 2; p.setXYZ(a, x, y, z); p.setXYZ(b, x, y, z); } }
  const terrain = new THREE.Mesh(tg, MAT.terrain); terrain.receiveShadow = true; terrain.castShadow = true; group.add(terrain);
  const cDirt = col('#a5845a'), cCobble = col('#a99f8c'), cSand = col('#c9b888'), cBed = col('#4f6258'), cRock = col('#87847c'), cSoil = col('#6e4e34'), _c = col(0);
  recolor.push(() => { const nrm = tg.attributes.normal; for (let i = 0; i < tMask.length; i++) { const m = tMask[i];
      _c.copy(SS.grass[0]).lerp(SS.grass[1], m.n).multiplyScalar((.9 + .2 * m.n2) * lerp(1, .84, m.md)); _c.lerp(cSoil, m.field); _c.lerp(cDirt, m.path * .9); _c.lerp(cCobble, m.plaza * .85); _c.lerp(cSand, m.sand); _c.lerp(cBed, m.bed); _c.lerp(cRock, sstep(.86, .7, nrm.getY(i)) * (1 - sstep(36, 43, Math.hypot(tp[i * 3], tp[i * 3 + 2]))));
      tcol[i * 3] = _c.r; tcol[i * 3 + 1] = _c.g; tcol[i * 3 + 2] = _c.b; } tg.attributes.color.needsUpdate = true; });

  // ── 水面
  const waterMat = new THREE.MeshStandardMaterial({ color: 0x3fa9c4, roughness: .1, metalness: 0, transparent: true, opacity: .82 });
  waterMat.onBeforeCompile = sh => { sh.uniforms.uTime = U.time; sh.uniforms.uSky = U.sky; sh.uniforms.uSnow = U.snow; sh.uniforms.uInv = U.inv;
    sh.vertexShader = 'uniform float uInv; varying vec3 vWp;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vWp = (modelMatrix*vec4(position,1.)).xyz * uInv;');
    sh.fragmentShader = 'uniform float uTime,uSnow; uniform vec3 uSky; varying vec3 vWp;\n' + sh.fragmentShader
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        float fl = 1.-uSnow; vec2 q = vWp.xz;
        float wx = sin(q.x*1.7+uTime*1.3*fl)+sin(q.y*2.3-uTime*1.9*fl+q.x*.6)+.6*sin(q.x*5.1+q.y*4.3+uTime*2.6*fl);
        float wz = cos(q.y*1.9-uTime*1.6*fl)+sin(q.x*2.9+q.y*1.1+uTime*1.1*fl)+.6*cos(q.x*4.7-q.y*5.3+uTime*2.2*fl);
        normal = normalize(normal + (viewMatrix*vec4(wx,0.,wz,0.)).xyz*mix(.085,.012,uSnow));`)
      .replace('#include <opaque_fragment>', `float fr = pow(1.-clamp(dot(normal, normalize(vViewPosition)),0.,1.), 3.); outgoingLight = min(outgoingLight, vec3(5.)) + uSky*(.10+.55*fr);
        #include <opaque_fragment>`); };
  { const wp = [0, 0, 0], wi = []; for (let s = 0; s <= NS; s++) { const th = s / NS * PI * 2, r = 41; wp.push(Math.cos(th) * r, 0, Math.sin(th) * r); if (s < NS) wi.push(0, s + 2, s + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(wp, 3)); g.setIndex(wi); g.computeVertexNormals();
    const m = new THREE.Mesh(g, waterMat); m.receiveShadow = true; group.add(m); }
  // ── 占位与碰撞
  const circles = [];
  const blocked = (x, z, rad) => { if (Math.hypot(x, z) > R - 2.2 - rad * .3) return true; if (waterDist(x, z) < 1.2 + rad * .4) return true; if (roadDist(x, z) < 1.5 + rad * .5) return true;
    if (Math.abs(x - field.x) < field.hx + 1 + rad && Math.abs(z - field.z) < field.hz + 1 + rad) return true;
    for (const c of circles) if ((x - c.x) ** 2 + (z - c.z) ** 2 < (c.r + rad) ** 2) return true; return false; };
  const at = (x, z, ry = 0) => new Builder(bk, TRS(x, H(x, z), z, [0, ry, 0]));
  const face = (dx, dz) => Math.atan2(-dz, dx);

  // ── 建筑零件（和风）
  const TIMBER = col('#3d2c22'), STONE = col('#b3ada0'), IRON = col('#2d2d36'), VERM = col('#c8432b'), PAPER = col('#f1ead9'), GOLD = col('#d8b24a'), WIRE = col('#22222a');
  const WALLS = ['#f4f0e6', '#ece6d8', '#f6f2ea', '#e6dcc8', '#d9c9a4'].map(col), BOARD = ['#7a5a40', '#66493a', '#8a6a4a', '#5a4436'].map(col),
    KAWARA = ['#7e8696', '#6e778a', '#8a8e98', '#767e84', '#8c7266', '#64829e'].map(col), NOREN = ['#2f4a7a', '#b4532a', '#f0ece0', '#3d6a58', '#7a2f3a'].map(col), FLOWER_COLS = ['#ffffff', '#ffd84a', '#ff7fa8', '#b48cff', '#ff6b4a', '#ffa0c8'].map(col);
  function hip(B, w0, l0, w1, l1, h, y, c, key = 'roof', soffit = true) { B.add(key, frustum(w0, l0, w1, l1, h), TRS(0, y, 0), c); if (soffit) B.box('wood', w0 - .06, .12, l0 - .06, 0, y - .05, 0, TIMBER); }
  function shoji(F, u, v, ww, wh, o = {}) { const lit = rng() < (o.lit ?? .6), paper = o.paper ?? rng() < .5; F.box('wood', ww + .16, wh + .16, .09, u, v, .03, TIMBER);
    if (paper) F.box(lit ? 'shoji' : 'plain', ww, wh, .05, u, v, .07, PAPER); else F.box(lit ? 'glassLit' : 'glassDark', ww, wh, .05, u, v, .07);
    const nv = Math.max(2, Math.round(ww / .26)), nh = Math.max(2, Math.round(wh / .45)); for (let i = 1; i < nv; i++) F.box('wood', .03, wh, .04, u - ww / 2 + i * ww / nv, v, .1, TIMBER); for (let i = 1; i < nh; i++) F.box('wood', ww, .03, .04, u, v - wh / 2 + i * wh / nh, .1, TIMBER); }
  function slideDoor(F, u, o = {}) { const dw = o.dw ?? 1.7, dh = 1.95, pw = dw / 2 - .2; F.box('wood', dw + .2, dh + .12, .1, u, dh / 2 + .04, .03, TIMBER);
    for (const s of [-1, 1]) { const cx = u + s * dw / 4, zz = s > 0 ? .03 : 0; F.box('wood', dw / 2 - .04, dh - .06, .06, cx, dh / 2, .07 + zz, o.doorCol || BOARD[1]); F.box(o.lit ? 'shoji' : 'plain', pw, dh * .56, .03, cx, dh * .62, .11 + zz, PAPER);
      for (let i = 1; i < 4; i++) F.box('wood', .03, dh * .56, .03, cx - pw / 2 + i * pw / 4, dh * .62, .13 + zz, TIMBER); }
    F.box('stone', dw + .5, .2, .8, u, -.12, .4, STONE);
    if (o.noren) { F.box('wood', dw + .3, .05, .05, u, dh + .02, .22, TIMBER); for (let i = 0; i < 3; i++) F.box('plain', dw / 3 - .04, .55, .03, u - dw / 2 + (i + .5) * dw / 3, dh - .27, .22, o.noren); }
    if (o.chochin) { F.box('wood', .05, .05, .45, u + dw / 2 + .42, dh + .08, .22, TIMBER); F.add('chochin', new THREE.SphereGeometry(.2, 10, 8).scale(1, 1.3, 1), TRS(u + dw / 2 + .42, dh - .26, .4)); F.box('plain', .16, .06, .16, u + dw / 2 + .42, dh + .0, .4, IRON); F.box('plain', .16, .06, .16, u + dw / 2 + .42, dh - .52, .4, IRON); }
    else F.box('lamp', .18, .24, .18, u + dw / 2 + .32, dh - .12, .16); }
  function jStorey(B, w, L, y, h, o) { // 一层：真壁（露柱）+ 腰板 + 障子窗
    B.box(o.key, w, h, L, 0, y + h / 2, 0, o.wall);
    const fs = [[B.sub(TRS(0, y, L / 2)), w, 'pz'], [B.sub(TRS(0, y, -L / 2, [0, PI, 0])), w, 'nz'], [B.sub(TRS(w / 2, y, 0, [0, PI / 2, 0])), L, 'px'], [B.sub(TRS(-w / 2, y, 0, [0, -PI / 2, 0])), L, 'nx']];
    for (const [F, len, id] of fs) { const n = Math.max(2, Math.round(len / 1.7)), bw = len / n, t = .15;
      F.box('wood', len + .08, t, .09, 0, t / 2, .03, TIMBER); F.box('wood', len + .08, t, .09, 0, h - t / 2, .03, TIMBER);
      for (let i = 0; i <= n; i++) F.box('wood', t, h, .1, -len / 2 + i * bw + (i === 0 ? t / 2 - .04 : i === n ? -t / 2 + .04 : 0), h / 2, .03, TIMBER);
      if (o.engawa === id) { const ph = h - .75; F.box('wood', len + .3, .14, 1, 0, .22, .5, BOARD[2]); for (let i = 0; i <= n; i++) F.box('wood', .1, .24, .1, -len / 2 + i * bw, .06, .9, TIMBER);
        for (let i = 0; i < n; i++) { const u = -len / 2 + (i + .5) * bw, pw = bw - .22; F.box(o.engLit ? 'shoji' : 'plain', pw, ph, .05, u, .38 + ph / 2, .06, PAPER);
          for (let q = 1; q < 3; q++) { F.box('wood', .03, ph, .03, u - pw / 2 + q * pw / 3, .38 + ph / 2, .09, TIMBER); F.box('wood', pw, .03, .03, u, .38 + q * ph / 3, .09, TIMBER); } } continue; }
      if (o.koshi) F.box('wood', len, h * .32, .05, 0, h * .16 + .05, .02, o.koshi);
      for (let i = 0; i < n; i++) { const u = -len / 2 + (i + .5) * bw;
        if (o.door && id === 'px' && i === Math.floor(n / 2)) { slideDoor(F, u, { dw: Math.min(1.7, bw - .2), ...o.doorO }); continue; }
        if (rng() < (o.winP ?? .7)) shoji(F, u, h * .6, Math.min(1.15, bw * .62), Math.min(1, h * .4)); } }
    return fs; }
  function jRoof(B, W, L, y, o) { // 切妻屋顶：上陡下缓两段，带一点反翘
    const p = o.pitch ?? .5, ov = o.ov ?? .85, ovz = o.ovz ?? .65, th = .2, key = o.rkey || 'roof', xm = W * .22, pu = p * 1.25, pl = p * .8, rh = .14 + (W / 2 - xm) * pl + xm * pu, y1 = rh - xm * pu, xe = W / 2 + ov, ye = y1 - (xe - xm) * pl, Lz = L + ovz * 2, dark = o.roof.clone().multiplyScalar(.72);
    const sh = new THREE.Shape(); sh.moveTo(-W / 2, 0); sh.lineTo(W / 2, 0); sh.lineTo(xm, y1 - .06); sh.lineTo(0, rh - .06); sh.lineTo(-xm, y1 - .06); sh.closePath();
    B.add(o.wkey || 'plaster', new THREE.ExtrudeGeometry(sh, { depth: L, bevelEnabled: false }), TRS(0, y, -L / 2), o.wall);
    for (const s of [-1, 1]) for (const [ax, ay, bx, by] of [[0, rh, xm, y1], [xm, y1, xe, ye]]) { const len = Math.hypot(bx - ax, by - ay) + .05, a = Math.atan2(ay - by, bx - ax), cx = s * (ax + bx) / 2, cy = y + (ay + by) / 2;
        B.add(key, swapUV(boxUV(new THREE.BoxGeometry(len, th, Lz), len, th, Lz)), TRS(cx, cy + th * .4, 0, [0, 0, -s * a]), o.roof);
        for (const e of [-1, 1]) B.box('wood', len, .2, .1, cx, cy + .02, e * (Lz / 2 - .1), TIMBER, [0, 0, -s * a]); }
    B.box(key, .46, .3, Lz + .16, 0, y + rh + .2, 0, dark); for (const e of [-1, 1]) B.box(key, .62, .48, .2, 0, y + rh + .22, e * (Lz / 2 + .06), dark);
    for (const [zz, ry] of [[L / 2, 0], [-L / 2, PI]]) { const F = B.sub(TRS(0, y, zz, [0, ry, 0])); F.box('wood', W, .15, .09, 0, .07, .03, TIMBER); if (rh > 1.25) { F.box('wood', .14, rh - .3, .09, 0, (rh - .3) / 2, .03, TIMBER); F.box('wood', .7, .46, .07, 0, rh * .4, .05, TIMBER); } }
    return rh; }
  function vend(F) { const c = pick(['#f2f2f0', '#d8402f', '#2f6fb8'].map(col)); F.box('stone', 1.25, 1, .95, 0, -.42, .45, STONE); F.box('plain', .95, 1.8, .7, 0, .98, .45, c); F.box('shoji', .78, .78, .04, 0, 1.4, .81);
    for (let i = 0; i < 5; i++) F.box('plain', .09, .22, .03, -.3 + i * .15, 1.4, .84, pick(['#e2542c', '#f0b83a', '#3f8fd0', '#58a858', '#ffffff'].map(col))); F.box('plain', .78, .5, .03, 0, .55, .81, c.clone().multiplyScalar(.8)); F.box('plain', .3, .1, .03, 0, .25, .82, IRON); }
  let vendN = 0;
  function house(x, z, ry, o = {}) { const B = at(x, z, ry), w = o.w ?? rr(4.6, 5.8), L = o.L ?? rr(6.2, 8.8), two = o.two ?? rng() < .5, dark = rng() < .38, thatch = !!o.thatch, wing = o.wing ?? rng() < .3;
    const s = { key: dark ? 'wood' : 'plaster', wkey: dark ? 'wood' : 'plaster', wall: dark ? pick(BOARD) : pick(WALLS), roof: thatch ? col('#b39a62') : pick(KAWARA), rkey: thatch ? 'thatch' : 'roof', koshi: dark ? null : rng() < .7 ? pick(BOARD) : null, engLit: rng() < .6 };
    B.box('stone', w + .5, 2.4, L + .5, 0, -.95, 0, STONE); let y = .25, W = w, LL = L, rh; const h1 = 2.5;
    jStorey(B, w, L, y, h1, { ...s, door: true, engawa: !wing && rng() < .65 ? 'nx' : null, doorO: { noren: rng() < .55 ? pick(NOREN) : null, chochin: rng() < .3, doorCol: pick(BOARD), lit: rng() < .7 } }); y += h1;
    if (two) { W = w - 1.1; LL = L - 1.3; hip(B, w + 1.7, L + 1.7, W + .1, LL + .1, .6, y - .08, s.roof); jStorey(B, W, LL, y, 2.5, { ...s, koshi: null, winP: .8 }); y += 2.5; rh = jRoof(B, W, LL, y, s); }
    else if (thatch || rng() < .4) { const pt = thatch ? .95 : .5, w1 = w * .5, l1 = L - w + w1, rise = (w + 1.8 - w1) / 2 * pt; hip(B, w + 1.8, L + 1.8, w1, l1, rise, y - .1, s.roof, s.rkey); rh = rise - .1 + jRoof(B, w1, l1, y + rise - .1, { ...s, ov: .1, ovz: .12, pitch: pt * 1.1 }); LL = l1; }
    else rh = jRoof(B, w, L, y, s);
    if (thatch || rng() < .3) { const cz = LL * rr(-.25, .25); B.box('wood', .5, .36, .7, 0, y + rh + .45, cz, TIMBER); B.box('wood', .7, .08, .9, 0, y + rh + .66, cz, TIMBER); chimneys.push(B.pt(0, y + rh + .7, cz)); }
    if (wing) { const ww = w * .7, wl = rr(2.8, 3.8), Wb = B.sub(TRS(-w / 2 - wl / 2 + .15, 0, L * rr(-.18, .18), [0, PI / 2, 0])); Wb.box('stone', ww + .4, 2.4, wl + .4, 0, -.95, 0, STONE); jStorey(Wb, ww, wl, .25, 2.3, { ...s, winP: .6 }); jRoof(Wb, ww, wl, 2.55, { ...s, pitch: .45, ov: .55 }); }
    if (o.vend) vend(B.sub(TRS(w / 2 + .12, 0, L / 2 - .75, [0, PI / 2, 0])));
    circles.push({ x, z, r: Math.max(w, L) / 2 + 1.3, house: true }); }
  function toro(x, z) { const B = at(x, z, rng() * .3), d = STONE.clone().multiplyScalar(.85); B.box('stone', .6, .5, .6, 0, .1, 0, STONE); B.add('stone', new THREE.CylinderGeometry(.13, .16, 1, 8), TRS(0, .8, 0), STONE); B.box('stone', .62, .12, .62, 0, 1.36, 0, STONE); B.box('lamp', .34, .36, .34, 0, 1.6, 0);
    for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) B.box('stone', .07, .36, .07, a * .17, 1.6, b * .17, d); B.add('stone', new THREE.ConeGeometry(.58, .4, 4), TRS(0, 1.98, 0, [0, PI / 4, 0]), d); B.add('stone', new THREE.SphereGeometry(.1, 6, 5), TRS(0, 2.24, 0), STONE); circles.push({ x, z, r: .5 }); }
  function torii(x, z, ry) { const B = at(x, z, ry); for (const s of [-1, 1]) { B.add('plain', new THREE.CylinderGeometry(.2, .25, 4.7, 10), TRS(0, 2.2, s * 1.9, [-s * .035, 0, 0]), VERM); B.add('plain', new THREE.CylinderGeometry(.33, .36, .6, 10), TRS(0, .1, s * 1.98), IRON); }
    B.box('plain', .3, .3, 4.7, 0, 3.5, 0, VERM); B.box('plain', .4, .34, 5.5, 0, 4.5, 0, VERM); B.box('plain', .54, .16, 5.2, 0, 4.75, 0, IRON);
    for (const s of [-1, 1]) B.box('plain', .54, .16, 1, 0, 4.81, s * 2.95, IRON, [-s * .13, 0, 0]); B.box('plain', .12, .72, .5, 0, 4, 0, IRON); B.box('plain', .16, .5, .32, 0, 4, 0, GOLD); circles.push({ x, z, r: 2.2, keep: true }); }
  function shrine(x, z, ry) { const B = at(x, z, ry), w = 4.2, L = 5.2, wall = col('#f4f0e6'), roof = col('#5d8576'), y = 1.06, h = 2.6, post = () => new THREE.CylinderGeometry(.14, .14, h, 8);
    B.box('stone', 7.4, 2.6, 8, 0, -.7, 0, STONE); for (let i = 0; i < 3; i++) B.box('stone', .5, .2, 3, 3.95 + i * .5, .5 - i * .2, 0, STONE);
    B.box('wood', w + 1.8, .22, L + 1.8, 0, .95, 0, BOARD[0]); B.box('plaster', w, h, L, 0, y + h / 2, 0, wall);
    for (const a of [-1, 1]) { for (let k = 0; k <= 3; k++) B.add('plain', post(), TRS(a * w / 2, y + h / 2, -L / 2 + k * L / 3), VERM); B.box('plain', .16, .2, L + .3, a * w / 2, y + h - .1, 0, VERM); B.box('plain', .12, .14, L + .2, a * w / 2, y + .9, 0, VERM); }
    for (const b of [-1, 1]) { B.add('plain', post(), TRS(0, y + h / 2, b * L / 2), VERM); B.box('plain', w + .3, .2, .16, 0, y + h - .1, b * L / 2, VERM); }
    const F = B.sub(TRS(w / 2, y, 0, [0, PI / 2, 0])); for (const s of [-1, 0, 1]) { const pw = L / 3 - .34; F.box('wood', pw, h - .5, .06, s * L / 3, (h - .5) / 2 + .05, .04, col('#4a3426')); F.box('shoji', pw - .26, (h - .5) * .5, .03, s * L / 3, h * .52, .08); for (let q = 1; q < 4; q++) F.box('wood', .03, (h - .5) * .5, .03, s * L / 3 - (pw - .26) / 2 + q * (pw - .26) / 4, h * .52, .1, TIMBER); }
    for (const s of [-1, 1]) B.add('plain', post(), TRS(2.85, y + h / 2, s * 1.5), VERM); B.box('plain', .16, .18, 3.3, 2.85, y + h - .5, 0, VERM);
    B.add('plain', new THREE.CylinderGeometry(.09, .09, 2.7, 6), TRS(2.98, y + h - .78, 0, [PI / 2, 0, 0]), col('#d8c080')); for (let i = 0; i < 4; i++) B.box('plain', .02, .32, .13, 3, y + h - 1.02, -.9 + i * .6, WHITE);
    B.box('wood', .6, .45, 1.1, 2.55, y + .22, 0, col('#5a4030'));
    const yb = y + h - .1, w0 = w + 3.4, l0 = L + 3.4, w1 = w * .55, l1 = L - w + w1; hip(B, w0, l0, w0 - 2.4, l0 - 2.4, .4, yb, roof); hip(B, w0 - 2.4, l0 - 2.4, w1, l1, 1.05, yb + .4, roof, 'roof', false);
    const yt = yb + 1.45 + jRoof(B, w1, l1, yb + 1.45, { roof, wall, wkey: 'plaster', ov: .12, ovz: .15, pitch: .78 });
    for (const e of [-1, 1]) for (const s of [-1, 1]) B.box('plain', .1, 1.5, .12, 0, yt + .5, e * (l1 / 2 + .12), GOLD, [0, 0, s * .55]); for (let k = -1; k <= 1; k++) B.add('plain', new THREE.CylinderGeometry(.11, .11, .9, 8), TRS(0, yt + .46, k * l1 / 4, [0, 0, PI / 2]), col('#6a4a30'));
    const tp = B.pt(8.2, 0, 0); torii(tp.x, tp.z, ry); for (const s of [-1, 1]) { const q = B.pt(5.9, 0, s * 2.2); toro(q.x, q.z); }
    circles.push({ x, z, r: 6.8, house: true }); return B; }
  function pagoda(x, z, ry) { const B = at(x, z, ry), wall = col('#f4f0e6'), roof = col('#5a6070'), bronze = col('#6f6a50'), bs = [3.7, 3.1, 2.6], hs = [2.7, 2.1, 2]; B.box('stone', 6.6, 2.8, 6.6, 0, -.8, 0, STONE); B.box('stone', 2.4, .3, 7.4, 0, .15, 0, STONE); B.box('stone', 7.4, .3, 2.4, 0, .15, 0, STONE); let y = .6;
    for (let t = 0; t < 3; t++) { const b = bs[t], h = hs[t], e = b + 3.6 - t * .3, top = t < 2 ? bs[t + 1] + 1.3 : .3, rise = t < 2 ? .85 : 1.6; B.box('plaster', b, h, b, 0, y + h / 2, 0, wall);
      for (let i = 0; i < 4; i++) { const F = B.sub(TRS(0, y, 0, [0, i * PI / 2, 0])).sub(TRS(0, 0, b / 2)); for (let k = 0; k <= 3; k++) F.box('plain', .16, h, .12, -b / 2 + k * b / 3 + (k === 0 ? .08 : k === 3 ? -.08 : 0), h / 2, .03, VERM);
        F.box('plain', b + .1, .16, .12, 0, h - .08, .04, VERM); F.box('plain', b + .1, .14, .12, 0, .07, .04, VERM); F.box('wood', b / 3 - .3, h * .56, .06, 0, h * .4, .04, col('#4a3426'));
        for (const s of [-1, 1]) { const ww = b / 3 - .4; F.box(rng() < .6 ? 'shoji' : 'plain', ww, h * .3, .05, s * b / 3, h * .55, .04, PAPER); for (let q = 1; q < 3; q++) F.box('wood', .03, h * .3, .03, s * b / 3 - ww / 2 + q * ww / 3, h * .55, .07, TIMBER); }
        if (t > 0) { for (const hh of [.28, .55]) F.box('plain', b + 1.16, .07, .07, 0, hh, .58, VERM); for (const s of [-1, 0, 1]) F.box('plain', .09, .62, .09, s * (b / 2 + .58), .3, .58, VERM); } }
      hip(B, e, e, e - 2.2, e - 2.2, .4, y + h - .1, roof); hip(B, e - 2.2, e - 2.2, top, top, rise, y + h + .3, roof, 'roof', false); y += h + .3 + rise - (t < 2 ? .12 : 0); }
    B.add('plain', new THREE.CylinderGeometry(.3, .4, .3, 8), TRS(0, y + .1, 0), bronze); B.add('plain', new THREE.CylinderGeometry(.06, .1, 3.4, 6), TRS(0, y + 1.7, 0), bronze); for (let k = 0; k < 6; k++) B.add('plain', new THREE.CylinderGeometry(.36 - k * .04, .36 - k * .04, .06, 10), TRS(0, y + .8 + k * .34, 0), GOLD); B.add('plain', new THREE.SphereGeometry(.14, 8, 6), TRS(0, y + 3.45, 0), GOLD);
    circles.push({ x, z, r: 5.6, house: true }); }
  function well(x, z) { const B = at(x, z, rr(0, 3)); B.add('stone', scaleUV(new THREE.CylinderGeometry(1.05, 1.15, 1, 10), 7, 1), TRS(0, .5, 0), STONE); B.add('glassDark', new THREE.CylinderGeometry(.85, .85, .05, 10), TRS(0, .9, 0));
    for (const s of [-1, 1]) B.box('wood', .14, 2.2, .14, s * .95, 1.5, 0, TIMBER); B.box('wood', 2.1, .1, .1, 0, 2.1, 0, TIMBER); const rc2 = pick(KAWARA);
    for (const s of [-1, 1]) B.add('roof', swapUV(boxUV(new THREE.BoxGeometry(1.25, .1, 2.6), 1.25, .1, 2.6)), TRS(0, 2.72, 0, [0, PI / 2, 0]).multiply(TRS(s * .48, 0, 0, [0, 0, -s * .55])), rc2);
    B.box('wood', .3, .32, .3, .1, 1.25, 0, col('#7a5a3a')); circles.push({ x, z, r: 1.8 }); }
  function stall(x, z, ry) { const B = at(x, z, ry); for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) B.box('wood', .1, b > 0 ? 2.1 : 2.6, .1, a * 1.3, b > 0 ? 1.05 : 1.3, b * .8, TIMBER);
    B.add('cloth', boxUV(new THREE.BoxGeometry(3, .05, 2.1), 3, .05, 2.1), TRS(0, 2.4, 0, [.3, 0, 0])); B.box('wood', 2.7, .1, 1.3, 0, .95, 0, col('#9a7650')); B.box('wood', 2.5, .5, .1, 0, .65, .6, col('#8a6844'));
    for (let i = 0; i < 9; i++) B.add('plain', new THREE.SphereGeometry(.13, 7, 5), TRS(rr(-1.1, 1.1), 1.12, rr(-.45, .45)), pick(['#e2542c', '#f0b83a', '#7ab648', '#c8402a', '#f08a3a'].map(col)));
    for (let i = -1; i <= 1; i++) B.add('chochin', new THREE.SphereGeometry(.16, 10, 8).scale(1, 1.25, 1), TRS(i * .9, 1.82, 1.02));
    for (const s of [-1, 1]) B.box('wood', .5, .4, .5, s * .7 + rr(-.1, .1), .2, 1.05, col('#a07a4e')); circles.push({ x, z, r: 2.2 }); }
  function fence(pts, skip = -1) { for (let i = 0; i < pts.length; i++) { const [x, z] = pts[i], y = H(x, z); bk.add('wood', boxUV(new THREE.BoxGeometry(.15, 1, .15), .15, 1, .15), TRS(x, y + .45, z, [0, rng(), 0]), TIMBER.clone().multiplyScalar(1.5));
      if (i < pts.length - 1 && i !== skip) { const [x2, z2] = pts[i + 1], y2 = H(x2, z2), d = Math.hypot(x2 - x, z2 - z);
        for (const hh of [.38, .72]) bk.add('wood', boxUV(new THREE.BoxGeometry(d, .09, .06), d, .09, .06), TRS((x + x2) / 2, (y + y2) / 2 + hh, (z + z2) / 2, [0, face(x2 - x, z2 - z), Math.atan2(y2 - y, d)]), TIMBER.clone().multiplyScalar(1.6)); } } }
  function pole(x, z, ry, lamp) { const B = at(x, z, ry), c = col('#5c5148'); B.add('plain', new THREE.CylinderGeometry(.08, .12, 6.4, 7), TRS(0, 2.9, 0), c); B.box('plain', 1.5, .09, .09, 0, 5.75, 0, c); B.box('plain', 1.1, .08, .08, 0, 5.2, 0, c);
    for (const s of [-1, 0, 1]) B.add('plain', new THREE.CylinderGeometry(.04, .05, .14, 5), TRS(s * .65, 5.86, 0), WHITE); if (rng() < .4) B.add('plain', new THREE.CylinderGeometry(.2, .2, .55, 8), TRS(0, 4.6, .26), col('#8a8f94'));
    if (lamp) { B.box('plain', .9, .05, .05, .45, 4, 0, IRON); B.box('lamp', .34, .1, .2, .85, 3.94, 0); lamps.push(B.pt(.85, 3.8, 0)); }
    return [-1, 0, 1].map(s => B.pt(s * .65, 5.93, 0)); }
  function wire(a, b) { const n = 5, sag = a.distanceTo(b) * .035; let p = a.clone(); for (let i = 1; i <= n; i++) { const t = i / n, q = a.clone().lerp(b, t); q.y -= sag * 4 * t * (1 - t); const dx = q.x - p.x, dy = q.y - p.y, dz = q.z - p.z;
      bk.add('plain', new THREE.BoxGeometry(Math.hypot(dx, dy, dz) + .01, .03, .03), TRS((p.x + q.x) / 2, (p.y + q.y) / 2, (p.z + q.z) / 2, [0, face(dx, dz), Math.atan2(dy, Math.hypot(dx, dz))]), WIRE); p = q; } }
  function jizo(x, z, ry) { const B = at(x, z, ry); for (let i = -1; i <= 1; i++) { const s = i ? .85 : 1; B.add('stone', new THREE.CylinderGeometry(.13 * s, .2 * s, .6 * s, 8), TRS(0, .36 * s, i * .55), STONE); B.add('stone', new THREE.SphereGeometry(.16 * s, 8, 6), TRS(0, .78 * s, i * .55), STONE);
      B.box('plain', .05, .2 * s, .26 * s, .16 * s, .52 * s, i * .55, VERM); B.add('plain', new THREE.SphereGeometry(.175 * s, 8, 4, 0, 6.283, 0, 1.25), TRS(0, .8 * s, i * .55), VERM); } B.box('stone', .7, .14, 2, 0, .02, 0, STONE); circles.push({ x, z, r: 1.1 }); }
  const FIELD_RIDGES = [-2, 2], hazaSpots = [];
  // 稻架（はざ）：立柱加四道横杆，常年立在田边
  function haza(x, z, ry, n = 4) { const B = at(x, z, ry), W = col('#6b5238'), L = (n - 1) * 1.5; for (let i = 0; i < n; i++) B.add('plain', new THREE.CylinderGeometry(.06, .08, 3.3, 6), TRS(i * 1.5 - L / 2, 1.65, 0), W); for (let k = 0; k < 4; k++) B.box('plain', L + .5, .07, .07, 0, .8 + k * .7, 0, W); for (const s of [-1, 1]) B.add('plain', new THREE.CylinderGeometry(.05, .05, 2.6, 5), TRS(s * (L / 2 + .25), 1.1, .5, [.42, 0, 0]), W); hazaSpots.push({ x, z, ry, L }); circles.push({ x, z, r: L / 2 + .6 }); }

  // ── 布置小城
  well(Vc.x, Vc.z); circles.push({ x: Vc.x, z: Vc.z, r: 4.2 });
  const Sc = { x: -5 * mx + j() * .4, z: -15.5 }; shrine(Sc.x, Sc.z, face(Vc.x - Sc.x, Vc.z - Sc.z));
  pagoda(Hc.x, Hc.z, rr(0, .6));
  const tryHouse = (a, rad, o) => { for (const da of [0, .22, -.22, .44, -.44]) { const x = Vc.x + Math.cos(a + da) * rad, z = Vc.z + Math.sin(a + da) * rad;
      if (waterDist(x, z) < 5.5 || roadDist(x, z) < 3.6 || Math.hypot(x, z) > R - 8) continue; if (circles.some(c => (c.house || c.keep) && Math.hypot(c.x - x, c.z - z) < c.r + 4.6)) continue;
      house(x, z, face(Vc.x - x, Vc.z - z) + rr(-.18, .18), o); return true; } return false; };
  const a0 = rng() * 6.28; for (let i = 0; i < 7; i++) tryHouse(a0 + i * 6.283 / 7 + rr(-.12, .12), rr(10.8, 12.6), { two: rng() < .7, vend: vendN < 3 && rng() < .5 && ++vendN > 0 });
  for (let i = 0; i < 10; i++) if (rng() < .8) tryHouse(a0 + .4 + i * .6283 + rr(-.15, .15), rr(19.5, 23), { two: rng() < .35 });
  house(farm.x, farm.z, face(-mx, .6), { w: 5.6, L: 8.6, two: false, wing: false, thatch: true });
  stall(Vc.x + 3.6, Vc.z - 3.2, rr(0, 6.28)); stall(Vc.x - 3.8, Vc.z + 3, rr(0, 6.28));
  // 朱红拱桥
  { const B = new Builder(bk, TRS(Bc.x, 0, Bc.z, [0, face(nx, nz), 0])), y0 = bridgeY0, S = SPAN, sh = new THREE.Shape(), a = y0 - .1;
    sh.moveTo(-S / 2, -1.6); sh.lineTo(-S / 2, y0); sh.quadraticCurveTo(0, y0 + 2.6, S / 2, y0); sh.lineTo(S / 2, -1.6); sh.lineTo(3.3, -1.6); sh.lineTo(3.3, -.5); sh.absarc(0, -.5, 3.3, 0, PI, false); sh.lineTo(-3.3, -1.6); sh.closePath();
    B.add('stone', new THREE.ExtrudeGeometry(sh, { depth: 3.4, bevelEnabled: false, curveSegments: 16 }), TRS(0, 0, -1.7), STONE);
    const band = (lo, hi) => { const p = new THREE.Shape(); p.moveTo(-S / 2, a + lo); p.quadraticCurveTo(0, a + 2.6 + lo, S / 2, a + lo); p.lineTo(S / 2, a + hi); p.quadraticCurveTo(0, a + 2.6 + hi, -S / 2, a + hi); p.closePath(); return p; };
    for (const s of [-1, 1]) { for (const [lo, hi] of [[1.02, 1.18], [.5, .6]]) B.add('plain', new THREE.ExtrudeGeometry(band(lo, hi), { depth: .12, bevelEnabled: false, curveSegments: 16 }), TRS(0, 0, s * 1.6 - .06), VERM);
      for (let k = 0; k <= 8; k++) { const t = k / 8, px = -S / 2 + S * t, py = a + 2.6 * t * (1 - t) * 2; B.box('plain', .17, 1.36, .17, px, py + .62, s * 1.6, VERM); B.box('plain', .23, .1, .23, px, py + 1.34, s * 1.6, k % 8 ? IRON : GOLD); } } }
  // 电线杆（带路灯）与电线、地藏、水田
  for (const rd of roads) { let acc = 5, prev = null; const side = rng() < .5 ? 1 : -1; for (let i = 1; i < rd.length - 1; i++) { acc += Math.hypot(rd[i][0] - rd[i - 1][0], rd[i][1] - rd[i - 1][1]); if (acc < 9.5) continue;
      const dx = rd[i + 1][0] - rd[i][0], dz = rd[i + 1][1] - rd[i][1], l = Math.hypot(dx, dz), x = rd[i][0] - dz / l * 2.1 * side, z = rd[i][1] + dx / l * 2.1 * side;
      if (waterDist(x, z) < 2 || Math.hypot(x - Vc.x, z - Vc.z) < 6.5 || circles.some(c => Math.hypot(c.x - x, c.z - z) < c.r + .3)) continue;
      const tops = pole(x, z, face(rd[i][0] - x, rd[i][1] - z), lamps.length < 10); circles.push({ x, z, r: .5 }); if (prev && prev[1].distanceTo(tops[1]) < 24) for (let k = 0; k < 3; k++) wire(prev[k], tops[k]); prev = tops; acc = 0; } }
  { const rd = roads[2], i = 24, dx = rd[i + 1][0] - rd[i][0], dz = rd[i + 1][1] - rd[i][1], l = Math.hypot(dx, dz), x = rd[i][0] + dz / l * 2.6, z = rd[i][1] - dx / l * 2.6; if (!blocked(x, z, 1)) jizo(x, z, face(rd[i][0] - x, rd[i][1] - z)); }
  { const f = field, e = .55, c = col('#8b7a52'), bank = (w, d, x, z) => { const g = new THREE.BoxGeometry(w, .4, d, Math.max(1, Math.round(w / .8)), 1, Math.max(1, Math.round(d / .8))), p = g.attributes.position; for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) { p.setX(i, p.getX(i) * (w < d ? .55 : 1)); p.setZ(i, p.getZ(i) * (w < d ? 1 : .55)); p.setY(i, p.getY(i) + .05 * Math.sin(p.getX(i) * 2.1 + p.getZ(i) * 1.7)); } g.computeVertexNormals(); bk.add('plain', g, TRS(x, fieldH + .06, z), c); };
    for (const s of [-1, 1]) { bank(f.hx * 2 + e * 2 + .7, .7, f.x, f.z + s * (f.hz + e)); bank(.7, f.hz * 2 + e * 2 + .7, f.x + s * (f.hx + e), f.z); } for (const s of FIELD_RIDGES) bank(f.hx * 2 + e * 2, .5, f.x, f.z + s);
    const pm = new THREE.Mesh(new THREE.PlaneGeometry(f.hx * 2 + e * 2, f.hz * 2 + e * 2).rotateX(-PI / 2), waterMat); pm.position.set(f.x, fieldH + .07, f.z); pm.receiveShadow = true; group.add(pm); }
  for (let i = 0; i < 2; i++) { const x = field.x - mx * (field.hx + 2.6), z = field.z - 3 + i * 6; if (!blocked(x, z, 1.2)) haza(x, z, PI / 2); }

  // ── 合并静态建筑网格
  for (const [key, mat] of [['plaster', MAT.plaster], ['stone', MAT.stone], ['wood', MAT.wood], ['roof', MAT.roof], ['plain', MAT.plain], ['cloth', MAT.cloth], ['glassLit', MAT.glassLit], ['glassDark', MAT.glassDark], ['lamp', MAT.lamp], ['shoji', MAT.shoji], ['chochin', MAT.chochin], ['thatch', MAT.thatch]]) {
    const g = bk.merged(key); if (!g) continue; const m = new THREE.Mesh(g, mat); m.castShadow = key !== 'lamp'; m.receiveShadow = true; group.add(m); }

  // ── 实例化植被
  const _m4 = new THREE.Matrix4(), _p = new V3(), _s = new V3(), _qq = new THREE.Quaternion(), _col = col(0);
  const mk = (x, y, z, sx, sy, sz, ry = 0, rx = 0, rz = 0) => { _e.set(rx, ry, rz); _qq.setFromEuler(_e); return new THREE.Matrix4().compose(_p.set(x, y, z), _qq, _s.set(sx, sy, sz)); };
  function inst(geo, mat, items, cast = true, receive = true) { if (!items.length) return null; const m = new THREE.InstancedMesh(geo, mat, items.length);
    items.forEach((it, i) => { m.setMatrixAt(i, it.m); m.setColorAt(i, it.c || WHITE); }); m.castShadow = cast; m.receiveShadow = receive; group.add(m); return m; }
  const blobs = [], sats = [], cones = [], trunks = [], bushes = [], rocks = [], farB = [], farC = [], farT = [];
  const style = () => ({ slot: Math.floor(rng() * 5), as: Math.floor(rng() * 3), ak: rng() < .42 ? 1 : .3 });
  function tree(x, z, kind, sc = 1) { const y = H(x, z) - .1, S = style(), jt = () => rr(.86, 1.12);
    if (kind === 'con') { const h = rr(5.5, 8.5) * sc, r = rr(1.5, 2) * sc; trunks.push({ m: mk(x, y, z, .28 * sc, h * .35, .28 * sc) });
      for (let k = 0; k < 4; k++) { const f = k / 4; cones.push({ m: mk(x, y + h * (.16 + f * .62), z, r * (1 - f * .68), h * .3 * (1 - f * .25), r * (1 - f * .68), rng() * 6), con: true, jit: jt() * (1.1 - f * .08), ...S, ak: .55 }); } }
    else if (kind === 'tall') { const h = rr(6, 8) * sc; trunks.push({ m: mk(x, y, z, .3 * sc, h * .4, .3 * sc) }); for (let k = 0; k < 3; k++) blobs.push({ m: mk(x + rr(-.2, .2), y + h * (.38 + k * .25), z + rr(-.2, .2), (1.35 - k * .28) * sc, 1.7 * sc, (1.35 - k * .28) * sc, rng() * 6), jit: jt(), ...S }); }
    else if (kind === 'pine') { const h = rr(4.6, 6.6) * sc, lx = rr(-.24, .24), lz = rr(-.24, .24), S2 = { ...S, con: true, ak: .5 }; trunks.push({ m: mk(x, y, z, .26 * sc, h, .26 * sc, 0, lz, -lx) });
      for (let k = 0; k < 4; k++) { const f = .52 + k * .17, r = (1.95 - k * .33) * sc * rr(.85, 1.1), a = rng() * 6.283, off = k < 3 ? r * .5 : 0;
        (k ? sats : blobs).push({ m: mk(x + f * h * Math.sin(lx) + Math.cos(a) * off, y + f * h, z + f * h * Math.sin(lz) + Math.sin(a) * off, r, r * .36, r, rng() * 6), jit: jt(), ...S2 }); } }
    else { const th = rr(1.7, 2.6) * sc, r = rr(1.7, 2.4) * sc; trunks.push({ m: mk(x, y, z, .34 * sc, th + r * .4, .34 * sc, 0, rr(-.08, .08), rr(-.08, .08)) });
      blobs.push({ m: mk(x, y + th + r * .75, z, r, r * .92, r, rng() * 6, rng(), rng()), jit: jt(), ...S }); const n = 3 + Math.floor(rng() * 3);
      for (let k = 0; k < n; k++) { const a = k / n * 6.283 + rng(), rr2 = r * rr(.52, .72); sats.push({ m: mk(x + Math.cos(a) * r * .7, y + th + r * rr(.35, .7), z + Math.sin(a) * r * .7, rr2, rr2 * .9, rr2, rng() * 6, rng(), rng()), jit: jt(), ...S }); } }
    circles.push({ x, z, r: 1.25 * sc }); }
  tree(Vc.x - 4.6 * mx, Vc.z - 4.4, 'oak', 1.25);
  { const d = Math.hypot(Vc.x - Sc.x, Vc.z - Sc.z), ux = (Vc.x - Sc.x) / d, uz = (Vc.z - Sc.z) / d; for (const s of [-1, 1]) { const x = Sc.x + ux * 4.5 - uz * s * 5.6, z = Sc.z + uz * 4.5 + ux * s * 5.6; if (!blocked(x, z, 1)) tree(x, z, 'pine', 1.15); } }
  // 竹林
  const bambooI = []; { const grove = (cx, cz, n, rad) => { for (let i = 0; i < n; i++) { const a = rng() * 6.283, r = Math.sqrt(rng()) * rad, x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r; if (blocked(x, z, .2)) continue; const s = rr(.8, 1.25); bambooI.push({ m: mk(x, H(x, z) - .05, z, s, s * rr(.9, 1.2), s, rng() * 6, rr(-.05, .05), rr(-.05, .05)), c: new THREE.Color().setScalar(rr(.88, 1.1)) }); } circles.push({ x: cx, z: cz, r: rad * .8 }); };
    const d = Math.hypot(Vc.x - Sc.x, Vc.z - Sc.z); grove(Sc.x - (Vc.x - Sc.x) / d * 9.5, Sc.z - (Vc.z - Sc.z) / d * 9.5, 70, 4.2);
    for (let k = 0, g = 0; k < 60 && g < 3; k++) { const a = rng() * 6.283, r = rr(22, 37), x = Math.cos(a) * r, z = Math.sin(a) * r; if (blocked(x, z, 4) || Math.hypot(x - Sc.x, z - Sc.z) < 16 || Math.hypot(x - pen.x, z - pen.z) < pen.r + 5) continue; grove(x, z, 55, 3.6); g++; } }
  for (let i = 0; i < 1100 && trunks.length < 140; i++) { const a = rng() * 6.283, r = Math.sqrt(rng()) * (R - 3), x = Math.cos(a) * r, z = Math.sin(a) * r; if (blocked(x, z, 1.5)) continue;
    const forest = fbm(x * .06 + 20, z * .06 + 9), dv = Math.hypot(x - Vc.x, z - Vc.z); if (forest < -.05 && rng() > .12) continue; if (dv < 9) continue; if (Math.hypot(x - Hc.x, z - Hc.z) < 8) continue;
    const high = H(x, z) > 4.6 || Math.hypot(x - H2.x, z - H2.z) < 13; const q = rng(); tree(x, z, high ? (q < .65 ? 'con' : q < .82 ? 'pine' : 'oak') : q < .17 ? 'pine' : q < .28 ? 'tall' : q < .36 ? 'con' : 'oak', rr(.8, 1.15)); }
  for (let i = 0, n2 = 0; i < 1200 && n2 < 46; i++) { const a = rng() * 6.283, r = rr(R - 3, 53), x = Math.cos(a) * r, z = Math.sin(a) * r; if (waterDist(x, z) < 3 || circles.some(c => (x - c.x) ** 2 + (z - c.z) ** 2 < (c.r + 1.5) ** 2)) continue;
    if (fbm(x * .05 + 20, z * .05 + 9) < 0 && rng() > .1) continue; { const q = rng(); tree(x, z, q < .26 ? 'con' : q < .42 ? 'pine' : q < .52 ? 'tall' : 'oak', rr(.9, 1.35)); } n2++; }
  for (let i = 0; i < 5000 && farT.length < 0; i++) { const a = rng() * 6.283, r = 74 + Math.pow(rng(), 1.4) * 190, x = Math.cos(a) * r, z = Math.sin(a) * r; if (waterDist(x, z) < 5) continue; if (fbm(x * .018 + 5, z * .018 + 2) < -.02 && rng() > .08) continue;
    const y = H(x, z), sc = rr(1.2, 2.2), jit = rr(.85, 1.1); if (rng() < .3) { farT.push({ m: mk(x, y, z, .3 * sc, 2 * sc, .3 * sc) }); farC.push({ m: mk(x, y + 1.2 * sc, z, 1.7 * sc, 4 * sc, 1.7 * sc, rng() * 6), con: true, jit }); }
    else { const slot = Math.floor(rng() * 5); farT.push({ m: mk(x, y, z, .55 * sc, 2.6 * sc, .55 * sc) }); for (let k = 0; k < 3; k++) { const q = rr(1.5, 2.3) * sc; farB.push({ m: mk(x + rr(-.9, .9) * sc, y + (2.3 + k * .75) * sc, z + rr(-1.2, 1.2) * sc, q, q * .85, q, rng() * 6), slot, jit: jit * rr(.9, 1.1) }); } } }
  const addBush = (x, z) => { const s = rr(.5, 1.15); bushes.push({ m: mk(x, H(x, z) + s * .35, z, s * rr(1, 1.4), s * .8, s * rr(1, 1.4), rng() * 6), jit: rr(.8, 1.05), ...style(), ak: rng() < .45 ? 1 : .2 }); };
  for (let i = 0; i < 700 && bushes.length < 190; i++) { const a = rng() * 6.283, r = Math.sqrt(rng()) * (R - 2.5), x = Math.cos(a) * r, z = Math.sin(a) * r; if (blocked(x, z, .4) || Math.hypot(x - pen.x, z - pen.z) < pen.r) continue; addBush(x, z); }
  for (let i = 0; i < 500 && bushes.length < 320; i++) { const a = rng() * 6.283, r = rr(R - 3, 53), x = Math.cos(a) * r, z = Math.sin(a) * r; if (waterDist(x, z) > 2) addBush(x, z); }
  for (let i = 0; i < 500 && rocks.length < 90; i++) { const a = rng() * 6.283, r = Math.sqrt(rng()) * (R - 1.5), x = Math.cos(a) * r, z = Math.sin(a) * r, wd = waterDist(x, z); const bank = wd > -.6 && wd < 2.2;
    if (!bank && (blocked(x, z, .3) || rng() < .6)) continue; if (roadDist(x, z) < 2) continue; const s = bank ? rr(.3, .8) : rr(.3, 1.3), g = rr(.5, .68); rocks.push({ m: mk(x, H(x, z) + s * .2, z, s * rr(.8, 1.4), s * rr(.7, 1.1), s * rr(.8, 1.4), rng() * 6, rng() * .4, rng() * .4), c: new THREE.Color(g, g * .98, g * .94) }); }
  const coreOf = (items, k) => items.map(it => ({ ...it, m: it.m.clone().scale(new V3(k, k, k)) })), canopy = [...blobs, ...sats];
  const mCore = inst(GEO.bush, MAT.foliage, coreOf(canopy, .84)), mLeafB = inst(GEO.leafBig.clone(), MAT.leaf, blobs), mLeafS = inst(GEO.leafSmall.clone(), MAT.leaf, sats),
    mBushC = inst(GEO.bush, MAT.foliage, coreOf(bushes, .8)), mBushL = inst(GEO.leafBush.clone(), MAT.leaf, bushes), mConeC = inst(GEO.cone, MAT.cone, coreOf(cones, .88)), mConeL = inst(GEO.leafCone.clone(), MAT.leafCone, cones),
    mFarB = inst(GEO.bush, MAT.foliage, farB, false, true), mFarC = inst(GEO.cone, MAT.cone, farC, false, true);
  inst(GEO.trunk, MAT.trunk, [...trunks, ...farT]); inst(GEO.rock, MAT.rock, rocks); inst(GEO.bamboo, MAT.bamboo, bambooI, true, true);
  const _c2 = col(0), tint = (mesh, items, k = 1, leaf = false) => { if (!mesh) return; let acc = null; if (leaf) { acc = new THREE.InstancedBufferAttribute(new Float32Array(items.length * 4), 4); mesh.geometry.setAttribute('iAcc', acc); }
    recolor.push(() => { items.forEach((it, i) => { _col.copy(it.con ? SS.con : SS.fol[it.slot]).multiplyScalar(it.jit * k); mesh.setColorAt(i, _col);
        if (acc) { if (it.con) _c2.copy(SS.con).multiplyScalar(1.7); else _c2.copy(SS.acc[it.as]); acc.setXYZW(i, _c2.r, _c2.g, _c2.b, it.ak * SS.accK); } }); mesh.instanceColor.needsUpdate = true; if (acc) acc.needsUpdate = true; }); };
  tint(mCore, canopy, .5); tint(mLeafB, blobs, 1, true); tint(mLeafS, sats, 1, true); tint(mBushC, bushes, .5); tint(mBushL, bushes, 1, true); tint(mConeC, cones, .6); tint(mConeL, cones, 1, true); tint(mFarB, farB, .92); tint(mFarC, farC, .9);
  // 草丛：颜色贴着地面走，另有深绿/枯黄的大丛做层次
  { const lawn = [], tall = [], sus = [], T1 = col(0).setRGB(.62, .86, .56), T2 = col(0).setRGB(1.14, 1.06, .62), inF = (x, z, p) => Math.abs(x - field.x) < field.hx + p && Math.abs(z - field.z) < field.hz + p;
    const open = (x, z, r) => !(r > 44 && rng() < (r - 44) / 11) && waterDist(x, z) > 1.5 && Math.hypot(x - Vc.x, z - Vc.z) > 5.6 && !circles.some(c => c.house && (x - c.x) ** 2 + (z - c.z) ** 2 < (c.r - 1.4) ** 2);
    for (let i = 0; i < 160000 && lawn.length < 30000; i++) { const a = rng() * 6.283, r = Math.sqrt(rng()) * 54, x = Math.cos(a) * r, z = Math.sin(a) * r, rd = roadDist(x, z);
      if (rd < 1.4 || inF(x, z, .2) || !open(x, z, r)) continue; const md = sstep(.02, .3, fbm(x * .07 + 11, z * .07)), s = rr(.8, 1.25) * lerp(.6, 1, sstep(1.4, 3.2, rd)) * (1 + .25 * md);
      lawn.push({ m: mk(x, H(x, z) - .03, z, s * 1.15, s, s * 1.15, rng() * 6), n: fbm(x * .09 + 40, z * .09) * .5 + .5, k: rr(.96, 1.1) * (.92 + .16 * (fbm(x * .33 + 7, z * .33) * .5 + .5)), tone: 0 }); }
    for (let i = 0; i < 160000 && tall.length < 6500; i++) { const a = rng() * 6.283, r = Math.sqrt(rng()) * 54, x = Math.cos(a) * r, z = Math.sin(a) * r, md = fbm(x * .07 + 11, z * .07);
      if (md < .02 + .2 * rng() || roadDist(x, z) < 2.4 || inF(x, z, .6) || !open(x, z, r)) continue; const s = rr(.85, 1.4), dry = fbm(x * .05 - 9, z * .05 + 4);
      tall.push({ m: mk(x, H(x, z) - .03, z, s, s * rr(.8, 1.2), s, rng() * 6), n: fbm(x * .09 + 40, z * .09) * .5 + .5, k: rr(.92, 1.08), tone: dry > .12 ? 2 : 1 }); }
    for (let i = 0; i < 9000 && sus.length < 190; i++) { const a = rng() * 6.283, r = Math.sqrt(rng()) * 52, x = Math.cos(a) * r, z = Math.sin(a) * r, wd = waterDist(x, z), edge = inF(x, z, 2.4) && !inF(x, z, 1.2);
      if (!(edge || (wd > 1.7 && wd < 4.2 && rng() < .5) || (r > 34 && rng() < .05)) || roadDist(x, z) < 2 || !open(x, z, r) || blocked(x, z, .5)) continue; const s = rr(.85, 1.3);
      sus.push({ m: mk(x, H(x, z) - .03, z, s, s, s, rng() * 6), n: .5, k: rr(.9, 1.05), tone: 2 }); }
    const paint = (m, items) => recolor.push(() => { items.forEach((it, i) => { _col.copy(SS.grass[0]).lerp(SS.grass[1], it.n).multiplyScalar(it.k); if (it.tone === 1) _col.multiply(T1); else if (it.tone === 2) _col.multiply(T2); m.setColorAt(i, _col); }); m.instanceColor.needsUpdate = true; });
    paint(inst(GEO.tuft, MAT.grass, lawn, false, true), lawn); paint(inst(GEO.meadow, MAT.grass, tall, false, true), tall); paint(inst(GEO.susuki, MAT.grass, sus, false, true), sus);
    inst(GEO.plume, MAT.plume, sus.map(it => ({ m: it.m })), false, false); }
  // 庄稼
  { const items = [], onRidge = rz => FIELD_RIDGES.some(s => Math.abs(rz - s) < .5); for (let rx = -field.hx + .25; rx <= field.hx - .2; rx += .5) for (let rz = -field.hz + .25; rz <= field.hz - .2; rz += .36) { if (onRidge(rz)) continue; const x = field.x + rx + rr(-.05, .05), z = field.z + rz + rr(-.05, .05), s = rr(1.25, 1.5); items.push({ m: mk(x, fieldH + .02, z, s, s * rr(1.05, 1.3), s, rng() * 6), k: rr(.88, 1.1) }); }
    const m = inst(GEO.rice, MAT.crop, items, false, true); recolor.push(() => { items.forEach((it, i) => { _col.copy(SS.crop).multiplyScalar(it.k); m.setColorAt(i, _col); }); m.instanceColor.needsUpdate = true; m.visible = U.crop.value > .02; });
    // 田埂上的草
    const rim = [], e = .55; for (let i = 0; i < 900; i++) { const side = Math.floor(rng() * 6), u = rr(-1, 1); let x, z; if (side < 2) { x = field.x + u * (field.hx + e); z = field.z + (side ? 1 : -1) * (field.hz + e) + rr(-.25, .25); } else if (side < 4) { x = field.x + (side === 2 ? 1 : -1) * (field.hx + e) + rr(-.25, .25); z = field.z + u * (field.hz + e); } else { x = field.x + u * field.hx; z = field.z + FIELD_RIDGES[side - 4] + rr(-.15, .15); }
      const s = rr(.6, 1); rim.push({ m: mk(x, fieldH + .24, z, s, s * rr(.7, 1.1), s, rng() * 6), n: rng(), k: rr(.9, 1.1) }); }
    const rm = inst(GEO.tuft, MAT.grass, rim, false, true); recolor.push(() => { rim.forEach((it, i) => { _col.copy(SS.grass[0]).lerp(SS.grass[1], it.n).multiplyScalar(it.k); rm.setColorAt(i, _col); }); rm.instanceColor.needsUpdate = true; });
    // 稻架上的稻把（秋天）
    const sh = []; for (const h of hazaSpots) { const c = Math.cos(h.ry), sn = Math.sin(h.ry), y0 = H(h.x, h.z); for (let k = 0; k < 4; k++) for (let u = -h.L / 2 - .1; u <= h.L / 2 + .1; u += .2) for (const sd of [-1, 1]) { const lx = u + rr(-.03, .03), lz = sd * .07; sh.push({ m: mk(h.x + lx * c + lz * sn, y0 + .84 + k * .7, h.z - lx * sn + lz * c, rr(.9, 1.1), rr(.95, 1.2), 1, h.ry, sd * rr(.12, .3)), c: new THREE.Color().setScalar(rr(.88, 1.08)) }); } }
    inst(GEO.sheaf, MAT.sheaf, sh, true, true); }
  // 野花（成簇）+ 窗台花
  { const items = []; for (let c = 0; c < 320; c++) { const a = rng() * 6.283, r = Math.sqrt(rng()) * 50, cx = Math.cos(a) * r, cz = Math.sin(a) * r, cc = rng() < .45 ? WHITE : pick(FLOWER_COLS), n = 14 + Math.floor(rng() * 26);
      for (let i = 0; i < n; i++) { const x = cx + (rng() + rng() - 1) * 2.6, z = cz + (rng() + rng() - 1) * 2.6; if (waterDist(x, z) < 1.3 || roadDist(x, z) < 1.1 || circles.some(q => q.house && Math.hypot(q.x - x, q.z - z) < q.r - 1.2)) continue; const s = rr(.9, 1.7); items.push({ m: mk(x, H(x, z), z, s, s, s, rng() * 6), c: cc }); } }
    for (const f of extraFlowers) items.push({ m: mk(f.p.x, f.p.y, f.p.z, 1.1, .7, 1.1, rng() * 6), c: f.c });
    const m = inst(GEO.flower, MAT.flower, items, false, false); recolor.push(() => { m.visible = U.flower.value > .02; }); }
  // 向日葵、薰衣草丛、香蒲
  { const okP = (x, z) => waterDist(x, z) > 1.6 && roadDist(x, z) > 1.7 && Math.hypot(x - Vc.x, z - Vc.z) > 6 && !(Math.abs(x - field.x) < field.hx + 1 && Math.abs(z - field.z) < field.hz + 1) && !circles.some(c => c.house && (x - c.x) ** 2 + (z - c.z) ** 2 < (c.r - .7) ** 2);
    const sunI = [], lavI = [], reedI = [], sunYaw = rr(0, 6.28), houses = circles.filter(c => c.house);
    const sunPatch = (cx, cz, n, sp) => { for (let i = 0; i < n; i++) { const x = cx + (rng() + rng() - 1) * sp, z = cz + (rng() + rng() - 1) * sp; if (!okP(x, z)) continue; const s = rr(.85, 1.3); sunI.push({ m: mk(x, H(x, z) - .02, z, s, s * rr(.9, 1.2), s, sunYaw + rr(-.5, .5), rr(-.06, .06), rr(-.06, .06)), c: new THREE.Color().setScalar(rr(.9, 1.08)) }); } };
    const lavPatch = (cx, cz, n, sp) => { for (let i = 0; i < n; i++) { const x = cx + (rng() + rng() - 1) * sp, z = cz + (rng() + rng() - 1) * sp; if (!okP(x, z)) continue; const s = rr(.95, 1.6); lavI.push({ m: mk(x, H(x, z) - .04, z, s, s * rr(.9, 1.25), s, rng() * 6), c: new THREE.Color(rr(.85, 1.12), rr(.85, 1), rr(.9, 1.1)) }); } };
    for (let k = -1; k <= 1; k++) sunPatch(field.x + k * 3.2, field.z - field.hz - 3.4, 20, 2.2);
    for (const c of houses) { if (rng() < .6) { const a = rng() * 6.283; sunPatch(c.x + Math.cos(a) * (c.r + .5), c.z + Math.sin(a) * (c.r + .5), 9, 1.4); } for (let k = 0; k < 2; k++) if (rng() < .75) { const a = rng() * 6.283; lavPatch(c.x + Math.cos(a) * (c.r + .3), c.z + Math.sin(a) * (c.r + .3), 6, 1.3); } }
    for (let k = 0; k < 6; k++) { const a = rng() * 6.283, r = rr(18, 46); sunPatch(Math.cos(a) * r, Math.sin(a) * r, 28, 3.6); }
    for (let k = 0; k < 26; k++) { const a = rng() * 6.283, r = rr(9, 48); lavPatch(Math.cos(a) * r, Math.sin(a) * r, 11, 2.4); }
    for (const rd of roads) for (let i = 4; i < rd.length - 2; i += 3) if (rng() < .5) { const dx = rd[i + 1][0] - rd[i][0], dz = rd[i + 1][1] - rd[i][1], l = Math.hypot(dx, dz) || 1, sd = rng() < .5 ? 1 : -1; lavPatch(rd[i][0] - dz / l * 2.7 * sd, rd[i][1] + dx / l * 2.7 * sd, 4, .9); }
    const addReed = (x, z) => { const wd = waterDist(x, z); if (wd < -.5 || wd > 1.3 || Math.hypot(x - Bc.x, z - Bc.z) < SPAN / 2 + 1.5) return; const s = rr(.8, 1.35); reedI.push({ m: mk(x, Math.max(H(x, z), -.35), z, s, s * rr(.85, 1.25), s, rng() * 6), c: new THREE.Color().setScalar(rr(.85, 1.1)) }); };
    for (let i = 0; i < 4000 && reedI.length < 340; i++) { if (rng() < .22) { const a = rng() * 6.283, r = pond.r + rr(-.5, 1.2); addReed(pond.x + Math.cos(a) * r, pond.z + Math.sin(a) * r); continue; }
      const k = 2 + Math.floor(rng() * 110), a = river[k], b = river[k + 1], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1, o = (rng() < .5 ? 1 : -1) * (2.3 + rr(-.5, 1.2)), cx = a[0] - dz / l * o, cz = a[1] + dx / l * o; if (rng() < .55) continue; for (let q = 0; q < 4; q++) addReed(cx + rr(-.5, .5), cz + rr(-.5, .5)); }
    const mSun = inst(GEO.sunflower, MAT.sunf, sunI, true, true), mLav = inst(GEO.lavender, MAT.lav, lavI, true, true); inst(GEO.reed, MAT.reed, reedI, false, true);
    recolor.push(() => { if (mSun) mSun.visible = U.sunf.value > .02; if (mLav) mLav.visible = U.lav.value > .02; }); const P = it => it ? [it.m.elements[12], it.m.elements[13], it.m.elements[14]] : null; world_spots = { sun: sunI.length, lav: lavI.length, reed: reedI.length, pos: [P(sunI[12]), P(sunI[sunI.length - 20]), P(lavI[30]), P(lavI[lavI.length - 40]), P(reedI[60])] }; }
  // 南瓜
  { const items = [], px = farm.x - 3 * mx, pz = farm.z - 8; for (let i = 0; i < 60 && items.length < 26; i++) { const x = px + rr(-3.5, 3.5), z = pz + rr(-3, 3); if (blocked(x, z, .3)) continue; const s = rr(.7, 1.5); items.push({ m: mk(x, H(x, z), z, s, s * rr(.8, 1.1), s, rng() * 6), c: new THREE.Color().setHSL(rr(.06, .1), .9, rr(.48, .56)) }); }
    for (const c of circles.filter(c => c.house).slice(0, 8)) { const a = rng() * 6.28, x = c.x + Math.cos(a) * (c.r - .3), z = c.z + Math.sin(a) * (c.r - .3); if (roadDist(x, z) > 1.6) items.push({ m: mk(x, H(x, z), z, 1, 1, 1, rng() * 6), c: new THREE.Color().setHSL(.08, .9, .52) }); }
    const m = inst(GEO.pumpkin, MAT.pumpkin, items, true, true); if (m) recolor.push(() => { m.visible = U.pumpkin.value > .02; }); }

  // ── 会动的：羊、村民、鸭、鸟、炊烟、云
  const part = (g, m, c) => clean(g, m, c), WOOL = col('#f4f0e6'), DARK = col('#3a3330');
  const FUR = col('#b9814e'), FUR2 = col('#f0e2c8'), LEG = col('#8a5c38');
  const sheepGeo = mergeGeometries([part(new THREE.SphereGeometry(.5, 10, 8), TRS(0, 1, 0, null, [.6, .58, 1.2]), FUR), part(new THREE.CylinderGeometry(.11, .17, .62, 7), TRS(0, 1.38, .56, [.6, 0, 0]), FUR), part(new THREE.SphereGeometry(.17, 8, 6), TRS(0, 1.68, .8, null, [.85, .9, 1.3]), FUR), part(new THREE.SphereGeometry(.06, 6, 5), TRS(0, 1.64, 1.02), DARK),
    part(new THREE.SphereGeometry(.13, 6, 5), TRS(0, 1.12, -.6), FUR2), ...[[-.2, -.42], [.2, -.42], [-.2, .42], [.2, .42]].map(([a, b]) => part(new THREE.CylinderGeometry(.05, .04, .82, 5), TRS(a, .41, b), LEG)), ...[-1, 1].map(s => part(new THREE.BoxGeometry(.18, .05, .1), TRS(s * .2, 1.82, .7, [0, 0, s * .6]), FUR))]);
  for (let i = 0; i < 5; i++) { const m = new THREE.Mesh(sheepGeo, MAT.critter); m.castShadow = true; const sc = rr(.85, 1.15); m.scale.setScalar(sc); group.add(m);
    const st = { x: pen.x + rr(-3, 3), z: pen.z + rr(-3, 3), tx: 0, tz: 0, wait: rr(0, 4), ry: rng() * 6, ph: rng() * 6 }; st.tx = st.x; st.tz = st.z;
    ticks.push((t, dt) => { const dx = st.tx - st.x, dz = st.tz - st.z, d = Math.hypot(dx, dz); let hop = 0;
      if (d < .15) { st.wait -= dt; if (st.wait < 0) { const a = rng() * 6.283, r = Math.sqrt(rng()) * (pen.r - 1.4); st.tx = pen.x + Math.cos(a) * r; st.tz = pen.z + Math.sin(a) * r; st.wait = rr(2, 8); } }
      else { st.x += dx / d * dt * TOWN_LIFE.deer; st.z += dz / d * dt * TOWN_LIFE.deer; let da = Math.atan2(dx, dz) - st.ry; da = Math.atan2(Math.sin(da), Math.cos(da)); st.ry += da * Math.min(1, dt * TOWN_LIFE.turn); hop = Math.abs(Math.sin(t * 7 + st.ph)) * .07; }
      m.position.set(st.x, H(st.x, st.z) + hop, st.z); m.rotation.y = st.ry; }); }
  const SKIN = col('#f0c8a0'), villagers = [];
  for (let i = 0; i < 7; i++) { const cc = pick(['#b8443a', '#3f6f9f', '#5a8a4a', '#d8a83a', '#7a5a9a', '#d87a4a', '#e8e0d0'].map(col)), hat = pick(['#5a4030', '#d8c48a', '#3a3a44'].map(col));
    const g = mergeGeometries([part(new THREE.CylinderGeometry(.15, .3, .85, 8), TRS(0, .5, 0), cc), part(new THREE.SphereGeometry(.17, 10, 8), TRS(0, 1.08, 0), SKIN), rng() < .5 ? part(new THREE.ConeGeometry(.36, .2, 12), TRS(0, 1.27, 0), col('#d8c48a')) : part(new THREE.SphereGeometry(.18, 10, 5, 0, 6.283, 0, 1.5), TRS(0, 1.09, 0), col('#2a2422'))]);
    const m = new THREE.Mesh(g, MAT.critter); m.castShadow = true; group.add(m); villagers.push(m);
    const rd = roads[i % 3], st = { s: rr(2, rd.length - 3), dir: rng() < .5 ? 1 : -1, sp: rr(1.6, 2.6), off: rr(-.7, .7), ph: rng() * 6 };
    ticks.push((t, dt) => { st.s += st.dir * st.sp * dt; if (st.s > rd.length - 1.5) { st.s = rd.length - 1.5; st.dir = -1; } if (st.s < 1) { st.s = 1; st.dir = 1; }
      const k = Math.floor(st.s), f = st.s - k, a = rd[k], b = rd[Math.min(k + 1, rd.length - 1)], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1, x = lerp(a[0], b[0], f) - dz / l * st.off, z = lerp(a[1], b[1], f) + dx / l * st.off;
      m.position.set(x, groundY(x, z) + Math.abs(Math.sin(t * 9 + st.ph)) * .06, z); m.rotation.y = Math.atan2(dx * st.dir, dz * st.dir); m.rotation.z = Math.sin(t * 9 + st.ph) * .05; }); }
  const duckGeo = mergeGeometries([part(new THREE.SphereGeometry(.28, 10, 7), TRS(0, .12, 0, null, [.8, .62, 1.2]), WHITE), part(new THREE.SphereGeometry(.15, 8, 6), TRS(0, .4, .26), WHITE), part(new THREE.ConeGeometry(.06, .16, 5), TRS(0, .38, .44, [PI / 2, 0, 0]), col('#f09a2a')), part(new THREE.ConeGeometry(.12, .2, 5), TRS(0, .2, -.36, [-2, 0, 0]), WHITE)]);
  const ducks = []; for (let i = 0; i < 4; i++) { const m = new THREE.Mesh(duckGeo, MAT.critter); m.castShadow = true; group.add(m); ducks.push(m); const st = { s: rr(6, 100), dir: i % 2 ? 1 : -1, off: rr(-.9, .9), ph: rng() * 6 };
    ticks.push((t, dt) => { st.s += st.dir * dt * TOWN_LIFE.duck; if (st.s > 108) st.dir = -1; if (st.s < 5) st.dir = 1; const k = Math.floor(st.s), f = st.s - k, a = river[k], b = river[k + 1], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz);
      m.position.set(lerp(a[0], b[0], f) - dz / l * st.off, .02 + Math.sin(t * 2 + st.ph) * .03, lerp(a[1], b[1], f) + dx / l * st.off); m.rotation.y = Math.atan2(dx * st.dir, dz * st.dir) + Math.sin(t + st.ph) * .2; m.rotation.z = Math.sin(t * 2.3 + st.ph) * .06; }); }
  const birdMat = new THREE.MeshBasicMaterial({ color: 0x2a2a33, side: THREE.DoubleSide }), wingGeo = new THREE.BufferGeometry(); wingGeo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, .22, 0, 0, -.22, .95, 0, -.1], 3));
  const birds = new THREE.Group(); group.add(birds);
  for (let i = 0; i < 7; i++) { const b = new THREE.Group(), l = new THREE.Mesh(wingGeo, birdMat), r = new THREE.Mesh(wingGeo, birdMat); r.scale.x = -1; b.add(l, r); birds.add(b); const st = { r: rr(14, 30), h: rr(17, 26), sp: rr(.16, .28) * (rng() < .5 ? 1 : -1), ph: rng() * 6.28, cx: rr(-8, 8), cz: rr(-8, 8) };
    ticks.push(t => { const a = st.ph + t * st.sp; b.position.set(st.cx + Math.cos(a) * st.r, st.h + Math.sin(t * .7 + st.ph) * 1.5, st.cz + Math.sin(a) * st.r); b.rotation.y = -a + (st.sp > 0 ? -PI / 2 : PI / 2) + PI / 2; const f = Math.sin(t * 9 + st.ph) * .7; l.rotation.z = f; r.rotation.z = -f; }); }
  { const N = 10, sm = new THREE.InstancedMesh(GEO.puff, MAT.smoke, Math.max(1, chimneys.length * N)); sm.frustumCulled = false; group.add(sm); const mm = new THREE.Matrix4(), q = new THREE.Quaternion();
    ticks.push(t => { chimneys.forEach((c, ci) => { for (let k = 0; k < N; k++) { const p = (t * .11 + k / N + ci * .37) % 1, s = (.22 + p * .95) * Math.sin(Math.min(1, p * 5) * PI / 2) * (1 - p * p);
        mm.compose(_p.set(c.x + p * 2.6 * U.wind.value + Math.sin(t * .8 + k * 2 + ci) * .25 * p, c.y + .1 + p * 5.5, c.z + Math.cos(t * .6 + k + ci) * .3 * p), q, _s.set(s, s, s)); sm.setMatrixAt(ci * N + k, mm); } }); sm.instanceMatrix.needsUpdate = true; }); }

  // ── 粒子：四季飘落物 + 萤火虫
  const fallP = new THREE.Points(new THREE.BufferGeometry(), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uTime: U.time, uCol: { value: col('#fff') }, uSize: { value: .5 }, uSpeed: { value: 1 }, uAlpha: { value: 1 }, uLight: { value: 1 }, uScale: U.pscale },
    vertexShader: `attribute float aR; uniform float uTime,uSize,uSpeed,uScale; varying float vR;
      void main(){ vec3 p=position; p.y = mod(p.y - uTime*uSpeed*(.6+aR*.8), 34.) - 2.; p.x += sin(uTime*(.6+aR)+aR*40.)*(1.2+aR); p.z += cos(uTime*(.5+aR*.7)+aR*17.)*(1.2+aR);
        vec4 mv=modelViewMatrix*vec4(p,1.); gl_Position=projectionMatrix*mv; gl_PointSize=uSize*(.6+aR*.8)*uScale/-mv.z; vR=aR; }`,
    fragmentShader: `uniform vec3 uCol; uniform float uAlpha,uLight; varying float vR; void main(){ float d=length(gl_PointCoord-.5); if(d>.5) discard; gl_FragColor=vec4(uCol*(.8+vR*.4)*uLight, uAlpha*smoothstep(.5,.25,d)); }` }));
  { const n = 800, p = new Float32Array(n * 3), a = new Float32Array(n); for (let i = 0; i < n; i++) { const an = rng() * 6.283, r = Math.sqrt(rng()) * (R + 4); p[i * 3] = Math.cos(an) * r; p[i * 3 + 1] = rng() * 34; p[i * 3 + 2] = Math.sin(an) * r; a[i] = rng(); }
    fallP.geometry.setAttribute('position', new THREE.BufferAttribute(p, 3)); fallP.geometry.setAttribute('aR', new THREE.BufferAttribute(a, 1)); fallP.frustumCulled = false; group.add(fallP); }
  const flies = new THREE.Points(new THREE.BufferGeometry(), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uTime: U.time, uAlpha: { value: 0 }, uScale: U.pscale },
    vertexShader: `attribute float aR; uniform float uTime,uScale; varying float vB; void main(){ vec3 p=position; p.x+=sin(uTime*.5+aR*30.)*1.4; p.y+=sin(uTime*.8+aR*50.)*.6; p.z+=cos(uTime*.4+aR*20.)*1.4;
        vec4 mv=modelViewMatrix*vec4(p,1.); gl_Position=projectionMatrix*mv; gl_PointSize=.2*uScale/-mv.z; vB=.5+.5*sin(uTime*(1.5+aR*2.)+aR*90.); }`,
    fragmentShader: 'uniform float uAlpha; varying float vB; void main(){ float d=length(gl_PointCoord-.5); if(d>.5) discard; gl_FragColor=vec4(vec3(1.,.95,.35)*5., uAlpha*vB*smoothstep(.5,.1,d)); }' }));
  { const n = 150, p = new Float32Array(n * 3), a = new Float32Array(n); let c = 0; for (let i = 0; i < 2000 && c < n; i++) { const an = rng() * 6.283, r = Math.sqrt(rng()) * (R - 3), x = Math.cos(an) * r, z = Math.sin(an) * r; if (Math.hypot(x - Vc.x, z - Vc.z) < 7) continue; p[c * 3] = x; p[c * 3 + 1] = Math.max(H(x, z), 0) + rr(.6, 2.6); p[c * 3 + 2] = z; a[c] = rng(); c++; }
    flies.geometry.setAttribute('position', new THREE.BufferAttribute(p, 3)); flies.geometry.setAttribute('aR', new THREE.BufferAttribute(a, 1)); flies.frustumCulled = false; group.add(flies); }

  // ── 路灯点光源
  const lights = [];

  return { H, marks: { shrine: Sc, field, pen, farm, pagoda: Hc, plaza: Vc, bridge: Bc }, spots: () => world_spots, group, ticks, recolor, lights, waterMat, fallP, flies, villagers, ducks, birds, focus: new V3(Vc.x, plazaH + 2.5, Vc.z), counts: { houses: circles.filter(c => c.house).length, trees: trunks.length },
    dispose() { group.traverse(o => { if (o.geometry && !Object.values(GEO).includes(o.geometry)) o.geometry.dispose(); }); } };
}

// 四季：按地图给的 [春,夏,秋,冬] 权重混出当前调色
const _acc = col(0);
function blendSeason(w) { const mixc = (out, get) => { out.setRGB(0, 0, 0); for (let i = 0; i < 4; i++) { _acc.copy(get(SEASONS[i])).multiplyScalar(w[i]); out.add(_acc); } }, num = k => SEASONS.reduce((s, a, i) => s + a[k] * w[i], 0);
  for (let i = 0; i < 3; i++) mixc(SS.acc[i], s => s.acc[i]); for (let i = 0; i < 2; i++) mixc(SS.grass[i], s => s.grass[i]); for (let i = 0; i < 5; i++) mixc(SS.fol[i], s => s.fol[i]);
  for (const k of ['con', 'crop', 'water', 'pc']) mixc(SS[k], s => s[k]);
  for (const k of ['accK', 'snow', 'flower', 'pumpkin', 'cropH', 'grassH', 'ps', 'pv', 'pa', 'fire', 'wind']) SS[k] = num(k);
  U.snow.value = SS.snow; U.flower.value = SS.flower; U.pumpkin.value = SS.pumpkin; U.crop.value = SS.cropH; U.grass.value = SS.grassH; U.wind.value = SS.wind;
  U.sunf.value = PLANT.sunf.reduce((s, v, i) => s + v * w[i], 0); U.lav.value = PLANT.lav.reduce((s, v, i) => s + v * w[i], 0); }

export function buildWafuTown(sample) {
  // 地图地面的缓存（±60，1 单位一格）；小城的水面定在这一片地面最高处再往上一点，地图地面不会从小城里冒出来
  const N = 121, grid = new Float32Array(N * N); let S0 = -1e9; for (let k = 0; k < N; k++) for (let i = 0; i < N; i++) { const x = i - 60, z = k - 60, h = sample(x, z); grid[k * N + i] = h; if (x * x + z * z < 43 * 43) S0 = Math.max(S0, h); }
  const DATUM = S0 + 1.9, surf = (x, z) => { const u = clamp(x + 60, 0, N - 1.001), v = clamp(z + 60, 0, N - 1.001), i = Math.floor(u), k = Math.floor(v), f = u - i, g = v - k;
    return lerp(lerp(grid[k * N + i], grid[k * N + i + 1], f), lerp(grid[(k + 1) * N + i], grid[(k + 1) * N + i + 1], f), g) + .03 - DATUM; };
  const world = buildWorld(20261116, surf), near = new THREE.Group(); near.name = 'cozy-near-mother'; near.userData.marks = world.marks; near.userData.ground = world.H; world.group.position.y = DATUM; near.add(world.group);
  const pairs = []; let seasonKey = '', last = 0;
  function mid() { const m = near.clone(true), A = [], Bn = [], drop = [], swap = [], mats = new Map(); m.name = 'cozy-mid-derived'; near.traverse(o => A.push(o)); m.traverse(o => Bn.push(o));
    const cloneMat = s => { if (!mats.has(s)) { const c = s.clone(); c.onBeforeCompile = s.onBeforeCompile; c.customProgramCacheKey = s.customProgramCacheKey; mats.set(s, c); } return mats.get(s); };
    A.forEach((o, i) => { const c = Bn[i]; if (!o.isMesh && !o.isPoints) return;
      if (o.isPoints || o.material === MAT.critter || o.material === MAT.smoke || o.material.isMeshBasicMaterial) { drop.push(c); return; } // 会动的只留在近景
      c.material = cloneMat(o.material); if (!o.isInstancedMesh) return;
      const stride = o.material === MAT.grass ? 4 : o.material === MAT.flower ? 3 : 1; if (stride === 1) { pairs.push([o, c, 1]); return; }
      const s = new THREE.InstancedMesh(o.geometry, c.material, Math.ceil(o.count / stride)), mm = new THREE.Matrix4(), cc = new THREE.Color();
      for (let k = 0; k < s.count; k++) { o.getMatrixAt(k * stride, mm); s.setMatrixAt(k, mm); s.setColorAt(k, o.instanceColor ? (o.getColorAt(k * stride, cc), cc) : WHITE); }
      s.castShadow = o.castShadow; s.receiveShadow = o.receiveShadow; s.visible = o.visible; swap.push([c, s]); pairs.push([o, s, stride]); });
    drop.forEach(c => c.removeFromParent()); swap.forEach(([c, s]) => { c.parent.add(s); c.removeFromParent(); }); return m; }
  function update({ weights, lights, pscale, sky, near = 0, haze, scale = .035 }) { U.near.value = near; if (haze) U.haze.value.copy(haze); U.hazeK.value = (.0042 / scale) ** 2; U.inv.value = 1 / scale; const now = performance.now() / 1000, dt = Math.min(.05, last ? now - last : 0); last = now; U.time.value += dt; U.lights.value = lights; U.pscale.value = pscale; if (sky) U.sky.value.copy(sky);
    const key = Array.from(weights, x => x.toFixed(2)).join();
    if (key !== seasonKey) { seasonKey = key; blendSeason(weights); world.recolor.forEach(f => f());
      for (const [o, c, stride] of pairs) { if (!o.instanceColor || !c.instanceColor) continue; const a = o.instanceColor.array, b = c.instanceColor.array; if (stride === 1) b.set(a); else for (let k = 0; k < c.count; k++) { b[k * 3] = a[k * stride * 3]; b[k * 3 + 1] = a[k * stride * 3 + 1]; b[k * 3 + 2] = a[k * stride * 3 + 2]; } c.instanceColor.needsUpdate = true; c.visible = o.visible; }
      world.waterMat.color.copy(SS.water); world.waterMat.roughness = lerp(.1, .45, SS.snow); world.waterMat.opacity = lerp(.82, .95, SS.snow);
      const pu = world.fallP.material.uniforms; pu.uCol.value.copy(SS.pc); pu.uSize.value = SS.ps; pu.uSpeed.value = SS.pv; pu.uAlpha.value = SS.pa; world.ducks.forEach(d => d.visible = SS.snow < .5); }
    for (const f of world.ticks) f(U.time.value, dt);
    world.fallP.material.uniforms.uLight.value = lerp(1, .35, lights); world.flies.material.uniforms.uAlpha.value = lights * SS.fire; world.villagers.forEach(v => v.visible = lights < .85); world.birds.visible = lights < .5; }
  return { near, exclusions: [], mid, update, focus: new THREE.Vector3(world.focus.x, world.focus.y + DATUM - 1.5, world.focus.z), counts: world.counts };
}
