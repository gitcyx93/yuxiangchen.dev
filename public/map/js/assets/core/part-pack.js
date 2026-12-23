// The art lab's own parts, as it hands them over: a part pack (own-part-pack/v1, niigata-art-lab / 13-four-seasons
// assets/own/PART-CONTRACT.md §2) copied byte for byte into assets/own-parts/<族>/<件>/ (pack.json, pack.bin,
// SHA256SUMS, and source.json saying where it came from). Not rewritten: the mesh drawn is the pack's mesh.
//
// What a pack holds and what is taken from it here:
//   meshes[]     positions, normals, colours (linear RGB, multiplied onto the material's base colour), u32 indices;
//                all four used as they are; uv only for window panes (below), where it is not a texture coordinate
//   materials[]  baseColor (linear RGB) is multiplied into each vertex's colour, so a part is one geometry in vertex
//                colours drawn with the map's own material. surface 'window' is the exception: a pane is no paint. Its
//                base colour is a stand-in the pack also writes into the vertex colours (multiplied, it came out black),
//                so it is left out, and the panes are kept apart for pane.js to draw. doubleSided: the faces are laid a
//                second time, turned round, in the same geometry (one material and one draw for all, as before).
//                roughness, flags and the other surfaces (wood, metal, tile …: fine grain) are read but not used
//   parts[]      pieces (mesh + material) merged; bounds, sink, height, sockets, castShadow kept for whoever places it;
//                footprint and ground are the art lab's placing rules, not the map's. windowMix: the same house with
//                other windows (house/lib/window-mix.mjs); each choice is one entry of windowSets
// Coordinates as the pack's: metres, +X east, +Y up, +Z south, the anchor (the foot on the ground) at the origin; the
// caller scales to map units.
// Reading only (three and nothing else, as the library's rule is); fetching is js/own-parts.js.
import * as THREE from 'three';
import { SHOP_LIGHT } from './lab-windows.js';

export const PART_PACK_FORMAT = 'own-part-pack/v1';
const TYPES = { f32: Float32Array, u32: Uint32Array };

// a slice of the pack's binary: {byteOffset, count, type}, little-endian, 4-byte aligned
function slice(bin, s, what) {
  const A = TYPES[s?.type];
  if (!A || !Number.isInteger(s.byteOffset) || !Number.isInteger(s.count) || s.byteOffset % 4 || s.byteOffset + s.count * 4 > bin.byteLength)
    throw Error(`零件包 ${what} 的数据段不对：${JSON.stringify(s)}`);
  return new A(bin, s.byteOffset, s.count);
}

// What a shop shows behind a real opening, lit by the shop's own lamps (night-lights.mjs emitterKind 'interior' and the
// 'interior' branch of emission, commit 80cdf5b4): these materials of a shop that has panes.
const SHOP_INSIDE = new Set(['seat', 'pole', 'film', 'display']);
const SHOP_LAMP = Object.freeze({ rgb: [1, .5709, .2590], hdr: 1.65 }); // night-lights.json lamps.display: 3500 K
function shopGlow(r, g, b, y) {
  if (y > 2.7) return [0, 0, 0]; // (the letters of the sign over the shop are film too)
  const tube = y > 2 && r > .98 && g > .98 && b > .85;
  const gain = SHOP_LAMP.hdr * (tube ? SHOP_LIGHT.tube : SHOP_LIGHT.base + SHOP_LIGHT.rise * Math.max(0, Math.min(1, (y - .15) / 2.4)));
  return [r, g, b].map((c, k) => c * (1 + SHOP_LIGHT.tint * (SHOP_LAMP.rgb[k] - 1)) * gain);
}

// Collects pieces into one geometry.
function collector(bin, meshes, materials, partId) {
  const pos = [], nor = [], col = [], uv = [], glow = [], behind = [], idx = [];
  return {
    get triangles() { return idx.length / 3; },
    add({ mesh, material }, kind, front = 0) {
      const m = meshes.get(mesh), mat = materials.get(material);
      const p = slice(bin, m.positions, mesh + '.positions'), n = slice(bin, m.normals, mesh + '.normals'), c = slice(bin, m.colors, mesh + '.colors'), i = slice(bin, m.indices, mesh + '.indices');
      if (n.length !== p.length || c.length !== p.length || p.length % 3 || i.length % 3) throw Error(mesh + ' 的顶点数据长度不一致');
      const t = kind === 'pane' ? slice(bin, m.uv, mesh + '.uv') : null, count = p.length / 3;
      if (t && t.length !== count * 2) throw Error(mesh + ' 的窗面数据长度不一致');
      const b = kind === 'pane' ? [1, 1, 1] : mat.baseColor;
      for (const v of i) if (v >= count) throw Error(mesh + ' 的索引越界');
      for (const side of mat.doubleSided ? [1, -1] : [1]) {
        const base = pos.length / 3;
        for (let k = 0; k < p.length; k++) { pos.push(p[k]); nor.push(n[k] * side); col.push(c[k] * b[k % 3]); }
        if (t) for (const x of t) uv.push(x);
        if (kind === 'inside') for (let k = 0; k < p.length; k += 3) { glow.push(...shopGlow(c[k] * b[0], c[k + 1] * b[1], c[k + 2] * b[2], p[k + 1])); behind.push(front - p[k + 2]); }
        for (let k = 0; k < i.length; k += 3) idx.push(base + i[k], base + i[side > 0 ? k + 1 : k + 2], base + i[side > 0 ? k + 2 : k + 1]);
      }
    },
    geometry() {
      if (!idx.length) return null;
      const g = new THREE.BufferGeometry(), f = (name, a, n) => g.setAttribute(name, new THREE.Float32BufferAttribute(a, n));
      f('position', pos, 3); f('normal', nor, 3); f('color', col, 3);
      if (uv.length) f('aPane', uv, 2);
      if (glow.length) { f('aGlow', glow, 3); f('aBehind', behind, 1); }
      g.setIndex(new THREE.Uint32BufferAttribute(idx, 1));
      g.computeBoundingSphere();
      g.name = partId;
      return g;
    },
  };
}

