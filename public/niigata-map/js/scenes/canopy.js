// A wooded hillside painted on the ground: crowns as cells, each lit as a dome by the scene's own sun (the normal is
// bent per pixel, three's lights and shadows do the rest), sugi in dark stands among broadleaves that turn by
// season. No triangles beyond the ground's own: for slopes from a hundred metres out to the horizon, where a tree is
// a few pixels and the leaf-by-leaf trees (app/pilots/piecewise/trees.js) would cost a hundred thousand triangles
// a hillside. Near trees stand on top of it where the scene places them.
// The ground's geometry needs an attribute aForest (0 open ground … 1 closed wood); its vertex colour stays the
// ground under the trees. Colours: what the photos of Ouchi-juku in late October show (Commons: 秋の大内宿20201031-
// IMG 0428, Ouchijuku 2006-11-12): stands of near-black sugi among orange, red and yellow, the crowns' sunlit sides
// bright. Values are linear (three's vertex-colour space).
import * as THREE from 'three';

// per season: sugi; broadleaves (four tones picked per crown); the gaps between crowns
export const CANOPY = { // (user 11-26: the far wood was a motley of greens, oranges and reds — "too strange". Now one quiet
  // tone a season with small, slow drifts round it, as the map's own model woods read from afar (autumn about 131/110/33
  // there: ochre and olive), the sugi only a step darker and greener, not near-black)
  spring: { sugi: [.12, .2, .08], leaf: [[.3, .44, .13], [.34, .47, .15], [.27, .41, .12], [.36, .45, .2]], gap: [.1, .14, .06] },
  summer: { sugi: [.08, .15, .06], leaf: [[.15, .29, .07], [.18, .32, .08], [.14, .27, .07], [.17, .3, .08]], gap: [.07, .11, .05] },
  autumn: { sugi: [.18, .22, .08], leaf: [[.46, .34, .09], [.5, .3, .08], [.38, .34, .1], [.48, .37, .1]], gap: [.2, .16, .06] },
  winter: { sugi: [.12, .17, .1], leaf: [[.36, .32, .27], [.38, .34, .28], [.34, .3, .25], [.37, .33, .27]], gap: [.25, .23, .2] },
};
const SEASONS = ['spring', 'summer', 'autumn', 'winter'];

// Rice fields painted the same way, plot by plot between grass banks (user 11-26: the fields were one flat yellow, dull).
// Photos of Ouchi-juku and the Aizu valley by season: May the paddies flooded, the sky in them, the banks green; summer
// the rice green in rows, a plot or two of soba in white flower (Ouchi's soba); late October most plots cut to straw
// stubble, some still standing gold, a few already turned to earth; winter under snow. Three tones a season (picked per
// plot, the first most often) and the bank's; a plot's rows run one way or the other. Linear, as CANOPY.
export const FIELDS = {
  spring: { plot: [[.46, .56, .6], [.36, .48, .5], [.34, .26, .15]], bank: [.3, .44, .13], wet: [1, 1, 0] },
  summer: { plot: [[.2, .38, .08], [.25, .43, .1], [.5, .56, .4]], bank: [.3, .44, .14], wet: [0, 0, 0] },
  autumn: { plot: [[.58, .43, .17], [.6, .42, .11], [.47, .36, .17]], bank: [.34, .38, .13], wet: [0, 0, 0] },
  winter: { plot: [[.86, .88, .9], [.84, .86, .89], [.82, .84, .87]], bank: [.76, .78, .8], wet: [0, 0, 0] },
};

