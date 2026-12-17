// Dry relief colour, before cover textures, snow, shoreline and scene lighting.
export const MAP_TERRAIN_RELIEF_WGSL=/* wgsl */`
fn mapTerrainRelief(base:vec3f,forest:vec3f,slope:vec3f,ridge:f32,h:f32,rock:f32,
  dark:vec3f,light:vec3f,stone:vec3f,profile:vec4f,rise:f32)->vec3f {
  let mountain=mix(forest*dark,slope*light,smoothstep(profile.x,profile.y,ridge));
  let quiet=mix(vec3f(dot(mountain,vec3f(.299,.587,.114))),mountain,profile.z);
  return mix(mix(base,quiet,smoothstep(profile.w,rise,h)),stone,rock);
}
`;
export const MAP_TERRAIN_GREEN_WGSL=/* wgsl */`
fn mapTerrainGreen(relief:vec3f,green:f32,grass:vec3f)->vec3f {
  return relief*mix(vec3f(1.),grass,green);
}
`;
