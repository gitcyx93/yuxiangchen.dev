// The clouds (12-16, redo-sky): flat cards standing round the horizon, in place of the nine low-poly balls that hung over
// the map (clouds.js: flat-shaded icosahedra glowing grey, 'like popcorn', and drawn into the sun's shadow map, which
// then had to be saved and put back whole every frame). The rules are the study's (artlab study-look/rules.json, 云):
//   · clouds need not be volumes: 4 kinds of card, 61 cards, slowly going round; their base takes the upper sky's colour
//     and the edge toward the light is lit on its own
//   · the sky, the clouds and the things on the land share one light: here the cards' base is the sky shell's own upper
//     colour (sky-dome.js, daytime.js), their lit side the map's own sun (scene.js sun: its colour and strength), and
//     the season's air (season-air.js SEASON_AIR.cloud, cloudGlow) gives each season its white
// Only the rules are taken, not the study's pictures, numbers of pixels or shaders (docs/art-baseline: nothing from the
// game goes into the map): the four card pictures are drawn here, from a few round puffs each, at start-up.
// The cards stand where the study puts them, scaled to the map: 4/8 of the study's 4–8 km ring becomes RING (map units)
// around the map's middle, their heights and sizes by the same scale. They move with the map's wind (season-blend.js
// WIND), each at the study's own pace, and fade out where they leave the ring. They are drawn only when the sky is in
// view (daytime.js SKY_VIEW: a low view); from above the clouds are told by their drifting shade (cloud-shade.js).
import * as THREE from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import { Fn, attribute, cameraPosition, cross, dot, exp, float, max, mix, normalize, positionWorld, normalWorld,
  reference, smoothstep, texture, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import { scene, camera, sun } from './scene.js';
import { WIND, seasonWeights } from './season-blend.js';
import { SEASON_AIR, seasonAmount } from './season-air.js';
import { DAY_UNIFORMS, DAY_STATE, SKY_VIEW, skyLights } from './daytime.js';
import { CLOUDS_ON, updateCloudShade } from './cloud-shade.js';

// study numbers (metres, radians a second) and our scale (map units for a study metre)
const STUDY = Object.freeze({ count: 61, ring: [4000, 8000], base: [-600, -200, -600, -300], rise: 2000, size: [1400, 1050],
  kinds: [1, 1.2, .6, 1.2], spin: .003, slow: .07 });
const RING = 5200; // map units for the study's 8 km (at most .6 of the camera's reach, below)
// The map's lens is narrower than the study's (32° high against about 50°), so the same card fills half again as much of
// the picture; LENS brings the cards back to the study's share of it (first look, 12-16: the full size stood over the
// hills like a wall of cotton)
const LENS = .65;
// Live controls for review (dev-preview.js, scene-switch.js, trip-mode.js); the map's own setting is on (?clouds=0 turns them off)
export const cloudControls = { enabled: CLOUDS_ON, speed: 1 };

let seed = 20261216;
const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);

