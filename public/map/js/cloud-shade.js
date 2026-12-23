// The clouds' shade on the land: one soft picture of cloud shadows, drifting with the map's wind (season-blend.js WIND).
// Until 12-16 the clouds were nine low-poly balls drawn into the sun's 4096² shadow map, which for that had to be saved
// and put back whole every frame (cloud-shadow-cache.js). Now nothing is drawn into the shadow map: every surface that
// takes the sun's shadow multiplies its sunlight by this, read once where it already reads the shadow:
//   · Three's materials through the sun's shadow node (map-sun-shadow.js MapSunShadow.setupShadow)
//   · the native houses and land through houseSun (native-map/shaders.js receiveSunWGSL)
// So a cloud's shade takes only the sun, never the sky light (the shade under a house stays as it was), as a real one.
// Both read the one WGSL function below (docs/art-baseline: one look, one function), and both move it by the same
// clock: the native frame's `weather.x` (fast-map-post.js: the frame's time in seconds), which CLOUD_SHADE.drift copies
// for Three.
// The picture is periodic noise (period: SHADE.period cells), so the drift can be wrapped without a seam.
import { Vector4 } from 'three';
import { WIND } from './season-blend.js';

// size: one patch of shade, map units across (1 unit = 2.78 km; a cumulus field's shadows are some kilometres each, and
// at the overview a patch has to be big enough to read as shade, not as noise); speed: map units a second, along the
// wind; amount: how much of the sun the thickest part takes (a summer cumulus takes about half; the shade must not read
// as night); cut: where in the noise the shade begins and where it is whole. (The two octaves sum to values bunched
// round .5, most of them .4 … .65. At .52 … .62 about three tenths of the land lies under whole shade and a tenth more
// under its soft edge: patches that read from the middle distance. 12-16 it was .54 … .74, so high that only a tenth
// was under whole shade and the rest a faint smudge: the shade did not show, 12-17.)
export const SHADE = Object.freeze({ size: 7, speed: .16, amount: .5, cut: Object.freeze([.52, .62]), period: 64 });
const params = new URLSearchParams(globalThis.location?.search || '');
// On by default. ?clouds=0 (or off): no clouds and no shade (the cards too: cloud-cards.js). (?clouds=1 was the
// switch that brought the old balls back while they were off by default; it now just means on.)
export const CLOUDS_ON = !['0', 'off'].includes(params.get('clouds'));
// ?cloudshade=0…1: how much of the sun the thickest shade takes, for checking (SHADE.amount otherwise)
const shadeAmount = (() => { const v = parseFloat(params.get('cloudshade')); return Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : SHADE.amount; })();

const f = v => Number(v).toFixed(5);
// shade: 0 open sky … 1 under the thickest cloud. p: place on the map (x, z); drift: (offset x, offset z, 1 / size,
// amount). Two octaves of value noise, wrapped every `period` cells, cut at SHADE.cut.
export const CLOUD_SHADE_PARTS = Object.freeze({ hash: /* wgsl */`
fn cloudShadeHash(c:vec2f)->f32 {
  let i=c-floor(c/${f(SHADE.period)})*${f(SHADE.period)};
  var q=fract(vec3f(i.x,i.y,i.x)*vec3f(.1031,.1030,.0973));
  q+=dot(q,q.yzx+33.33);
  return fract((q.x+q.y)*q.z);
}`, noise: /* wgsl */`
fn cloudShadeNoise(p:vec2f)->f32 {
  let i=floor(p); let u=fract(p); let w=u*u*(3.0-2.0*u);
  return mix(mix(cloudShadeHash(i),cloudShadeHash(i+vec2f(1.0,0.0)),w.x),
             mix(cloudShadeHash(i+vec2f(0.0,1.0)),cloudShadeHash(i+vec2f(1.0,1.0)),w.x),w.y);
}`, sunlight: /* wgsl */`
fn cloudSunlight(p:vec2f,drift:vec4f)->f32 {
  let q=(p-drift.xy)*drift.z;
  let n=cloudShadeNoise(q)*0.68+cloudShadeNoise(q*2.0+vec2f(17.0,9.0))*0.32;
  return 1.0-smoothstep(${f(SHADE.cut[0])},${f(SHADE.cut[1])},n)*drift.w;
}` });
export const CLOUD_SHADE_WGSL = CLOUD_SHADE_PARTS.hash + CLOUD_SHADE_PARTS.noise + CLOUD_SHADE_PARTS.sunlight;

// what the shaders read: (offset x, offset z, 1 / size, amount); the offset is wrapped to the noise's period
export const CLOUD_SHADE = { drift: new Vector4(0, 0, 1 / SHADE.size, CLOUDS_ON ? shadeAmount : 0) };
const wrapSpan = SHADE.period * SHADE.size;
// the drift at a time (seconds), as the native shader works it out from its own frame time (shaders.js)
export function shadeOffset(seconds, out = [0, 0]) {
  const d = WIND.direction.value, s = seconds * SHADE.speed;
  out[0] = (d.x * s) % wrapSpan; out[1] = (d.y * s) % wrapSpan; return out;
}
const at = [0, 0];
// every frame: seconds, the native frame's clock (performance.now() / 1000); day: 0 … 1, how much of the light is the
// sun's (the moon's clouds are not drawn: at night the shade goes)
export function updateCloudShade(seconds, day = 1) {
  shadeOffset(seconds, at);
  CLOUD_SHADE.drift.set(at[0], at[1], 1 / SHADE.size, CLOUDS_ON ? shadeAmount * day : 0);
}
// The same as WGSL for the native layers: the drift from the frame's own time, the day from its night (frame.weather:
// x seconds, y night). The wind's direction is fixed for the map (season-blend.js), so it is written in.
export function nativeCloudSunlightWGSL() {
  const d = WIND.direction.value;
  return CLOUD_SHADE_WGSL + /* wgsl */`
fn nativeCloudSunlight(world:vec3f)->f32 {
  let s=frame.weather.x*${f(SHADE.speed)};
  let span=${f(wrapSpan)};
  let o=vec2f(${f(d.x)},${f(d.y)})*s;
  let drift=vec4f(o-floor(o/span)*span,${f(1 / SHADE.size)},${f(CLOUDS_ON ? shadeAmount : 0)}*(1.0-clamp(frame.weather.y,0.0,1.0)));
  return cloudSunlight(world.xz,drift);
}
`;
}
