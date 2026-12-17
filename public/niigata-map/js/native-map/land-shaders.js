import { FIELD_TERRAIN_WGSL } from './materials/field-terrain.js';
import { MAP_FIELD_NOISE_WGSL, MAP_FIELD_BANK_WGSL, MAP_FIELD_DRY_WGSL } from '../look-wgsl/field-bank.wgsl.js';
import { BANK_LOOK,LAND_LOOK,TERRAIN_LOOK } from '../look-wgsl/tables.js';
import { MAP_PADDY_BED_WGSL,MAP_PADDY_FAR_WGSL } from '../look-wgsl/paddy.wgsl.js';
import { MAP_GRASS_NOISE_WGSL,MAP_GRASS_TINT_WGSL } from '../look-wgsl/grass.wgsl.js';
import { MAP_TERRAIN_RELIEF_WGSL,MAP_TERRAIN_GREEN_WGSL } from '../look-wgsl/terrain.wgsl.js';
import { receiveSunWGSL } from './shaders.js';
import { MAP_SNOW_COVER_WGSL } from '../look-wgsl/snow-cover.wgsl.js'; // (地面线 12-10)
import { GROUND_BLEND } from '../ground-blend.js';
import { grassMean } from '../grass-carpet-mean.js';

// (ground-blend round 2, ?blend=1) a field's own floor, seen from where its crop is not drawn yet: it was a pale lime
// plate on whatever lay round it. With the land's colours drawn toward grey (ground-blend.js), the plate is drawn
// toward grey by the same share, darkened to sit with the land (`plate`), and mirrors less of the sky (`mirror`), so a
// far field is a patch of the same land, a little greener, not a tile of another paint. Off, nothing is added.
const BLEND_PLATE = GROUND_BLEND.on ? (() => { const B = GROUND_BLEND, F = B.field, n = v => (+v).toFixed(5); return /* wgsl */`
  if(v.surface<1.){
    soil=mix(vec3f(dot(soil,vec3f(.2126,.7152,.0722))),soil,mix(${n(B.sat)},${n(F.plateFallSat)},clamp(w.z,0.,1.)))*mix(vec3f(${F.plate.map(n).join(',')}),vec3f(${F.plateFall.map(n).join(',')}),clamp(w.z,0.,1.));
    mirror=mirror*${n(F.mirror)};
  }
`; })() : '';
// (ground-blend, ?blend=1) the native ground takes the shared ground too, as map-surface-nodes.js draws a slope: the
// season's grass (its mean, drawn toward grey, at the ground's gain), in the woods' shade on the hills (the native
// shader has no cover map: `woods` of the shade from the foot of the slope up), darker in valleys and drier on ridges,
// rock as before; handed back to the stock colour between GROUND_BLEND.far[0] and far[1] units from the eye, and in snow.
const BLEND_GROUND = GROUND_BLEND.on ? (() => { const B = GROUND_BLEND, n = v => (+v).toFixed(5), v3 = a => `vec3f(${a.map(n).join(',')})`; return /* wgsl */`
  let gbNear=(1.-smoothstep(${n(B.far[0])},${n(B.far[1])},distance(frame.eye.xyz,v.world)))*(1.-clamp(season.w,0.,1.));
  let gbGrass=meadow*${n(grassMean())};
  let gbShared=mix(vec3f(dot(gbGrass,vec3f(.2126,.7152,.0722))),gbGrass,mix(${n(B.sat)},${n(B.fall)},clamp(season.z,0.,1.)))*${n(B.gain)};
  let gbHill=smoothstep(.03,.35,h);
  let gbSlope=gbShared*mix(vec3f(1.),${v3(B.floor)},${n(B.nativeWoods)}*gbHill)*mix(${v3(B.valley)},${v3(B.ridge)},smoothstep(-.10,.14,ridge));
  let gb=mix(g,mix(mix(gbShared,gbSlope,gbHill),vec3f(.6,.56,.5),rock),gbNear);
`; })() : '';
const ABI = /* wgsl */`struct Frame { vp:mat4x4<f32>, eye:vec4f, sunDir:vec4f, sunColor:vec4f, weather:vec4f }
@group(0) @binding(0) var<uniform> frame:Frame;
`;
export const LAND_CULL_WGSL = ABI + /* wgsl */`
struct DrawArgs { indexCount:u32, instanceCount:u32, firstIndex:u32, baseVertex:i32, firstInstance:u32 }
struct LandBound { sphere:vec4f, halfSize:vec4f }
@group(0) @binding(1) var<storage,read> bounds:array<LandBound>;
override tightBounds:u32 = 1u;
@group(0) @binding(2) var<storage,read_write> draws:array<DrawArgs>;
fn row(m:mat4x4<f32>, i:u32)->vec3f { return vec3f(m[0][i],m[1][i],m[2][i]); }
fn outside(d:f32, normal:vec3f, magnitude:vec3f, origin:vec3f, b:LandBound, translate:f32)->bool {
  if(tightBounds==0u){return d < -b.sphere.w*length(normal);}
  let a=abs(normal);
  // Box support against each homogeneous clip plane. Leave rounding and
  // cancellation room at every edge; bounds already include snow displacement.
  let pad=1e-4*length(normal)+1e-5*(dot(abs(origin)+b.halfSize.xyz,magnitude)+translate);
  return d < -dot(a,b.halfSize.xyz)-pad;
}
@compute @workgroup_size(64) fn cull(@builtin(global_invocation_id) id:vec3u) {
  let i=id.x;
  if(i>=arrayLength(&bounds)){ return; }
  let b=bounds[i]; let s=b.sphere.xyz; let c=frame.vp*vec4f(s,1.0);
  let x=row(frame.vp,0);let y=row(frame.vp,1);let z=row(frame.vp,2);let w=row(frame.vp,3);
  let t=abs(frame.vp[3]);
  let wx=abs(w)+abs(x);let wy=abs(w)+abs(y);let wz=abs(w)+abs(z);
  let culled = outside(c.w+c.x,w+x,wx,s,b,t.w+t.x) || outside(c.w-c.x,w-x,wx,s,b,t.w+t.x) ||
    outside(c.w+c.y,w+y,wy,s,b,t.w+t.y) || outside(c.w-c.y,w-y,wy,s,b,t.w+t.y) ||
    outside(c.z,z,abs(z),s,b,t.z) || outside(c.w-c.z,w-z,wz,s,b,t.w+t.z);
  draws[i].instanceCount = select(1u, 0u, culled);
}
`;
// (the sun's shadow falls on the fields and the ground as it does on the stock tiles: houseSun, bound at group 1)
export const LAND_RENDER_WGSL = ABI + receiveSunWGSL(1) + FIELD_TERRAIN_WGSL + MAP_FIELD_NOISE_WGSL + MAP_FIELD_BANK_WGSL + MAP_FIELD_DRY_WGSL + MAP_PADDY_BED_WGSL + MAP_PADDY_FAR_WGSL + MAP_TERRAIN_RELIEF_WGSL + MAP_TERRAIN_GREEN_WGSL + MAP_GRASS_NOISE_WGSL + MAP_GRASS_TINT_WGSL + MAP_SNOW_COVER_WGSL + /* wgsl */`
// (live: x is 1 once the frame's light has arrived; sky.w, ground.w, fog.w are the air's near, far and amount, as the houses read them)
// (地面线 12-10) snowSpace/snowRule: where snow lies (snow-cover.wgsl.js); bare: the winter colours where it does not,
// top, forest, slope, paddy, ridge (land-gpu.js LAND_SNOW_ROWS)
struct Style { season:vec4f, options:vec4f, live:vec4f, sky:vec4f, ground:vec4f, fog:vec4f, snowSpace:vec4f, snowRule:vec4f, bare:array<vec4f,5> }
struct LandVarying { @builtin(position) position:vec4f, @location(0) world:vec3f,
  @location(1) normal:vec3f, @location(2) parcel:vec4f, @location(3) surface:f32 }
@group(0) @binding(1) var<uniform> style:Style;
fn snowLies(p:vec3f)->f32 { return mapSnowCover(p,style.snowSpace,style.snowRule); } // (地面线 12-10)
@group(0) @binding(2) var<uniform> bankLook:array<vec4f,${LAND_LOOK.length}>;
const TERRAIN_BASE=${BANK_LOOK.length}u;
const GRASS_BASE=${BANK_LOOK.length+TERRAIN_LOOK.length}u;
fn tlook(i:u32)->vec4f {return bankLook[TERRAIN_BASE+i];}
fn palette(base:u32,w:vec4f)->vec3f {
  return bankLook[base].xyz*w.x+bankLook[base+1u].xyz*w.y+bankLook[base+2u].xyz*w.z+bankLook[base+3u].xyz*w.w;
}
@vertex fn groundVS(@location(0) position:vec3f, @location(1) normal:vec3f,@location(2) relief:vec2f)->LandVarying {
  return LandVarying(frame.vp*vec4f(position,1.0),position,normal,vec4f(relief,0.,0.),0.0);
}
@vertex fn fieldVS(@location(0) position:vec3f, @location(1) normal:vec3f, @location(2) parcel:vec4f,
  @location(3) lift:f32,@location(4) surface:f32)->LandVarying {
  let p=mapFieldSnowPosition(position,lift*mapSnowDepth(position,style.snowSpace,style.snowRule),style.season.w,style.options.x); // (地面线 12-10: as deep as the snow there)
  return LandVarying(frame.vp*vec4f(p,1.0),p,normal,parcel,surface);
}
fn landLight()->MapLandLight {
  // The land is lit as the stock tiles are: the scene's whole sun and its hemisphere light, hour by hour and season by season
  // (it took six tenths of the sun and a fixed daylight sky, so it was flat by day, bright at night, and shadows barely showed).
  if(style.live.x>.5){ return MapLandLight(frame.sunDir.xyz,frame.sunColor.xyz,style.sky.xyz,style.ground.xyz,style.fog.xyz); }
  return MapLandLight(frame.sunDir.xyz,frame.sunColor.xyz*0.60,bankLook[32].xyz,bankLook[33].xyz,bankLook[34].xyz);
}
fn haze(world:vec3f)->f32 {
  if(style.live.x>.5){ let d=frame.vp*vec4f(world,1.0); return smoothstep(style.sky.w,style.ground.w,d.w)*style.fog.w; } // (the scene's air, by view depth)
  return smoothstep(95.0,270.0,distance(frame.eye.xyz,world))*0.59; }
@fragment fn fieldFS(v:LandVarying)->@location(0) vec4f {
  let face=mapLandNormal(cross(dpdx(v.world),dpdy(v.world)));
  let n=select(-face,face,face.y>=0.0);
  let view=mapLandNormal(frame.eye.xyz-v.world);
  // Derivatives stay outside divergent material branches.
  let p=v.world.xz;
  let w=mapFieldSeason(style.season);
  let dry=v.parcel.w>=.5;
  let lies=snowLies(v.world); // (地面线 12-10)
  let size=max(vec2f(v.parcel.z,v.parcel.w-select(0.,.5,dry)),vec2f(0.));
  let at=v.parcel.xy*size;
  let soilDry=mapFieldDry(p,at,size,bankLook[18].x,bankLook[14].xyz,bankLook[15].xyz,bankLook[16].xyz,bankLook[17].xyz);
  let meadow=(bankLook[11].xyz*w.x+bankLook[12].xyz*w.y+bankLook[13].xyz*w.z)/max(.001,w.x+w.y+w.z);
  var soil=soilDry;
  var mirror=0.;
  if(v.surface<1.){
    if(!dry){
      let wet=dot(w.xyz,vec3f(bankLook[35].x,bankLook[35].z,0.))*(1.-w.w);
      let far=mapPaddyFar(abs(view.y),wet,bankLook[24].xyz,bankLook[19].xyz,bankLook[20]);
      let edge=min(min(at.x,at.y),min(size.x-at.x,size.y-at.y));
      let d=min(max(edge-bankLook[20].w,0.)/bankLook[25].z,4.);
      let band=mapFieldNoise(p/bankLook[25].w*.9);
      let bare=1.-smoothstep(bankLook[25].x,band*.3+bankLook[25].y,d);
      let inner=smoothstep(.03,band*.6+1.15,d);
      let bed=mapPaddyBed(abs(view.y),band,inner,bare,bankLook[19].xyz,bankLook[20],bankLook[21].xyz,bankLook[22].xyz,bankLook[23].xyz);
      let near=1.-smoothstep(3.,10.,distance(frame.eye.xyz,v.world));
      soil=mix(mapSnowBare(palette(26u,w),w,bankLook[29].xyz,style.bare[3].xyz,lies),mix(far.rgb,bed.rgb,near),clamp(wet,0.,1.)); // (地面线 12-10: bare where no snow)
      mirror=mix(far.a,bed.a*wet,near);
    }
  }else{
    soil=mapFieldBank(p,v.parcel,abs(n.y),w,select(0.,1.,v.surface>=4.),meadow,meadow,bankLook[0].xyz,bankLook[1].xyz,
      bankLook[2].xyz,bankLook[3].xyz,bankLook[4].xyz,bankLook[5].xyz,bankLook[6].xyz,bankLook[7].xyz,bankLook[8].xyz,bankLook[9].xyz,bankLook[10]);
    soil=mix(soil,style.bare[4].xyz,w.w*(1.-lies)); // (地面线 12-10: a bank where no snow lies, the ridges' winter colour)
  }
${BLEND_PLATE}  let snow=w.w*style.options.x*smoothstep(0.18,0.87,n.y)*lies; // (地面线 12-10: *lies)
  let c=mix(mix(soil,bankLook[31].xyz,snow)*mapLandLighting(n,landLight(),houseSun(v.world,n)),bankLook[30].xyz,mirror);
  return vec4f(mix(c,landLight().fogColor,haze(v.world)),1.0);
}
@fragment fn groundFS(v:LandVarying)->@location(0) vec4f {
  let season=mapFieldSeason(style.season);
  let n=mapLandNormal(v.normal);let h=v.parcel.x;let ridge=v.parcel.y;
  let lies=snowLies(v.world); // (地面线 12-10: the winter's share of each colour bare where no snow lies)
  let base=mapSnowBare(palette(TERRAIN_BASE+6u,season),season,tlook(9u).xyz,style.bare[0].xyz,lies);
  let forest=mapSnowBare(palette(TERRAIN_BASE+10u,season),season,tlook(13u).xyz,style.bare[1].xyz,lies);
  let slope=mapSnowBare(palette(TERRAIN_BASE+14u,season),season,tlook(17u).xyz,style.bare[2].xyz,lies);
  let rock=smoothstep(.18,.72,1.-n.y)*smoothstep(2.2,4.8,h);
  let relief=mapTerrainRelief(base,forest,slope,ridge,h,rock,tlook(0u).xyz,tlook(1u).xyz,tlook(2u).xyz,tlook(3u),tlook(4u).x);
  let k=(season.x+season.y+.6*season.z)*(1.-season.w);
  let green=mapTerrainGreen(relief,k,tlook(5u).xyz);
  let meadow=mapGrassTint(season,v.world.xz,bankLook[GRASS_BASE].xyz,bankLook[GRASS_BASE+1u].xyz,bankLook[GRASS_BASE+2u].xyz,
    bankLook[GRASS_BASE+3u].xyz,bankLook[GRASS_BASE+4u].xyz,bankLook[GRASS_BASE+5u]);
  let g=mix(green,meadow,k*(1.-smoothstep(.25,.6,h))*(1.-rock));
${BLEND_GROUND}  let snow=clamp(max(season.w,frame.weather.z),0.,1.)*smoothstep(style.options.y-.25,style.options.y+.35,v.world.y);
  let c=mix(${GROUND_BLEND.on ? 'gb' : 'g'},bankLook[31].xyz,snow)*mapLandLighting(n,landLight(),houseSun(v.world,n));
  return vec4f(mix(c,landLight().fogColor,haze(v.world)),1.0);
}
`;
