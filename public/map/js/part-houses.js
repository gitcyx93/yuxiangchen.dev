// The town's blocks, shops and row houses close up: the art lab's own parts (assets/own-parts/shop, /house, copied as
// they are) in place of the plain boxes. The walls and the roof become the map's two house pieces (houses.js body and
// roof), so they are lit, snowed on, shadowed and drawn with every other house; the windows and what stands behind a
// shop's glass keep the art lab's own look (part-house-panes.js). Nothing of a part's shape is changed.
//
// From afar (beyond MID_SWAP) each still is its type's icon (house-models.js), stretched to the part's own width, depth
// and height and painted in its wall's and roof's colours, so at the change neither the place, the height nor the
// colour jumps.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { HOUSE_MODELS } from './house-models.js';
import { houseKey, windowSetOf } from './assets/core/part-pack.js';
import { loadPartPack } from './own-parts.js';
import { resourceFailure } from './resource-loader.js';

const DIR = 'assets/own-parts/';
// Which parts a type may be. unit: map units a metre, before the house's own size. The detached kinds that a village has
// at full size (block, konbini, roadside) were modelled at .0072 (their icons and car parks measure so, and the houses
// round them are .7 of full size: village-props.js M); the city's kinds at .01, with the town houses of the same rows.
// z: how far the part stands from the plot's middle (map units), a store at the back of its car park.
const TYPES = {
  block: { unit: .0072, styles: ['shop/mixed-use/default@0', 'shop/mixed-use/office@0', 'shop/bank/default@0', 'shop/mixed-use/zakkyo@0', 'shop/mixed-use/default@1', 'shop/mixed-use/office@1', 'shop/mixed-use/zakkyo@1'] },
  office: { unit: .01, styles: ['shop/mixed-use/office@0', 'shop/bank/default@0', 'shop/mixed-use/zakkyo@0', 'shop/mixed-use/office@1'] },
  apartment: { unit: .01, styles: ['shop/mixed-use/default@0', 'shop/mixed-use/zakkyo@1', 'shop/mixed-use/default@1'] },
  shop: { unit: .01, styles: ['shop/shophouse/default@0', 'shop/storefront/cream-narrow@0', 'shop/shophouse/navy-awning@0', 'shop/shophouse/narrow-hisashi@0', 'shop/storefront/barber@0', 'shop/shophouse/default@1', 'shop/shophouse/navy-awning@1', 'shop/shophouse/narrow-hisashi@1'] },
  corner: { unit: .01, styles: ['shop/corner-shop/upstairs@0'] },
  konbini: { unit: .0072, z: -.0175, styles: ['shop/storefront/convenience@0', 'shop/storefront/convenience@1'] },
  roadside: { unit: .0072, z: -.0175, styles: ['shop/storefront/convenience@1', 'shop/storefront/convenience@0'] },
  // (not @1: its red-brown cedar under a red roof reads as a brick building and out-shouts the street)
  rowhouse: { unit: .01, styles: ['house/nagaya/two-storey@0', 'house/nagaya/two-storey@2'] },
  // form: only the houses of that form (piece-types.js FORMS 6, the pale mortar house with bare walls) are parts; the
  // framed, boarded and plastered ones stay the map's own. All are the art lab's far level: 128 to 970 triangles, where
  // its near one runs to a hundred thousand. The three-storey narrow houses stand only in the towns' rows.
  home: { form: 6, unit: .01, z: -.004, styles: ['house/suburb/mortar@0', 'house/narrow/far@0', 'house/suburb/mortar@1', 'house/narrow/far@2', 'house/suburb/mortar@2'] },
  town: { form: 6, unit: .01, styles: ['house/narrow/far@0', 'house/narrow/far@1', 'house/narrow/far@2', 'house/narrow/far@3'] },
};
// the finer level of a pack, for the houses that stand large on the screen (mid-swap.js FINE_PIXELS): the same parts by the
// same numbers. The narrow houses have none.
const FINE = { 'house/suburb/mortar': 'house/suburb/mortar-mid' };
const GROUND = .0085; // the plot's top over the house's base (house-models.js ground(), lot()); a part's sunk foot goes into it
// snow on a flat roof lies inside its parapet: .35 m, where a pitched roof's cap is a share of the house's height
const FLAT_SNOW = Object.freeze({ metres: .35, inset: .985 });
const isRoof = id => /^(roof|deck)/.test(id);
const packOf = style => style.slice(0, style.indexOf('@')), partOf = style => packOf(style).split('/').slice(0, 2).join('/') + style.slice(style.indexOf('@'));

