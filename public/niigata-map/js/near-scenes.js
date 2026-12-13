// The close-up scenes: the only places where the map changes to its close-up form (the piece-built houses, card trees,
// grass, paddies plant by plant, street furniture). Everywhere else coming close keeps the middle-distance drawing, and
// the camera stops where that still looks right (areas.js zoomFloor). docs/map-rules.md, section 3.
// No scene or DOM state: near-site.js, fade.js, the near-*.js files and the shaders read from here.
//
// A scene: { id, name, center: [x, z], radius } or { id, name, center, polygon: [[x, z], …] } in map units,
// enabled (false: registered but not shown), feather (how far beyond its edge the close-up form thins out; FEATHER),
// urban (a town's middle: no village ground grows in it or in its feather — the close-up grass, earth, gravel, pebbles
// and weeds, the lanes' kerbs and signs; ruralWeight, nearRural), ownRoads (it lays its own roads at its own scale:
// the map's roads give way to them close up, and keep a sharp corner inside it; roads.js, road-network.js).
// To add one: export it from its own file (e.g. FURUMACHI_SCENE) and put it in the list below.
//
// Two kinds (user 11-18). 'place' (the default): the map changes to its close-up form where it stands, as above.
// 'switch': the scene is a small world of its own, built in metres at its true proportions (the map draws a house some
// ten times too long, so a true street does not fit between the map's houses); coming close the picture changes over
// to it, going out it changes back (scene-switch.js, which also documents what a scene's content module exports).
// A switch scene adds: enter / exit (camera distance, map units: it takes over nearer than `enter`, gives way beyond
// `exit`), magnify (how many times larger than true it is shown, so that its houses are as large on screen as the
// map's at `enter`). Nothing of the map changes in place for it: the functions below leave it out, and what was built
// into the map for Furumachi and the Saito villa (city-block.js, saito-scene.js) is off. ?scenes=inplace: as before,
// every scene of kind 'switch' is a 'place' again.
export const FEATHER = .8;
export const SWITCH_ON = new URLSearchParams(globalThis.location?.search || '').get('scenes') !== 'inplace';
export const SWITCH_DEFAULTS = Object.freeze({ enter: 2.0, exit: 2.4, magnify: 10 });

// The Nagaoka pilot village (the near-house review's site, near-site.js NEAR_SITE: x 3.7, z 7.38, radius 1).
export const NAGAOKA_PILOT = defineNearScene({ id: 'nagaoka-pilot', name: '长冈试点村', center: [3.7, 7.38], radius: 1.0, enabled: true });

export const NEAR_SCENES = Object.freeze([
  NAGAOKA_PILOT,
  // Furumachi (furumachi.js FURUMACHI_SCENE) and the Saito villa with Nishi-Ohata (saito-villa.js SAITO_SCENE). Their numbers are
  // copied here, since this file imports nothing; tests/near-scenes.test.mjs checks that they still agree.
  defineNearScene({ id: 'furumachi', name: '古町', center: [9.3252, -12.0533], radius: .147, feather: .25, urban: true, ownRoads: true, kind: 'switch' }),
  defineNearScene({ id: 'saito', name: '旧齐藤家别邸・西大畑', center: [9.1438, -12.2665], radius: .2842, feather: .25, kind: 'switch' }),
  // The Hoshitoge rice terraces (scenes/hoshitoge.js HOSHITOGE_SCENE: 130 m round the sight's own position). A hillside,
  // not a town: it comes in nearer than the streets do, when the terraces fill the picture.
  defineNearScene({ id: 'hoshi', name: '星峠梯田', center: [-6.9874, 19.8304], radius: .0468, feather: .12, kind: 'switch', enter: 1.4, exit: 1.75 }),
  // Tsuruga Castle in Aizu (scenes/tsurugajo.js TSURUGAJO_SCENE: 170 m round the keep). The keep stands 37 m: it comes in a
  // little farther out than the terraces.
  defineNearScene({ id: 'tsuruga', name: '鹤之城', center: [37.3888, 5.2912], radius: 0.0613, feather: .12, kind: 'switch', enter: 1.8, exit: 2.2 }),
  // Ouchi-juku with Misawaya (scenes/ouchijuku.js OUCHI_SCENE: 250 m round the bend in the street).
  defineNearScene({ id: 'ouchi', name: '大内宿', center: [35.1935, 11.4960], radius: 0.0901, feather: .12, kind: 'switch', enter: 1.8, exit: 2.2 }),
]);

// the scenes that change the map where they stand, and the ones the picture changes over to
export const isSwitch = s => SWITCH_ON && s.kind === 'switch';
export const PLACE_SCENES = Object.freeze(NEAR_SCENES.filter(s => !isSwitch(s)));
export const SWITCH_SCENES = Object.freeze(NEAR_SCENES.filter(s => s.enabled && isSwitch(s)));
// what scene-switch.js asks of the camera each frame (near-site.js reads it; this file imports nothing):
// floor: the nearest the camera may come inside a switch scene, map units; inside: the picture is a scene's (scene.js
// fits the shadows to it)
export const SWITCH_STATE = { floor: SWITCH_DEFAULTS.enter, inside: false };

// Checks and freezes a scene; throws on a malformed one, so a mistake shows when the map loads.
export function defineNearScene(s) {
  const num = v => typeof v === 'number' && Number.isFinite(v), pair = p => Array.isArray(p) && p.length === 2 && p.every(num);
  if (!s || typeof s.id !== 'string' || !s.id) throw new TypeError('near scene: id');
  if (!pair(s.center)) throw new TypeError(`near scene ${s.id}: center [x, z]`);
  if (s.polygon != null) {
    if (!Array.isArray(s.polygon) || s.polygon.length < 3 || !s.polygon.every(pair)) throw new TypeError(`near scene ${s.id}: polygon of [x, z], at least 3`);
  } else if (!num(s.radius) || s.radius <= 0) throw new TypeError(`near scene ${s.id}: radius or polygon`);
  if (s.feather != null && !(num(s.feather) && s.feather > 0)) throw new TypeError(`near scene ${s.id}: feather`);
  if (s.kind != null && s.kind !== 'place' && s.kind !== 'switch') throw new TypeError(`near scene ${s.id}: kind`);
  const sw = s.kind === 'switch' ? { ...SWITCH_DEFAULTS, ...(s.enter && { enter: s.enter }), ...(s.exit && { exit: s.exit }), ...(s.magnify && { magnify: s.magnify }) } : null;
  if (sw && !(num(sw.enter) && num(sw.exit) && num(sw.magnify) && sw.enter > 0 && sw.exit > sw.enter && sw.magnify >= 1)) throw new TypeError(`near scene ${s.id}: enter < exit, magnify >= 1`);
  return Object.freeze({ ...s, ...sw, kind: s.kind ?? 'place', name: s.name ?? s.id, enabled: s.enabled !== false, feather: s.feather ?? FEATHER,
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
