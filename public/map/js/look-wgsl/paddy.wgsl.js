// r/g/b = transmitted bed, a = the mirror share; actual sky/history fields
// are renderer inputs, never looked up inside the shared material function.
export const MAP_PADDY_BED_WGSL=/* wgsl */`
fn mapPaddyBed(view:f32,mud:f32,inner:f32,bare:f32,sigma:vec3f,water:vec4f,lo:vec3f,hi:vec3f,rim:vec3f)->vec4f {
  let wet=mix(1.,water.z,smoothstep(0.,.4,bare)*(1.-.5*smoothstep(.7,1.,bare)));
  let bed=mix(mix(lo,hi,mud),rim*(mud*.47+.72),(1.-inner)*.57);
  let depth=inner*water.x;
  let attenuation=exp(-sigma*(depth+depth/max(view,.2)+.7));
  let glass=clamp(pow(1.-view,1.8)*.55+.26+inner*(.115+water.y)-(1.-inner)*.22,.15,.93)*(1.-bare);
  return vec4f(bed*mix(attenuation,vec3f(1.),bare)*wet,glass);
}
`;
export const MAP_PADDY_FAR_WGSL=/* wgsl */`
fn mapPaddyFar(view:f32,wet:f32,bed:vec3f,sigma:vec3f,water:vec4f)->vec4f {
  let depth=water.x;
  let attenuation=exp(-sigma*(depth+depth/max(view,.2)+.7));
  let glass=clamp(pow(1.-view,1.8)*.55+.375+water.y,.15,.93);
  return vec4f(bed*attenuation,glass*wet);
}
`;
