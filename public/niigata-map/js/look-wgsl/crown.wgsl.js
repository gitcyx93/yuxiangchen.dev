// Crown shade and translucency, after per-instance palette and light wrapping.
// Masks (opening/growth/local leaf cover) come from the geometry's render path.
export const MAP_FOREST_CROWN_WGSL=/* wgsl */`
fn mapForestCrown(litColour:vec3f,base:vec3f,sun:vec3f,n:vec3f,view:vec3f,season:vec4f,
  lit:f32,direct:f32,open:f32,merged:f32,shade:f32,tip:f32,inside:vec4f,optics:vec2f,
  growth:vec3f,growthLift:vec3f,transmit:vec3f,rimTint:vec3f)->vec3f {
  let crown=litColour*mix(mix(inside.x,inside.y,open),mix(inside.z,inside.w,open),merged)*shade;
  let leaf=mix(crown,crown*growth+growthLift,tip*.4*(1.-season.w)*(1.-season.z*.5));
  let back=pow(clamp(dot(-view,sun),0.,1.),3.)*open*direct;
  let rim=pow(1.-clamp(abs(dot(n,view)),0.,1.),3.)*clamp(dot(n,sun)+.35,0.,1.)*open*direct;
  let lum=dot(base,vec3f(.3,.59,.11));
  return leaf+base*transmit*back*optics.x+mix(base,rimTint*lum*2.2,.45)*rim*lit*optics.y;
}
`;
