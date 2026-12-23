// (地面线 12-10) Where the winter's snow lies, for the native map's layers (fields, terrain, houses): the same rule as
// snow-cover.js snowCover / snowDepth, line for line, so the native picture and the Three one put the snow in the same
// places. Its numbers come in two rows the layer uploads (snow-cover.js snowCoverRows):
//   space = (inland x, inland z, inland offset, the land's top), rule = (the snow line for the amount, partial 0/1, 0, 0).
// With the amount at 1 (partial 0) both return 1: the picture is the one before this file.
import { SNOW_RULE } from '../snow-cover.js';

const f = v => Number(v).toFixed(6);
const R = SNOW_RULE;
export const MAP_SNOW_COVER_WGSL = /* wgsl */`
fn mapSnowHash(p:vec2f)->f32 {
  let a=fract(vec3f(p.x,p.y,p.x)*.1031);
  let b=a+dot(a,a.yzx+33.33);
  return fract((b.x+b.y)*b.z);
}
fn mapSnowNoise(p:vec2f)->f32 {
  let i=floor(p);let f=fract(p);let u=f*f*(vec2f(3.)-2.*f);
  return mix(mix(mapSnowHash(i),mapSnowHash(i+vec2f(1.,0.)),u.x),mix(mapSnowHash(i+vec2f(0.,1.)),mapSnowHash(i+vec2f(1.)),u.x),u.y);
}
fn mapSnowIndex(p:vec3f,space:vec4f)->f32 {
  let q=p.xz;
  let inland=clamp(dot(q,space.xy)+space.z,0.,1.);
  let up=max(p.y-space.w,0.);
  let drift=(mapSnowNoise(q*.45)*.6+mapSnowNoise(q*1.6+vec2f(7.))*.4-.5)*2.;
  let grain=(mapSnowNoise(q*8.+vec2f(3.))-.5)*2.;
  let ragged=(mapSnowNoise(q*3.5+vec2f(19.))-.5)*${f(2 * R.patch[0])}+(mapSnowNoise(q*22.+vec2f(11.))-.5)*${f(2 * R.patch[1])}; // (winter line 12-11: SNOW_RULE.patch)
  return inland*${f(R.inland)}+up*${f(R.height)}+drift*${f(R.drift)}+grain*${f(R.grain)}+ragged;
}
fn mapSnowCover(p:vec3f,space:vec4f,rule:vec4f)->f32 {
  if(rule.y<.5){return 1.;}
  return smoothstep(rule.x-${f(R.edge)},rule.x+${f(R.band)},mapSnowIndex(p,space));
}
fn mapSnowDepth(p:vec3f,space:vec4f,rule:vec4f)->f32 {
  if(rule.y<.5){return 1.;}
  let index=mapSnowIndex(p,space);
  return smoothstep(rule.x-${f(R.edge)},rule.x+${f(R.band)},index)*(smoothstep(rule.x,rule.x+${f(R.deep)},index)*${f(1 - R.thin)}+${f(R.thin)});
}
// a season palette's colour with its winter share turned to bare where no snow lies (snow-cover.js bare())
fn mapSnowBare(c:vec3f,w:vec4f,winter:vec3f,bare:vec3f,cover:f32)->vec3f { return c+w.w*(1.-cover)*(bare-winter); }
`;
