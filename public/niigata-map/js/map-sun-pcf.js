import { Fn, If, add, clamp, float, floor as floorOf, ivec2, max, min, reference, renderGroup, step, texture, textureLoad, vec2, vogelDiskSample } from 'three/tsl';
import { SUN_COARSE, EPS, coarseTexture } from './sun-coarse.js';
import { ART } from './art.js';
import { QUALITY_BUILD } from './quality.js';

// r186 rotates these five PCF taps with gl_FragCoord/screenCoordinate. For a
// panned camera that makes the *same world-space penumbra* pick different taps
// even on an unchanged depth map. Keep the tap distribution/radius/hardware PCF,
// but use the same disk orientation everywhere on the map, including after orbit.
//
// The model (art.js, 12-09 b4-shadow): a soft sun. The study's sun shadow looks for what casts it on a 0.586 m disk and
// is the softer the farther the shadow lies from its caster (its larger shadows: three maps of 1024², this edge rule).
// The map keeps its one shadow map (scene.js: it follows the view in steps) and takes the edge rule over:
//   · search: first look for casters on a disk of the study's 0.586 m (a house is about .1 map units for its 7 m, so
//     .0084 here; never under two texels of the map in view), and take their mean height over the ground;
//   · spread: the edge's radius grows with that gap, perUnit of it (set so a crown's underside 7 m up, the gap of a tree,
//     gets the study's 0.586 m; a wall's foot stays crisp), within [min, max] map units, never under minTexels texels;
//   · taps: the edge is filtered with this many fixed (never rotated, so a still edge never crawls) compare taps,
//     each the hardware's own 2×2 filter; 5 before, whose steps read as a grainy rim round every crown (B2-TREE).
// The classic map (not the model) keeps the five taps on shadow.radius as before. WebGL has its own GLSL (scene.js).
// (12-09, b5-shadow: the target picture's crown shadows are soft across most of their width, a pool and not a print of the
// crown; the edge now grows about half again as fast with the gap and may reach 1.7 times the study's disk, the search as
// wide, to find the crown from the far side of its pool. Twice as fast was tried: the long thin shadows of poles and
// terrace edges at a low sun washed out. Set by eye against the target; the study's 0.586 m stays the near edge's.)
export const SUN_SOFT = Object.freeze({ search: .014, perUnit: .12, min: .0012, max: .014, minTexels: 1.6,
  taps: QUALITY_BUILD.shadowTaps, searchTaps: QUALITY_BUILD.shadowSearch });
// (the compare taps reach at most max, or minTexels texels, times the radius scale: what the coarse map must cover)
SUN_COARSE.reach = SUN_SOFT.max; SUN_COARSE.scale = QUALITY_BUILD.shadowRadius;

const classicPCF = ({depthTexture,shadowCoord,shadow,depthLayer})=>{
  const size=reference('mapSize','vec2',shadow).setGroup(renderGroup);
  const radius=reference('radius','float',shadow).setGroup(renderGroup).div(size.x);
  const taps=[];
  for(let i=0;i<5;i++){
    let sample=texture(depthTexture,shadowCoord.xy.add(vogelDiskSample(i,5,0).mul(radius)));
    if(depthTexture.isArrayTexture) sample=sample.depth(depthLayer);
    taps.push(sample.compare(shadowCoord.z));
  }
  return add(...taps).mul(.2);
};

function blockerGap({depthTexture,shadowCoord,shadow,depthLayer},size,texel,reversed){
  const near=reference('camera.near','float',shadow).setGroup(renderGroup), far=reference('camera.far','float',shadow).setGroup(renderGroup);
  const depthSpan=far.sub(near);
  // 1. the casters round this point: their mean depth (light space is orthographic, so depth is a straight distance)
  const searchTexels=max(float(SUN_SOFT.search),texel.mul(2)).div(texel);
  const centre=ivec2(shadowCoord.xy.mul(size)).toVar(), last=ivec2(size.sub(1));
  let found=float(0), sum=float(0);
  for(let i=0;i<SUN_SOFT.searchTaps;i++){
    const r=Math.sqrt((i+.5)/SUN_SOFT.searchTaps), a=i*2.39996323;
    let d=textureLoad(depthTexture,clamp(centre.add(ivec2(vec2(Math.cos(a)*r,Math.sin(a)*r).mul(searchTexels))),ivec2(0),last));
    if(depthTexture.isArrayTexture) d=d.depth(depthLayer);
    // r186 shares a single binding for the depth loads and the comparisons.
    // This branch is emitted first, so its raw load owns that binding. Mark
    // the sampler as comparison-capable without turning the load into a tap.
    d.isSampleCompare = () => true;
    // (a caster, not the receiver's own surface tilted to the light: more than its distance over it, as from a lot or a slope)
    // Finite depth texels: 1-step(distance, threshold) is exactly the
    // strict comparison (ties do not block). Share one scalar mask instead
    // of emitting two conditional branches for each individual depth read.
    const z=d.x.toVar(), distance=shadowCoord.z.sub(z).mul(reversed?-1:1).mul(depthSpan);
    const blocks=step(distance,searchTexels.mul(texel).mul(r*1.5).add(.002)).oneMinus().toVar();
    found=found.add(blocks); sum=sum.add(z.mul(blocks));
  }
  return found.greaterThan(0).select(shadowCoord.z.sub(sum.div(max(found,1))).abs().mul(depthSpan),0);
}

