// The art lab's windows on the WebGPU renderer (js/assets/core/pane.js says what they are): its own WGSL, run as it
// stands. Its shader reads the renderer's globals `g`, `material` and a vertex `Out`; here those are private variables
// that the entry below fills, so not a line of the art lab's text is changed.
import { attribute as stock, cameraProjectionMatrix, cameraWorldMatrix, diffuseColor, dot, fract, mat3, mix, modelWorldMatrix, normalGeometry, positionGeometry, positionView, screenCoordinate, screenSize, varying, vec2, vec3, vec4, wgsl, wgslFn } from 'three/tsl';
import { mapAttribute as attribute } from './map-vertex-input.js';
import { STREET_WGSL, WINDOW_WGSL } from './assets/core/lab-windows.js';

// (PANE_GLSL in pane.js says the same)
const PANE_WGSL = /* wgsl */`
struct Globals { world:mat4x4f, sun:vec4f, sunColor:vec4f }
struct PaneNight { colorRough:vec4f }
struct Out { uv:vec2f, key:u32, a:vec3f }
var<private> g:Globals;
var<private> material:PaneNight;
fn safeNorm(v:vec3f)->vec3f{return v*inverseSqrt(max(dot(v,v),1e-20));}
${STREET_WGSL}
${WINDOW_WGSL}
fn paneSky(r:vec3f,skyTop:vec3f,skyLow:vec3f,unit:vec2f)->vec3f{return mix(skyLow,skyTop,sqrt(clamp(r.y,0.,1.)))/unit.x;}
fn paneUnit(night:vec3f,unit:vec2f)->f32{return mix(unit.x,unit.y,smoothstep(.04,.40,night.x));}
fn paneLights(sunDir:vec3f,sun:vec3f,night:vec3f,unit:vec2f){
 g.world=mat4x4f(vec4f(1.,0.,0.,0.),vec4f(0.,1.,0.,0.),vec4f(0.,0.,1.,0.),vec4f(0.,0.,0.,1.));
 g.sun=vec4f(sunDir,0.);g.sunColor=vec4f(sun/unit.x,0.);material.colorRough=vec4f(night,0.);
}
fn paneGlass(at:vec3f,d:vec3f,n:vec3f,skyTop:vec3f,skyLow:vec3f,ground:vec3f,night:vec3f,unit:vec2f)->vec4f{
 let r=reflect(d,n);let cv=clamp(dot(-d,n),0.,1.);let day=1.-smoothstep(.04,.40,night.x);
 let sky=paneSky(normalize(vec3f(r.x,max(.001,r.y),r.z)),skyTop,skyLow,unit);
 let street=streetReflection(at,n,r,cv,sky);
 let f=.04+.96*pow(1.-cv,5.);
 let env=mix(ground/unit.x,sky,smoothstep(-.19,.035,r.y))*unit.x/paneUnit(night,unit);
 return mix(vec4f(env*f,1.-f),street,day);
}`;
const shared = wgsl(PANE_WGSL);
// → [colour through and in the glass, 1 when it is a shutter to be lit] [the shutter's colour, 0] …
const paneSurface = wgslFn(/* wgsl */`
fn labPane(uv:vec2f,key:f32,ink:vec3f,rel:vec3f,foot:vec3f,normal:vec3f,px:f32,sunDir:vec3f,sun:vec3f,skyTop:vec3f,skyLow:vec3f,ground:vec3f,night:vec3f,unit:vec2f)->mat4x4<f32>{
 paneLights(sunDir,sun,night,unit);
 let d=safeNorm(rel);let n0=safeNorm(normal);let n=faceForward(n0,d,n0);let t=safeNorm(cross(vec3f(0.,1.,0.),n));
 let sU=select(-1.,1.,dot(t,dpdx(rel))*dpdx(uv.x)+dot(t,dpdy(rel))*dpdy(uv.x)>=0.);
 var v:Out;v.uv=uv;v.key=u32(key+.5);v.a=ink;
 let w=ownWindow(v,rel,n,sU,px);
 let gl=paneGlass(foot,d,n,skyTop,skyLow,ground,night,unit);
 let seen=(w.col*gl.w+gl.rgb)*paneUnit(night,unit);
 return mat4x4<f32>(vec4f(seen,select(0.,1.,w.lit)),vec4f(w.albedo,0.),vec4f(0.),vec4f(0.));
}`, [shared]);
const insideSurface = wgslFn(/* wgsl */`
fn labShopInside(base:vec3f,lamp:vec3f,behind:f32,rel:vec3f,foot:vec3f,front:vec3f,sunDir:vec3f,sun:vec3f,skyTop:vec3f,skyLow:vec3f,night:vec3f,unit:vec2f)->vec3f{
 paneLights(sunDir,sun,night,unit);
 let glow=lamp*night.y;let d=safeNorm(rel);let n=safeNorm(front);let cv=dot(-d,n);let day=night.y*(1.-smoothstep(.04,.40,night.x));
 var add=vec4f(glow,0.);
 if(day>0.&&cv>.02&&behind>0.){
  let at=foot-d*(behind/cv);let r=reflect(d,n);
  let gl=streetReflection(at,n,r,cv,paneSky(normalize(vec3f(r.x,max(.001,r.y),r.z)),skyTop,skyLow,unit));
  let tube=smoothstep(1.,2.,glow.r);let through=mix(.42,.13,smoothstep(-.08,.20,r.y));
  add=vec4f(mix(glow,glow*mix(through,.7,tube)*gl.w+gl.rgb,day),day*(1.-through*gl.w));
 }
 return base*(1.-add.w)+add.rgb*paneUnit(night,unit);
}`, [shared]);

