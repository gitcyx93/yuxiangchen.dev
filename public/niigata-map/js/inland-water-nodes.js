// Inland surfaces share water lighting with the coastline and map's ground.
import { Vector4 } from 'three';
import { Fn, If, abs, attribute, cameraPosition, cos, dFdx, dFdy, dot, exp, float, floor, fract, fwidth, max, min, mix,
  modelWorldMatrix, normalize, positionGeometry, positionWorld, sin, smoothstep, uniform, vec2, vec3, vec4 } from 'three/tsl';
import { live } from './map-material-nodes.js';
import { WATER_LOOK } from './water-look.js';
import { transmit, waterSurface } from './water-look-nodes.js';

const hash = p => fract(sin(dot(p,vec2(127.1,311.7))).mul(43758.5453));
function corners(p) {
  const i = floor(p);
  return [hash(i),hash(i.add(vec2(1,0))),hash(i.add(vec2(0,1))),hash(i.add(1))];
}
function noise(p) {
  const f = fract(p), u = f.mul(f).mul(f.mul(-2).add(3)), [a,b,c,d] = corners(p);
  return mix(mix(a,b,u.x),mix(c,d,u.x),u.y);
}
export function waterFieldNode(p) {
  const f=fract(p), u=f.pow(3).mul(f.mul(f.mul(6).sub(15)).add(10));
  const du=f.mul(f).mul(f.mul(f.sub(2)).add(1)).mul(30);
  const [a,b,c,d]=corners(p), x=b.sub(a), y=c.sub(a), xy=d.sub(c).sub(x);
  return vec3(a.add(x.mul(u.x)).add(y.mul(u.y)).add(xy.mul(u.x).mul(u.y)),
    du.x.mul(x.add(xy.mul(u.y))),du.y.mul(y.add(xy.mul(u.x))));
}

export function waterLightNodes(U) {
  const col = k => live(U,k,'color'), t = live(U,'uWaterT');
  const view = cameraPosition.sub(positionWorld).normalize();
  const lit = Fn(([body,tilt,px,mirror,gloss]) => {
    const r = view.negate().reflect(normalize(vec3(tilt.x,1,tilt.y)));
    const sky = mix(col('uSkyHorizon'),col('uSkyTop'),smoothstep(-.05,.55,r.y)), sun = live(U,'uSunDir','vec3');
    // The same footprint that filters the pinpoints also tells us when
    // their entire contribution is zero. Evaluate derivatives before branching.
    const footprint = smoothstep(.5,1.2,px.mul(260)).oneMinus().toVar(), glitter = float(0).toVar();
    If(footprint.notEqual(0), () => {
      const grid = positionWorld.xz.mul(260), id = floor(grid), h1 = hash(id), h2 = hash(id.add(3.7)), h3 = hash(id.add(9.1));
      const facet = normalize(vec3(h1.sub(.5).mul(.5),1,h2.sub(.5).mul(.5)));
      glitter.assign(max(dot(view.negate().reflect(facet),sun),0).pow(gloss.mul(.5))
        .mul(smoothstep(.55,1,sin(t.mul(h3.mul(3).add(2)).add(h1.mul(40))).mul(.5).add(.5)))
        .mul(smoothstep(.12,.3,fract(grid).sub(.5).length()).oneMinus()).mul(footprint));
    });
    return mix(body,sky,max(view.y,0).oneMinus().pow(3).mul(.85).add(.08).mul(mirror).clamp(0,.8))
      .add(col('uSunColour').mul(max(dot(r,sun),0).pow(gloss.mul(.04)).mul(.1).add(glitter.mul(2.2))).mul(mirror));
  });
  const path = Fn(([tilt]) => {
    const p = positionWorld.xz;
    const n1 = noise(p.mul(5).add(vec2(t.mul(.22),0))).sub(.5), n2 = noise(p.mul(21).add(vec2(0,t.mul(.5)))).sub(.5);
    const n = normalize(vec3(tilt.x.mul(.6).add(n1.mul(.05)).add(n2.mul(.03)),1,tilt.y.mul(.6).add(n1.mul(.16)).sub(n2.mul(.09))));
    const s = max(dot(view.negate().reflect(n),live(U,'uPathDir','vec3')),0);
    return col('uPathColour').mul(s.pow(90).mul(.22).add(s.pow(420).mul(1.6))).mul(smoothstep(.02,.45,view.y.oneMinus()));
  });
  return { view, lit, path };
}

export const lakeTiltNode = (U,p,t,px,wakes = true) => Fn(() => {
  const windAt = waterFieldNode(vec2(p.x.mul(17).add(p.y.mul(3)).sub(t.mul(.09)),p.y.mul(48)));
  const tilt = windAt.yz.mul(vec2(-.006,-.017)).mul(mix(.15,1,smoothstep(.35,.75,waterFieldNode(p.mul(.8)).x)))
    .mul(smoothstep(.3,1.2,px.mul(48)).oneMinus()).toVar();
  if (wakes) for (let i=0;i<6;i++) {
    const wake = uniform(new Vector4()).onRenderUpdate((_,n) => { n.value.fromArray(U.uLakeWakes.value,i*4); });
    const delta = p.sub(wake.xy), dist = delta.length(), r = dist.div(max(.05,wake.z));
    const ring = cos(r.mul(48).sub(t.mul(2.3)).add(i*1.7)).mul(exp(r.mul(-4))).mul(smoothstep(.04,.12,r)).mul(wake.w);
    tilt.addAssign(delta.div(max(dist,.001)).mul(ring.mul(.055)));
  }
  return tilt.mul(smoothstep(14,35,cameraPosition.distance(vec3(p.x,1.95,p.y))).oneMinus());
})();

