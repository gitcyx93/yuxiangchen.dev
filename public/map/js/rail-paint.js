// The railways painted into the ground (the owner's line 12-16, after the roads: the railway was the strip that stood
// out most in the comparison, 「中间深褐路心、两边很宽的米白路肩、整条抬高」, the taste review's 「像胶带」). A line's
// stretch on the land is a thin sheet laid on it (no lift, the way a path keeps to the ground: artlab rules-plain
// 地面与路 §2), as wide as its ballast and a fringe of earth, drawn by look-wgsl/rail-paint.wgsl.js: the sleepers and
// rails close up, their mean further off, one thin dark thread from afar. The railway is the tourist map's main thread,
// so unlike the ordinary roads it is kept from afar (transport.js SHOW, show-law.js WITHIN railTrunk/railBranch), as a
// line ~1.5 px wide: the sheet is widened to that in the vertex stage, not drawn as the near one shrunk to nothing.
// Stations, railway bridges, the Shinkansen's viaducts and the trains stay models (the trains now run on the ground).
// WebGPU only (wgslFn); the WebGL fallback keeps the old ribbons. ?railpaint=0 (or ?roadpaint=0): as before.
import * as THREE from 'three';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import { abs, attribute, cameraPosition, float, fwidth, materialOpacity, max, positionGeometry, positionWorld, renderGroup,
  sign, step, uniform, varying, vec2, vec3, vec4, wgslFn } from 'three/tsl';
import { RAIL_PAINT_WGSL } from './look-wgsl/rail-paint.wgsl.js';
import { ROAD_PAINT } from './road-paint.js';
import { snowCover, SNOW_LOOK } from './snow-cover.js';
import { GRASS_CARPET } from './grass-carpet.js';
import { GROUND_BLEND } from './ground-blend.js';

const query = new URLSearchParams(globalThis.location?.search || '');
const srgb = hex => new THREE.Color(hex).toArray(); // (THREE.Color takes hex as sRGB and keeps it linear)
const rgb = ([r, g, b]) => (r << 16) | (g << 8) | b;
export const RAIL_PAINT = Object.freeze({
  on: query.get('railpaint') !== '0' && ROAD_PAINT.on,
  // the same lift over the land as the painted roads (road-paint.js), so the two meet at a level crossing
  lift: ROAD_PAINT.lift,
  // ballast half widths (map units). The old bed was .026 / .022 with the rail strip .012 / .010 on it, its pale
  // shoulders more than twice a national road's width (.0105): now a main line (two tracks) a little wider than a
  // national road and a branch line (one) a little narrower, as their beds are in life (~8 m and ~4 m beside a
  // two-lane road's ~9 m; drawn wider than life as the roads are, so the track still reads) (编)
  half: { trunk: .0125, branch: .009 },
  // the sheet's reach past the ballast's edge, in half widths: the earth fringe (1.3) and the soft edge
  reach: 1.5,
  // the thinnest it is drawn, its half width in CSS px (the far thread, ~1.5 px wide with its soft edge)
  thread: 1.1,
  // colours before the light, from the design language's game tokens (.pdl/game/tokens.json): the ballast stone
  // #8D8A82 with its red taken out, #898A84, and the sleepers wood-dark #6B4C34 taken toward char #121010, #4F453D (编:
  // as the roads' asphalt, both went pink and red beside the yellow-green grass under the warm sun, 12-16 close-up);
  // the rails' steel the stone lifted toward the light #B8B4AC (编); the fringe the earth the grass carpet shows beside
  // a way (grass-carpet.js wear.soil), the same as the painted roads' dirt band
  colour: { ballast: srgb(0x898a84), sleeper: srgb(0x4f453d), steel: srgb(0xb8b4ac),
    earth: srgb(rgb(GRASS_CARPET.wear?.soil ?? [0xb8, 0xa8, 0x8a])), snow: srgb(0xf4f5f2) },
});
const grade = c => {
  if (!GROUND_BLEND.on) return c;
  const l = .2126 * c[0] + .7152 * c[1] + .0722 * c[2], s = GROUND_BLEND.sat, g = GROUND_BLEND.gain;
  return c.map(v => (l + (v - l) * s) * g);
};

