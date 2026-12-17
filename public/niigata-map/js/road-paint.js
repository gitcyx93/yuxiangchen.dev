// The ordinary roads painted into the ground (the owner 12-16: 「现在的道路、汽车，说白了我通通不满意」「道路这个事情远景
// 本来就不应该能看得见吧」; the taste review: a raised strip with wide pale shoulders, like tape, the lanes pale low walls,
// the road and the fields cut apart with a knife). A national road's or a village lane's stretch on the ground is no
// longer a model: it is a thin sheet laid on the land, as wide as the road and the trodden ground beside it, that the
// ground shows through at its edges (look-wgsl/road-paint.wgsl.js: the art lab's dirt band and middle; the lab's third
// part, the pressed verge, the ground's own wear already lays: ground-wear.js). It casts
// no shadow and takes the land's light and shadow as the ground does. Bridges, tunnels' mouths and the expressways
// stay models (road-geometry.js `painted`).
// From afar it is not drawn: it comes in as the road grows to 2–3 pixels wide on the page (a lane also within
// ROAD_SHOW.lane), so the far view keeps the land and the rivers, the railways and the expressways.
// WebGPU only (wgslFn); the WebGL fallback keeps the old models (docs/art-baseline「WebGL 回退冻结」). ?roadpaint=0: as before.
import * as THREE from 'three';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import { attribute, float, fwidth, max, positionWorld, renderGroup, smoothstep, texture, uniform, vec2, vec3, vec4, wgslFn, cameraPosition } from 'three/tsl';
import { ROAD_PAINT_WGSL } from './look-wgsl/road-paint.wgsl.js';
import { ROAD_LAMPS_WGSL } from './look-wgsl/road-lamps.wgsl.js';
import { roadLampRows } from './route-look.js';
import { snowCover, SNOW_LOOK } from './snow-cover.js';
import { GRASS_CARPET } from './grass-carpet.js';
import { GROUND_BLEND } from './ground-blend.js';
import { ART } from './art.js';
import { enqueueSceneBuild } from './scene-builds.js';
import { nameLayer } from './far-layers.js';
import { markKind } from './show-law.js';

const query = new URLSearchParams(globalThis.location?.search || '');
const srgb = hex => new THREE.Color(hex).toArray(); // (THREE.Color takes hex as sRGB and keeps it linear)
const rgb = ([r, g, b]) => (r << 16) | (g << 8) | b;
export const ROAD_PAINT = Object.freeze({
  on: query.get('roadpaint') !== '0' && !!ART.model,
  // above the land's own surface (map units), under the close-up ground's .0012 lift (near-surface.js) it would be lost
  lift: .0017,
  // one mesh per square of the map this many units across, per kind (a lane's square is dropped sooner)
  cell: 3,
  // how far past the road's edge the stroke reaches, in its half widths: the earth and the pressed verge are the ground's
  // own numbers for the same band (ground-blend.js road: earth .8, verge 2.4, after the lab's 1.31 m edge beside a
  // 1.6 m path), the wander the lab's .6 m on flat ground (study-ground「道路｜平地的路边有碎变化」原) in the
  // model's metres (grass-carpet.js metre)
  earth: GROUND_BLEND.road?.earth ?? .8, verge: GROUND_BLEND.road?.verge ?? 2.4, wander: .6, metre: GRASS_CARPET.metre,
  // colours before the light. The dirt band is the earth the grass carpet already shows beside the road (grass-carpet.js
  // wear.soil #B8A88A): where the carpet's trodden edge and the stroke meet they are one earth, not two (the lab:
  // the edge melts into the grass, no line). A lane's packed gravel lies between that earth and the carpet's yard
  // gravel #CFC8BA (编). A national road's asphalt is the design language's stone #8D8A82 (.pdl/game/tokens.json) a
  // step darker and with its red taken out (编: the first try, #7F7C75, went mauve beside the yellow-green grass
  // under the warm sun, 12-16 close-up). The dry grass #D6C26B (tokens, the meadow's) is a lane's middle strip; snow
  // #F4F5F2. Drawn toward grey as the shared ground is (ground-blend.js sat, gain), so the light warms both alike.
  colour: { soil: srgb(rgb(GRASS_CARPET.wear?.soil ?? [0xb8, 0xa8, 0x8a])), track: srgb(0xc4b9a0), asphalt: srgb(0x7a7b76),
    verge: srgb(0xd6c26b), snow: srgb(0xf4f5f2) },
});
const KIND = { national: 1, local: 2, lane: 3 };
const grade = c => {
  if (!GROUND_BLEND.on) return c;
  const l = .2126 * c[0] + .7152 * c[1] + .0722 * c[2], s = GROUND_BLEND.sat, g = GROUND_BLEND.gain;
  return c.map(v => (l + (v - l) * s) * g);
};

