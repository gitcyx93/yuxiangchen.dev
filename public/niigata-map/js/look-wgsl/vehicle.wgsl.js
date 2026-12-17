// Under both renderers the original road-body mask alone accepts a paint
// colour, and zero visibility never leaves a fragment on the road.
export const MAP_VEHICLE_PAINT_WGSL=`fn mapVehiclePaint(base:vec3f,paint:vec3f,body:f32)->vec3f {
  return base*mix(vec3f(1.),paint,body);
}`;
export const MAP_VEHICLE_VISIBILITY_WGSL=`fn mapVehicleVisible(pixel:vec2f,alpha:f32)->bool {
  let noise=fract(52.9829189*fract(dot(pixel,vec2f(.06711056,.00583715))));
  return noise<alpha;
}`;