// doc: pack.json parsed; bin: pack.bin as an ArrayBuffer. → { doc, parts: Map(id → part) }, each part
// { id, geometry, roof, inside, windowSets, bounds, sink, height, sockets, castShadow, triangles }:
//   geometry    position, normal, color, index: everything that is the same whichever windows the house has
//   inside      the goods and lamps behind a shop's real opening (also aGlow: their lamp light; aBehind: metres behind
//               the glass), or null
//   windowSets  [{ frames, panes }]: one entry per choice of windows (window-mix.mjs), one for a house without a choice,
//               none for a part without windows. frames: that choice's own woodwork, or null; panes: every pane of the
//               house (aPane: the opening's size, number and kind, lab-windows.js), or null
//   triangles   of the whole part with its first windows
// roof(materialId) → true: those fixed pieces are kept apart as part.roof, for a caller that draws roofs with its own
// roof material (js/part-houses.js); without it they are in geometry like everything else and part.roof is null
export function readPartPack(doc, bin, { roof = () => false } = {}) {
  if (doc?.format !== PART_PACK_FORMAT) throw Error('不是 ' + PART_PACK_FORMAT);
  if (bin.byteLength !== doc.data?.byteLength) throw Error(`pack.bin 长度 ${bin.byteLength}，pack.json 记的是 ${doc.data?.byteLength}`);
  const meshes = new Map(doc.meshes.map(m => [m.id, m])), materials = new Map(doc.materials.map(m => [m.id, m])), parts = new Map();
  for (const part of doc.parts) {
    if (part.space !== 'local') continue; // (a 'world' part, a wire span, is made for one placement by the generator)
    const mix = part.windowMix, fixed = mix ? part.pieces.slice(0, mix.fixed) : part.pieces;
    const choices = mix ? mix.sets.map(set => set.flatMap((choice, i) => mix.slots[i][choice].pieces)) : [[]];
    for (const { mesh, material } of [...fixed, ...choices.flat()])
      if (!meshes.has(mesh) || !materials.has(material)) throw Error(`${part.id} 引用了不存在的网格或材质：${mesh} / ${material}`);
    const isPane = piece => materials.get(piece.material).surface === 'window', made = () => collector(bin, meshes, materials, part.id);
    const fixedPanes = fixed.filter(isPane), shop = part.id.startsWith('shop/') && fixedPanes.length > 0;
    // the plane of the shop's front glass: its panes facing +Z (kind 9), as nightPlan finds it; a shop whose door is cut
    // across the corner has none there, and takes the pack's own front (without it the near form had no glass by day
    // and stood brighter than the far one)
    let front = -Infinity;
    if (shop) for (const { mesh } of fixedPanes) { const m = meshes.get(mesh), t = slice(bin, m.uv, mesh + '.uv'), p = slice(bin, m.positions, mesh + '.positions'), n = slice(bin, m.normals, mesh + '.normals');
      for (let k = 0; k < p.length / 3; k++) if (Math.floor(t[2 * k + 1] / 1024) === 9 && n[3 * k + 2] > .9) front = Math.max(front, p[3 * k + 2]); }
    const body = made(), inside = made(), roofs = made();
    for (const piece of fixed) if (!isPane(piece)) { if (shop && SHOP_INSIDE.has(piece.material)) inside.add(piece, 'inside', Number.isFinite(front) ? front : part.front ?? 0); else (roof(piece.material) ? roofs : body).add(piece); }
    const sets = choices.map(own => {
      const frames = made(), panes = made();
      for (const piece of own) if (!isPane(piece)) frames.add(piece);
      for (const piece of [...fixedPanes, ...own.filter(isPane)]) panes.add(piece, 'pane');
      return { frames, panes };
    }).filter(s => s.frames.triangles || s.panes.triangles);
    parts.set(part.id, { id: part.id, geometry: body.geometry(), roof: roofs.geometry(), inside: inside.geometry(), windowSets: sets.map(s => ({ frames: s.frames.geometry(), panes: s.panes.geometry() })),
      bounds: part.bounds, sink: part.sink ?? 0, height: part.height, sockets: part.sockets || {}, castShadow: part.castShadow !== false,
      triangles: body.triangles + roofs.triangles + inside.triangles + (sets[0] ? sets[0].frames.triangles + sets[0].panes.triangles : 0) });
  }
  return { doc, parts };
}

// Which house this is, from where it stands: near and far forms of one house give the same number, so its curtains and
// lamps stay as they are when the forms change places. The hash is window-mix.mjs windowKey's, letter for letter.
function placeHash(at, seed = 0, segment = 0) {
  let h = 2166136261;
  for (const c of JSON.stringify([seed ?? 0, at, segment])) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  return (h ^ (h >>> 13)) >>> 0;
}
export const windowSetOf = (part, at, seed, segment) => part.windowSets.length ? placeHash(at, seed, segment) % part.windowSets.length : 0;
export const houseKey = (at, seed, segment) => placeHash(at, seed, segment) >>> 8; // (24 bits: whole numbers a float32 attribute holds exactly)
// The art lab's yaw (degrees, +X turning towards +Z) as three.js's rotation.y, which turns the other way.
export const labTurn = yaw => -yaw * Math.PI / 180;