// 0. One read of the coarse depth map (sun-coarse.js): before every caster the filter could reach, lit (1); behind every
// one, shadowed (0); else -1, the full filter below. Off (-1) while the coarse map is not valid for this depth map.
function coarseState({depthTexture,shadowCoord,shadow,depthLayer},size,reversed){
  const state=float(-1).toVar();
  if(!SUN_COARSE.on||depthTexture.isArrayTexture||!shadow?.mapSize)return state;
  const atlas=coarseTexture(shadow.mapSize.x), cell=SUN_COARSE.cell;
  If(cell.greaterThan(0),()=>{
    const c=clamp(ivec2(floorOf(shadowCoord.xy.mul(size).div(cell))),ivec2(0),ivec2(SUN_COARSE.side.sub(1)));
    const range=textureLoad(atlas,c).xy.toVar(), z=shadowCoord.z;
    // (compare passes, lit, where z <= depth; reversed depth where z >= depth)
    const lit=reversed?z.greaterThanEqual(range.y.add(EPS)):z.lessThanEqual(range.x.sub(EPS));
    const dark=reversed?z.lessThan(range.x.sub(EPS)):z.greaterThan(range.y.add(EPS));
    state.assign(lit.select(float(1),dark.select(float(0),float(-1))));
  });
  return state;
}

const softPCF = (inputs,builder)=>{
  const {depthTexture,shadowCoord,shadow,depthLayer}=inputs;
  const size=reference('mapSize','vec2',shadow).setGroup(renderGroup);
  const quick=coarseState(inputs,size,!!builder?.renderer?.reversedDepthBuffer), result=float(0).toVar();
  If(quick.greaterThanEqual(0),()=>{result.assign(quick);}).Else(()=>{result.assign(softFilter(inputs,builder,size));});
  return result;
};
const softFilter = (inputs,builder,size)=>{
  const {depthTexture,shadowCoord,shadow,depthLayer}=inputs;
  const half=reference('camera.right','float',shadow).setGroup(renderGroup);
  const span=half.mul(2), texel=span.div(size.x);
  // 2. When the texel floor already covers even the widest penumbra, the
  // blocker search cannot change the radius. Branch on light uniforms ONLY:
  // skip all 12 depth loads together, keeping the same hardware PCF below.
  const floor=texel.mul(SUN_SOFT.minTexels).toVar(), width=float(floor).toVar();
  If(floor.lessThan(SUN_SOFT.max),()=>{
    const gap=blockerGap(inputs,size,texel,!!builder?.renderer?.reversedDepthBuffer);
    width.assign(max(clamp(gap.mul(SUN_SOFT.perUnit),SUN_SOFT.min,SUN_SOFT.max),floor));
  });
  const radius=width.div(span).mul(QUALITY_BUILD.shadowRadius);
  // 3. the filter itself
  const taps=[];
  for(let i=0;i<SUN_SOFT.taps;i++){
    let sample=texture(depthTexture,shadowCoord.xy.add(vogelDiskSample(i,SUN_SOFT.taps,0).mul(radius)));
    if(depthTexture.isArrayTexture) sample=sample.depth(depthLayer);
    taps.push(sample.compare(shadowCoord.z));
  }
  return add(...taps).mul(1/SUN_SOFT.taps);
};

export const mapSunPCF = Fn((inputs,builder)=>ART.model?softPCF(inputs,builder):classicPCF(inputs));

export function stableMapShadowChunk(chunk) {
  // Only the 2D PCF branch; leave cube/point lights and all other filters alone.
  const start=chunk.indexOf('float getShadow( sampler2DShadow');
  const end=chunk.indexOf('shadow = (',start);
  if(start<0||end<start)throw Error('地图太阳阴影着色器版本不匹配');
  return chunk.slice(0,start)+chunk.slice(start,end).replace('interleavedGradientNoise( gl_FragCoord.xy ) * PI2','0.0')+chunk.slice(end);
}