// ---------- the four cards, drawn here ----------
// Each card is a square; the cloud is a heap of round puffs (a sphere's thickness each) on a flat base, cauliflowered
// with small puffs over its top. Seven pictures per card, as the study's: how much is cloud, how much light reaches each
// point from each of five sides (along the card ±x, up, down, and from the front), and the thin edge that glows with the
// sun behind it. CELL texels a side; the atlas is 4 cards across, two rows (row 0: cover, +x, −x, up; row 1: down, front,
// glow).
const CELL = 128;
const HEAPS = [
  { base: -.2, puffs: [[-.24, -.1, .15], [-.06, 0, .22], [.15, -.05, .18], [.29, -.11, .11], [.02, .17, .15], [-.15, .09, .13]] },
  { base: -.1, puffs: [[-.38, -.04, .09], [-.24, 0, .13], [-.07, .03, .15], [.1, .01, .14], [.26, -.02, .12], [.39, -.04, .08], [-.14, .11, .1], [.05, .14, .11]] },
  { base: -.16, puffs: [[-.13, -.06, .15], [.05, .02, .2], [.21, -.07, .13], [-.02, .14, .12]] },
  { base: -.27, puffs: [[-.17, -.13, .17], [.13, -.13, .17], [-.02, .04, .2], [-.07, .22, .14], [.1, .2, .12], [.01, .33, .1]] }
];
function heapField(kind) {
  const { base, puffs } = HEAPS[kind], all = puffs.map(p => p.slice());
  // small puffs on the upper side of each: the cauliflower
  for (const [x, y, r] of puffs) for (let k = 0; k < 4; k++) {
    const a = Math.PI * (.15 + .7 * rnd()), d = r * (.75 + .2 * rnd());
    all.push([x + Math.cos(a) * d, y + Math.sin(a) * d, r * (.3 + .2 * rnd())]);
  }
  // thickness through the heap at each texel, in card widths; the base cut flat (a soft line, a few texels)
  const T = new Float32Array(CELL * CELL);
  for (let j = 0; j < CELL; j++) for (let i = 0; i < CELL; i++) {
    const x = (i + .5) / CELL - .5, y = (j + .5) / CELL - .5;
    let t = 0;
    for (const [px, py, r] of all) { const d2 = ((x - px) ** 2 + (y - py) ** 2) / (r * r); if (d2 < 1) t += 2 * r * Math.sqrt(1 - d2); }
    const flat = Math.min(1, Math.max(0, (y - base) / .05));
    T[j * CELL + i] = t * flat * flat * (3 - 2 * flat);
  }
  return T;
}
function drawCards() {
  const W = CELL * 4, H = CELL * 2, data = new Uint8Array(W * H * 4);
  const put = (kind, row, i, j, c, v) => { data[((row * CELL + j) * W + kind * CELL + i) * 4 + c] = Math.round(255 * Math.min(1, Math.max(0, v))); };
  for (let kind = 0; kind < 4; kind++) {
    const T = heapField(kind), at = (i, j) => (i < 0 || j < 0 || i >= CELL || j >= CELL ? 0 : T[j * CELL + i]);
    // light coming in along the card from one side: how much of it gets through the heap to this point
    const reach = (i, j, di, dj) => { let s = 0; for (let k = 1; k <= 24; k++) s += at(i + di * k * 2, j + dj * k * 2); return Math.exp(-s * 2 / CELL * 14); };
    for (let j = 0; j < CELL; j++) for (let i = 0; i < CELL; i++) {
      const t = at(i, j), cover = 1 - Math.exp(-t * 9);
      put(kind, 0, i, j, 0, cover);
      put(kind, 0, i, j, 1, reach(i, j, 1, 0)); put(kind, 0, i, j, 2, reach(i, j, -1, 0)); put(kind, 0, i, j, 3, reach(i, j, 0, 1));
      // (from below: the flat base is darker, as a cloud's underside. Nothing where there is no cloud: this row sits
      // just above the cover row, and the mip levels blend the two at the card's top edge, which drew a dotted line
      // across the sky over every far card, 12-16 second look)
      put(kind, 1, i, j, 0, reach(i, j, 0, -1) * .7 * Math.min(1, cover * 8));
      put(kind, 1, i, j, 1, .55 + .45 * (1 - Math.exp(-t * 5))); // from the front: the thick middle a little brighter
      put(kind, 1, i, j, 2, cover * Math.exp(-t * 14)); // the thin edge that glows against the sun
    }
  }
  const tex = new THREE.DataTexture(data, W, H, THREE.RGBAFormat);
  tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.generateMipmaps = true;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping; tex.colorSpace = THREE.NoColorSpace; tex.needsUpdate = true;
  return tex;
}

// ---------- the light they take (daytime.js keeps these up to date: skyLights) ----------
// sunLight: what the sun gives a white surface facing it (scene.js sun: colour × strength / π, as the land's materials
// take it); white: the season's cloud white times its glow (season-air.js)
const LIGHT = { sunLight: new THREE.Color(), white: new THREE.Color(1, 1, 1) };

let mesh = null, cards = null, look = null, order = null;
function build() {
  const far = camera.far, ring = Math.min(RING, far * .6), k = ring / STUDY.ring[1];
  cards = Array.from({ length: STUDY.count }, (_, i) => {
    const u1 = rnd(), u2 = rnd(), theta = 2 * Math.PI * (((.3 + 1.618034 * i) % 1 + 1) % 1);
    const r = k * (STUDY.ring[0] + (STUDY.ring[1] - STUDY.ring[0]) * (1 - i / 60) ** 2);
    return { kind: i % 4, mirror: rnd() < 33 / 61 ? 1 : 0, x: r * Math.cos(theta), z: r * Math.sin(theta), u1,
      spin: STUDY.spin * (1 + (STUDY.slow - 1) * u2), r, k };
  });
  const geometry = new THREE.PlaneGeometry(1, 1);
  look = new THREE.InstancedBufferAttribute(new Float32Array(STUDY.count * 4), 4); look.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('aCard', look);
  const material = cardMaterial(drawCards());
  mesh = new THREE.InstancedMesh(geometry, material, STUDY.count);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false; mesh.castShadow = mesh.receiveShadow = false; mesh.renderOrder = -1; // (after the sky shell, -2)
  mesh.userData.aloft = true; mesh.name = 'cloud-cards';
  order = cards.map((_, i) => i);
  scene.add(mesh);
}

