import { mapAttribute as attribute } from './map-vertex-input.js';
import { abs, diffuseColor, dot, floor, fract, fwidth,
  log2, max, min, mix, normalGeometry, positionGeometry, positionLocal, positionView, positionWorld, screenCoordinate,
  normalWorld, smoothstep, step, vec2, vec3, vec4 } from 'three/tsl';
import { paperAtNode } from './paper-nodes.js';
import { PAPER } from './paper.js';
import { live } from './map-material-nodes.js';

export function railNodes(sh,cityScale,trackWidth) {
  const thickness=U=>mix(live(U,'uThin'),cityScale,attribute('aCityRail','float'));
  sh.mapNodes?.('position',U=>{
    const centre=attribute('aCentre','vec3');
    positionLocal.assign(centre.add(positionLocal.sub(centre).mul(thickness(U))));
  });
  if(trackWidth)sh.mapNodes?.('colour',U=>{
    const p=attribute('aRail','vec2'),a=abs(p.y),lv=log2(max(thickness(U),.00001)),period=floor(lv).exp2().mul(trackWidth);
    const tie=mix(step(fract(p.x.div(period).mul(1.3)),.34),step(fract(p.x.div(period.mul(2)).mul(1.3)),.34),fract(lv)).mul(step(a,.92));
    const rail=smoothstep(.38,.46,a).mul(smoothstep(.6,.68,a).oneMinus());
    const c=mix(mix(vec3(.66,.63,.58),vec3(.47,.4,.34),tie),vec3(.2,.22,.25),rail);
    diffuseColor.rgb.assign(mix(diffuseColor.rgb,c,smoothstep(.12,.3,fwidth(p.y)).oneMinus()));
  });
}
export function trainNodes(sh,win,cab,nose) {
  sh.mapNodes?.('colour',()=>{
    const b=attribute('aBand','float'),z=positionGeometry.z,aa=max(fwidth(b),.004),side=step(.55,abs(normalGeometry.x));
    const ramp=at=>smoothstep(aa.negate().add(at),aa.add(at),b);
    let c=mix(vec3(.45,.47,.5),vec3(.96,.94,.88),ramp(.1));
    c=mix(mix(c,vec3(.72,.45,.26),ramp(.66)),vec3(.32,.62,.86),ramp(.73));
    c=mix(c,vec3(.16,.2,.27),side.mul(step(win[0],z)).mul(step(z,win[1])).mul(ramp(.47)).mul(ramp(.59).oneMinus()));
    if(nose)c=mix(c,vec3(.1,.13,.18),smoothstep(cab+.05,cab+.08,z).mul(smoothstep(cab+.19,cab+.22,z).oneMinus()).mul(ramp(.8)));
    diffuseColor.rgb.assign(c);
  });
}
export function ferryNodes(sh,funnel=false) {
  sh.mapNodes?.('colour',()=>{
    const y=positionGeometry.y,aa=max(fwidth(y),.002),ramp=at=>smoothstep(aa.negate().add(at),aa.add(at),y);
    const band=(a,b)=>ramp(a).mul(ramp(b).oneMinus());
    let c=vec3(.96,.96,.95);
    if(funnel)c=mix(mix(c,vec3(.14,.36,.72),band(-.03,.04)),vec3(.86,.2,.2),ramp(.085));
    else{
      const wall=smoothstep(.4,.7,abs(normalGeometry.y)).oneMinus();
      c=mix(c,vec3(.1,.22,.52),band(-.2,.075).mul(wall));
      c=mix(c,vec3(.25,.6,.9),band(.11,.14).mul(wall));
      c=mix(c,vec3(.08,.11,.18),band(.25,.29).add(band(.38,.415)).add(band(.505,.555)).mul(wall));
    }
    diffuseColor.rgb.assign(c);
  });
}
export function cherryNodes(sh) {
  sh.mapNodes?.('position',U=>positionLocal.mulAssign(live(U,'uBloom')));
}
export function bankNodes(sh) {
  sh.mapNodes?.('colour',U=>{
    const keep=smoothstep(12,28,live(U,'uBankZoom')).oneMinus().mul(smoothstep(6,22,positionView.length()).oneMinus());
    fract(fract(dot(screenCoordinate.xy,vec2(.06711056,.00583715))).mul(52.9829189)).greaterThanEqual(keep).discard();
  });
}
export function plateNodes(shader, [west, east, north, south], baseHeight, band) {
  shader.mapNodes?.('colour', () => {
    const p = positionWorld;
    const depth = min(min(p.x.sub(west), p.x.negate().add(east)), min(p.z.sub(north), p.z.negate().add(south)));
    const keep = depth.div(band).oneMinus();
    const noise = fract(fract(dot(floor(screenCoordinate.xy), vec2(.06711056, .00583715))).mul(52.9829189));
    depth.greaterThan(0).and(keep.lessThanEqual(0).or(noise.greaterThan(keep))).discard();
  });
  shader.mapNodes?.('light', (U, output) => {
    const paper = paperAtNode(positionWorld.y.sub(baseHeight), normalWorld, positionWorld.xz);
    return vec4(paper.mul(PAPER.light).mul(live(U, 'uDayLight', 'color')), output.a);
  });
}
