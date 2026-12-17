// Ordinary road coverage is the same in Three and in the native colour pass.
// Special-scene ownership is handled by Three and is a native fallback seam.
export const ROUTE_COVERAGE_WGSL=/* wgsl */`fn mapRoadCoverage(distance:f32,range:vec2f,boost:f32,glow:f32,keep:f32)->f32 {
  return max(1.0-smoothstep(range.x,range.y,distance),boost*glow)*keep;
}`;
export const ROUTE_DETAIL_WGSL=/* wgsl */`fn mapRoadDetail(distance:f32,range:vec2f)->f32 {
  return 1.0-smoothstep(range.x,range.y,distance);
}`;
export const ROUTE_NOISE_WGSL=/* wgsl */`fn mapRouteNoise(pixel:vec2f)->f32 {
  return fract(fract(dot(pixel,vec2f(0.06711056,0.00583715)))*52.9829189);
}`;
export const ROUTE_MATTE_WGSL=/* wgsl */`fn mapRouteMatte(paint:vec3f,normal:vec3f,sun:vec3f,sunColour:vec3f,sky:vec3f,ground:vec3f)->vec3f {
  return paint*(mix(ground,sky,clamp(0.5+0.5*normal.y,0.0,1.0))+sunColour*max(0.0,dot(normal,sun)));
}`;
