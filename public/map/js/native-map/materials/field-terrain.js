// Native field / terrain materials. The caller owns geometry, buffers, sampling
// of map rasters, sun shadow visibility and post. Colours are linear HDR.
export const NATIVE_FIELD_KIND = Object.freeze({ paddy: 0, dry: 1, bank: 2, track: 3, crop: 4 });
export const FIELD_TERRAIN_WGSL = /* wgsl */ String.raw`
const MAP_FIELD_PADDY: u32 = 0u;
const MAP_FIELD_DRY: u32 = 1u;
const MAP_FIELD_BANK: u32 = 2u;
const MAP_FIELD_TRACK: u32 = 3u;
const MAP_FIELD_CROP: u32 = 4u;

struct MapLandLight {
  sunDirection: vec3f,
  sunRadiance: vec3f,
  skyAmbient: vec3f,
  groundAmbient: vec3f,
  fogColor: vec3f,
};
struct MapLandGround {
  position: vec3f,
  normal: vec3f,
  baseColor: vec3f,
  masks: vec4f, // forest, settlement, sand/shore, moisture (optional zeros)
  snowLine: f32, // world-space y
  snowStrength: f32,
  fog: f32,
};
struct MapLandField {
  position: vec3f,
  normal: vec3f,
  baseColor: vec3f, // linear style colour; white uses the default palette
  parcel: vec4f, // aPaddy: local uv, width, length (+.5 marks dry fields)
  season: vec4f, // spring, summer, autumn, winter weights
  eyeY: f32, // absolute cosine of view direction to vertical
  time: f32, // seconds; used only for shallow water
  fog: f32,
  kind: u32,
};

fn mapLandNormal(v: vec3f) -> vec3f {
  let k = dot(v, v);
  return select(vec3f(0.0, 1.0, 0.0), v * inverseSqrt(max(k, 1e-8)), k > 1e-8);
}
fn mapLandLighting(n: vec3f, env: MapLandLight, shadowVisibility: f32) -> vec3f {
  let up = clamp(n.y * 0.5 + 0.5, 0.0, 1.0);
  let sun = max(dot(n, mapLandNormal(env.sunDirection)), 0.0) * clamp(shadowVisibility, 0.0, 1.0);
  return max(mix(env.groundAmbient, env.skyAmbient, up) + env.sunRadiance * sun, vec3f(0.0));
}
fn mapLandHash(p: vec2f) -> f32 {
  let i = vec2u(vec2i(floor(p)));
  var h = (i.x * 0x1f123bb5u) ^ (i.y * 0x5f356495u);
  h = (h ^ (h >> 16u)) * 0x7feb352du;
  h = (h ^ (h >> 15u)) * 0x846ca68bu;
  return f32((h ^ (h >> 16u)) & 0x00ffffffu) * (1.0 / 16777216.0);
}
fn mapLandNoise(p: vec2f) -> f32 {
  let i = floor(p);
  let f = fract(p);
  let t = f * f * (3.0 - 2.0 * f);
  return mix(mix(mapLandHash(i), mapLandHash(i + vec2f(1.0, 0.0)), t.x),
    mix(mapLandHash(i + vec2f(0.0, 1.0)), mapLandHash(i + vec2f(1.0)), t.x), t.y);
}

fn mapTerrainShade(ground: MapLandGround, env: MapLandLight, shadowVisibility: f32) -> vec4f {
  let n = mapLandNormal(ground.normal);
  let p = ground.position;
  let land = clamp(ground.masks, vec4f(0.0), vec4f(1.0));
  let broad = mapLandNoise(p.xz * 2.5);
  let detail = mapLandNoise(p.xz * 38.0);
  let rock = smoothstep(0.18, 0.72, 1.0 - n.y);
  var c = max(ground.baseColor, vec3f(0.0));
  c = mix(c, c * vec3f(0.69, 0.83, 0.53), land.x);
  c = mix(c, vec3f(0.58, 0.47, 0.35), land.y * 0.68);
  c = mix(c, vec3f(0.59, 0.50, 0.34), land.z);
  c = mix(c, vec3f(0.37, 0.32, 0.28), rock * (0.45 + .32 * broad));
  c *= (0.91 + 0.14 * broad + 0.07 * detail) * (1.0 - 0.16 * land.w);
  let altitude = smoothstep(ground.snowLine - 0.13, ground.snowLine + 0.11, p.y + (broad - 0.5) * 0.13);
  let cover = clamp(ground.snowStrength, 0.0, 1.0) * altitude * smoothstep(0.24, 0.80, n.y);
  c = mix(c, vec3f(0.86, 0.88, 0.85), cover);
  let lit = c * mapLandLighting(n, env, shadowVisibility);
  return vec4f(mix(lit, env.fogColor, clamp(ground.fog, 0.0, 1.0)), 1.0);
}

fn mapFieldSnowPosition(p: vec3f, lift: f32, winter: f32, snowLies: f32) -> vec3f {
  return p + vec3f(0.0, lift * clamp(winter, 0.0, 1.0) * clamp(snowLies, 0.0, 1.0), 0.0);
}

fn mapFieldSeason(inputWeights: vec4f) -> vec4f {
  let weights = max(inputWeights, vec4f(0.0));
  let sum = dot(weights, vec4f(1.0));
  return select(vec4f(0.0, 1.0, 0.0, 0.0), weights / max(1e-5, sum), sum > 1e-5);
}

// Worker FIELD_VERTEX_FLOATS=12 has uv and dry but no parcel dimensions.
// Recover world lengths from the screen derivatives (the inverse UV
// Jacobian); no additional vertex stream. Call before divergent fragments.
fn mapFieldParcelFromStream(uv: vec2f, dry: f32, worldXZ: vec2f) -> vec4f {
  let dx = dpdx(uv);
  let dy = dpdy(uv);
  let wx = dpdx(worldXZ);
  let wy = dpdy(worldXZ);
  let det = abs(dx.x * dy.y - dx.y * dy.x);
  if (det < 1e-8) { return vec4f(uv, 0.0, select(0.0, 0.5, dry >= 0.5)); }
  let du = length(wx * dy.y - wy * dx.y) / det;
  let dv = length(wy * dx.x - wx * dy.x) / det;
  // Keep the legacy +.5 dry bit unambiguous for the shared material.
  return vec4f(uv, min(du, 0.499), min(dv, 0.499) + select(0.0, 0.5, dry >= 0.5));
}

// Fragment-only: suppress fine rows when their footprint becomes subpixel.
// Sample the original field mesh (or the v0 bare position/normal layout).
fn mapFieldShade(field: MapLandField, env: MapLandLight, shadowVisibility: f32) -> vec4f {
  let p = field.position.xz;
  let n = mapLandNormal(field.normal);
  let s = mapFieldSeason(field.season);
  let dryParcel = field.parcel.w >= 0.5;
  let size = vec2f(field.parcel.z, field.parcel.w - select(0.0, 0.5, dryParcel));
  let validParcel = min(size.x, size.y) > 1e-5;
  let uv = clamp(field.parcel.xy, vec2f(0.0), vec2f(1.0));
  let local = uv * size;
  let across = select(local.x, local.y, size.x >= size.y);
  let rows = select(p.y, across, validParcel) * 83.3333; // .012 map units
  let detail = 1.0 - smoothstep(0.16, 0.52, fwidth(rows));
  let grain = mapLandNoise(p * 86.0);
  let fine = mapLandNoise(p * 360.0);
  let furrow = 0.5 + 0.5 * cos(6.2831853 * rows);
  let paddyPalette = s.x * vec3f(0.28, 0.36, 0.27) + s.y * vec3f(0.16, 0.31, 0.082) +
    s.z * vec3f(0.53, 0.41, 0.19) + s.w * vec3f(0.70, 0.74, 0.68);
  let grass = mix(vec3f(0.25, 0.32, 0.12), vec3f(0.40, 0.35, 0.19), s.z);
  let dirt = mix(vec3f(0.32, 0.24, 0.14), vec3f(0.42, 0.31, 0.20), grain);
  var c = paddyPalette;
  switch field.kind {
    case MAP_FIELD_PADDY: {
      if (dryParcel) { c = dirt * (1.0 + 0.25 * detail * (furrow - 0.5)); }
      else {
        let crop = s.y + 0.72 * s.z;
        c *= 1.0 + 0.20 * crop * detail * (furrow - 0.5);
        let edge = min(min(local.x, local.y), min(size.x - local.x, size.y - local.y));
        let rim = select(0.0, 1.0 - smoothstep(0.0007, 0.004, edge), validParcel);
        c = mix(c, dirt, 0.68 * rim * (1.0 - s.w));
        let glance = 1.0 - clamp(abs(field.eyeY), 0.0, 1.0);
        let ripple = 0.88 + 0.12 * sin(dot(p, vec2f(41.0, 71.0)) - field.time * 1.6);
        c = mix(c, vec3f(0.67, 0.79, 0.86), s.x * glance * glance * ripple * (0.39 - rim * 0.22));
      }
    }
    case MAP_FIELD_DRY: { c = dirt * (1.0 + 0.36 * detail * (furrow - 0.5)); }
    case MAP_FIELD_BANK: { c = mix(dirt, grass, smoothstep(0.38, 0.84, n.y) * (0.42 + grain * 0.5)); }
    case MAP_FIELD_TRACK: { c = mix(vec3f(0.53, 0.43, 0.28), grass, 0.12 + grain * 0.27); }
    case MAP_FIELD_CROP: { c = mix(vec3f(0.14, 0.31, 0.07), vec3f(0.58, 0.45, 0.17), s.z); }
    default: {}
  }
  c *= max(field.baseColor, vec3f(0.0)) * (0.91 + grain * 0.13 + fine * 0.05);
  let snow = s.w * smoothstep(0.27, 0.92, n.y) * (0.78 + grain * 0.22);
  c = mix(c, vec3f(0.86, 0.88, 0.84), snow);
  return vec4f(mix(c * mapLandLighting(n, env, shadowVisibility), env.fogColor, clamp(field.fog, 0.0, 1.0)), 1.0);
}
`;
