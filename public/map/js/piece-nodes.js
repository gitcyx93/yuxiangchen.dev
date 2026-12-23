import { SNOW_PARTIAL, snowCover, snowDepth, snowTone } from './snow-cover.js';
import { mapAttribute as attribute } from './map-vertex-input.js';
import { Vector3 } from 'three';
import { abs,  clamp, diffuseColor, dot, float, floor, fract, fwidth, max, min, mix,
  modelWorldMatrix, normalWorld, positionLocal, positionWorld, screenCoordinate, sin, smoothstep, step, uniform, uv, vec2, vec3, vec4, wgslFn } from 'three/tsl';
import { live, mapInstanceMatrix } from './map-material-nodes.js';
import { PLACE_SCENES } from './near-scenes.js';

// The fine grain is sampled in metres relative to a building, so it follows
// that building both on the map and in an enlarged street scene.
const hash=wgslFn(`fn pwHash(input:vec3<f32>)->f32{
  var p=fract(input*vec3<f32>(.1031,.1030,.0973));
  p+=dot(p,p.yxz+33.33);return fract((p.x+p.y)*p.z);
}`);
const noise=wgslFn(`fn pwNoise(p:vec3<f32>)->f32{
  let i=floor(p);let r=fract(p);let f=r*r*(3.-2.*r);
  return mix(mix(mix(pwHash(i),pwHash(i+vec3<f32>(1.,0.,0.)),f.x),
    mix(pwHash(i+vec3<f32>(0.,1.,0.)),pwHash(i+vec3<f32>(1.,1.,0.)),f.x),f.y),
    mix(mix(pwHash(i+vec3<f32>(0.,0.,1.)),pwHash(i+vec3<f32>(1.,0.,1.)),f.x),
    mix(pwHash(i+vec3<f32>(0.,1.,1.)),pwHash(i+vec3<f32>(1.,1.,1.)),f.x),f.y),f.z);
}`,[hash]);
const pattern=()=>fract(fract(dot(screenCoordinate.xy,vec2(.06711056,.00583715))).mul(52.9829189));
const localWorld=U=>U.uToScene?live(U,'uToScene','mat4').mul(vec4(positionWorld,1)).xyz:positionWorld;