export function lakeBodyNode(p,t,dx,dy,tilt,body) {
  const wind = waterFieldNode(p.mul(.9));
  const phase = dot(p,vec2(9,3.5)).sub(t.mul(.32)).add(wind.x.mul(2));
  const gradient = vec2(9,3.5).add(wind.yz.mul(1.8));
  const width = abs(dot(gradient,dx)).add(abs(dot(gradient,dy))), aa = max(abs(cos(phase)).mul(width),.02);
  const ripple = smoothstep(aa.negate().add(.87),aa.add(.98),sin(phase)).mul(smoothstep(.35,.8,wind.x)).mul(smoothstep(.5,2,width).oneMinus());
  return mix(body.mul(wind.x.mul(.08).add(.96)),mix(body,vec3(.6,.77,.66),.65),ripple.mul(.11).add(tilt.length().mul(6).clamp(0,.22)));
}

export function inlandWaterNodes(sh,type) {
  sh.mapNodes?.('light',(U,output,builder)=>{
    const col=k=>live(U,k,'color'), scalar=k=>live(U,k), ocean=type==='sea', river=type==='river';
    const p=positionWorld.xz,t=scalar('uWaterT'), px=fwidth(p).length();
    let colour=ocean?mix(col('uSeaDeep'),col('uSeaShallow'),.3):col(river||type==='pool'?'uRiverDeep':'uLakeDeep');
    let tilt;
    if(river){
      const channel=builder.geometry.hasAttribute('aStream')&&builder.geometry.hasAttribute('aFlowDirection');
      const flow=channel?attribute('aStream','vec2'):positionGeometry.zx;
      const localDir=channel?attribute('aFlowDirection','vec2'):vec2(0,1);
      const direction=normalize(modelWorldMatrix.mul(vec4(localDir.x,0,localDir.y,0)).xz);
      const bank=abs(flow.y).clamp(), clock=t.add(scalar('uRiverRun')), speed=mix(.25,.7,bank.mul(bank).oneMinus());
      const at=vec2(flow.y.mul(4).add(sin(flow.x.mul(.65)).mul(.3)), flow.x.mul(5).sub(clock.mul(speed)));
      const stream=waterFieldNode(at), visible=smoothstep(.5,2,fwidth(at).length()).oneMinus();
      const streak=stream.x.sub(.5).mul(visible).mul(mix(1,.3,bank.mul(bank)));
      const line=sin(flow.y.mul(18).add(sin(flow.x.mul(1.8).sub(clock.mul(.12))).mul(.65))), aa=max(fwidth(line),.02);
      const broken=smoothstep(.3,.75,sin(flow.x.mul(4).sub(clock.mul(.35)).add(flow.y.mul(.6))).mul(.5).add(.5));
      const glint=smoothstep(aa.negate().add(.88),aa.add(.98),line).mul(smoothstep(.57,.8,stream.x)).mul(broken).mul(visible).mul(smoothstep(.65,.98,bank).oneMinus());
      tilt=vec2(direction.y.negate(),direction.x).mul(stream.y.mul(.012)).add(direction.mul(stream.z.mul(.006))).mul(visible);
      const melt=scalar('uMelt');
      colour=mix(colour.mul(.95),vec3(.8,.92,.95),melt.mul(.32)).mul(streak.mul(melt.mul(.3).add(.14)).add(1));
      colour=mix(colour,vec3(.82,.93,.95),min(1,glint.mul(melt.mul(.45).add(.35))));
    }else{
      tilt=lakeTiltNode(U,p,t,px,!ocean);
      colour=lakeBodyNode(p,t,dFdx(p),dFdy(p),tilt,colour);
    }
    if(WATER_LOOK.on){ // (重做水, water-look.js) a place model's water: no edge to measure from, so one depth a kind
      const kind=ocean?'sea':river?'river':type==='pool'?'pool':'lake', depth=float(WATER_LOOK.model[kind]);
      const bed=vec3(...(ocean?WATER_LOOK.bed.sand:type==='pool'?WATER_LOOK.bed.pool:WATER_LOOK.bed.inland));
      const medium=ocean?vec3(...WATER_LOOK.medium.sea):vec3(...WATER_LOOK.medium.inland).mul(col('uWaterTone'));
      const under=mix(medium,bed,transmit(depth,cameraPosition.sub(positionWorld).normalize())).mul(col('uBedLight'));
      return vec4(waterSurface(U,under,tilt,px,float(1)),output.a);
    }
    const { lit,path } = waterLightNodes(U);
    const mirror=ocean?.5:river?.6:.85, gloss=ocean?260:river?320:700;
    return vec4(lit(colour,tilt,px,mirror,gloss).mul(col('uDayLight')).add(path(tilt)),output.a);
  });
}
