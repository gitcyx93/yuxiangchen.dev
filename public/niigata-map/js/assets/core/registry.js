// The asset library's rules. Every asset (a house, a plant, a stone, a vine) is one entry:
//
//   defineAsset({
//     name: 'stones', label: '石头',          // id, and the name shown on the stage page
//     params: { count: { label, min, max, step, value } },   // what can be tuned without touching code
//     budget: { triangles: 20000 },           // the most it may cost; the stage and the tests check it
//     build(params, ctx) { return THREE.Object3D }           // ctx from context.js; nothing else from outside
//   })
//
// A new kind of thing (a new way to build) is new code here. A new variety of a thing (another house, another plant)
// is a new set of params (a kinds file), not a new file. All the rules, and where files go: js/assets/README.md.
import * as THREE from 'three';
import { makeContext } from './context.js';

export const ASSETS = new Map();

export function defineAsset(def) {
  if (!def.name || typeof def.build !== 'function') throw new Error('An asset needs a name and a build function');
  if (ASSETS.has(def.name)) throw new Error('Asset defined twice: ' + def.name);
  if (!(def.budget?.triangles > 0)) throw new Error(def.name + ': an asset needs a triangle budget');
  ASSETS.set(def.name, Object.freeze({ label: def.name, params: {}, ...def }));
  return def;
}

export const defaultParams = def => Object.fromEntries(Object.entries(def.params).map(([k, p]) => [k, p.value]));

// Triangles and draw calls of what an asset built (instances counted in full).
export function measure(object) {
  let triangles = 0, drawCalls = 0;
  object.traverse(o => {
    if (o.isPoints && o.geometry) { drawCalls++; return; } // point clouds submit a draw, but no triangles
    if (!o.isMesh || !o.geometry) return;
    const g = o.geometry, n = g.index ? g.index.count : g.attributes.position.count;
    triangles += n / 3 * (o.isInstancedMesh ? o.count : 1);
    drawCalls++;
  });
  return { triangles: Math.round(triangles), drawCalls };
}

export function buildAsset(name, params = {}, ctx = makeContext()) {
  const def = ASSETS.get(name);
  if (!def) throw new Error('No asset: ' + name);
  // a param keeps to its own range (an address or a caller may hand over anything): out of range is clamped, not a
  // number falls back to the default, so no value can build past what the budget was checked against
  const given = Object.fromEntries(Object.entries(def.params).map(([k, p]) => { const v = Number(params[k]);
    return [k, k in params && Number.isFinite(v) ? Math.min(p.max ?? v, Math.max(p.min ?? v, v)) : p.value]; }));
  // Survey data (e.g. paired field edges) comes from a scene, never a numeric stage slider.
  for (const k of def.inputs ?? []) if (Object.hasOwn(params, k)) given[k] = params[k];
  const object = def.build(given, ctx);
  object.name = name;
  const stats = measure(object);
  return { object, stats: { ...stats, budget: def.budget.triangles, over: stats.triangles > def.budget.triangles } };
}
