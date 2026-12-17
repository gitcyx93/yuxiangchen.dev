import { mapAttribute as attribute } from './map-vertex-input.js';
import { Color } from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import { Fn, texture, abs,  cameraPosition, cos, diffuseColor, dot, float, fract, fwidth, max, min, mix,
  modelPosition, normalGeometry, normalWorldGeometry, positionView, screenCoordinate, positionGeometry, positionLocal, positionWorld, sin, smoothstep, step, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import { instanceOrigin, live, paletteAt, seasonAt } from './map-material-nodes.js';

const wind=(U,p)=>{
  const d=live(U,'uWindDir','vec2'),t=live(U,'uWindT'),a=dot(p,d),b=dot(p,vec2(d.y.negate(),d.x));
  return live(U,'uWind').mul(sin(a.mul(9).sub(t.mul(1.3)).add(sin(b.mul(2.3).add(a.mul(.7))).mul(1.7))).mul(.7)
    .add(sin(a.mul(23).sub(t.mul(2.9)).add(b.mul(5.1))).mul(.3)));
};
export function bankPlantNodes(sh,key,sway,grassScale=0) {
  sh.mapNodes?.('position',U=>{
    if(!sway && !grassScale)return;
    const p=modelPosition.xz,amount=wind(U,p),top=uv().y,w=seasonAt(U,modelPosition);
    const push=live(U,'uWindDir','vec2').mul(amount.mul(.7).add(live(U,'uWind').mul(.3).mul(sin(live(U,'uWindT').mul(2.3).add(p.x.mul(410)).add(p.y.mul(370)).add(positionGeometry.y.mul(40)))))).mul(top).mul(sway);
    positionLocal.addAssign(vec3(push.x,grassScale?w.w.mul(top).mul(-.62*grassScale):0,push.y));
  });
  sh.mapNodes?.('colour',(U,b)=>{
    const c=paletteAt(U[key].value,seasonAt(U,positionWorld));
    diffuseColor.rgb.assign(b.geometry.hasAttribute('color')?c.mul(attribute('color','vec3')):c);
  });
}
export function riverEdgeNodes(sh,shallow,wet) {
  sh.mapNodes?.('colour',U=>{
    const e=attribute('aEdge','float'),aa=fwidth(e).add(.00001),land=smoothstep(aa.negate(),aa,e),snow=seasonAt(U,positionWorld).w;
    const h=smoothstep(0,1,max(0,e.negate()).div(shallow)).oneMinus();
    const lap=smoothstep(0,aa.add(shallow*.09),abs(e.add(shallow*.1))).oneMinus();
    const wetness=smoothstep(0,wet,e).oneMinus(),dark=smoothstep(0,wet*.3,e).oneMinus();
    diffuseColor.rgb.assign(mix(mix(vec3(.7,.9,.82),vec3(.96,.99,.98),lap.mul(.85)),
      mix(mix(vec3(.66,.58,.42),vec3(.33,.26,.17),dark),vec3(.86,.9,.93),snow),land));
    diffuseColor.a.assign(mix(max(h.mul(h).mul(.78),lap.mul(.85)),max(wetness.mul(.62),dark.mul(.85)).mul(mix(1,.9,snow)),land));
  });
}
export function natureDetailNodes(sh,kind,size) {
  sh.mapNodes?.('position',U=>{
    const winter=seasonAt(U,modelPosition).w;
    if(kind==='leaf')positionLocal.mulAssign(winter.oneMinus());
    if(kind==='plant'){
      const a=positionGeometry.y.div(size),d=live(U,'uWindDir','vec2').mul(wind(U,modelPosition.xz)).mul(a.mul(a)).mul(.2*size).mul(winter.oneMinus());
      positionLocal.addAssign(vec3(d.x,positionLocal.y.mul(-.62).mul(winter),d.y));
    }
  });
  sh.mapNodes?.('colour',U=>{
    const w=seasonAt(U,positionWorld);
    if(kind==='stone'||kind==='moss')diffuseColor.rgb.assign(mix(diffuseColor.rgb,vec3(.93,.95,.97),w.w.mul(.92)));
    if(kind==='plant')diffuseColor.rgb.assign(mix(mix(diffuseColor.rgb,vec3(.5,.4,.13),w.z.mul(.5)),vec3(.78,.74,.6),w.w.mul(.8)));
    if(kind==='water'){
      const glance=abs(dot(cameraPosition.sub(positionWorld).normalize(),normalWorldGeometry)).oneMinus().pow(2.5);
      diffuseColor.rgb.assign(mix(mix(vec3(.1,.13,.15),vec3(.52,.66,.78),glance.mul(.75).add(.25)),vec3(.86,.9,.94),w.w));
    }
  });
}
const leaves=[
  [0x9cc76a,0xf7b6ca,0xa9cf6e,0xa5c86a,0xa3c873],
  [0x4f8f4e,0x4f9a50,0x5c9a48,0x5f9a4c,0x5a9450],
  [0xc48a3c,0xc8603a,0xe9c33c,0xc9553a,0xc2ad4c]
].map(set=>set.map(h=>new Color(h)));
export function foliageNodes(sh) {
  sh.mapNodes?.('colour',U=>{
    const id=uv().x.add(.5).floor(),w=live(U,'uSeason','vec4');
    let fall=float(.1),tint=vec3(1);
    for(let i=0;i<5;i++){
      fall=id.equal(i).select([.1,.15,.05,.55,.2][i],fall);
      const c=uniform(leaves[0][i]).mul(w.x).add(uniform(leaves[1][i]).mul(w.y)).add(uniform(leaves[2][i]).mul(w.z.add(w.w)));
      tint=id.equal(i).select(c,tint);
    }
    id.lessThan(4.5).and(uv().y.lessThan(w.w.mul(1.02).add(w.z.mul(fall)))).discard();
    const show=id.lessThan(5.5).select(w.z.add(w.w),id.lessThan(6.5).select(w.z,id.lessThan(7.5).select(w.w,w.x)));
    id.greaterThan(4.5).and(show.lessThan(.5)).discard();diffuseColor.rgb.mulAssign(tint);
  });
}

export function cozyNodes(sh,o) {
  sh.mapNodes?.('position',(U,b)=>{
    if(o.grow)positionLocal.mulAssign(live(U,'uGrow'));
    if(!o.wind)return;
    const origin=instanceOrigin(b),p=positionGeometry,t=live(U,'uTime'),phase=origin.x.mul(.35).add(origin.z.mul(.27));
    const h=max(p.y.add(o.windOff||0),0),w=live(U,'uWind'),s=sin(t.mul(1.7).add(phase).add(p.y.mul(.6))).mul(.6).add(sin(t.mul(2.9).add(phase.mul(1.7)).add(p.x.mul(2))).mul(.4));
    positionLocal.addAssign(vec3(s.mul(w).mul(o.wind).mul(h),0,cos(t.mul(1.3).add(phase.mul(1.3)).add(p.z)).mul(w).mul(o.wind*.6).mul(h)));
    if(o.flutter)positionLocal.addAssign(normalGeometry.mul(sin(t.mul(3.1).add(p.x.mul(9)).add(p.z.mul(7)).add(phase))).mul(.035).mul(w));
  });
  sh.mapNodes?.('colour',(U,b)=>{
    let c=diffuseColor.rgb;const p=positionGeometry;
    if(o.acc && b.geometry.hasAttribute('iAcc')){
      const ac=attribute('aAc','float'),tint=attribute('iAcc','vec4');
      c=mix(c,tint.rgb.mul(fract(ac.mul(7.3)).mul(.4).add(.8)),step(.4,ac).mul(tint.a));
    }
    if(o.grad)c=c.mul(mix(o.grad[0],o.grad[1],smoothstep(o.grad[2],o.grad[3],p.y)));
    if(o.leaf){
      const q=p.mul(o.leaf),l=sin(q.x.add(sin(q.y.mul(1.3).add(q.z)))).mul(sin(q.y.mul(1.1).add(sin(q.z.mul(1.2).add(q.x.mul(.7)))))).mul(sin(q.z.add(sin(q.x.mul(1.4).add(q.y.mul(.6))))));
      c=c.mul(smoothstep(-.3,.6,l).mul(.3).add(.86));
    }
    if(o.snow)c=mix(c,vec3(.92,.95,1),smoothstep(.2,.7,normalWorldGeometry.y).mul(live(U,'uSnow')).mul(o.snow));
    if(o.rim)fract(fract(dot(screenCoordinate.xy,vec2(.06711056,.00583715))).mul(52.9829189).add(.37)).greaterThan(smoothstep(...o.rim,p.xz.length()).oneMinus()).discard();
    diffuseColor.rgb.assign(c);
  });
  sh.mapNodes?.('light',(U,out)=>{
    let c=out.rgb;
    if(o.glow)c=c.add(vec3(...o.glow.slice(0,3)).mul(o.glow[3]).mul(live(U,'uLights')));
    const near=live(U,'uNear'),haze=positionView.z.mul(positionView.z).mul(live(U,'uHazeK')).negate().exp().oneMinus().mul(near);
    return vec4(mix(c.mul(mix(1,live(U,'uAmb'),near.mul(.5))),live(U,'uHaze','color').mul(out.a),haze),out.a);
  });
}
export function cozyWaterNodes(sh) {
  sh.mapNodes?.('light',(U,out)=>{
    const q=positionWorld.xz.mul(live(U,'uInv')),snow=live(U,'uSnow'),t=live(U,'uTime').mul(snow.oneMinus());
    const x=sin(q.x.mul(1.7).add(t.mul(1.3))).add(sin(q.y.mul(2.3).sub(t.mul(1.9)).add(q.x.mul(.6)))).add(sin(q.x.mul(5.1).add(q.y.mul(4.3)).add(t.mul(2.6))).mul(.6));
    const z=cos(q.y.mul(1.9).sub(t.mul(1.6))).add(sin(q.x.mul(2.9).add(q.y.mul(1.1)).add(t.mul(1.1)))).add(cos(q.x.mul(4.7).sub(q.y.mul(5.3)).add(t.mul(2.2))).mul(.6));
    const k=mix(.085,.012,snow),n=normalWorldGeometry.add(vec3(x.mul(k),0,z.mul(k))).normalize();
    const fr=dot(n,cameraPosition.sub(positionWorld).normalize()).clamp().oneMinus().pow(3);
    return vec4(min(out.rgb,vec3(5)).add(live(U,'uSky','color').mul(fr.mul(.55).add(.1))),out.a);
  });
}


const coverageNoise=()=>fract(fract(dot(screenCoordinate.xy,vec2(.06711056,.00583715))).mul(52.9829189));
export function cozyLodNodes(shader,{ground,canopy,green,flower}){
  shader.mapNodes?.('colour',U=>{
    const n=coverageNoise(), range=live(U,'uCozyRange','vec2'), season=live(U,'uCozySeason','vec4');
    n.lessThan(range.x).or(n.greaterThanEqual(range.y)).discard();
    if(ground)fract(n.mul(19.17)).greaterThan(smoothstep(16,20,max(abs(positionGeometry.x),abs(positionGeometry.z))).oneMinus()).discard();
    if(green){
      const l=dot(diffuseColor.rgb,vec3(.2126,.7152,.0722));
      const autumn=(canopy?vec3(.72,.24,.035):vec3(.33,.39,.13)).mul(l.add(.45));
      diffuseColor.rgb.assign(mix(mix(diffuseColor.rgb,autumn,season.z.mul(canopy ? .83 : .18)),vec3(.73,.79,.79).mul(l.mul(.3).add(.78)),season.w.mul(.9)));
    }
    if(flower)season.x.lessThan(.15).discard();
  });
}

export function atlasCardNodes(U,side) {
  const a=live(U,'uAngles','vec4'), range=live(U,'uRange','vec2'), gain=live(U,'uGain');
  const image=texture(U.uAtlas.value).onRenderUpdate((_,node)=>{node.value=U.uAtlas.value;});
  const tile=(x,y)=>image.sample(vec2(x.mod(8),y).add(uv().clamp(.003,.997)).div(vec2(8,3)).flipY());
  const mat=new MeshBasicNodeMaterial({side, depthTest:false,depthWrite:false,fog:true});
  mat.colorNode=Fn(()=>{
    const n=coverageNoise();n.lessThan(range.x).or(n.greaterThanEqual(range.y)).discard();
    const x=a.x.floor(),y=a.y.floor(),x1=x.add(1),y1=min(2,y.add(1));
    const c=mix(mix(tile(x,y),tile(x1,y),a.x.fract()),mix(tile(x,y1),tile(x1,y1),a.x.fract()),a.y.fract());
    c.a.lessThan(.25).discard();return vec4(c.rgb.div(max(.01,c.a)).mul(gain),1);
  })();mat.uniforms=U;return mat;
}

export function signNodes(shader) {
  shader.mapNodes?.('colour',U=>{
    const eye=live(U,'uNearEye','vec3'),range=live(U,'uNearRange','vec2');
    const visible=smoothstep(.3,.7,smoothstep(range.x,range.y,attribute('aHouse','vec4').xyz.distance(eye)).oneMinus());
    coverageNoise().greaterThanEqual(visible).discard();
  });
  shader.mapNodes?.('emission',(U,source)=>source.mul(live(U,'uLights').mul(.55)));
}