function cardMaterial(atlas) {
  const sky = skyLights(), sunDir = reference('value', 'vec3', DAY_UNIFORMS.uLightDir);
  const sunLight = uniform(LIGHT.sunLight), white = uniform(LIGHT.white);
  const top = reference('value', 'color', sky.uSkyTop), horizon = reference('value', 'color', sky.uSkyHorizon);
  const fragmentNode = Fn(() => {
    const card = attribute('aCard', 'vec4'), kind = card.x, mirror = card.y, fade = card.z;
    const st = uv().toVar(), u = mirror.greaterThan(.5).select(st.x.oneMinus(), st.x);
    const A = texture(atlas, vec2(kind.add(u).div(4), st.y.mul(.5))), B = texture(atlas, vec2(kind.add(u).div(4), st.y.mul(.5).add(.5)));
    const n = normalize(normalWorld), across = normalize(cross(vec3(0, 1, 0), n));
    const lx = dot(sunDir, across).mul(mirror.greaterThan(.5).select(-1, 1)), ly = sunDir.y, lz = dot(sunDir, n);
    // how much of the sun reaches the pixel: the five pictures weighed by the light's direction (the study's sum)
    const D = A.g.mul(max(lx, 0).pow(2)).add(A.b.mul(max(lx.negate(), 0).pow(2))).add(A.a.mul(max(ly, 0).pow(2)))
      .add(B.r.mul(max(ly.negate(), 0).pow(2))).add(B.g.mul(max(lz, 0).pow(2)));
    const view = normalize(positionWorld.sub(cameraPosition)), toward = smoothstep(.9, 1, dot(sunDir, view));
    // the base takes the upper sky (the study: twice the sky's upper colour; ours is that colour as the screen shows it,
    // so a little less), the lit side the map's sun, the thin edge glows with the sun behind it. (The sun's share is .6
    // of a white surface's: at full it clipped the whole lit side to one flat white, first look 12-16)
    const colour = top.mul(1.45).add(sunLight.mul(D).mul(.6)).add(sunLight.mul(B.b).mul(toward).mul(.8)).mul(white);
    // low down they sink into the far air: the horizon's colour, and gone below it
    const hazed = mix(colour, horizon, smoothstep(.0, .09, view.y).oneMinus().mul(.85));
    const a = A.r.mul(fade).mul(smoothstep(-.012, .03, view.y));
    return vec4(hazed.mul(a), a);
  })();
  return new MeshBasicNodeMaterial({ fragmentNode, transparent: true, depthWrite: false, fog: false, toneMapped: false, side: THREE.DoubleSide,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor });
}

// ---------- every frame ----------
const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
const tint = new THREE.Color(), seasonWhite = SEASON_AIR.cloud.map(h => new THREE.Color(h));
let clock = 0;
export function updateClouds(dt, dist, time = 0) {
  updateCloudShade(performance.now() / 1000, 1 - DAY_STATE.night); // (the native layers' own clock: fast-map-post.js)
  const show = CLOUDS_ON && cloudControls.enabled && SKY_VIEW.open;
  clock += dt * cloudControls.speed;
  if (!show) { if (mesh) mesh.visible = false; return; }
  if (!mesh) build();
  mesh.visible = true;
  // the season's white and glow (season-air.js), the sun as the land takes it
  tint.setRGB(0, 0, 0); for (let i = 0; i < 4; i++) tint.r += seasonWhite[i].r * seasonWeights[i], tint.g += seasonWhite[i].g * seasonWeights[i], tint.b += seasonWhite[i].b * seasonWeights[i];
  LIGHT.white.copy(tint).multiplyScalar(seasonAmount(SEASON_AIR.cloudGlow, seasonWeights));
  LIGHT.sunLight.copy(sun.color).multiplyScalar(sun.intensity / Math.PI);
  // where each card is: from its place on the ring, carried down the wind at its own pace, round again once it leaves
  const w = WIND.direction.value, wl = Math.hypot(w.x, w.y) || 1, wx = w.x / wl, wz = w.y / wl;
  const winter = seasonWeights[3], baseH = seasonAmount(STUDY.base, seasonWeights);
  for (const c of cards) {
    const R = c.k * STUDY.ring[1], along0 = c.x * wx + c.z * wz, across = -c.x * wz + c.z * wx;
    const half = Math.sqrt(Math.max(R * R - across * across, 1)), span = 2 * half;
    let along = along0 + c.spin * c.r * clock; along = ((along + half) % span + span) % span - half;
    c.px = along * wx - across * wz; c.pz = along * wz + across * wx;
    const r = Math.hypot(c.px, c.pz), inner = c.k * STUDY.ring[0];
    c.fade = THREE.MathUtils.smoothstep(r, inner * .55, inner) * (1 - THREE.MathUtils.smoothstep(Math.abs(along) / half, .82, 1));
    c.py = c.k * (baseH + STUDY.rise * c.u1 * c.u1);
    c.size = LENS * c.k * (STUDY.size[0] + (STUDY.size[1] - STUDY.size[0]) * winter) * STUDY.kinds[c.kind];
    c.dist = (c.px - camera.position.x) ** 2 + (c.pz - camera.position.z) ** 2;
  }
  // far ones first: they are see-through and laid over each other
  order.sort((a, b) => cards[b].dist - cards[a].dist);
  for (let n = 0; n < order.length; n++) {
    const c = cards[order[n]];
    q.setFromAxisAngle(up, Math.atan2(-c.px, -c.pz)); // facing the middle of the ring
    m4.compose(p.set(c.px, c.py, c.pz), q, s.set(c.size, c.size, 1)); mesh.setMatrixAt(n, m4);
    look.setXYZW(n, c.kind, c.mirror, c.fade, 0);
  }
  mesh.instanceMatrix.needsUpdate = true; look.needsUpdate = true;
}
