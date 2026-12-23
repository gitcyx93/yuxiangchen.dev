// WebGPU uses a zero-to-one clip depth and top-left texture coordinates.
import { DepthTexture, Matrix4, RenderTarget, Vector2, Vector3 } from 'three';
import { abs, Break, clamp, cos, cross, dot, float, fract, If, int, ivec2, Loop, max, min, mix, sin, smoothstep, sqrt, texture, textureLoad, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import { QUALITY_BUILD } from './quality.js';
import { bottomLeftUV, MapColourPass } from './map-post-nodes.js';
import { ringShare, SUN_SOFT } from './sun-soft.js';

export function mapViewPosition(uv, depth, inverseProjection) {
  const clip=vec4(bottomLeftUV(uv).mul(2).sub(1),depth,1);
  const view=inverseProjection.mul(clip).toVar();
  return view.xyz.div(view.w);
}

export function groundUniforms() {
  const values = { uProj:new Matrix4(), uInvProj:new Matrix4(), uSun:new Vector3(), uPx:new Vector2(),
    uK:0, uAo:0, uRadius:0, uContact:0, uReach:0, uThick:1, uShade:new Vector3(), uRange:0, uPivot:1, uColour:1,
    uViewToWorld:new Matrix4(), uSunMatrix:new Matrix4(), uSunInverse:new Matrix4(), uSunRes:1, uSunWide:1, uSunDeep:1, uSky:0, uSkyReach:.01 };
  return Object.fromEntries(Object.entries(values).map(([name,value]) => [name,uniform(value)]));
}

// A cached shadow map keeps its projection. Do not invert the same matrix
// on every display frame; compare values because Three mutates it in place.
export function updateSkyShadowMatrix(u,matrix) {
  const target=u.uSunMatrix.value;
  if(target.equals(matrix))return false;
  target.copy(matrix);u.uSunInverse?.value.copy(matrix).invert();
  return true;
}

// The sun's depth picture, for the sky's share under things (near-light.js updateGroundUniforms sets it each frame; until the
// first shadow is drawn a blank one stands in, of the same kind so the shader's binding never changes).
// (the copies a shader takes of this node read its value, so setting it here reaches every pass built from it)
// (a single-sample target of its own, as the sun's is: a loose depth texture would be declared with the screen's samples)
const blankDepth = new RenderTarget(1, 1, { depthTexture: new DepthTexture(1, 1), samples: 1 }).depthTexture;
export const SUN_DEPTH = { blank: blankDepth, node: textureLoad(blankDepth), set(t) { const v = t || blankDepth; if (this.node.value !== v) this.node.value = v; } };
const sunDepth = () => SUN_DEPTH.node;

// How much of the sky a point has lost to what stands over it (12-09 b4-shadow; 12-09 b5-shadow, second round). The map's
// own sun depth picture already holds every house, tree, crown and bank round the view. Measure offsets and
// the surface normal in the sun's orthogonal axes, in map units, not just differences of depth.
// Round the point, on DIRS directions in the sun's picture and STEPS steps out to uSkyReach (map units), each point found
// counts by how steeply it stands over the point's own surface (the sine of its elevation above that surface, so a lot or
// a slope never shades itself) while it is within the reach along that surface; their mean × GAIN is the sky lost. Under a
// crown the crown stands over the point on most of the disk (a dark pool about a crown and its slant across, soft toward
// its rim); at a wall's foot and under the eaves the house does on its side; out in the open nothing.
// Why a share of the disk and not each direction's highest point: the sun sees only the sunward faces, so a wall turned
// from the sun is never in its picture; a horizon per direction found the house on one or two of eight and the wall's
// foot came out ×0.9 (measured, b5-shadow it3/it4). The first round counted the cells nearer the sun than the point's
// plane, which read the cast shadow a second time.
// It is fixed to the ground, not to the screen (the sun's picture snaps to its own cells as the view pans, and the
// directions are the same everywhere, never jittered), so it does not crawl and is the same picture on a redraw.
// Lit or in shade: the study's ambient occlusion also holds the direct sun at 60–100%, so where the sun's picture shows
// the point itself lit, it takes SUNLIT of the darkening (the sun at full on open ground beside a wall keeps its value).
// P, n: the point and its facing, camera space. fade: the reach's share where a point stops counting; GAIN and fade set
// by eye against the target (its tree pools about .45–.55 of the sunlit grass beside them in sRGB luminance, sampled).
const SKY = Object.freeze({ dirs: QUALITY_BUILD.skyDirs, steps: QUALITY_BUILD.skySteps, crease: .08, sunlit: .4, grazing: .1, fade: [1, 2], gain: 2.2 });
SUN_SOFT.rings = SKY.steps;
function skyCover(P, n, u) {
  const world = u.uViewToWorld.mul(vec4(P, 1)).xyz.toVar(), s = u.uSunMatrix.mul(vec4(world, 1));
  const st = vec2(s.x, s.y.oneMinus()).toVar(), z = s.z.toVar();
  const inside = smoothstep(0, .04, min(min(st.x, st.y), min(st.x.oneMinus(), st.y.oneMinus()))).mul(z.lessThan(1).select(1, 0)).toVar();
  // The sun taps are textureLoad only. Skip them at exactly zero coverage,
  // keeping the original normalization path for degenerate surface normals.
  const result = float(0).toVar();
  If(inside.equal(0).and(dot(n,n).greaterThan(0)).not(), () => {
    result.assign(traceSkyCover(P, n, u, st, z, inside));
  });
  return result;
}
function traceSkyCover(P, n, u, st, z, inside) {
  const depth = sunDepth(), res = u.uSunRes;
  const facing = n.mul(dot(n, P).lessThan(0).select(1, -1)); // (toward the camera, whichever way the depth's cross product turned)
  // Rotate the normal once instead of transforming all 32 neighbours back
  // to world space. The inverse columns span the square map and depth range.
  const scale = vec3(u.uSunWide, u.uSunWide, u.uSunDeep);
  const worldNormal = u.uViewToWorld.mul(vec4(facing, 0)).xyz.toVar();
  const axis = i => dot(worldNormal, u.uSunInverse.element(i).xyz);
  const lightNormal = vec3(axis(0), axis(1), axis(2)).div(scale).normalize().toVar();
  const centre = ivec2(st.mul(res)).toVar(), last = ivec2(int(res).sub(1));
  const reach = u.uSkyReach, step = reach.div(u.uSunWide).toVar(); // the reach as a share of the sun picture
  // Each place reads the mean depth of the piece of the disk it stands for (sun-soft.js), a channel per ring.
  const offset = (xy, ring) => {
    const at = st.add(xy).clamp(0, 1).toVar(), d = SUN_SOFT.node.sample(at).level(0).element(ring), off = at.sub(st);
    return vec3(off.x, off.y.negate(), d.sub(z)).mul(scale);
  };
  const lost = float(0).toVar();
  const traceDirection = i => {
    const a = (i + .5) * 2 * Math.PI / SKY.dirs, dir = vec2(Math.cos(a), Math.sin(a));
    for (let j = 0; j < SKY.steps; j++) {
      const v = offset(dir.mul(step.mul(ringShare(j, SKY.steps))), j).toVar(), len = v.length().max(1e-5), up = dot(lightNormal, v);
      const rise = up.div(len).sub(SKY.crease).div(1 - SKY.crease).max(0);
      // (how far it stands off along the point's own surface: what the sun sees of a crown is its sunward face, a crown's
      // height up the sun's slant from the ground under it, so the 3-D distance would drop the very crown overhead)
      const off = len.mul(len).sub(up.mul(up)).max(0).sqrt();
      lost.addAssign(rise.mul(smoothstep(reach.mul(SKY.fade[0]), reach.mul(SKY.fade[1]), off).oneMinus()));
    }
  };
  // Every contribution is nonnegative. Test the original clamp, not a
  // rounded threshold: once saturated the last two directions cannot matter.
  const coverage = () => lost.div(SKY.dirs * SKY.steps).mul(SKY.gain).min(1);
  const split = SKY.dirs - 2;
  for (let i = 0; i < split; i++) traceDirection(i);
  If(coverage().lessThan(1), () => {
    for (let i = split; i < SKY.dirs; i++) traceDirection(i);
  });
  // The centre lookup only modulates existing cover; open sky needs none.
  const cover = coverage().mul(inside).mul(u.uSky).toVar();
  If(cover.notEqual(0), () => {
    const own = textureLoad(depth, clamp(centre, ivec2(0), last)).x;
    const cell = u.uSunWide.div(res), lit = smoothstep(cell, cell.mul(2.5), z.sub(own).mul(u.uSunDeep)).oneMinus()
      // (a surface turned from the sun has no direct sun to hold, however near it lies to what the sun sees: without this
      // a wall in its own shade came out in bright patches wherever little stood between it and the sun)
      .mul(smoothstep(0, SKY.grazing, dot(facing, u.uSun)));
    cover.mulAssign(mix(1, SKY.sunlit, lit));
  });
  return cover;
}

// The scene's depth is read nearest-texel. A point between two depth texels
// (every centre of a half- or quarter-size pass lies exactly on a full-size
// texel edge) gets the depth of whichever texel rounding picks, so the point
// rebuilt at the unsnapped place stood half a row off the ground: on flat
// land whole rows of normals tilted and the corner term drew screen-wide
// dark lines. Rebuild every point at the centre of the texel actually read.
export const depthTexelCentre=(p,px)=>p.div(px).floor().add(.5).mul(px);

function groundSurface(depth,st,u,centreDepth){
    const px=u.uPx;
    const at = p => { const q=depthTexelCentre(p,px).toVar(); return mapViewPosition(q,depth.sample(q).r,u.uInvProj); };
    // Reuse the sky test's sample; depth.sample(st) would clone the texture node.
    const P=mapViewPosition(st,centreDepth,u.uInvProj).toVar(), dx=vec2(px.x,0), dy=vec2(0,px.y);
    const r=at(st.add(dx)).sub(P), l=P.sub(at(st.sub(dx)));
    const up=at(st.sub(dy)).sub(P), down=P.sub(at(st.add(dy)));
    const surface=cross(abs(r.z).lessThan(abs(l.z)).select(r,l),abs(up.z).lessThan(abs(down.z)).select(up,down));
    const n=surface.div(max(surface.length(),1e-8)).toVar();
    return {at,P,n};
}

// How closed in a point is by what the picture shows round it, within uRadius: a spiral of taps turned per pixel.
// On the coarse grid of the close view there are four times the taps for a quarter of the pixels: the same reads as eight
// at half size, and a quarter of their grain (eight drew faint slanting lines over plain shaded walls).
export const CORNER_TAPS=Object.freeze({near:8,coarse:32});
const interleaved=p=>fract(fract(dot(p,vec2(.06711056,.00583715))).mul(52.9829189));
function cornerCover(st,{at,P,n},u,taps,p=bottomLeftUV(st).div(u.uPx)) {
  const px=u.uPx,toUV=u.uProj.element(1).y.div(max(.00001,P.z.negate())).mul(.5),cover=float(0).toVar();
  If(u.uAo.notEqual(0),()=>{
    const jitter=interleaved(p).toVar(),corner=float(0).toVar();
    const tap=i=>{
      const theta=jitter.add(float(i)).mul(2.39996323),radius=sqrt(float(i).add(.5).div(taps)).mul(u.uRadius).mul(toUV);
      const delta=at(st.add(vec2(cos(theta).mul(px.x.div(px.y)),sin(theta).negate()).mul(radius))).sub(P).toVar();
      const len=delta.length().add(.000001).toVar();
      corner.addAssign(max(0,dot(n,delta).div(len).sub(.18)).mul(smoothstep(u.uRadius,u.uRadius.mul(2.5),len).oneMinus()));
    };
    if(taps>8)Loop(taps,({i})=>tap(i));else for(let i=0;i<taps;i++)tap(i);
    cover.assign(min(1,corner.mul(2.2/taps)).mul(u.uAo));
  });
  return cover;
}
// the corners and the sky's share as one darkening
const bothCovers=(corner,sky)=>corner.oneMinus().mul(sky.oneMinus()).oneMinus();

export function groundOcclusion(depth, st, u, resolveSky=null, centreDepth=depth.sample(st).r, withCorners=false) {
    const px=u.uPx,{at,P,n}=groundSurface(depth,st,u,centreDepth);
    const toUV=u.uProj.element(1).y.div(max(.00001,P.z.negate())).mul(.5);
    const pixel=px.y.div(toUV), jitter=interleaved(bottomLeftUV(st).div(px));
    // (withCorners: resolveSky's coarse grid already holds the corners, from more taps; see skyQuarterPass)
    const corner=float(0).toVar(), shadow=float(0).toVar(), facing=smoothstep(.02,.3,dot(n,u.uSun));
    const from=P.add(n.mul(pixel.mul(1.5)));
    if(!withCorners)corner.assign(cornerCover(st,{at,P,n},u,CORNER_TAPS.near));
    If(facing.greaterThan(0).and(u.uContact.notEqual(0)),()=>{
      Loop(8,({i})=>{
        const t=jitter.add(float(i)).div(8), q=from.add(u.uSun.mul(t).mul(u.uReach)), clip=u.uProj.mul(vec4(q,1));
        const coord=clip.xy.div(clip.w).mul(vec2(.5,-.5)).add(.5);
        If(coord.lessThan(0).any().or(coord.greaterThan(1).any()),()=>{ Break(); });
        const over=at(coord).z.sub(q.z);
        If(over.greaterThan(pixel.mul(1.2)).and(over.lessThan(u.uReach.mul(u.uThick))),()=>{
          // Ray strength decreases with t, so its first hit is also its maximum.
          shadow.assign(t.mul(.75).oneMinus());
          Break();
        });
      });
    });
    const sky=float(0).toVar();
    // The disabled term was multiplied by zero *after* tracing every sky
    // tap. Branch on the uniform before touching the depth map instead.
    if(withCorners)sky.assign(resolveSky(st,P,n,at));
    else If(u.uSky.notEqual(0),()=>{sky.assign(resolveSky?resolveSky(st,P,n):skyCover(P,n,u));});
    return corner.oneMinus().mul(shadow.mul(facing).mul(u.uContact).oneMinus()).mul(sky.oneMinus()).oneMinus().mul(u.uK);
}

// How alike two facings must be (the cosine between them) for the close view to borrow a coarse texel's sky.
export const NORMAL_PASS=[.9,.97];
// Same world-space taps and coefficients as skyCover. Only sample them on
// a coarser grid; joint depth filtering prevents borrowing across silhouettes.
// corners: hold the corners' darkening too (the close view, resolved by facing).
export function skyQuarterPass(depthTexture,u,corners=false){
  return new MapColourPass(({tDiffuse})=>{
    const st=depthTexelCentre(tDiffuse.uvNode,u.uPx),depth=texture(depthTexture,st),out=vec4(0).toVar();
    const centreDepth=depth.r.toVar();
    If(centreDepth.lessThan(1),()=>{
      const surface=groundSurface(depth,st,u,centreDepth),{P,n}=surface;
      // (z, w: its facing's x and y, for the close view's resolve; P.z < 0 marks a texel that holds a point)
      const f=facingCamera(n,P);
      const sky=float(0).toVar();
      If(u.uSky.notEqual(0),()=>{sky.assign(skyCover(P,n,u));});
      // (turned per coarse pixel, four full-size ones wide)
      const cover=corners?bothCovers(cornerCover(st,surface,u,CORNER_TAPS.coarse,bottomLeftUV(st).div(u.uPx).mul(.25).floor()),sky):sky;
      out.assign(vec4(cover,P.z,f.x,f.y));
    });
    return out;
  },u);
}
// The surface's facing turned toward the camera (P: the point, camera space).
const facingCamera=(n,P)=>n.mul(dot(n,P).lessThan(0).select(1,-1));
// byNormal: also weigh each coarse texel by how near its facing is to this pixel's (the close view, where a crown or a
// wall's face spans few coarse texels); off, as from afar, the depth alone.
// surfaceAt: given, the grid holds the corners too, and a pixel with no coarse texel of its own surface works both out itself.
export function resolveQuarterSky(low,size,ready,st,P,n,u,byNormal=false,surfaceAt=null){
  const result=float(0).toVar();
  If(ready.greaterThan(0),()=>{
    const at=st.mul(size).sub(.5).toVar(), cell=ivec2(at.floor()).toVar(), f=at.fract().toVar();
    const sum=float(0).toVar(), weight=float(0).toVar();
    const depth=P.z.abs();
    // A fraction of the world footprint of the coarse pixel plus the fp16
    // rounding bound. No change to the sky reach or shadow coefficients.
    const tolerance=depth.mul(u.uPx.y.mul(8).div(u.uProj.element(1).y.abs().max(.0001)).add(.001)).max(1e-5);
    const facing=byNormal?facingCamera(n,P).toVar():null;
    for(let j=0;j<2;j++)for(let i=0;i<2;i++){
      const texel=textureLoad(low,clamp(cell.add(ivec2(i,j)),ivec2(0),ivec2(size).sub(1))).toVar();
      let pass=smoothstep(tolerance,tolerance.mul(2),texel.y.sub(P.z).abs()).oneMinus();
      if(byNormal){
        const other=vec3(texel.z,texel.w,float(1).sub(texel.z.mul(texel.z)).sub(texel.w.mul(texel.w)).max(0).sqrt());
        pass=pass.mul(smoothstep(NORMAL_PASS[0],NORMAL_PASS[1],dot(other,vec3(facing.x,facing.y,facing.z.abs()))));
      }
      const w=(i?f.x:f.x.oneMinus()).mul(j?f.y:f.y.oneMinus()).mul(pass).mul(texel.y.lessThan(0).select(1,0));
      sum.addAssign(texel.x.mul(w));weight.addAssign(w);
    }
    If(weight.greaterThan(.001),()=>{result.assign(sum.div(weight));}).Else(()=>{
      const sky=float(0).toVar();
      If(u.uSky.notEqual(0),()=>{sky.assign(skyCover(P,n,u));});
      result.assign(surfaceAt?bothCovers(cornerCover(st,{at:surfaceAt,P,n},u,CORNER_TAPS.near),sky):sky);
    });
  });
  return result;
}

export function applyGroundColour(src, dark, u) {
    const lum=vec3(.2126,.7152,.0722);
    let col=src.rgb.div(max(src.a,.0001)).mul(mix(vec3(1),u.uShade,src.a.greaterThan(0).select(dark,0)));
    col=col.mul(mix(1,max(dot(col,lum),.001).div(u.uPivot).pow(u.uRange.negate()),u.uK));
    const light=dot(col,lum);
    col=mix(vec3(light),col,mix(1,u.uColour,u.uK)).add(vec3(.016,.0128,.0078).mul(u.uK).mul(smoothstep(0,.25,light).oneMinus()));
    return src.equal(src).all().select(vec4(col.mul(src.a),src.a),vec4(0));
}

export function groundColourPass(depthTexture) {
  return new MapColourPass(u => {
    const st=uv().flipY(), depth=texture(depthTexture,st);
    const centreDepth=depth.r.toVar(), dark=groundOcclusion(depth,st,u,null,centreDepth);
    return applyGroundColour(u.tDiffuse.toVar(),centreDepth.lessThan(1).select(dark,0),u);
  },groundUniforms());
}
