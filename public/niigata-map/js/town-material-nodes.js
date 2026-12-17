import { SNOW_PARTIAL, snowCover, snowTone } from './snow-cover.js';
import { mapAttribute as attribute } from './map-vertex-input.js';
import { abs,  cameraPosition, clamp, cos, diffuseColor, dot, floor, fract, fwidth, ivec2, max, min,
  mix, normalWorldGeometry, positionWorld, sin, smoothstep, step, texture, textureLoad, uv, vec2, vec3, vec4 } from 'three/tsl';
import { live } from './map-material-nodes.js';

const tintSnow=(c,U,key)=>mix(c,snowTone(normalWorldGeometry,vec3(.93,.95,.97)),smoothstep(.55,.85,normalWorldGeometry.y).mul(min(1,live(U,key).mul(snowCover()).mul(1.35))).mul(.9));
const seam=q=>smoothstep(.015,.1,min(fract(q),fract(q).oneMinus())).oneMinus().mul(smoothstep(.35,.8,fwidth(q)).oneMinus());
const texel=(tex,i)=>{const width=tex.image.width;return textureLoad(tex,ivec2(i.mod(width),i.div(width).floor()));};

export function middleNodes(sh,tileColors) {
  sh.mapNodes?.('colour',U=>{
    const kind=attribute('aSkin','vec2').x,q=uv(),course=attribute('aCourse','vec2').round();
    let c=diffuseColor.rgb;
    c=c.mul(kind.greaterThan(.5).and(kind.lessThan(1.5)).select(seam(q.x.div(.42)).mul(-.16).add(1),1));
    c=c.mul(kind.greaterThan(1.5).and(kind.lessThan(2.5)).select(seam(q.y.div(.135)).mul(-.22).add(1),1));
    const stagger=q.y.div(.1).floor().mod(2).mul(.5);
    c=c.mul(kind.greaterThan(2.5).and(kind.lessThan(3.5)).select(seam(q.y.div(.1)).add(seam(q.x.div(.3).add(stagger))).mul(-.11).add(1),1));
    const roll=q.x.div(.28),tile=cos(roll.mul(6.283185)).mul(.12).mul(smoothstep(.25,.7,fwidth(roll)).oneMinus()).add(1);
    c=c.mul(kind.greaterThan(3.5).and(kind.lessThan(4.5)).select(tile.mul(seam(q.y.div(.23)).mul(-.14).add(1)),1));
    if(tileColors)c=c.mul(kind.greaterThan(4.5).select(texel(tileColors,course.x.add(clamp(floor(q.x.mul(course.y)),0,course.y.sub(1)))).rgb,vec3(1)));
    diffuseColor.rgb.assign(tintSnow(c,U,'uRoofSnow'));
  });
}
export function boardNodes(sh,foot) {
  sh.mapNodes?.('colour',U=>{
    const p=attribute('aBoardLocal','vec3'),grain=attribute('aBoardGrain','vec3'),f=attribute('aBoardFinish','vec4'),base=attribute('aBoardFoot','vec4');
    const waves=sin(dot(p,vec3(13,5,7)).mul(f.w)).mul(f.z).add(sin(dot(grain,vec3(1,1,1))).mul(f.y)).mul(.5);
    const world=U.uToScene?live(U,'uToScene','mat4').mul(vec4(positionWorld,1)).xyz:positionWorld;
    const shade=smoothstep(0,foot.reach,world.y.sub(base.y)).oneMinus().mul(live(U,'uNearLight')).mul(foot.dark*.8);
    diffuseColor.rgb.assign(tintSnow(diffuseColor.rgb.mul(waves.add(1)).mul(shade.oneMinus()),U,'uRoofSnow'));
  });
}
export function brickNodes(sh,atlas,baked) {
  sh.mapNodes?.('colour',U=>{
    const a=attribute('aBrickAtlas','vec4').round(),span=attribute('aBrickSpan','vec4'),p=uv();
    const stagger=floor(p.y).mod(2).mul(.5),cell=floor(p.add(vec2(stagger,0)));
    const left=max(0,cell.x.sub(stagger)),right=min(span.z,cell.x.add(1).sub(stagger));
    const local=vec2(p.x.sub(mix(left,right,.5)),fract(p.y).sub(.5)).mul(span.xy);
    const edge=vec2(right.sub(left).mul(span.x).mul(.5),span.y.mul(.5)).sub(abs(local));
    const gap=a.w.equal(0).select(min(edge.x,edge.y),a.w.equal(1).select(edge.y,edge.x));
    const tint=texel(atlas,a.x.add(cell.x).add(cell.y.mul(a.y)));
    cell.x.lessThan(0).or(cell.y.lessThan(0)).or(cell.x.greaterThanEqual(a.y)).or(cell.y.greaterThanEqual(a.z)).or(tint.a.lessThan(.5)).discard();
    const standard=a.w.equal(0).and(abs(span.x.sub(.30)).lessThan(.0001)).and(abs(span.w.sub(.014)).lessThan(.0001));
    let c=tint.rgb;
    if(baked){
      const relief=texture(baked.color,p.mul(.5));
      c=standard.select(c.mul(relief.rgb).add(live(U,'townBrickMortar','color').mul(relief.a.oneMinus())),c);
      standard.not().and(gap.lessThan(.004)).discard();
    }else gap.lessThan(.004).discard();
    diffuseColor.rgb.assign(tintSnow(c,U,'townBrickSnow'));
  });
  if(baked)sh.mapNodes?.('light',(U,out)=>{
    const a=attribute('aBrickAtlas','vec4'),s=attribute('aBrickSpan','vec4');
    const bakedFace=a.w.lessThan(.5).and(abs(s.x.sub(.3)).lessThan(.0001)).and(abs(s.w.sub(.014)).lessThan(.0001));
    return vec4(out.rgb.mul(bakedFace.select(live(U,'townBrickRadiance','color'),vec3(1))),out.a);
  });
}
export function townLeafNodes(sh) {
  sh.mapNodes?.('colour',U=>{
    const c=diffuseColor.rgb,l=dot(c,vec3(.3,.59,.11));
    const spring=mix(c,c.mul(vec3(1.18,1.2,.82)).add(vec3(.03,.05,0)),live(U,'uSpring').mul(.8));
    const autumn=mix(vec3(2.5,1.35,.3).mul(l),vec3(2.4,.62,.28).mul(l),smoothstep(.2,.5,l));
    diffuseColor.rgb.assign(mix(spring,autumn,live(U,'uAutumn').mul(.92)));
  });
}