export const PART_HOUSES = { on: false, packs: new Map() };
export const PART_PACKS = Object.freeze([...new Set(Object.values(TYPES).flatMap(t => t.styles.map(packOf)).flatMap(p => FINE[p] ? [p, FINE[p]] : [p]))]);
export const PART_PACK_OPTIONS = Object.freeze({ roof: isRoof });
// hasPart: every house of the type is a part; hasPartForm: those of this form are (houses.js houseForm)
export const hasPart = type => PART_HOUSES.on && !!TYPES[type] && TYPES[type].form === undefined;
export const hasPartForm = type => PART_HOUSES.on && TYPES[type]?.form !== undefined;
export const isPartForm = (type, form) => hasPartForm(type) && TYPES[type].form === form;
export const partStyles = type => TYPES[type].styles.length;

export function usePartPacks(packs) { PART_HOUSES.packs = packs; PART_HOUSES.on = true; models.clear(); }
// Asked for as the map starts and awaited before the houses are placed. All or none: if one cannot be had, every house
// keeps its plain form, as with ?ownparts=0.
export async function loadPartHouses(search = globalThis.location?.search || '') {
  if (new URLSearchParams(search).get('ownparts') === '0') return false;
  try {
    const packs = await Promise.all(PART_PACKS.map(async name => [name, await loadPartPack(DIR + name, PART_PACK_OPTIONS)]));
    usePartPacks(new Map(packs)); return true;
  } catch (e) { resourceFailure(DIR, e); return false; }
}

// ---------- which part, which windows ----------
// The part least seen near by: of its type's, the one whose nearest house is farthest off, the house's own spot deciding
// between equals. So neighbours differ as long as there are parts to go round.
const placed = new Map(), chosen = new WeakMap();
export function partStyle(it) {
  let own = chosen.get(it); if (own !== undefined) return own;
  const { styles } = TYPES[it.type], list = placed.get(it.type) || placed.set(it.type, []).get(it.type);
  const far = styles.map(() => 2); // (beyond 2 units two alike are not seen together)
  for (const o of list) far[o.style] = Math.min(far[o.style], Math.hypot(o.x - it.x, o.z - it.z));
  const first = houseKey([it.x, it.z], 7) % styles.length; own = first;
  for (let k = 1; k < styles.length; k++) { const i = (first + k) % styles.length; if (far[i] > far[own] + 1e-9) own = i; }
  list.push({ x: it.x, z: it.z, style: own }); chosen.set(it, own); return own;
}
export const partKey = it => houseKey([it.x, it.z], 1);
export const partWindows = it => windowSetOf(partModel(it.type, partStyle(it)).part, [it.x, it.z], 1);