export function paneNodes(shader, kind, live, instanceMatrixFor) {
  // Packed: a house in a city also carries its district's and its street's rules, and the card passes at most sixteen
  // values from vertex to pixel. own: the house's number, its metre, and how much of it shows (shader.paneShown, a caller's
  // rule for changing forms: 0…1); a, b: a direction and a place, each with a spare number beside it.
  const place = (builder, facing, spare) => {
    const own = instanceMatrixFor(builder), at = own ? modelWorldMatrix.mul(own) : modelWorldMatrix, metre = at.element(1).xyz.length();
    const key = attribute('aPaneKey', 'float'), turn = v => mat3(at).mul(v).div(metre), shown = shader.paneShown?.(at);
    const house = varying(vec3(key, metre, shown ?? 1)).setInterpolation('flat');
    // (below nought: another form shows that much of it, and these are the pixels it leaves)
    if (shown) { const grain = fract(fract(dot(screenCoordinate.xy.add(31), vec2(.06711056, .00583715))).mul(52.9829189));
      house.z.greaterThanEqual(0).and(grain.greaterThanEqual(house.z)).or(grain.lessThan(house.z.negate())).discard(); }
    const a = vec4(turn(facing), spare[0]).toVarying(), b = vec4(turn(positionGeometry).add(vec3(key.mod(97).mul(7.3), 0, key.mod(89).mul(5.9))), spare[1]).toVarying();
    return { key: house.x, metre: house.y, facing: a.xyz, foot: b.xyz, spare: vec2(a.w, b.w),
      rel: cameraWorldMatrix.mul(vec4(positionView, 0)).xyz.div(house.y) }; // (from the view's own position: small numbers, so a close window does not shake)
  };
  const light = U => ({ sunDir: live(U, 'uPaneSunDir', 'vec3'), sun: live(U, 'uPaneSun', 'vec3'), skyTop: live(U, 'uPaneSkyTop', 'vec3'), skyLow: live(U, 'uPaneSkyLow', 'vec3'), night: live(U, 'uPaneNight', 'vec3'), unit: live(U, 'uPaneUnit', 'vec2') });
  if (kind === 'inside') {
    shader.mapNodes('light', (U, out, builder) => { const p = place(builder, vec3(0, 0, 1), [attribute('aBehind', 'float'), 0]);
      return vec4(insideSurface({ base: out.rgb, lamp: attribute('aGlow', 'vec3'), behind: p.spare.x, rel: p.rel, foot: p.foot, front: p.facing, ...light(U) }), out.a); });
    return;
  }
  let pane = null; // (made with the colour, used again after the lights: both stages run in one build, colour first)
  shader.mapNodes('colour', (U, builder) => {
    const uv = attribute('aPane', 'vec2'), p = place(builder, normalGeometry, [uv.x, uv.y]), px = positionView.z.negate().mul(2).div(cameraProjectionMatrix.element(1).y.mul(screenSize.y).mul(p.metre));
    pane = paneSurface({ uv: p.spare, key: p.key, ink: stock('color', 'vec3'), rel: p.rel, foot: p.foot, normal: p.facing, px, ...light(U), ground: live(U, 'uPaneGround', 'vec3') }).toVar();
    diffuseColor.rgb.assign(pane.element(1).xyz);
  });
  shader.mapNodes('light', (U, out) => { const seen = pane.element(0); return vec4(mix(seen.xyz, out.rgb, seen.w), out.a); }); // (not select: a branch would hold the lights' own variables)
}
