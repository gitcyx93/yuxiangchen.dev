// The complete building envelope in map units, including eaves, porches and balconies.
// Layout and terrain checks use this same catalogue; every building faces local +z.
// These are illustrated types, not a survey of an individual building.
const specs = {
  farm:      [.085, .060, .086, 'rural',       'terracotta', 1],
  home:      [.052, .052, .065, 'residential', 'slate',      1],
  town:      [.043, .050, .086, 'mixed',       'slate',      2],
  kura:      [.033, .030, .079, 'storage',     'slate',      2],
  shed:      [.034, .028, .042, 'storage',     'red',        1],
  block:     [.060, .052, .128, 'apartment',   'flat',       4],
  temple:    [.105, .086, .140, 'community',   'slate',      1],
  school:    [.122, .052, .090, 'community',   'red',        2],
  rowhouse:  [.090, .052, .091, 'mixed',       'slate',      2],
  shop:      [.066, .056, .079, 'commercial',  'slate',      1],
  corner:    [.060, .061, .100, 'commercial',  'slate',      2],
  apartment: [.082, .062, .130, 'apartment',   'flat',       3],
  office:    [.074, .064, .200, 'office',      'flat',       6],
  warehouse: [.095, .073, .090, 'industrial',  'blue',       1],
  civic:     [.112, .080, .105, 'community',   'slate',      1],
  // the pieces of a neighbourhood, between the houses (settle.js): a car park, a convenience store with its forecourt,
  // a big roadside store behind its car park, the grove of the local shrine, a house in its walled garden, a seaside villa
  parking:   [.046, .046, .020, 'community',   'flat',       1],
  konbini:   [.046, .046, .040, 'commercial',  'flat',       1],
  roadside:  [.048, .048, .050, 'commercial',  'flat',       1],
  grove:     [.046, .046, .075, 'community',   'slate',      1],
  garden:    [.046, .046, .060, 'residential', 'slate',      1],
  villa:     [.040, .042, .062, 'residential', 'blue',       2],
  // what a plot without a house is, so a city has no bare ground: a pocket park, a kitchen garden, a small monthly
  // car park, a clump of trees
  pocket:    [.022, .022, .030, 'community',   'slate',      1],
  plot:      [.022, .022, .006, 'community',   'slate',      1],
  yard:      [.022, .022, .012, 'community',   'flat',       1],
  trees:     [.022, .022, .040, 'community',   'slate',      1]
};
export const HOUSE_FOOTPRINTS = Object.freeze(Object.fromEntries(Object.entries(specs).map(
  ([type, [halfWidth, halfDepth, height, role, roof, floors]]) =>
    [type, Object.freeze({ halfWidth, halfDepth, height, role, roof, floors, front: '+z' })]
)));
export const HOUSE_TYPES = Object.freeze(Object.keys(HOUSE_FOOTPRINTS));

// sy only changes height, just as drawHouses' instance transform does.
export function houseFootprint(type, scale = 1, sy = 1) {
  const spec = HOUSE_FOOTPRINTS[type];
  if (!spec) throw new RangeError('Unknown house type: ' + type);
  if (!(Number.isFinite(scale) && scale > 0 && Number.isFinite(sy) && sy > 0))
    throw new RangeError('House scale and height scale must be positive finite numbers');
  const halfWidth = spec.halfWidth * scale, halfDepth = spec.halfDepth * scale;
  return { halfWidth, halfDepth, height: spec.height * scale * sy,
    radius: Math.hypot(halfWidth, halfDepth), front: spec.front };
}