export function pieceNodes(sh,{snowFull,cpuSelected,foot,noGrain,spec,holes=0}) {
  sh.mapNodes?.('position',U=>{
    const pm=attribute('aPm','vec4'),snow=smoothstep(.02,snowFull,live(U,'uRoofSnow')).mul(live(U,'uSnowLies')).mul(snowDepth(attribute('aHouse','vec4').xyz)); // (winter redo: as deep as the snow where the house stands)
    positionLocal.assign(pm.z.greaterThan(.5).select(snow.lessThanEqual(0).select(vec3(0),vec3(positionLocal.x,positionLocal.y.add(.5).mul(snow).sub(.5),positionLocal.z)),positionLocal));
  });
  sh.mapNodes?.('colour',U=>{
    const house=attribute('aHouse','vec4'),pm=attribute('aPm','vec4');
    if(!cpuSelected){
      const r=live(U,'uNearRange','vec2'),dist=house.xyz.distance(live(U,'uNearEye','vec3')),at=house.xz;
      const lot=fract(sin(dot(floor(at.mul(997)),vec2(12.9898,78.233))).mul(43758.5453)).mul(.9).add(.05);
      const arrival=fract(sin(dot(floor(at.mul(997)).add(vec2(7,3)),vec2(39.346,11.135))).mul(43758.5453)).mul(.7).add(.15);
      let region=float(0);
      for(const site of PLACE_SCENES.filter(s=>s.enabled && s.center && !s.polygon))
        region=max(region,smoothstep(0,site.feather,at.distance(vec2(...site.center)).sub(site.radius)).oneMinus());
      let fine=smoothstep(.3,.7,smoothstep(arrival.sub(.08),arrival.add(.08),smoothstep(r.x,r.y,dist).oneMinus())
        .mul(smoothstep(lot.sub(.05),lot.add(.05),region))).mul(live(U,'uPieceOn'));
      if(sh.townPiece)fine=live(U,'uPieceOn');
      for(let i=0;i<holes;i++){
        const hole=uniform(new Vector3()).onRenderUpdate((_,n)=>n.value.fromArray(U.uPlaceHoles.value,i*3));
        fine=hole.z.greaterThan(0).and(at.distance(hole.xy).sub(hole.z).lessThan(.03)).select(0,fine);
      }
      if(U.uSceneClear){
        const c=live(U,'uSceneClear','vec4'),e=live(U,'uSceneEdge','vec3');
        fine=c.z.greaterThan(0).and(at.distance(c.xy).lessThan(c.z)).and(dot(at,e.xy).lessThanEqual(e.z)).select(0,fine);
      }
      const show=attribute('aShow','float'),t=clamp(live(U,'uPieceTime').sub(abs(show)).div(live(U,'uPieceFade')),0,1);
      const blend=fine.mul(show.greaterThan(0).select(t,t.oneMinus())),lo=pm.w.greaterThanEqual(1.5).select(blend,0);
      const hi=pm.w.greaterThanEqual(.5).and(pm.w.lessThan(1.5)).select(blend,fine),n=pattern();
      n.lessThan(lo).or(n.greaterThanEqual(hi)).discard();
    }
    if(!spec)return;
    const pw=attribute('aPw','vec4'),world=localWorld(U);
    const metric=world.sub(house.xyz).div(max(house.w,.000001));
    const pos=metric.add(vec3(fract(house.x.mul(37.1)).mul(60),0,fract(house.z.mul(41.3)).mul(60)));
    const n=noise(pos.mul(pw.w)).sub(.5).mul(pw.z).add(noise(pos.mul(pw.w.mul(4.3))).sub(.5).mul(pw.z).mul(.5));
    let surface=diffuseColor.rgb.mul(n.add(1));
    if(!noGrain){
      const grain=pos.mul(vec3(34,1.4,34));
      surface=surface.mul(noise(grain).sub(.5).add(noise(grain.mul(2.7)).sub(.5).mul(.6)).mul(pw.y).add(1));
    }
    const height=pos.y.sub(.9),vertical=abs(normalWorld.y).oneMinus(),luma=dot(surface,vec3(.3,.59,.11));
    const splash=smoothstep(.25,1.1,height.add(noise(pos.mul(vec3(9,1.4,9))).sub(.5).mul(.3))).oneMinus().mul(vertical);
    surface=mix(surface,mix(surface,vec3(luma),.5).mul(.72),splash.mul(step(.05,pw.y)).mul(.5));
    if(spec.midTile){
      const q=uv().x.mul(max(1,pw.x)),coverage=smoothstep(.25,.7,fwidth(q)).oneMinus();
      surface=surface.mul(mix(.95,q.fract().mul(6.2831853).cos().mul(.14).add(.95),coverage));
    }
    if(spec.stripes){
      const q=metric.y.div(max(.00001,pw.x)),aa=smoothstep(.25,.7,fwidth(q)).oneMinus();
      surface=surface.mul(pw.x.greaterThan(0).select(mix(.93,smoothstep(.62,1,fract(q)).mul(-.26).add(1),aa),1));
    }
    surface=mix(surface,snowTone(normalWorld,vec3(.93,.95,.97)),min(1,live(U,'uRoofSnow').mul(snowCover(house.xyz)).mul(1.35)).mul(.9).mul(smoothstep(.55,.85,normalWorld.y)));
    const contact=smoothstep(0,foot.reach,world.y.sub(house.y)).oneMinus().mul(foot.dark).mul(live(U,'uNearLight'));
    diffuseColor.rgb.assign(surface.mul(contact.mul(.8).oneMinus()));
  });
  if(spec)sh.mapNodes?.('light',(U,out,builder)=>{
    // GLSL vPwM.z hashes the world origin of THIS pane, not the house's foot.
    // Decide in the vertex stage: interpolating world positions before floor()
    // can give different answers on two fragments of one coplanar pane.
    const pm=attribute('aPm','vec4'),matrix=mapInstanceMatrix(builder);
    // scene-switch.inSceneSpace rewrites GLSL modelMatrix into (uToScene *
    // modelMatrix). Preserve even the multiplication order: after floor(*4000)
    // a tiny rounding or a different coordinate frame selects a different pane.
    const frame=U.uToScene ? live(U,'uToScene','mat4').mul(modelWorldMatrix) : modelWorldMatrix;
    const p=matrix ? frame.mul(matrix.element(3)).xyz : frame.element(3).xyz;
    const lit=step(.34,fract(sin(dot(floor(p.mul(4000)),vec3(12.9898,78.233,37.719))).mul(43758.5453))).toVarying();
    const tint=pm.y.lessThan(1.5).select(vec3(1,.7,.4).mul(1.3),vec3(1,.62,.26).mul(2.2));
    return vec4(out.rgb.add(tint.mul(lit).mul(step(.5,pm.y)).mul(live(U,'uLights'))),out.a);
  });
}