// ---------- the sheet: a strip along the road's stretches on the ground, rounded at each end ----------
const STEP = .008, ARC = 6;
const reachOf = () => 1 + ROAD_PAINT.earth + .25; // the sheet's half width in road half widths: the dirt band and its wander (≤ .2)
export function sheet(job, { heightAt, baseY }) {
  const pos = [], nor = [], off = [], road = [], index = [];
  const R = reachOf(), lift = ROAD_PAINT.lift;
  const vertex = (x, z, ox, oy, hw, kind, s) => {
    const h = heightAt(x, z), e = .003, dx = heightAt(x + e, z) - heightAt(x - e, z), dz = heightAt(x, z + e) - heightAt(x, z - e);
    const n = new THREE.Vector3(-dx / (2 * e), 1, -dz / (2 * e)).normalize();
    pos.push(x, baseY + h + lift, z); nor.push(n.x, n.y, n.z); off.push(ox, oy); road.push(hw, kind, s);
    return pos.length / 3 - 1;
  };
  const across = [-R, -1, 0, 1, R];
  const row = (p, hw, kind) => across.map(u => vertex(p.x + p.nx * hw * u, p.z + p.nz * hw * u, u, 0, hw, kind, p.s));
  for (const { route, from, to } of job.runs) {
    const kind = KIND[route.kind] ?? 1, pts = route.points;
    let last = null;
    for (let i = from; i < to; i++) {
      const a = pts[i], b = pts[i + 1], n = Math.max(1, Math.ceil((b.s - a.s) / STEP));
      for (let k = last ? 1 : 0; k <= n; k++) {
        const t = k / n, hw = (a.halfWidth ?? route.halfWidth) * (1 - t) + (b.halfWidth ?? route.halfWidth) * t;
        let nx = a.nx * (1 - t) + b.nx * t, nz = a.nz * (1 - t) + b.nz * t; const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l;
        const r = row({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, s: a.s + (b.s - a.s) * t, nx, nz }, hw, kind);
        // (facing up: the normal n is the tangent turned a quarter to its left, (-tz, tx), so going across the row
        // and then along the road winds counter-clockwise seen from above)
        if (last) for (let j = 1; j < r.length; j++) index.push(last[j - 1], last[j], r[j - 1], last[j], r[j], r[j - 1]);
        last = r;
      }
    }
  }
  // a rounded end where a stretch stops: at a junction (every road that meets there ends in one, so the junction is
  // their overlap), a dead end, a bridge's or a tunnel's mouth
  for (const { route, at, out } of job.caps) {
    const p = route.points[at], kind = KIND[route.kind] ?? 1, hw = p.halfWidth ?? route.halfWidth;
    const tx = p.tx * out, tz = p.tz * out, nx = p.nx, nz = p.nz;
    const centre = vertex(p.x, p.z, 0, 0, hw, kind, p.s), rings = [1, R].map(u => {
      const ring = [];
      for (let k = 0; k <= ARC; k++) {
        const f = Math.PI * k / ARC, cx = Math.cos(f) * u, cy = Math.sin(f) * u;
        ring.push(vertex(p.x + (nx * cx + tx * cy) * hw, p.z + (nz * cx + tz * cy) * hw, cx, cy, hw, kind, p.s + out * cy * hw));
      }
      return ring;
    });
    const wind = out > 0 ? (a, b, c) => index.push(a, b, c) : (a, b, c) => index.push(a, c, b); // (up, as the rows)
    for (let k = 0; k < ARC; k++) {
      wind(centre, rings[0][k], rings[0][k + 1]);
      wind(rings[0][k], rings[1][k], rings[1][k + 1]); wind(rings[0][k], rings[1][k + 1], rings[0][k + 1]);
    }
  }
  if (!index.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('aPaintOffset', new THREE.Float32BufferAttribute(off, 2));
  g.setAttribute('aPaintRoad', new THREE.Float32BufferAttribute(road, 3));
  g.setIndex(pos.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(index, 1) : new THREE.Uint16BufferAttribute(index, 1));
  g.computeBoundingSphere(); g.computeBoundingBox();
  return g;
}

// ---------- the material: the land's own (lit, shadowed, hazed by Three), the stroke over it ----------
let material = null;
const winterNode = { value: 0 }, keepNode = { value: 1 }, glowNode = { value: 0 }, focalNode = { value: 1500 };
const num = (o, k = 'value') => uniform(0).setGroup(renderGroup).onRenderUpdate(() => o[k]);
// night: the houses' map and the night's share (ground.js NIGHT_POOL_UNIFORMS), for the street lamps' light on the road
function makeMaterial(show, night) {
  const C = ROAD_PAINT.colour, look = wgslFn(ROAD_PAINT_WGSL);
  const m = new MeshStandardNodeMaterial({ roughness: .96, metalness: 0 });
  m.name = 'road-paint'; m.transparent = true; m.depthWrite = false;
  m.polygonOffset = true; m.polygonOffsetFactor = -4; m.polygonOffsetUnits = -4;
  const rw = positionWorld.xz, px = max(fwidth(rw.x), fwidth(rw.y));
  const off = attribute('aPaintOffset', 'vec2'), road = attribute('aPaintRoad', 'vec3');
  // when it shows is the pixel rule in the shader alone (under 2 px not drawn, whole from 3): the national roads' own
  // distances (show-law.js WITHIN nationalRoad, the same rule at the audit's screen) are for the models left, their
  // bridges and the WebGL fallback. A lane keeps ROAD_SHOW.lane besides, as its models did: the hamlets' many lanes
  // are not laid out to the pixel limit (it would be ~1.6× as far, the near views full of them)
  const d = positionWorld.distance(cameraPosition);
  const range = kind => smoothstep(num(show[kind], 1), num(show[kind], 0), d).oneMinus();
  // (a trip's route lights the national roads up across the map, as it did the old ones: roads.js glow, gain .6)
  const isLane = road.y.greaterThan(2.5), shown = isLane.select(range('lane'), float(1)).mul(num(keepNode));
  // (the trip tool lights the national roads up at every distance, user 11-06「you can go along these」, gain .6 as before)
  const lit = isLane.select(float(0), num(glowNode).mul(.6));
  const lies = SNOW_LOOK.on ? snowCover() : float(1);
  const v3 = c => vec3(...grade(c));
  // across the road: its half width × how many half widths one pixel spans (aPaintOffset is in half widths), for the
  // edge's smoothing; and for when it shows, the page's pixel at this distance seen straight on, the same every way
  // the road runs (a road across the view is foreshortened, but it would go while the one beside it running away from
  // the eye stayed: a network in pieces) and the same rule the cells are dropped by (updateRoadPaint)
  const across = max(fwidth(off.x), fwidth(off.y)).mul(road.x), straight = d.div(num(focalNode));
  const out = look({ offset: off, rw, road: vec4(road.x, road.y, px, shown),
    reach: vec4(ROAD_PAINT.metre, ROAD_PAINT.earth, lit, ROAD_PAINT.wander),
    soil: v3(C.soil), track: v3(C.track), asphalt: v3(C.asphalt), verge: v3(C.verge), snow: vec3(...C.snow),
    winter: vec2(lies, num(winterNode)), across: vec2(across, straight) });
  m.colorNode = out.xyz; m.opacityNode = out.w;
  // the street lamps' light on the road at night, by the same rule and numbers as the old road's (route-look.js
  // roadLampRows, look-wgsl/road-lamps.wgsl.js), where ground-wear.js paints their rings on the ground beside it
  if (night?.uSettled) {
    const rows = roadLampRows(1), lamps = wgslFn(ROAD_LAMPS_WGSL);
    const lamp = uniform(new THREE.Vector4()).onRenderUpdate((_, node) => node.value.fromArray(roadLampRows(night.uLights.value).lamp));
    const grid = uniform(new THREE.Vector4()).onRenderUpdate((_, node) => node.value.copy(night.uSettledGrid.value));
    const houses = texture(night.uSettled.value, rw.sub(grid.xy).div(grid.zw)).r;
    m.emissiveNode = lamps(vec2(off.x, road.z), road.x, float(1), float(0), houses, px, lamp, vec4(...rows.rule),
      vec4(...rows.look), vec4(...rows.share), vec4(...rows.ease));
  }
  m.alphaTest = .004;
  return m;
}

// ---------- the cells ----------
const cells = [];
export const roadPaintReport = () => ({ cells: cells.length, built: cells.filter(c => c.mesh).length,
  shown: cells.filter(c => c.mesh?.visible).length, triangles: cells.reduce((n, c) => n + (c.mesh?.visible ? c.mesh.geometry.index.count / 3 : 0), 0) });

// routes: the network's (and the lanes'); painted(route): which are painted; show: ROAD_SHOW
export function paintRoads(scene, routes, { heightAt, baseY, show, painted, night, now = false }) {
  material ??= makeMaterial(show, night);
  const C = ROAD_PAINT.cell, jobs = new Map();
  const job = (kind, x, z) => {
    const group = kind === 'lane' ? 'lane' : 'national', key = `${group}:${Math.floor(x / C)},${Math.floor(z / C)}`;
    if (!jobs.has(key)) jobs.set(key, { key, group, runs: [], caps: [], box: new THREE.Box3() });
    return jobs.get(key);
  };
  for (const route of routes) {
    if (!painted(route)) continue;
    const pts = route.points;
    let start = -1;
    for (let i = 0; i < pts.length; i++) {
      const on = i < pts.length - 1 && pts[i].structure === 'surface';
      if (on && start < 0) start = i;
      if (on || start < 0) continue;
      // the stretch start…i, cut where it passes from one cell to the next (each piece shares its end row with the next)
      let from = start;
      for (let k = start; k < i; k++) {
        const a = pts[k], b = pts[k + 1], here = job(route.kind, (a.x + b.x) / 2, (a.z + b.z) / 2);
        const next = k + 1 < i ? job(route.kind, (b.x + pts[k + 2].x) / 2, (b.z + pts[k + 2].z) / 2) : null;
        here.box.expandByPoint(new THREE.Vector3(a.x, 0, a.z)).expandByPoint(new THREE.Vector3(b.x, 0, b.z));
        if (next !== here) { here.runs.push({ route, from, to: k + 1 }); from = k + 1; }
      }
      for (const [at, out] of [[start, -1], [i, 1]]) {
        const p = pts[at], j = job(route.kind, p.x, p.z);
        j.caps.push({ route, at, out }); j.box.expandByPoint(new THREE.Vector3(p.x, 0, p.z));
      }
      start = -1;
    }
  }
  for (const j of jobs.values()) {
    j.box.expandByScalar(reachOf() * .025); // (the widest road's sheet)
    const c = j.box.getCenter(new THREE.Vector3()); j.box.min.y = j.box.max.y = baseY + heightAt(c.x, c.z);
    const cell = { group: j.group, sphere: j.box.getBoundingSphere(new THREE.Sphere()), mesh: null };
    cells.push(cell);
    const build = () => {
      const g = sheet(j, { heightAt, baseY }); if (!g) return;
      const mesh = new THREE.Mesh(g, material); mesh.name = `road-paint-${j.key}`;
      mesh.castShadow = false; mesh.receiveShadow = true; mesh.renderOrder = 2.03;
      mesh.matrixAutoUpdate = mesh.matrixWorldAutoUpdate = false; mesh.visible = false;
      markKind(mesh, 'road'); scene.add(mesh); nameLayer(mesh, 'routes');
      cell.mesh = mesh; cell.sphere = g.boundingSphere;
    };
    if (now) build();
    else enqueueSceneBuild(cell.sphere, () => { build(); return true; },
      () => ({ maxDistance: (show[j.group][0] ?? 20) + cell.sphere.radius + 4 }));
  }
  return cells.length;
}

const eye = new THREE.Vector3();
// each frame: a cell is drawn while its road can be seen from the camera (ROAD_SHOW's far end, as the shader fades it)
// height: the page's height (CSS px)
const WIDEST = { national: .0105, lane: .0075 }; // (road-network.js DEFAULT_WIDTH in the model, village-layout.js lane)
export function updateRoadPaint(camera, { show, winter = 0, dim = 0, glow = 0, height = 800 }) {
  winterNode.value = winter; keepNode.value = 1 - .72 * dim; glowNode.value = glow;
  eye.copy(camera.position);
  // a road is 2 px wide (where the shader starts to show it) at depth half width × focal length
  const focal = focalNode.value = height / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov ?? 30) / 2));
  for (const c of cells) if (c.mesh) {
    const reach = c.group === 'lane' ? Math.min(show.lane[0], WIDEST.lane * focal * 1.05) : WIDEST[c.group] * focal * 1.05;
    c.mesh.visible = (glow > .01 && c.group !== 'lane') || eye.distanceTo(c.sphere.center) - c.sphere.radius < reach;
  }
}
