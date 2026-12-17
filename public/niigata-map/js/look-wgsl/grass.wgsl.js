export const MAP_GRASS_NOISE_WGSL=/* wgsl */`
fn mapGrassNoise(p:vec2f)->f32 {
  let i=floor(p);let f=fract(p);let u=f*f*(3.-2.*f);
  return mix(mix(mapGrassGrain(i),mapGrassGrain(i+vec2f(1.,0.)),u.x),
    mix(mapGrassGrain(i+vec2f(0.,1.)),mapGrassGrain(i+vec2f(1.)),u.x),u.y);
}
fn mapGrassGrain(p:vec2f)->f32 {
  let a=fract(vec3f(p.x,p.y,p.x)*.1031);let b=a+dot(a,a.yzx+33.33);
  return fract((b.x+b.y)*b.z);
}
`;
export const MAP_GRASS_TINT_WGSL=/* wgsl */`
fn mapGrassTint(season:vec4f,p:vec2f,spring:vec3f,summer:vec3f,fall:vec3f,deep:vec3f,dry:vec3f,shape:vec4f)->vec3f {
  let albedo=(spring*season.x+summer*season.y+fall*season.z)/max(.001,season.x+season.y+season.z);
  let q=p/shape.x;
  let drift=mapGrassNoise(q/shape.y+51.)*.62+mapGrassNoise(q/shape.z+7.)*.38;
  return albedo*mix(deep,dry,smoothstep(.22,.78,drift));
}
`;
