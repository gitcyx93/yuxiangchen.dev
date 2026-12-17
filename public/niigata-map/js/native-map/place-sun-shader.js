// Uses the same pose/atlas as place colour, writing only the stock PCF depth.
export const PLACE_SUN_WGSL=`
struct Frame { vp:mat4x4f }
struct Place { world:mat4x4f,bounds:vec4f,state:vec4f }
@group(0) @binding(0) var<uniform> frame:Frame;
@group(0) @binding(1) var<storage,read> places:array<Place>;
@vertex fn vs(@location(0) p:vec3f,@location(3) id:u32)->@builtin(position) vec4f {
  return frame.vp*places[id].world*vec4f(p,1.);
}
@fragment fn fs()->@location(0) vec4f {return vec4f(0.);}
`;