// opts: cell (m, a crown's spacing), sugi (share of the wood in sugi stands), haze (0 the scene's fog as it is … 1 none:
// for a backdrop that should keep its colour further out than the fog allows, as the photos' hills do at 1–2 km);
// fields: { south, bend (rad), front, plot: [along, across] } to paint plots where the attribute aField is 1, laid out
// along a street of two legs (ouchijuku.js streetCoords: the south leg along −z, then turned by the bend)
export function canopyMaterial({ cell = 7, sugi = .45, haze = 0, season = 'autumn', fields = null } = {}) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 });
  const u = { uCell: { value: cell }, uSugi: { value: sugi }, uHaze: { value: haze },
    uSugiC: { value: new THREE.Vector3() }, uGap: { value: new THREE.Vector3() }, uLeaf: { value: [0, 1, 2, 3].map(() => new THREE.Vector3()) },
    uPlotC: { value: [0, 1, 2].map(() => new THREE.Vector3()) }, uBank: { value: new THREE.Vector3() }, uWet: { value: new THREE.Vector3() },
    uStreet: { value: new THREE.Vector4(fields?.south ?? 0, fields?.bend ?? 0, fields?.front ?? 0, 0) }, uPlot: { value: new THREE.Vector2(...(fields?.plot ?? [20, 30])) } };
  const set = s => { const p = CANOPY[s] || CANOPY.autumn; u.uSugiC.value.set(...p.sugi); u.uGap.value.set(...p.gap); p.leaf.forEach((c, i) => u.uLeaf.value[i].set(...c));
    const f = FIELDS[s] || FIELDS.autumn; f.plot.forEach((c, i) => u.uPlotC.value[i].set(...c)); u.uBank.value.set(...f.bank); u.uWet.value.set(...f.wet); };
  if (fields) m.defines = { CAN_FIELDS: '' };
  set(season);
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aForest; varying float vForest; varying vec3 vCanW;\n#ifdef CAN_FIELDS\nattribute float aField; varying float vField;\n#endif')
      .replace('#include <project_vertex>', '#include <project_vertex>\n#ifdef CAN_FIELDS\nvField = aField;\n#endif\nvForest = aForest; vCanW = (modelMatrix * vec4(transformed, 1.)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
varying float vForest; varying vec3 vCanW; uniform float uCell, uSugi, uHaze; uniform vec3 uSugiC, uGap, uLeaf[4];
vec2 canH2(vec2 p) { p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3))); return fract(sin(p) * 43758.5453); }
float canN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(canH2(i).x, canH2(i + vec2(1, 0)).x, f.x), mix(canH2(i + vec2(0, 1)).x, canH2(i + vec2(1)).x, f.x), f.y); }
// the nearest crown: its centre offset, its id, and how far the next one is (for the dark seams between crowns)
vec4 canCell(vec2 p, out vec2 id) { vec2 i = floor(p), f = fract(p); float d1 = 9., d2 = 9.; vec2 o1 = vec2(0);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 g = vec2(x, y), c = g + .15 + .7 * canH2(i + g) - f; float d = dot(c, c);
    if (d < d1) { d2 = d1; d1 = d; o1 = c; id = i + g; } else if (d < d2) d2 = d; }
  return vec4(o1, sqrt(d1), sqrt(d2)); }