// ---------- the sheet: five vertices across each sample of a run, on the land ----------
// run: points {x, y, z} along the line (transport.js runsOf, sampled on the terrain); tracks: 1 or 2
export function railSheet(runs, { half, tracks, heightAt, baseY }) {
  const pos = [], nor = [], across = [], dir = [], line = [], index = [];
  const R = RAIL_PAINT.reach, cols = [-R, -1, 0, 1, R];
  for (const run of runs) {
    if (run.length < 2) continue;
    let s = 0, last = null;
    for (let i = 0; i < run.length; i++) {
      const p = run[i], a = run[Math.max(0, i - 1)], b = run[Math.min(run.length - 1, i + 1)];
      if (i) s += Math.hypot(p.x - run[i - 1].x, p.z - run[i - 1].z);
      let nx = -(b.z - a.z), nz = b.x - a.x; const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l;
      const row = cols.map(u => {
        const x = p.x + nx * half * u, z = p.z + nz * half * u, h = heightAt(x, z), e = .003;
        const n = new THREE.Vector3(-(heightAt(x + e, z) - heightAt(x - e, z)) / (2 * e), 1, -(heightAt(x, z + e) - heightAt(x, z - e)) / (2 * e)).normalize();
        pos.push(x, baseY + h + RAIL_PAINT.lift, z); nor.push(n.x, n.y, n.z); across.push(u); dir.push(nx, nz); line.push(half, tracks, s);
        return pos.length / 3 - 1;
      });
      // (facing up: the across direction is the tangent turned a quarter to its left, as in road-paint.js)
      if (last) for (let j = 1; j < row.length; j++) index.push(last[j - 1], last[j], row[j - 1], last[j], row[j], row[j - 1]);
      last = row;
    }
  }
  if (!index.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('aRailAcross', new THREE.Float32BufferAttribute(across, 1));
  g.setAttribute('aRailDir', new THREE.Float32BufferAttribute(dir, 2));
  g.setAttribute('aRailLine', new THREE.Float32BufferAttribute(line, 3));
  g.setIndex(pos.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(index, 1) : new THREE.Uint16BufferAttribute(index, 1));
  g.computeBoundingSphere();
  // (the far thread widens the sheet by up to its width at the farthest it shows: keep it inside the bound)
  g.boundingSphere.radius += .05;
  return g;
}

// ---------- the material ----------
const winterNode = { value: 0 }, focalNode = { value: 1500 };
const num = (o, k = 'value') => uniform(0).setGroup(renderGroup).onRenderUpdate(() => o[k]);
export function makeRailMaterial() {
  const C = RAIL_PAINT.colour, look = wgslFn(RAIL_PAINT_WGSL), R = RAIL_PAINT.reach;
  const m = new MeshStandardNodeMaterial({ roughness: .95, metalness: 0, transparent: true, opacity: 0 });
  m.name = 'rail-paint'; m.depthWrite = false;
  m.polygonOffset = true; m.polygonOffsetFactor = -4; m.polygonOffsetUnits = -4;
  const u = attribute('aRailAcross', 'float'), dir = attribute('aRailDir', 'vec2'), line = attribute('aRailLine', 'vec3');
  // from afar the sheet's outer edge is pushed out to the thread's width (CSS px at this depth), the rest stays
  const depth = cameraPosition.distance(positionGeometry), cssPx = depth.div(num(focalNode));
  const outer = step(R - .01, abs(u)), extra = max(cssPx.mul(RAIL_PAINT.thread).sub(line.x.mul(R)), 0).mul(outer);
  m.positionNode = positionGeometry.add(vec3(dir.x, 0, dir.y).mul(extra.mul(sign(u))));
  // where across the line this point truly is (map units), the widening included
  const acrossW = varying(sign(u).mul(abs(u).mul(line.x).add(extra)));
  const rw = positionWorld.xz, d = positionWorld.distance(cameraPosition);
  const lies = SNOW_LOOK.on ? snowCover() : float(1), v3 = c => vec3(...grade(c));
  const out = look({ offset: acrossW.div(line.x), rw, line: vec4(line.x, line.y, line.z, d.div(num(focalNode))),
    px: vec2(fwidth(acrossW), max(fwidth(rw.x), fwidth(rw.y))), metre: float(ROAD_PAINT.metre),
    ballast: v3(C.ballast), sleeper: v3(C.sleeper), steel: v3(C.steel), earth: v3(C.earth), snow: vec3(...C.snow),
    winter: vec2(lies, num(winterNode)) });
  // (transport.js fades a tier's materials together by their opacity: this one with them)
  m.colorNode = out.xyz; m.opacityNode = out.w.mul(materialOpacity);
  m.alphaTest = .004;
  return m;
}

// root: the tier's group (transport.js), which shows, hides and fades it; one mesh per tile of runs
export function paintRails(root, tiles, { tier, material, heightAt, baseY }) {
  const half = RAIL_PAINT.half[tier], tracks = tier === 'trunk' ? 2 : 1;
  let n = 0;
  for (const runs of tiles) {
    const g = railSheet(runs, { half, tracks, heightAt, baseY }); if (!g) continue;
    const mesh = new THREE.Mesh(g, material); mesh.name = 'rail-paint';
    mesh.castShadow = false; mesh.receiveShadow = true; mesh.renderOrder = 2.04; // (after the painted roads: the rails cross over them)
    mesh.matrixAutoUpdate = mesh.matrixWorldAutoUpdate = false;
    root.add(mesh); n++;
  }
  return n;
}
// each frame: the winter, and the page's focal length (height: the page's height in CSS px)
export function updateRailPaint(camera, { winter = 0, height = 800 }) {
  winterNode.value = winter;
  focalNode.value = height / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov ?? 30) / 2));
}
