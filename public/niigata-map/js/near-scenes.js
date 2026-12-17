// Legacy in-place masks. The map has no registered places; the empty masks keep its normal drawing intact.
// Explicit shapes are still useful for testing and research. Future ArtLab registrations are separate and
// cannot feed these masks, replace map buildings, or change camera limits.
export const FEATHER = .8;
export const PLACE_SCENES = Object.freeze([]);

// ArtLab integration boundary: accept an explicit lazy loader, but don't invoke it or install a scene.
// The consumer that will load and own a scene does not exist in the map yet.
export function createArtLabSceneRegistry() {
  const loaders = new Map();
  return Object.freeze({
    register(id, load) {
      if (typeof id !== 'string' || !id.trim() || typeof load !== 'function') throw new TypeError('ArtLab scene: id and loader required');
      if (loaders.has(id)) throw new Error(`ArtLab scene already registered: ${id}`);
      loaders.set(id, load);
    },
    get: id => loaders.get(id),
    ids: () => [...loaders.keys()],
  });
}
export const artLabSceneRegistry = createArtLabSceneRegistry();

// Checks and freezes a scene; throws on a malformed one, so a mistake shows when the map loads.
export function defineNearScene(s) {
  const num = v => typeof v === 'number' && Number.isFinite(v), pair = p => Array.isArray(p) && p.length === 2 && p.every(num);
  if (!s || typeof s.id !== 'string' || !s.id) throw new TypeError('near scene: id');
  if (!pair(s.center)) throw new TypeError(`near scene ${s.id}: center [x, z]`);
  if (s.polygon != null) {
    if (!Array.isArray(s.polygon) || s.polygon.length < 3 || !s.polygon.every(pair)) throw new TypeError(`near scene ${s.id}: polygon of [x, z], at least 3`);
  } else if (!num(s.radius) || s.radius <= 0) throw new TypeError(`near scene ${s.id}: radius or polygon`);
  if (s.feather != null && !(num(s.feather) && s.feather > 0)) throw new TypeError(`near scene ${s.id}: feather`);
  return Object.freeze({ ...s, name: s.name ?? s.id, enabled: s.enabled !== false, feather: s.feather ?? FEATHER,
    center: Object.freeze([...s.center]), ...(s.polygon && { polygon: Object.freeze(s.polygon.map(p => Object.freeze([...p]))) }) });
}

const smooth = (x, a, b) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// how far (x, z) is outside the scene's edge (< 0 inside)
export function sceneDistance(s, x, z) {
  if (!s.polygon) return Math.hypot(x - s.center[0], z - s.center[1]) - s.radius;
  const v = s.polygon, n = v.length; let d = Infinity, sign = 1;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const ex = v[j][0] - v[i][0], ez = v[j][1] - v[i][1], wx = x - v[i][0], wz = z - v[i][1];
    const t = Math.max(0, Math.min(1, (wx * ex + wz * ez) / (ex * ex + ez * ez))), bx = wx - ex * t, bz = wz - ez * t;
    d = Math.min(d, bx * bx + bz * bz);
    const a = z >= v[i][1], b = z < v[j][1], c = ex * wz > ez * wx;
    if ((a && b && c) || (!a && !b && !c)) sign = -sign;
  }
  return sign * Math.sqrt(d);
}
// 1 inside a scene, 0 farther than its feather beyond the edge; pad: as if (x, z) were this much nearer the edge
// (a square of ground that reaches into a scene is laid: pad its half diagonal)
export function sceneWeight(x, z, pad = 0, scenes = PLACE_SCENES) {
  let w = 0;
  for (const s of scenes) if (s.enabled) w = Math.max(w, 1 - smooth(sceneDistance(s, x, z) - pad, 0, s.feather));
  return w;
}
// The village ground's weight: sceneWeight, but nothing in a town's middle (an urban scene) or its feather
export const URBAN_SCENES = Object.freeze(PLACE_SCENES.filter(s => s.enabled && s.urban));
export function ruralWeight(x, z, pad = 0, scenes = PLACE_SCENES) {
  for (const s of scenes) if (s.enabled && s.urban && sceneDistance(s, x, z) - pad < s.feather) return 0;
  return sceneWeight(x, z, pad, scenes);
}
// the scenes that lay their own roads (roads.js: the map's give way to them close up)
export const OWN_ROAD_SCENES = Object.freeze(PLACE_SCENES.filter(s => s.enabled && s.ownRoads && !s.polygon));
export const sceneAt = (x, z, scenes = PLACE_SCENES) => scenes.find(s => s.enabled && sceneDistance(s, x, z) <= 0) || null;

// The same in a shader: float nearScene( vec2 xz ), 0 … 1. Written from the list when the map loads.
export function sceneGLSL(scenes = PLACE_SCENES) {
  const f = n => (+n).toFixed(5), on = scenes.filter(s => s.enabled);
  const body = on.map(s => {
    const k = `w = max( w, 1. - smoothstep( 0., ${f(s.feather)}, d ) );`;
    if (!s.polygon) return `  d = length( p - vec2( ${f(s.center[0])}, ${f(s.center[1])} ) ) - ${f(s.radius)}; ${k}`;
    const n = s.polygon.length;
    return `  { const vec2 V[ ${n} ] = vec2[ ${n} ]( ${s.polygon.map(([x, z]) => `vec2( ${f(x)}, ${f(z)} )`).join(', ')} );
    float q = 1e9, sg = 1.;
    for ( int i = 0; i < ${n}; i++ ) { int j = i == 0 ? ${n - 1} : i - 1; vec2 e = V[ j ] - V[ i ], o = p - V[ i ];
      vec2 b = o - e * clamp( dot( o, e ) / dot( e, e ), 0., 1. ); q = min( q, dot( b, b ) );
      bvec3 c = bvec3( p.y >= V[ i ].y, p.y < V[ j ].y, e.x * o.y > e.y * o.x ); if ( all( c ) || all( not( c ) ) ) sg = -sg; }
    d = sg * sqrt( q ); ${k} }`;
  }).join('\n');
  const urban = on.filter(s => s.urban && !s.polygon).map(s => `  u *= smoothstep( ${f(s.radius + s.feather - .08)}, ${f(s.radius + s.feather)}, length( p - vec2( ${f(s.center[0])}, ${f(s.center[1])} ) ) );`).join('\n');
  return `
#ifndef NEAR_SCENE_FN
#define NEAR_SCENE_FN
float nearScene( vec2 p ) { float w = 0., d = 0.;
${body}
  return w; }
// nearScene where village ground may grow: nothing in an urban scene or its feather
float nearRural( vec2 p ) { float u = 1.;
${urban}
  return u * nearScene( p ); }
// each thing changes at its own point of the scene's feather, so the edge is ragged, not a half-drawn band
float nearSceneLot( vec2 p ) { return fract( sin( dot( floor( p * 997. ), vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ); }
float nearSceneKeep( vec2 p ) { float lot = nearSceneLot( p ) * .9 + .05; return smoothstep( lot - .05, lot + .05, nearScene( p ) ); }
// the same with the camera's distance: k (0 far … 1 near) is where a thing stands in its swap range; each thing changes
// over a short stretch of it at its own point, so the things of one view change one by one and none stays half-drawn
float nearStep( float k, vec2 p ) { float lot = .15 + .7 * fract( sin( dot( floor( p * 997. ) + vec2( 7., 3. ), vec2( 39.346, 11.135 ) ) ) * 43758.5453 );
  return smoothstep( lot - .08, lot + .08, k ); }
#endif
`;
}
export const NEAR_SCENE_GLSL = sceneGLSL();