#ifdef CAN_FIELDS
varying float vField; uniform vec3 uPlotC[3], uBank, uWet; uniform vec4 uStreet; uniform vec2 uPlot;
#endif`)
      .replace('#include <color_fragment>', `#include <color_fragment>
float canF = vForest; vec3 canBend = vec3(0.); float canWet = 0.;
#ifdef CAN_FIELDS
if (vField > .01) {
  // the street's own frame, as ouchijuku.js streetCoords: s along it from the south end, u across (east +)
  float cs = cos(uStreet.y), sn = sin(uStreet.y), t = vCanW.x * sn - vCanW.z * cs;
  vec2 su = t <= 0. ? vec2(uStreet.x - vCanW.z, vCanW.x) : vec2(uStreet.x + t, vCanW.x * cs + vCanW.z * sn);
  vec2 q = vec2(su.x, abs(su.y) - uStreet.z), pc = q / uPlot, pid = floor(pc) + vec2(0., su.y < 0. ? 50. : 0.), pf = fract(pc);
  vec2 h = canH2(pid + 17.3);
  int k = h.x < .6 ? 0 : h.x < .88 ? 1 : 2;
  vec3 fc = k == 0 ? uPlotC[0] : k == 1 ? uPlotC[1] : uPlotC[2];
  float wet = k == 0 ? uWet.x : k == 1 ? uWet.y : uWet.z;
  fc *= .94 + .12 * h.y;
  // rows: about 30 cm apart, one way or the other by plot, gone where they would be under a pixel
  float along = h.y < .6 ? q.x : q.y, rowW = fwidth(along) / .3, rows = .5 + .5 * sin(along * 20.94);
  fc *= mix(1., .9 + .16 * rows, (1. - wet) * smoothstep(.6, .25, rowW));
  // the banks: about a metre of grass round each plot, the plot darkening a little at its foot (the bank's lip)
  vec2 em = min(pf, 1. - pf) * uPlot; float edge = min(em.x, em.y), aa = fwidth(edge) + .05;
  float bank = 1. - smoothstep(.45 - aa, .45 + aa, edge);
  fc *= mix(.9, 1., smoothstep(.45, 1.6, edge));
  vec3 col = mix(fc, uBank * (.95 + .1 * canN(vCanW.xz * .4)), bank);
  diffuseColor.rgb = mix(diffuseColor.rgb, col, vField);
  canWet = wet * (1. - bank) * vField;
}
#endif
if (canF > .01) {
  canWet *= 1. - canF;
  vec2 cid, p = vCanW.xz / uCell; vec4 c = canCell(p, cid); float rnd = canH2(cid * 1.7 + 3.1).x;
  // colour by patch, not by crown (photos: runs of orange, red, yellow and stands of sugi, each many crowns wide);
  // the crowns only light and shade, so the wood reads lumpy rather than tiled
  float stand = canN(vCanW.xz / 60.) * .7 + canN(vCanW.xz / 17.) * .3, isSugi = smoothstep(.12, -.12, 1. - uSugi - stand) * .85; // (soft edges to a stand, and even inside one a little of the broadleaves' tone)
  float w1 = canN(vCanW.xz / 90. + 7.), w2 = canN(vCanW.xz / 35. + 3.); // (slow, soft drifts between four close tones: no patches with edges)
  vec3 leaf = mix(mix(uLeaf[0], uLeaf[2], w1), mix(uLeaf[1], uLeaf[3], w1), w2);
  float r = .78, d = c.z / r;
  vec3 crown = mix(leaf, uSugiC, isSugi) * (.95 + .1 * rnd);
  float seam = smoothstep(.0, .35, c.w - c.z);
  vec3 col = crown * mix(.93, 1., seam) * (.93 + .07 * canN(vCanW.xz * 1.3)); // (soft: a simple, light wood, not a mosaic)
  float fine = smoothstep(.5, .2, length(fwidth(p))); // (a crown under about 3 pixels: no cells, no bent light, so a grazing slope does not shimmer in stripes)
  col = mix(crown * .86, col, fine);
  canF *= smoothstep(.0, .35, vForest + (canN(vCanW.xz / 9.) - .5) * .6); // a ragged edge to the wood
  diffuseColor.rgb = mix(diffuseColor.rgb, col, canF);
  canBend = vec3(-c.x, 0., -c.y) / r * (.5 + .2 * isSugi) * smoothstep(.75, .15, d) * fine * canF; // (the bend falls to nothing before a crown's edge: soft bumps, no polygon seams) // (the offset points to the centre: the normal leans away from it)
}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
roughnessFactor = mix(roughnessFactor, .18, canWet); // (a flooded plot: the sun's glint on it)`)
      .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
if (canF > .01) normal = normalize(normal + (viewMatrix * vec4(canBend, 0.)).xyz);`)
      .replace('#include <fog_fragment>', `#ifdef USE_FOG
  float canFog = smoothstep(fogNear, fogFar, vFogDepth) * (1. - uHaze);
  gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, canFog);
#endif`);
  };
  m.customProgramCacheKey = () => fields ? 'scene-canopy-fields' : 'scene-canopy';
  m.userData.setSeason = s => set(typeof s === 'number' ? SEASONS[s] : s);
  return m;
}