// ---------- a part as the map's body and roof ----------
const f32 = (a, n) => new THREE.Float32BufferAttribute(a, n);
const mean = g => { const c = g.attributes.color, out = [0, 0, 0]; for (let i = 0; i < c.count; i++) { out[0] += c.getX(i); out[1] += c.getY(i); out[2] += c.getZ(i); } return out.map(v => v / c.count); };
function laid(source, unit, z) {
  const g = source.index ? source.toNonIndexed() : source.clone();
  return g.scale(unit, unit, unit).translate(0, GROUND, z);
}
const bodyOf = (list, unit, z) => {
  const g = mergeGeometries(list.map(s => laid(s, unit, z))); g.setAttribute('aPart', f32(new Float32Array(g.attributes.position.count), 1)); return g; // (0: painted as it is)
};
// The roof's own colour is only a shade here: the colour itself is the house's (houses.js roofTone). A slope is laid in
// the map's tiles or steel sheets: aTile = metres across, metres down, 1 tile or 2 steel (mid-houses.js); what does not lie as a slope has none.
function roofOf(source, unit, z, flat, steel) {
  const base = mean(source), g = laid(source, unit, z), n = g.attributes.position.count, c = g.attributes.color, tile = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.setXYZ(i, c.getX(i) / base[0], c.getY(i) / base[1], c.getZ(i) / base[2]);
  if (!flat) { const metres = source.index ? source.toNonIndexed() : source, p = metres.attributes.position, a = new THREE.Vector3(), b = new THREE.Vector3(), d = new THREE.Vector3(), out = new THREE.Vector3();
    for (let i = 0; i < n; i += 3) {
      a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1).sub(a); d.fromBufferAttribute(p, i + 2).sub(a);
      const size = b.cross(d).length() / 2; b.normalize();
      if (b.y < .35 || b.y > .995 || size < .5) continue;
      out.set(b.x, 0, b.z).normalize(); const slope = b.y; // (across: along the eaves; down: along the slope)
      for (let k = 0; k < 3; k++) { a.fromBufferAttribute(p, i + k); tile.set([a.x * out.z - a.z * out.x, (a.x * out.x + a.z * out.z) / slope, steel ? 2 : 1], (i + k) * 3); }
    } }
  g.setAttribute('aTile', f32(tile, 3));
  // (a pitched one keeps the usual thickness, but not the usual inset: drawn in towards the middle of a roof of several
  // unlike parts, the snow came up through one side of it as a white patch)
  g.userData.snow = flat ? { thick: FLAT_SNOW.metres * unit, inset: FLAT_SNOW.inset } : { inset: FLAT_SNOW.inset };
  return { geometry: g, colour: new THREE.Color(...base) };
}
function withYard(mine, theirs) {
  if (!theirs) return mine;
  const g = mergeGeometries([mine, theirs]); mine.dispose(); return g;
}
const bounded = g => { g.computeBoundingBox(); g.computeBoundingSphere(); return g; };
const wallOf = (doc, part) => { const used = new Set(doc.parts.find(p => p.id === part.id).pieces.map(p => p.material)); 
  const main = [/^wall/, /^stucco/, /^timber/].map(name => doc.materials.find(m => used.has(m.id) && name.test(m.id))).find(Boolean); return new THREE.Color(...main.baseColor); };

// The far form: the type's icon without its plot, stretched to the part's box, the plot as it is.
function iconOf(type, part, unit, z) {
  const { house, yard } = HOUSE_MODELS[type], from = new THREE.Box3();
  for (const g of [house.body, house.roof]) from.union(g.boundingBox);
  const { min, max } = part.bounds, to = { x: [min[0] * unit, max[0] * unit], y: [GROUND, GROUND + max[1] * unit], z: [min[2] * unit + z, max[2] * unit + z] };
  const fit = g => { const own = g.clone(), p = own.attributes.position;
    for (let i = 0; i < p.count; i++) p.setXYZ(i, ...['x', 'y', 'z'].map((k, j) => { const t = (p.getComponent(i, j) - from.min[k]) / (from.max[k] - from.min[k]); return to[k][0] + t * (to[k][1] - to[k][0]); }));
    own.computeVertexNormals(); return own; };
  return { body: bounded(withYard(fit(house.body), yard?.body)), roof: bounded(fit(house.roof)) };
}

const models = new Map();
// → { part, unit, z, y, flat, wall, deck, icon: { body, roof }, windows: [{ body, roof, panes }], inside }
//   wall, deck: the part's own wall colour, and a flat roof's; panes, inside: in the part's metres, for `local`
// fine: the same part in its finer level (hasFine)
export const hasFine = (type, index) => !!FINE[packOf(TYPES[type].styles[index])];
export function partModel(type, index, fine = false) {
  const key = type + ':' + index + (fine ? ':fine' : ''), had = models.get(key); if (had) return had;
  const { unit, z = 0, styles } = TYPES[type], style = styles[index], { doc, parts } = PART_HOUSES.packs.get(fine ? FINE[packOf(style)] : packOf(style)), part = parts.get(partOf(style));
  if (!part?.roof) throw Error('零件没有屋顶：' + style);
  const flat = !doc.parts.find(p => p.id === part.id).pieces.some(p => /^roof/.test(p.material)), 
    steel = doc.parts.find(p => p.id === part.id).pieces.some(p => /^roof(Sheet|.*--seam-metal)$/.test(p.material)), roof = roofOf(part.roof, unit, z, flat, steel);
  const windows = part.windowSets.map(set => ({ body: bounded(withYard(bodyOf([part.geometry, set.frames].filter(Boolean), unit, z), HOUSE_MODELS[type].yard?.body)), panes: set.panes }));
  const model = { style, part, unit, z, y: GROUND, flat, wall: wallOf(doc, part), deck: roof.colour, icon: iconOf(type, part, unit, z), roof: bounded(roof.geometry), windows, inside: part.inside,
    local: new THREE.Matrix4().makeScale(unit, unit, unit).setPosition(0, GROUND, z) };
  models.set(key, model); return model;
}
