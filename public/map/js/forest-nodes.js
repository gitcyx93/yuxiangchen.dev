import { SNOW_PARTIAL, SNOW_LOOK, SNOW_SHADE_GREY, WINTER_TREE, WINTER_LAND, WINTER_FAR, WINTER_MERGE, bareSpindle, snowCover } from './snow-cover.js';
const treeSnow=SNOW_LOOK.on?[SNOW_LOOK.cool?SNOW_LOOK.shade.map(v=>v*SNOW_LOOK.lit):[0,1,2].map(()=>SNOW_SHADE_GREY*SNOW_LOOK.lit),[SNOW_LOOK.lit,SNOW_LOOK.lit,SNOW_LOOK.lit]]:[[.55,.62,.78],[1,.98,.93]]; // (the snow's colour turned from the light and toward it: snow-cover.js)
import { winterFarWood } from './ground-blend-nodes.js';
import { mapAttribute as attribute } from './map-vertex-input.js';
import { LOOK_COST } from './look-cost.js';
import { WOOD_ATTRIBUTES,WOOD_MASS } from './forest-cell-cache.js';
export { WOOD_MASS };
// The three nearest hemi-octahedral views carry object-space normals and
// coverage. Sample the atlas in the same frame used when the species was baked.
import { CustomBlending, DoubleSide, OneFactor, OneMinusDstAlphaFactor, PCFShadowMap, Vector2, Vector3, Vector4, ZeroFactor } from 'three';
import { MeshBasicNodeMaterial, StorageBufferAttribute } from 'three/webgpu';
import { Fn, If, abs, atan, cameraPosition, cameraWorldMatrix, clamp, cos, cross, dot,
  float, floor, fract, fwidth, length, lightShadowMatrix, max, min, mix, nodeObject, normalWorld, normalize, positionGeometry, positionWorld, pow, reference, screenCoordinate, shadowPositionWorld,
  renderGroup, sign, sin, smoothstep, step, texture, uniform, varying, vec2, vec3, vec4, wgslFn, storage, instanceIndex, uint } from 'three/tsl';
import { live } from './map-material-nodes.js';
import { TREE_LOD, TREE_CLOSE } from './nature-species.js';
import { ART, TREE_LOOK } from './art.js';
export { TREE_LOOK };
import { CROWN_LIGHT } from './look-wgsl/tables.js';
import { MAP_FOREST_CROWN_WGSL } from './look-wgsl/crown.wgsl.js';
import { MAP_FOREST_HUE_WGSL,MAP_FOREST_MUTED_WGSL,MAP_FOREST_LIT_WGSL,MAP_FOREST_WRAP_WGSL } from './look-wgsl/forest.wgsl.js';
const sharedForestHue=wgslFn(MAP_FOREST_HUE_WGSL),sharedForestMuted=wgslFn(MAP_FOREST_MUTED_WGSL),
  sharedForestLit=wgslFn(MAP_FOREST_LIT_WGSL),sharedForestWrap=wgslFn(MAP_FOREST_WRAP_WGSL),sharedCrown=wgslFn(MAP_FOREST_CROWN_WGSL);
const webGPUNode=(native,fallback)=>Fn(([],builder)=>builder.renderer.backend?.isWebGPUBackend?native():fallback())();
import { PLACE_SCENES } from './near-scenes.js';
import { cloudSunlightAt } from './cloud-shade-node.js';
import { TREE_LOT, TREE_THINNING, PIXELS } from './show-law.js';
import { FAR_VIEW, farMix, farWood, farWeight } from './far-view.js';
import { GREENS } from './greens.js';
import { bloomed, toned, woodTone } from './greens-nodes.js';
import { FAR_DETAIL } from './far-detail.js';

const noise = (x,y) => fract(fract(dot(floor(screenCoordinate.xy).add(vec2(x,y)),vec2(.06711056,.00583715))).mul(52.9829189));
const rotate = (p,c,s) => vec3(c.mul(p.x).add(s.mul(p.z)),p.y,c.mul(p.z).sub(s.mul(p.x)));
const basis = n => {
  const up = n.y.greaterThan(.999).select(vec3(-1,0,0),vec3(0,1,0));
  const right=normalize(cross(up,n)); return [right,cross(n,right)];
};

// Same scene edge as near-scenes.js (including its place-scene feather).
function sceneDistance(p, site) {
  if (!site.polygon) return p.distance(vec2(...site.center)).sub(site.radius);
  let nearest = float(1e9), inside = float(1).equal(0);
  const points = site.polygon;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [x,z] = points[i], [qx,qz] = points[j], edge = vec2(qx-x,qz-z), offset = p.sub(vec2(x,z));
    const delta = offset.sub(edge.mul(dot(offset,edge).div(dot(edge,edge)).clamp()));
    nearest = min(nearest,dot(delta,delta));
    const a = p.y.greaterThanEqual(z), b = p.y.lessThan(qz), c = edge.x.mul(offset.y).greaterThan(edge.y.mul(offset.x));
    const crosses = a.and(b).and(c).or(a.not().and(b.not()).and(c.not()));
    inside = crosses.select(inside.not(),inside);
  }
  return nearest.sqrt().mul(inside.select(-1,1));
}

function closeHandoff(range, dist, px, pos) {
  // Match treeClose() in nature-species.js: classic only builds close cards in
  // place scenes. Outside them the near mesh must not yield, even at full reach.
  const cell = floor(pos.mul(997));
  const lot = fract(sin(dot(cell.add(vec2(7,3)),vec2(39.346,11.135))).mul(43758.5453)).mul(.7).add(.15);
  const reach = smoothstep(range.x,max(range.x.add(.00001),range.y),dist).oneMinus();
  let swap = smoothstep(lot.sub(.08),lot.add(.08),reach);
  if (!ART.model) {
    const weight = PLACE_SCENES.reduce((w,site) => site.enabled
      ? max(w,smoothstep(0,site.feather,sceneDistance(pos,site)).oneMinus()) : w,float(0));
    const edge = fract(sin(dot(cell,vec2(12.9898,78.233))).mul(43758.5453)).mul(.9).add(.05);
    swap = swap.mul(smoothstep(max(0,edge.sub(.05)),edge.add(.05),weight));
  }
  return range.y.greaterThan(0).select(swap.mul(smoothstep(...TREE_CLOSE.pixels,px)),0).toVar();
}

function atlasProjection(camera, corner, count) {
  const dir = normalize(vec3(camera.x,max(camera.y,0),camera.z));
  const [right,up]=basis(dir), projected=right.mul(corner.x).add(up.mul(corner.y));
  const ray=normalize(projected.sub(camera)), o=dir.div(dot(dir,dir.sign())), last=count.sub(1);
  const grid=vec2(o.x.add(o.z).add(1),o.z.sub(o.x).add(1)).mul(.5).mul(last);
  const cell=min(floor(grid),last), f=fract(grid);
  const middle=f.x.greaterThan(f.y).select(vec2(1,0),vec2(0,1));
  const weights=[min(f.x.oneMinus(),f.y.oneMinus()),abs(f.x.sub(f.y)),min(f.x,f.y)];
  const coords=[cell,min(cell.add(middle),last),min(cell.add(1),last)].map((tile,i)=>{
    const g=tile.div(last), x=g.x.sub(g.y), z=g.x.add(g.y).sub(1);
    const n=normalize(vec3(x,abs(x).add(abs(z)).oneMinus(),z)), [t,b]=basis(n);
    const hit=camera.sub(ray.mul(dot(camera,n).div(dot(ray,n))));
    const uv=tile.add(clamp(vec2(dot(t,hit),dot(b,hit)).add(.5),0,1)).div(count);
    return varying(vec3(uv,weights[i]));
  });
  return { projected, coords };
}

// ---------- the close form's cards (card-trees.js): their outlines, and the leaves drawn into a leaf cluster ----------
// How a tree's colours are told apart in every form, and how its crown is lit (all forms share TREE_LOOK, so a tree
// keeps its colour as it changes form). hue: in leaf, each broadleaf takes one base colour between a cool and a warm
// green, by the number it carries. shade / sun: what the base colour is multiplied by out of and in the sun.
// The cards add (CARD_LOOK): inside: how dark a card deep in the crown is against one open to the sky; through: light
// seen through the leaves when looking toward the sun; rim: a warm edge where the crown meets the sunlight.
// Round 2 (against the reference picture, where a crown's sunlit side is a light, clear yellow-green and its shade and
// inside deeper and softer): wrap: the crown is lit by the reference's soft wrap S(-.2, 1, N·L) (the game's canopy light,
// study-vegetation 软包裹直射【原】), so most of a crown lies on a gradient between its lit and its shaded side;
// gain: how much lighter the crown's own colour, before shade and sun; conifer: the conifers' colour against that (a
// little darker, so cedar stands read as darker masses in a wood); sat: how much of the colour's saturation is kept;
// slope: how much a far tree (low-poly or picture) is lit by the ground it stands on, so a wood's hillsides keep their
// lit and shaded flanks; farInside: how dark a far tree's underside and inside against its open top (CARD_LOOK.inside for
// the cards; wider here, as a far tree's leaves are no longer drawn and its crowns touch: the dark between them is what
// keeps a wood in masses); other: the gain, saturation and light colours of a crown that is not green (autumn leaves, cherry blossom,
// a bare winter crown; sat, shade and sun are the first round's values), so the round-2 lift of the greens does not wash
// those out; bark: the trunks' colours (dark: cherry, persimmon,
// maple; grey: zelkova, beech, alder; red: cedar, pine), pale and warm as in the reference picture; furrows: how many
// round a trunk, and how dark; grove: trees near one another share a lighter, warmer or a darker, cooler cast, so a
// wood reads as masses from afar (scale: map units⁻¹ of the two layers; light: ± share of brightness; hue: ± warmth).
// shade, sun, gain, conifer, sat, slope, bark and grove are set by eye against the reference picture (round 2), not
// measured from the game.
// The shadow a close tree throws and takes (round 2: in big soft masses, not a speckle): grow: a clump card is drawn
// this much larger into the sun's shadow map, so the clumps close up into one mass (the reference pushes its crown
// cards out along their normals for the shadow, study-vegetation 树冠投影【原】; the share is set by eye); rim: the
// outer share of a clump's disc that casts only now and then, so the shadow map's filter makes a soft edge of it;
// lift: a crown takes the sun's shadow map this far (in tree heights) toward the sun, so its own sunward leaves do not
// shade it; strength: how much of the sunlight a shadow takes from a crown (the reference lets its leaves keep part:
// 亮叶与树内阴影可以并存【原】; the share is set by eye).
// A bare broadleaf in its far forms (round 2: the low-poly and picture trees are now the close tree's full crown, so
// left as they were a winter wood read as a solid brown felt): thin: the share of the crown left out (.55 before);
// haze, tint: the grey-brown it is drawn in, and how far. Set by eye.
// (round 3: a bare wood from afar still read as a brown felt) drop: of the bare broadleaves, the share left out whole
// (each by its own lot) once they are this small on screen (px, the tree's height: [from, fully]), so the snow shows
// between them; snow: how much of the snow beneath a bare far crown shows through its twigs, drawn into its colour (thin,
// as an opacity, shows only with multisampling: the picture's colour replaces, so a bare wood stayed a solid felt; a
// screen-door instead read as a hatching); haze and tint lighter and greyer (.46/.39/.33 and .45 before). Set by eye.
// SKETCH (winter redo, ?snowlook). The winter's broadleaves: half keep a crown, half stand bare, and the snow lies on
// what faces up. From niigata-art-lab-seasons study-vegetation/rules.json: 「冬档可编辑树的有冠/裸枝」 38 / 38 (测, one
// save's sample) and 「冬冠积雪」 Cwinter = mix(C, vec3(.7), smoothstep(0, 1, clamp(N.y, 0, 1))) (原). Which tree keeps
// its crown is by its own lot; `top` is how much of that snow a far crown takes (估: the far forms' normals are coarse).
export const TREE_WINTER = Object.freeze({ crowned: .5, ramp: [0, 1], top: .85 });
// (地面线 12-10, ?snowlook) a bare broadleaf far off, read as a grey-brown mass of twigs rather than a stipple: `twig`
// its colour where no snow lies under it (the haze above is the twigs with the snow showing through: pale, so a bare
// wood in a snowless December looked snowed on); `thin` how much of it is left out, in place of TREE_BARE.thin (.72
// left a screen-door of dots that read as noise). By eye, 编: Tiny Glade's bare trees are branch meshes seen close,
// there is no far form to take a number from.
// (`through`: how far toward the old pale haze it goes where snow lies under it: a little snow seen through the twigs)
// (the close form: `mass`, past this many pixels to one of a bare cluster's fine twigs (cardTwig's 11 a cluster) the net
// aliases into dots, so the cluster is drawn as a whole small ball of twig colour instead, `ball` of its size; `share`
// of the bare clusters are drawn so, where `CARD_LOOK.twigs` of them showed a net)
export const TREE_BARE_LOOK = Object.freeze({ twig: WINTER_TREE.twig, thin: .3, through: .4, mass: .6, ball: .8, share: .45 });
export const TREE_BARE = Object.freeze({ thin: .72, haze: [.52, .48, .45], tint: .55, drop: .42, dropPx: [30, 12], snow: .2 });
// (12-09, b5-shadow) under, top, from: a near crown's own light by height in the tree — its lowest leaves keep `under` of
// their colour, rising to `top` from `from[0]` to `from[1]` of the tree's height, so the underside of a crown reads dark
// and its top light, as in the target picture (its big tree's lowest band of leaves about .65 of its top in sRGB
// luminance, 106 against 164, sampled); on the finished colour with the shadow (aoNode), the near forms only. Set by eye.
export const TREE_SHADOW = Object.freeze({ grow: 1.3, rim: .25, lift: .3, strength: .65, under: .6, top: 1.05, from: [.3, .85] });
// twigs: the share of a bare broadleaf's clumps left as a net of twigs in winter; twigHaze: of the fine twigs drawn in
// such a net, the share left out (round 2: .4 and .3 before, a bare crown read as a dark felt)
export const CARD_LOOK = Object.freeze({ inside: [.44, 1.06], through: .34, rim: .14, twigs: .2, twigHaze: .38,
  // a leaf's length as a share of the tree's height, per tier: how many leaves are drawn across a cluster card (round 2:
  // larger, .043 and .05 before, as the reference picture's leaves are about a twelfth of a crown across; set by eye)
  leaf: [.068, .072, .14],
  // wind (the measured reference): the trunk sways within 2 % of a point's height, the crown within 3 %, and a card
  // turns up to ±0.2 rad on top of that
  wind: { trunk: .02, crown: .03, turn: .2 } });
const PI = Math.PI;
const h1 = p => fract(sin(dot(p,vec2(127.1,311.7))).mul(43758.5453));
const h2 = p => vec2(h1(p),h1(p.add(17.3)));

// ---------- a wood read from afar (round 3): trees merge into clumps, clumps into stands ----------
// Up close every tree is its own; the smaller the trees are on screen, the more a wood reads as clumps of a few trees,
// then as stands, each one rounded mass lit by the sun on one side and dark on the other, with a dark seam where two
// meet (the reference picture's far woods: crowns in clumps, dark gaps between them, sunward flanks light). Each level
// is a fixed pattern of cells over the ground (map units), so zooming only fades a level in or out, nothing moves or pops;
// a tree takes the cell it stands in as a whole (never cut by a seam), the ground under the woods (map-surface-nodes.js)
// the same cells pixel by pixel, so where the trees thin out to the ground's wood colour the pattern carries on.
// levels: cell: across (map units; a tree stands about .05 from the next, so about 5, 16 and 50 trees across);
// merge: the trees' height on screen (px, TREE_SIZE) over which they merge into this level [from, fully];
// lean: how far a cell's rim leans away from the sun (its rounded top); seam: how dark the seam between two cells;
// gap: of the trees standing in a seam, the share left out, so the seam is a real gap down to the dark floor.
// seam: the seam's width as a share of a cell; fine: a level shows only while its cells are this many px across [from,
// fully] (so it fades before it could shimmer); own: the share of a merged tree's own shape kept in its light; tone: the
// share of a merged tree's own colour lot taken from its clump instead (a clump is one colour, not a speckle); calm: a
// merged tree's own underside against its top [dark, light] (TREE_LOOK.farInside up close: each crown its own dark foot
// made the speckle); slope: how much more a merged wood is lit by the hillside it stands on (TREE_LOOK.slope on top), so
// a wood's sunward and shaded flanks are its largest light and dark.
// edge: how far (map units) the trees look round for the rest of the wood; a tree at the wood's edge keeps its own shape
// (the outlines at a wood's rim) and the wood's inside is darker under its canopy (inside: that darkness, below the
// crowns' open tops). conifer: a stand of cedar from afar: darker and cooler, its seams finer and its crowns' lean less
// (spires packed close, not domes). bare: a winter broadleaf stand merges less (the snow shows between its trees).
// All set by eye against the reference picture's far woods (目标截图远处的林子), none measured from the game.
import { LARGE_AUTO_MAP, QUALITY_BUILD } from './quality.js';
// the nearest cell centre: (from that centre to q, in cells; how far q is from the seam to the next cell, in cells; the cell's lot)
// Keep the original candidate order, strict distance ties and cell hash. In
// r186 a TSL conditional around the current winner generates a branch and
// temporary per neighbour. Use WGSL select so all lanes evaluate the same
// nine candidates. Pair the two sine hashes; do not re-associate the dots.
const nearestWoodCell = wgslFn(/* wgsl */`
fn mapNearestWoodCell(q:vec2f, seed:vec2f) -> vec4f {
  let base=floor(q);
  let f=fract(q);
  let axis=vec2f(127.1,311.7);
  var d1=9.0;
  var d2=9.0;
  var best=vec4f(0.0);
  ${Array.from({length:9},(_,i)=>`{
    let g=vec2f(${i%3-1}.0,${Math.floor(i/3)-1}.0);
    let c=base+g;
    let p=c+seed;
    let h=fract(sin(vec2f(dot(p,axis),dot(p+vec2f(17.3),axis)))*43758.5453);
    let r=(g+(h*0.7+vec2f(0.15)))-f;
    let d=dot(r,r);
    d2=min(d2,max(d1,d));
    best=select(best,vec4f(r,c),d<d1);
    d1=min(d1,d);
  }`).join('\n  ')}
  let lot=fract(sin(dot(best.zw+seed+vec2f(0.5),axis))*43758.5453);
  return vec4f(-best.xy,sqrt(d2)-sqrt(d1),lot);
}`);
const cellOf = Fn(([q, seed]) => {
  const i=floor(q), f=fract(q), d1=float(9).toVar(), d2=float(9).toVar(), best=vec4(0).toVar();
  for (let b=-1;b<=1;b++) for (let a=-1;a<=1;a++) {
    const g=vec2(a,b), c=i.add(g), r=g.add(h2(c.add(seed)).mul(.7).add(.15)).sub(f), d=dot(r,r), nearer=d.lessThan(d1);
    // d1 <= d2: inserting d leaves min(d2,max(d1,d)) in second place.
    // Keep delta and ID together so ties still pick the first centre and
    // the shader emits only one selection for each of the nine neighbours.
    d2.assign(min(d2,max(d1,d)));
    best.assign(nearer.select(vec4(r,c),best));
    d1.assign(min(d1,d));
  }
  return vec4(best.xy.negate(),d2.sqrt().sub(d1.sqrt()),h1(best.zw.add(seed).add(.5)));
});
// p: where on the ground (map units); ppu: screen px per map unit there; broad: 0 conifer … 1 broadleaf; bare: 0 … 1
// how bare a broadleaf is (winter). Returns lean (xz, to tilt the light's normal), dark (a factor on the colour), merge
// (0 … 1 how far a tree has given itself up to its clump), lot (the merged colour lot, 0 … 1), gap (the share of
// trees left out here: in a seam).
export function woodMass(p, ppu, broad = float(1), bare = float(0), cached=false, guardCells=false, yard=null, prepared=null) {
  const W=WOOD_MASS, treePx=ppu.mul(.11), conifer=float(1).sub(broad);
  let lean=vec2(0), dark=float(1), merge=float(0), lot=float(0), gap=float(0);
  QUALITY_BUILD.forestLevels.forEach((i,level) => {
    const L=W.levels[i];
    const cellPx=ppu.mul(L.cell), w=smoothstep(...L.merge,treePx).mul(smoothstep(...W.fine,cellPx)).mul(float(1).sub(bare.mul(W.bare))).toVar();
    const original=()=>{
      const q=p.div(L.cell),seed=vec2(i*17.3+3.1,i*5.7+11.9);
      return webGPUNode(()=>nearestWoodCell(q,seed),()=>cellOf(q,seed));
    };
    const sampleCell=()=>cached?Fn(([],builder)=>{
      const name=WOOD_ATTRIBUTES[i];
      if(!builder.renderer.backend?.isWebGPUBackend||!builder.geometry.hasAttribute(name))return original();
      const packed=attribute(name,'vec4').toVar(), result=vec4(packed.xyz,packed.w.negate()).toVar();
      If(packed.w.greaterThan(0),()=>{result.assign(original());});
      return result;
    })():original();
    // The first active level seeds the colour lot even when its own weight
    // is zero. Only skip it above every descending merge band: then all
    // weights (and lotK) are zero. Later levels always mix by their own w.
    const guardedCell=()=>Fn(()=>{
      const value=vec4(0).toVar();
      const needed=level ? w.notEqual(0) : treePx.lessThanEqual(Math.max(...W.levels.map(x=>x.merge[0])));
      // A yard tree has a zero woods multiplier in lean, gap, dark and
      // merge (including the final colour lot), even inside a merge band.
      If(yard?needed.and(yard.not()):needed,()=>{value.assign(sampleCell());});
      return value;
    })();
    // Ground normally uses several levels together. Keep its fragment
    // path straight-line rather than branching per cell.
    const c=(prepared?prepared(i):guardCells?guardedCell():sampleCell()).toVar();
    const width=max(mix(1,W.conifer.seam,conifer).mul(W.seam),float(1.4).div(max(cellPx,.001)));
    const seam=smoothstep(0,width,c.z).oneMinus();
    lean=lean.add(c.xy.mul(w).mul(L.lean).mul(mix(1,W.conifer.lean,conifer)));
    dark=dark.mul(seam.mul(w).mul(L.seam).oneMinus()); gap=max(gap,seam.mul(w).mul(L.gap));
    lot=level?mix(lot,c.w,w):c.w; merge=level?max(merge,w):w;
  });
  return { lean, dark, merge, lot, gap };
}
// how much of the wood stands round p (0 open … 1 deep inside), from the ground's wood cover (mountain.js woodsTex)
export function woodInside(U, p, baseLevel=false) {
  const grid=live(U,'uWoodsGrid','vec4'), r=WOOD_MASS.edge;
  const at=q=>{
    const sample=texture(U.uWoods.value,q.sub(grid.xy).div(grid.zw));
    return (baseLevel?sample.level(0):sample).r;
  };
  return at(p.add(vec2(r,0))).add(at(p.sub(vec2(r,0)))).add(at(p.add(vec2(0,r)))).add(at(p.sub(vec2(0,r)))).mul(.25);
}
const vnoise = p => { const i=floor(p), f=fract(p), u=f.mul(f).mul(f.mul(-2).add(3));
  return mix(mix(h1(i),h1(i.add(vec2(1,0))),u.x),mix(h1(i.add(vec2(0,1))),h1(i.add(vec2(1,1))),u.x),u.y); };
const turn = (v,a) => { const ca=cos(a), sa=sin(a); return vec2(ca.mul(v.x).sub(sa.mul(v.y)),sa.mul(v.x).add(ca.mul(v.y))); };
// One layer of leaves over a card: a jittered grid, one whole leaf in each cell (so no leaf is cut by a cell or by the
// card's rim: the card's outline is made of leaves). p: the card, -.5 … .5; count: cells across; long, wide: a leaf
// against its cell; aim(centre): which way a leaf at that place points (from +y, clockwise); spread: how far it strays.
// Returns (> 0 inside a leaf in card units, the leaf's own number, how far along the leaf).
// (round 2: each leaf its own size, between size and 1 of the cell, and free to sit anywhere the cell has room for it,
// so the leaves are not a regular coat)
function leafLayer(p, count, seed, { long, wide, aim, spread, reach = .5, size = 1 }) {
  const q=p.mul(count).add(seed), cell=floor(q), h=h2(cell.add(seed.mul(7.7))), k=mix(size,1,h1(cell.add(seed.mul(3.1)).add(5.3)));
  const f=fract(q).sub(.5).sub(h2(cell.add(11.1)).sub(.5).mul(k.mul(-long).add(1)));
  const centre=cell.add(.5).sub(seed).div(count), angle=aim(centre).add(h.x.sub(.5).mul(spread));
  const axis=vec2(sin(angle),cos(angle)), u=dot(f,axis), v=dot(f,vec2(axis.y,axis.x.negate()));
  const t=u.div(k.mul(long)).add(.5).clamp(), half=sin(pow(t,.8).mul(PI)).mul(k.mul(wide*.5));
  const inside=step(length(centre).add(float(long*.5).div(count)),reach);
  return vec3(mix(-1,half.sub(abs(v)).div(count),inside),h.y,t);
}
const CLUMPS = {
  leaf: { long: .94, wide: .56, spread: 2.6, size: .62, aim: c => atan(c.x,c.y.add(.2)), core: .17, layers: [[1,.13,.71],[1.23,.57,.29],[.83,.37,.11]] },
  spray: { count: 4.2, long: .96, wide: .4, spread: .7, aim: c => c.x.mul(1.1).add(PI), core: .3, layers: [[1,.13,.71],[1.2,.57,.29],[.86,.37,.11]] },
  needle: { count: 4.5, long: .96, wide: .2, spread: .5, aim: c => atan(c.x,c.y.add(.45)), core: .24, layers: [[1,.13,.71],[1.2,.57,.29],[.86,.37,.11],[1.4,.81,.43]] },
};
// a cluster card: leaves over leaves, the ones beneath darker; between them, near the middle, the cluster's dark inside
// (px: a pixel in card units. Leaves too small to draw, under about three pixels long, give way to the cluster's plain
// round body, so a small or distant crown is calm, not a stipple.)
function clump(p, cells, px, kind, tier, out) {
  const K=CLUMPS[kind], n=Math.min(K.layers.length,tier===2?K.layers.length:kind==='leaf'?2:K.layers.length);
  const count=K.count?float(K.count):cells, fine=smoothstep(2.2,4.5,float(K.long).div(count.mul(px)));
  const d=float(-1).toVar(), shade=float(.6).toVar();
  for(let i=n-1;i>=0;i--) { // back to front
    const [scale,sx,sy]=K.layers[i], L=leafLayer(p,count.mul(scale),vec2(sx,sy),K).toVar();
    d.assign(max(d,L.x));
    shade.assign(L.x.greaterThan(0).select(L.y.mul(.3).add(.8).mul(L.z.mul(.14).add(.93)).mul(i?(.9-.06*i):1.04),shade));
  }
  const body=mix(.46,K.core+(tier===2?.12:0),fine).sub(length(p));
  out.assign(vec3(max(d,body),mix(.92,shade,fine),kind==='spray'?smoothstep(-.15,-.45,p.y).mul(.7):0));
}
// > 0 inside the card (card units); how light the leaf drawn there is; how far out toward a spray's growing tip
const cardMask = tier => Fn(([card,px]) => {
  const p=card.xy, sh=card.z, count=card.w, t=p.y.add(.5).clamp(), out=vec3(1,1,0).toVar();
  If(sh.lessThan(.5),()=>{})
  .ElseIf(sh.lessThan(1.5),()=>{ out.x.assign(pow(max(sin(pow(t,.72).mul(PI)),0),1.25).mul(.5).sub(abs(p.x))); out.y.assign(t.mul(.16).add(.94)); }) // leaf
  .ElseIf(sh.lessThan(2.5),()=>{ // needle spray
    const env=pow(max(sin(t.mul(.94).add(.06).mul(PI)),0),.45).mul(t.mul(-.45).add(1)), teeth=abs(fract(t.mul(9).add(step(0,p.x).mul(.5))).mul(2).sub(1));
    out.assign(vec3(env.mul(.5).mul(teeth.mul(.7).add(.3)).sub(abs(p.x)),1,smoothstep(.5,1,t))); })
  .ElseIf(sh.lessThan(3.5),()=>{ // pine tuft
    const q=p.add(vec2(0,.5)), r=length(q), a=atan(q.x,q.y), needle=abs(fract(a.mul(4.5).add(.5)).sub(.5)).mul(r).mul(3);
    out.assign(vec3(min(min(r.oneMinus().mul(.05).add(.06).sub(needle),abs(a).mul(-.1).add(.95).sub(r)),abs(a).negate().add(1.35)),1,smoothstep(.6,.95,r))); })
  .ElseIf(sh.lessThan(4.5),()=>clump(p,count,px,'leaf',tier,out))
  .ElseIf(sh.lessThan(5.5),()=>clump(p,count,px,'spray',tier,out))
  .ElseIf(sh.lessThan(6.5),()=>{ out.assign(vec3(length(p).oneMinus().sub(.5),length(p.sub(vec2(-.15,.15))).mul(-.3).add(1.15),0)); }) // fruit
  .Else(()=>clump(p,count,px,'needle',tier,out));
  return out;
});
// (winter, WINTER_TREE.branch) the same cluster from further: a few twigs fanning from the card's foot, each kept
// at least a pixel wide (px: card units to a pixel), in place of a filled disc
function fanTwig(p,px) {
  const B=WINTER_TREE.branch, f=p.sub(vec2(0,-.38)), r=length(f), a=atan(f.x,f.y), step1=2*B.spread/(B.fan-1);
  const d=abs(fract(a.div(step1).add(.5)).sub(.5)).mul(step1).mul(r);
  return step(d,max(float(B.width),px.mul(B.px))).mul(step(abs(a),B.spread+step1*.5)).mul(step(length(p),.5));
}
// a bare broadleaf's cluster in winter: a fan of twigs from below its middle, crossed by finer ones (0 outside them)
const cardTwig = Fn(([p]) => {
  const q=p.add(vec2(0,.55)), r=length(q), a=atan(q.x,q.y).mul(1.6).add(h1(floor(p.mul(2))).mul(.5));
  const limbs=smoothstep(.03,.06,abs(fract(a.add(.5)).sub(.5)).mul(r)).oneMinus();
  const g=p.mul(11), f=fract(g).sub(.5), h=h2(floor(g)), b=h.x.mul(PI);
  const twig=smoothstep(.035,.07,abs(dot(f,vec2(sin(b).negate(),cos(b))))).oneMinus().mul(step(length(f),.45)).mul(step(CARD_LOOK.twigHaze,h.y));
  return max(limbs.mul(step(r,.95)),twig).mul(step(length(p),.5));
});

function groveAt(p) {
  const G=TREE_LOOK.grove;
  return vnoise(p.mul(G.scale[0])).mul(.65).add(vnoise(p.mul(G.scale[1]).add(7.3)).mul(.35)).mul(2).sub(1);
}

// The nearest centres and grove tint depend on the root XZ alone. Compute
// them once per published main-colour row, not for every covered fragment.
// Never share the row order with the independent sun, card or atlas draws.
const WOOD_ROWS=4096, WOOD_STRIDE=WOOD_MASS.levels.length+1;
function makeWoodTable(source) {
  const roots=new StorageBufferAttribute(WOOD_ROWS,2);
  const data=new StorageBufferAttribute(WOOD_ROWS*WOOD_STRIDE,4);
  const positions=storage(roots,'vec2',WOOD_ROWS).toReadOnly();
  const output=storage(data,'vec4',WOOD_ROWS*WOOD_STRIDE);
  const input=storage(data,'vec4',WOOD_ROWS*WOOD_STRIDE).toReadOnly();
  const row=i=>instanceIndex.mul(uint(WOOD_STRIDE)).add(uint(i));
  const kernel=Fn(()=>{
    const p=positions.element(instanceIndex).toVar();
    for(const i of QUALITY_BUILD.forestLevels){
      const seed=vec2(i*17.3+3.1,i*5.7+11.9);
      output.element(row(i)).assign(nearestWoodCell(p.div(WOOD_MASS.levels[i].cell),seed));
    }
    output.element(row(WOOD_MASS.levels.length)).assign(vec4(groveAt(p),0,0,0));
  })().computeKernel([64,1,1]);
  const material=forestMaterial(source.uniforms,'mesh',source.defines,{prepared:i=>input.element(row(i))});
  return {source, material, roots, kernel, version:source.version, count:0, pos:null, revision:-1};
}

const woodTables=new WeakMap();
export function prepareNearWood(pool, jobs, device) {
  const mesh=pool.mesh, g=mesh.geometry, count=g.instanceCount;
  if(!count)return;
  let table=woodTables.get(pool);
  const source=table?.source??mesh.material;
  if(table&&mesh.material!==source&&mesh.material!==table.material)return;
  if(!source.isNodeMaterial||LOOK_COST.forestCells||count>WOOD_ROWS){mesh.material=source;return;}
  if(!table||table.version!==source.version||table.device!==device){
    if(table){table.kernel.dispose();table.material.dispose();}
    table=makeWoodTable(source);table.device=device;woodTables.set(pool,table);
  }
  mesh.material=table.material;
  const pos=g.attributes.aPos;
  if(table.pos===pos&&table.revision===pos.version&&count<=table.count)return;
  const {roots,kernel}=table;
  for(let i=0;i<count;i++){
    roots.array[2*i]=pos.getX(i);roots.array[2*i+1]=pos.getZ(i);
  }
  // A shrinking prefix must not make a stale tail valid after regrowth.
  roots.clearUpdateRanges();roots.addUpdateRange(0,2*count);roots.needsUpdate=true;
  kernel.dispatchSize=[Math.ceil(count/64),1,1];
  jobs.push(kernel);
  table.pos=pos;table.revision=pos.version;table.count=count;
}

export function invalidateNearWood(pool) {
  const table=woodTables.get(pool);
  if(table){table.pos=null;pool.mesh.material=table.source;}
}

// Small crowns receive the same sun map, bias and lift with a fixed four-tap
// penumbra. Keep the full blocker search for individual leaves in front.
function clusterShadow(owner) {
  return Fn(([full],builder)=>{
    const { shadowMap, backend }=builder.renderer, shadow=owner.shadow, depth=owner.shadowMap?.depthTexture;
    if(!backend.isWebGPUBackend || shadowMap.type!==PCFShadowMap || shadowMap.transmitted || !depth || depth.isArrayTexture) return full;
    const setting=name=>reference(name,'float',shadow).setGroup(renderGroup);
    const position=shadowPositionWorld.add(normalWorld.mul(setting('normalBias')));
    const coord=owner.setupShadowCoord(builder,lightShadowMatrix(owner.light).mul(position));
    const radius=float(.005).div(reference('camera.right','float',shadow).setGroup(renderGroup).mul(2));
    const tap=(x,y)=>texture(depth,coord.xy.add(vec2(x,y).mul(radius))).compare(coord.z);
    const filterFn=()=>tap(1,.3).add(tap(-.3,1)).add(tap(-1,-.3)).add(tap(.3,-1)).mul(.25);
    return mix(1,owner.setupShadowFilter(builder,{filterFn,shadowCoord:coord,depthTexture:depth,shadow}),setting('intensity'));
  });
}

// extra (the close form, from near-trees.js): makeWay: MAKE_WAY (trees make way for the camera); load: trees.js TREE_LOAD
export function forestMaterial(U, form, definitions = {}, extra = {}) {
  const ref=(name,type='float')=>live(U,name,type);
  const info=attribute('aInfo','vec4'), pos=attribute('aPos','vec3'), packedNormal=attribute('aNrm','vec3');
  // Village trees use the unused below -1 band in the normal Y, shared by all three instance pools.
  const yard=packedNormal.y.lessThan(-1), groundNormal=vec3(packedNormal.x,yard.select(packedNormal.y.add(2),packedNormal.y),packedNormal.z);
  const card=form==='card', atlas=form==='atlas', close=form==='close', tier=definitions.CARD_TIER;
  const grouped=close && (tier===1 || tier===2);
  const low=card?float(0):attribute('aLow','float');
  const size=card?info.x:info.x.mul(mix(1,ref('uShrink').mul(ref('uLowGrow')),low));
  const typify=ref('uTreeTypify'), scale=size.mul(typify), eye=card?cameraPosition:ref('uViewPos','vec3');
  const dist=pos.distance(eye), tone=info.z, yaw=fract(tone.mul(13.7)).mul(6.2832), c=cos(yaw), s=sin(yaw);
  const shape=vec3(fract(tone.mul(37.19).add(.17)).mul(.28).add(.86),1,fract(tone.mul(71.73).add(.63)).mul(.28).add(.86));
  const alphaTest=.02;
  const material=new MeshBasicNodeMaterial({side:DoubleSide, alphaToCoverage:true});
  const seasonWeights=[0,1,2,3].map(i=>uniform(new Vector4()).setGroup(renderGroup).onRenderUpdate((_,node)=>node.value.fromArray(U.uSeasonWeights.value,i*4)));
  const axis=ref('uSeasonAxis','vec3'), ht=ref('uSeasonHeight','vec2');
  const a=dot(pos.xz,axis.xy).add(axis.z).clamp(), h=pos.y.sub(ht.x).mul(ht.y).clamp();
  const season=mix(mix(seasonWeights[0],seasonWeights[1],a),mix(seasonWeights[2],seasonWeights[3],a),h);
  const sw=atlas?varying(season):season;
  const bareY=SNOW_LOOK.on?info.y.mul(step(TREE_WINTER.crowned,fract(tone.mul(53.13).add(.71)))):info.y; // (the broadleaves that stand bare in winter)
  // Every use of snow here is weighted by this tree's winter share.
  // Do not evaluate the five snow-noise bands on summer vertices or
  // fragments. During a transition use the actual local weight, not S.season.
  const coverAtTree=SNOW_PARTIAL?Fn(()=>{
    const cover=float(0).toVar();
    If(sw.w.notEqual(0),()=>{cover.assign(snowCover(pos));});
    return cover;
  })():float(1);
  const lies=atlas?varying(coverAtTree):coverAtTree;
  const snowLies=(U.uSnowLies?ref('uSnowLies'):float(1)).mul(lies);
  // (winter line 12-11, WINTER_LAND) in a winter with little snow, within farTo of the camera: `bareFar` a bare broadleaf there
  const winterLand=WINTER_LAND.on&&SNOW_PARTIAL, farAsWas=winterLand?smoothstep(...WINTER_LAND.farTo,cameraPosition.distance(pos)):float(1);
  const bareFar=info.y.mul(sw.w).mul(farAsWas.oneMinus()); // (every winter broadleaf, crowned or bare — a snowy crown painted the flat cold colour was the same disc)
  // on snowy ground: the snow is on a crown as soon as any lies (WINTER_LAND.onSnow)
  const crownLies=winterLand?smoothstep(...WINTER_LAND.onSnow.crown,lies):lies;
  // (round 3) the clump and stand this tree merges into from afar (WOOD_MASS), by where it stands; at the wood's edge
  // it keeps its own shape, inside the wood its lower crown is darker
  const ppu=ref('uShowFocal').div(max(.01,dot(pos.sub(eye),ref('uViewForward','vec3'))));
  const guardCells=form==='mesh'||close||atlas;
  const cells=woodMass(pos.xz,ppu,info.y,info.y.mul(sw.w),LOOK_COST.forestCells&&!close,guardCells,yard,extra.prepared), woods=yard.select(0,1);
  const atFoot={...cells,merge:cells.merge.mul(woods), lean:cells.lean.mul(woods),
    dark:mix(1,cells.dark,woods), gap:cells.gap.mul(woods)};
  // The light crown now reaches the atlas without a round mesh in between.
  // Catch snow on its shoulders in snowy upland stands, not on isolated trees.
  const standSnow=close&&tier===2&&SNOW_LOOK.on&&U.uWoods
    ?sw.w.mul(snowLies).mul(woods).mul(smoothstep(.32,.6,pos.y)).mul(smoothstep(6.1,8.5,dist)):null;
  // Read the single-level wood cover only for merging crowns or drifted snow.
  const density=!U.uWoods?float(.5):guardCells&&U.uWoods.value?.generateMipmaps===false?Fn(()=>{
    const value=float(.5).toVar();
    const needed=atFoot.merge.notEqual(0);
    If(standSnow?needed.or(standSnow.greaterThan(0)):needed,()=>{value.assign(smoothstep(.35,.85,woodInside(U,pos.xz,true)));});
    return value;
  })():smoothstep(.35,.85,woodInside(U,pos.xz));
  // The four corners of a directional tree share its root. Compute the snow,
  // woodland cells and grove tint there, not on every overlapping texel.
  let mass=atFoot, inside=density, atlasGrove;
  if(atlas) {
    const crown=varying(vec4(atFoot.lean,atFoot.dark,atFoot.merge));
    const stand=varying(vec4(atFoot.gap,atFoot.lot,density,groveAt(pos.xz)));
    mass={lean:crown.xy,dark:crown.z,merge:crown.w,gap:stand.x,lot:stand.y};
    inside=stand.z; atlasGrove=stand.w;
  }
  const merged=mass.merge.mul(mix(.35,1,inside)), lean3=vec3(mass.lean.x,0,mass.lean.y).mul(mix(.5,1,inside)).add(normalize(groundNormal).mul(mass.merge.mul(WOOD_MASS.slope)));
  const shown=size.mul(ref('uShowFocal')).div(max(.01,dot(pos.sub(eye),ref('uViewForward','vec3'))));
  const kept=smoothstep(typify.pow(-TREE_THINNING*1.15),typify.pow(-TREE_THINNING*.85).add(.0001),fract(tone.mul(TREE_LOT))).oneMinus();
  const T=FAR_DETAIL.trees;
  const farGone=FAR_DETAIL.on&&!card&&!close ? fract(tone.mul(T.lot[0]).add(T.lot[1])).lessThan(smoothstep(...T.range,pos.distance(cameraPosition)).mul(T.over)) : null;
  const closeWeight=card||atlas?null:closeHandoff(ref('uCloseRange','vec2'),dist,size.mul(ref('uShowFocal')).div(max(dist,.01)),pos.xz);
  let geometry, data, normal, coverage, worldNormal=null, look=null, shadowGeometry=null;
  if(atlas) {
    const center=pos.add(vec3(0,ref('uCentreY').mul(scale),0)), rel=cameraPosition.sub(center);
    const D=max(ref('uRadius').mul(scale).mul(2),.00001);
    const projected=atlasProjection(rotate(rel,c,s.negate()).div(D).div(shape),positionGeometry.xy,ref('uSprites'));
    const decode=name=>projected.coords.map(view=>{
      const sample=texture(U[name].value,view.xy);
      return name==='uImpNormal'?sample.rgb.mul(2).sub(1).mul(sample.a).mul(view.z):sample.mul(view.z);
    }).reduce((a,b)=>a.add(b));
    const colour=decode('uImpColour').toVar();
    data=colour.rgb.div(max(colour.a,.001)); normal=normalize(decode('uImpNormal').add(vec3(0,.0001,0))).toVar();
    coverage=smoothstep(.25,.6,colour.a);
    // (winter, WINTER_TREE.branch) the picture of a leafless tree where no snow lies on it: of its lumps only spokes
    // from the crown's foot are kept (each at least a pixel wide), its baked trunk and limbs as they are, so the trees
    // of a village read as branches like the low-poly ones beside them (bareSpindle)
    if(WINTER_TREE.branch){
      const B=WINTER_TREE.branch, q=varying(positionGeometry.xy), turn=atan(q.x,q.y.add(B.foot)).mul(B.spokes/6.2832).add(tone.mul(7.3));
      const d=abs(fract(turn).sub(.5)), spoke=smoothstep(max(float(B.spoke),fwidth(turn).mul(.9)),0,d);
      coverage=coverage.mul(mix(1,spoke,info.y.mul(sw.w).mul(max(step(.5,bareY),crownLies.oneMinus())).mul(step(.5,data.b))));
    }
    coverage=coverage.toVar();
    const detail=clamp(info.x.div(.11),.2,1.2), amount=ref('uNearEnabled').mul(smoothstep(TREE_LOD.start,TREE_LOD.end,dist.div(detail)).oneMinus());
    const quad=center.add(rotate(projected.projected.mul(shape),c,s).mul(D)).add(normalize(rel).mul(ref('uRadius')).mul(scale).mul(.7).mul(amount.oneMinus()));
    // Both atlas colour and shadow require a fract() >= amount. Collapse
    // only well inside the fully near band; never touch the transition.
    const hidden=ref('uNearEnabled').equal(1).and(dist.lessThan(detail.mul(TREE_LOD.start).sub(.02)))
      .or(shown.lessThan(PIXELS.mark[0]-.01)).or(kept.equal(0));
    // Whole-tree rejections are constant on the four corners. Retain all
    // original per-pixel tests for surviving and partially visible trees.
    geometry=(farGone?hidden.or(farGone):hidden).select(center,quad);
  } else if(card) {
    const right=cameraWorldMatrix.element(0).xyz, up=normalize(mix(vec3(0,1,0),cameraWorldMatrix.element(1).xyz,.55));
    const q=positionGeometry.xy;
    geometry=pos.add(right.mul(q.x).mul(scale).mul(mix(.5,.62,info.y))).add(up.mul(q.y).mul(scale));
    const cone=q.y.oneMinus().mul(fract(q.y.mul(2.6).add(.15)).oneMinus().mul(.45).add(.55)).sub(abs(q.x));
    const crown=float(1).sub(vec2(q.x,q.y.sub(.53).mul(2)).length());
    coverage=smoothstep(-.015,.015,mix(cone,crown,info.y)); normal=normalize(vec3(q.x,q.y,.55)); data=vec3(.75,.5,1);
  } else if(!close) {
    data=attribute('color','vec3'); normal=attribute('normal','vec3'); coverage=float(1);
    // (winter, WINTER_TREE.branch) a leafless broadleaf where no snow lies on it: its lumps drawn in to twigs
    const local=WINTER_TREE.branch?Fn(()=>{
      const point=positionGeometry.toVar(), winter=info.y.mul(sw.w).toVar();
      If(winter.notEqual(0),()=>{
        point.assign(bareSpindle(positionGeometry,attribute('aLump','vec3'),winter.mul(max(step(.5,bareY),crownLies.oneMinus()))));
      });
      return point;
    })():positionGeometry;
    // The handoff is constant across the instance. At exactly one both
    // colour and sun reject every sample (the threshold is fract()).
    const mesh=pos.add(rotate(local.mul(shape),c,s).mul(scale));
    // The CPU submits conservative tile/sphere bounds. Outside the far
    // handoff the mesh's colour and shadow both require fract(...) < 0.
    const beyond=dist.greaterThan(clamp(info.x.div(.11),.2,1.2).mul(TREE_LOD.end).add(.02));
    geometry=closeWeight.equal(1).or(beyond).select(pos,mesh);
  } else {
    data=attribute('color','vec3'); normal=attribute('normal','vec3');
    const cardAttr=attribute('aCard','vec4'), dims=attribute('aSize','vec2'), tip=attribute('aDir','vec4');
    const own=fract(tone.mul(53.3)), leafy=step(.5,data.b), isCard=step(.5,cardAttr.z), P=positionGeometry;
    // under its snow a crown spreads and hangs, most at its rim (TREE_LOAD)
    const TREE_LOAD=extra.load||{wide:0,sag:0}, load=sw.w.mul(snowLies).mul(leafy), wide=load.mul(TREE_LOAD.wide).add(1);
    const stretched=vec3(P.x.mul(wide),P.y.sub(load.mul(TREE_LOAD.sag*2.4).mul(length(P.xz))),P.z.mul(wide)).mul(shape);
    const leant=vec3(stretched.x.add(own.sub(.5).mul(.2).mul(stretched.y).mul(stretched.y)),stretched.y,stretched.z); // each tree leans its own way
    // the map's wind (season-blend.js windSway): the trunk gives to the gust, the crown a little more in its own time,
    // and each card turns about its own middle
    const W=CARD_LOOK.wind, wdir=ref('uWindDir','vec2'), wt=ref('uWindT'), blow=clamp(ref('uWind').mul(2.5),0,1);
    const along=dot(pos.xz,wdir), across=dot(pos.xz,vec2(wdir.y.negate(),wdir.x));
    const gust=sin(along.mul(9).sub(wt.mul(1.3)).add(sin(across.mul(2.3).add(along.mul(.7))).mul(1.7))).mul(.7).add(sin(along.mul(23).sub(wt.mul(2.9)).add(across.mul(5.1))).mul(.3));
    const crownSway=sin(wt.mul(own.mul(.9).add(1.1)).add(own.mul(40)).add(P.y.mul(3)));
    const push=P.y.mul(scale).mul(blow).mul(gust.mul(W.trunk).add(crownSway.mul(W.crown-W.trunk).mul(leafy)));
    const flutter=sin(wt.mul(own.mul(1.7).add(2.1)).add(dot(P,vec3(37,19,29))).add(own.mul(40))).mul(blow).mul(leafy);
    const anchor=pos.add(rotate(leant,c,s).mul(scale)).add(vec3(wdir.x.mul(push),0,wdir.y.mul(push)));
    // a card: partly facing the eye (in the shadow pass, the sun), partly in its own plane; its tip along its own direction
    const R=cameraWorldMatrix.element(0).xyz, Up=cameraWorldMatrix.element(1).xyz, F=cameraWorldMatrix.element(2).xyz;
    const dirW=rotate(tip.xyz,c,s), nW=normalize(rotate(normal,c,s));
    const d0=vec2(dot(dirW,R),dot(dirW,Up)), dl=length(d0), d=turn(dl.greaterThan(.001).select(d0.div(max(dl,.001)),vec2(0,1)),flutter.mul(W.turn));
    const side=vec2(d.y,d.x.negate()), fore=mix(1,.55,abs(dot(dirW,F))), cx=cardAttr.x.mul(dims.y), cy=cardAttr.y.mul(dims.x);
    const bill=R.mul(side.x.mul(cx).add(d.x.mul(cy).mul(fore))).add(Up.mul(side.y.mul(cx).add(d.y.mul(cy).mul(fore))));
    const s0=cross(nW,dirW), sl=length(s0), sv=sl.greaterThan(.001).select(s0.div(max(sl,.001)),R);
    const dw0=normalize(cross(sv,nW)), dw=dot(dw0,dirW).lessThan(0).select(dw0.negate(),dw0);
    const flat=cardAttr.w.mul(smoothstep(.05,.45,abs(dot(nW,F)))); // a leaf in its own plane seen edge-on turns back toward the eye
    geometry=anchor.add(mix(bill,sv.mul(cx).add(dw.mul(cy)),flat).mul(scale).mul(isCard));
    // into the sun's shadow map a clump is drawn larger (TREE_SHADOW.grow), so a crown's clumps close up into one mass
    const clumpy=cardAttr.z.greaterThan(3.5).and(cardAttr.z.lessThan(5.5).or(cardAttr.z.greaterThan(6.5)));
    shadowGeometry=anchor.add(mix(bill,sv.mul(cx).add(dw.mul(cy)),flat).mul(scale).mul(isCard).mul(clumpy.select(TREE_SHADOW.grow,1)));
    const sideW=normalize(mix(R.mul(side.x).add(Up.mul(side.y)),sv,flat)), upW=normalize(mix(R.mul(d.x).add(Up.mul(d.y)),dw,flat));
    const dome=sideW.mul(cardAttr.x.mul(2)).add(upW.mul(cardAttr.y.mul(1.7))).mul(tip.w), fold=sideW.mul(sign(cardAttr.x)).mul(tip.w.negate());
    // a cluster's dome; a leaf folded on its midrib; wood keeps its own normal
    worldNormal=varying(isCard.greaterThan(.5).select(normalize(nW.add(F.mul(.1)).add(tip.w.greaterThan(0).select(dome,fold))),normalize(rotate(normal.div(shape),c,s))));
    const width=length(fwidth(cardAttr.xy)).mul(.7).max(.0001), px=grouped?width.toVar():width;
    const count=clamp(dims.x.div(CARD_LOOK.leaf[tier]??CARD_LOOK.leaf[1]),2.5,7);
    const pattern=cardMask(tier)(vec4(cardAttr.xy,cardAttr.z,count),px), mask=grouped?pattern.toVar():pattern;
    // winter: a broadleaf's leaves fall; of its clusters some are left as a net of twigs
    const lot=varying(vec2(fract(sin(dot(floor(P.mul(vec3(46,13,46))),vec3(12.9898,78.233,37.719))).mul(43758.5453)),fract(sin(dot(floor(P.mul(vec3(31,17,23))),vec3(39.346,11.135,83.155))).mul(43758.5453))));
    const fruit=step(.5,data.b).mul(step(data.b,.9)), bared=step(.9,data.b).mul(bareY).mul(isCard).greaterThan(.5).and(lot.x.lessThan(sw.w.mul(.995)));
    const massed=SNOW_LOOK.on?bared.and(px.mul(11).greaterThan(TREE_BARE_LOOK.mass)):null; // (地面线 12-10, TREE_BARE_LOOK)
    const broadClump=cardAttr.z.greaterThan(3.5).and(cardAttr.z.lessThan(4.5));
    const twigShare=WINTER_TREE.branch?WINTER_TREE.branch.share:TREE_BARE_LOOK.share;
    const hasTwigs=broadClump.and(lot.y.lessThan(massed?massed.select(twigShare,CARD_LOOK.twigs):CARD_LOOK.twigs));
    const anyTwigs=broadClump.and(lot.y.lessThan(Math.max(twigShare,CARD_LOOK.twigs)));
    const twig=Fn(()=>{
      // Compute pixel width before divergent control flow, including in
      // the sun pass where the leaf mask itself may not be evaluated.
      const width=px.toVar(), result=float(0).toVar();
      If(bared.and(hasTwigs),()=>{
        result.assign(massed?massed.select(WINTER_TREE.branch?fanTwig(cardAttr.xy,width):step(length(cardAttr.xy),TREE_BARE_LOOK.ball*.5),cardTwig(cardAttr.xy)):cardTwig(cardAttr.xy));
      });
      return result;
    })();
    const leafCover=isCard.greaterThan(.5).select(smoothstep(px.negate(),px,mask.x),1).mul(fruit.greaterThan(.5).and(sw.z.add(sw.w).lessThan(.5)).select(0,1));
    coverage=bared.select(twig,leafCover);
    const tipLight=cardAttr.z.sub(5).abs().lessThan(.5).select(smoothstep(-.15,-.45,cardAttr.y).mul(.7),0);
    look={ empty:bared.and(anyTwigs.not()), shade:grouped?float(1):isCard.greaterThan(.5).select(mask.y,1), tip:grouped?tipLight:mask.z,
      // Take derivatives before the winter branch. Reuse the same mask for colour and coverage.
      pattern:grouped?Fn(()=>{ px.toStack(); return bared.select(1,mask.y); })():null,
      twigged:bared.select(1,0), massed:grouped?float(1):massed?massed.select(1,0):float(0), fruit, isCard,
      // the shadow it throws (round 2): the wood, and every clump, spray and tuft as a whole disc whose outer rim casts
      // only now and then (TREE_SHADOW.rim: the shadow map's filter turns that into a soft edge); not the single leaves
      // of a near broadleaf, whose clumps already cast the crown's shadow (they made it a speckle); a bare crown's sparse
      solid:bared.select(twig.greaterThan(0).and(length(cardAttr.xy).lessThan(.3)),isCard.lessThan(.5).or(
        cardAttr.z.greaterThan(1.5).and(abs(cardAttr.z.sub(6)).greaterThan(.5)).and(length(cardAttr.xy).lessThan(clumpy.select(noise(5,29).mul(-TREE_SHADOW.rim).add(1).mul(.5),.42))))) };
  }
  material.positionNode=geometry;
  const colorAt=(name,i)=>uniform(U[name].value[i],'color');
  const palette=name=>[0,1,2,3].map((i)=>(i===3&&SNOW_PARTIAL&&U[name].value.bare?mix(uniform(U[name].value.bare,'color'),colorAt(name,i),lies):colorAt(name,i)).mul(sw.element(i))).reduce((a,b)=>a.add(b));
  const band=clamp(info.w.add(data.g.sub(.5).mul(.45)),0,1).mul(3);
  const autumn=mix(mix(mix(colorAt('uFall',0),colorAt('uFall',1),band.clamp()),colorAt('uFall',2),band.sub(1).clamp()),colorAt('uFall',3),band.sub(2).clamp());
  // in leaf, one base colour a tree (autumn has its own, by the tree's band and its clusters)
  // (round 3: a merged tree takes its clump's colour lot, WOOD_MASS.tone)
  const lotK=merged.mul(WOOD_MASS.tone), hue=mix(vec3(1),mix(vec3(...TREE_LOOK.hue[0]),vec3(...TREE_LOOK.hue[1]),mix(fract(tone.mul(11.3)),mass.lot,lotK)),sw.x.add(sw.y));
  const foliage=ART.model ? vec3(1).add(vec3(...TREE_LOOK.foliage.spring).sub(1).mul(sw.x))
    .add(vec3(...TREE_LOOK.foliage.summer).sub(1).mul(sw.y)) : vec3(1);
  const tint=webGPUNode(()=>sharedForestHue(...TREE_LOOK.hue.map(v=>uniform(new Vector3(...v))),
    uniform(new Vector3(...TREE_LOOK.foliage.spring)),uniform(new Vector3(...TREE_LOOK.foliage.summer)),sw,
    mix(fract(tone.mul(11.3)),mass.lot,lotK),float(+ART.model)),()=>hue.mul(foliage));
  const broad=palette('uBroad').add(autumn.sub(colorAt('uBroad',2)).mul(sw.z)).mul(tint);
  // (round 3: a merged tree is lit as part of its clump's rounded top, WOOD_MASS own and lean)
  const ownK=merged.mul(WOOD_MASS.own-1).add(1);
  const leaf=step(.5,data.b), N=close?normalize(worldNormal.mul(ownK.mul(.9)).add(normalize(groundNormal).mul(.25)).add(lean3)):normalize(normalize(rotate(normal.div(shape),c,s)).mul(ownK.mul(.75)).add(normalize(groundNormal).mul(TREE_LOOK.slope)).add(lean3));
  const sun=ref('uSunDir','vec3'), direct=ref('uDirect'), open=data.r;
  // the reference's soft wrap (TREE_LOOK.wrap); a card deep in the crown is never fully in the sun: the crown darkens
  // inward and toward its foot
  const wrap=webGPUNode(()=>sharedForestWrap(N,sun,uniform(new Vector2(...TREE_LOOK.wrap))),()=>smoothstep(...TREE_LOOK.wrap,dot(N,sun)));
  const lit=wrap.mul(direct).mul(close?mix(.3,1,smoothstep(.15,.7,open)):1);
  // groves (TREE_LOOK.grove): a tree's cast by where it stands, the same in every form
  const G=TREE_LOOK.grove, grove=extra.prepared?extra.prepared(WOOD_MASS.levels.length).x:atlasGrove??groveAt(pos.xz);
  let base=mix(palette('uConifer'),broad,info.y).mul(mix(fract(tone.mul(7)),fract(mass.lot.mul(7.7)),lotK).mul(.2).add(.9)).mul(groundNormal.length())
    .mul(grove.mul(G.light).add(1)).mul(vec3(G.hue,0,-G.hue).mul(grove).add(1));
  // mountain cherries, pink in spring (in every form, round 2: before only the close one)
  let blossom=float(0);
  // (midview 12-13, the owner: 「樱花太难看了」) the pink was an albedo, 1.2/.72/.86, three to four times the green crowns
  // round it, so in the sun a cherry was a white blotch on the hills (Nagaoka from 14). Now the hue (CHERRY_BLOSSOM.hue)
  // at CHERRY_BLOSSOM.lift times the lightness of the crown it replaces: a pale pink a step lighter than the wood.
  if(definitions.TREE_CHERRY!==undefined) { const B=CHERRY_BLOSSOM,hue=vec3(...B.hue),light=dot(base,vec3(.3,.59,.11)).mul(B.lift).div(dot(hue,vec3(.3,.59,.11)));
    blossom=step(fract(tone.mul(91.7)),.45).mul(sw.x).mul(.8); base=mix(base,hue.mul(light).mul(fract(tone.mul(5)).mul(.14).add(.93)),blossom); }
  // TREE_LOOK gain and sat are for the green of spring and summer; autumn leaves, bare twigs, snow and blossom keep
  // their own colours (TREE_LOOK.other: the gain and saturation left to them)
  const green=sw.x.add(sw.y).mul(blossom.oneMinus()).mul(info.y.mul(sw.z.add(sw.w)).oneMinus()).clamp();
  const O=TREE_LOOK.other, lum=dot(base,vec3(.3,.59,.11));
  const muted=webGPUNode(()=>sharedForestMuted(base,green,info.y,uniform(new Vector4(O.sat,TREE_LOOK.sat,O.gain,TREE_LOOK.gain)),uniform(TREE_LOOK.conifer)),
    ()=>mix(vec3(lum),base,mix(O.sat,TREE_LOOK.sat,green)).mul(mix(O.gain,TREE_LOOK.gain,green).mul(.9)).mul(mix(TREE_LOOK.conifer,1,info.y)));
  // (round 2: every form takes the same light, TREE_LOOK shade and sun, set against the reference picture under the
  // landscape's warm light; the first round's MODEL_TINT on the far forms only made a far wood olive against its own
  // close trees)
  const shade=muted.mul(mix(vec3(...O.shade),vec3(...TREE_LOOK.shade),green));
  const sunlit=muted.mul(mix(vec3(...O.sun),vec3(...TREE_LOOK.sun),green)).mul(mix(1.25,1,info.y)).add(vec3(...TREE_LOOK.warm).mul(info.y));
  const litColour=webGPUNode(()=>sharedForestLit(muted,green,info.y,lit,...[O.shade,TREE_LOOK.shade,O.sun,TREE_LOOK.sun,TREE_LOOK.warm].map(v=>uniform(new Vector3(...v)))),
    ()=>mix(shade,sunlit,lit));
  const B=TREE_LOOK.bark, barkOf=g=>g.lessThan(.33).select(vec3(...B[0]),g.lessThan(.66).select(vec3(...B[1]),vec3(...B[2])));
  let col, snow;
  if(close) {
    const crown=litColour.mul(mix(mix(...CARD_LOOK.inside,open),mix(...WOOD_MASS.calm,open),merged)).mul(look.shade);
    let leafCol=mix(crown,crown.mul(vec3(1.2,1.24,.7)).add(vec3(.02,.03,0)),look.tip.mul(.4).mul(sw.w.oneMinus()).mul(sw.z.mul(.5).oneMinus())); // new growth at the tips of the sprays
    // light seen through the leaves toward the sun; a soft, warm rim where the crown's edge meets the sunlight
    const V=normalize(cameraPosition.sub(positionWorld));
    const back=pow(clamp(dot(V.negate(),sun),0,1),3).mul(open).mul(direct);
    const rim=pow(abs(dot(N,V)).clamp().oneMinus(),3).mul(clamp(dot(N,sun).add(.35),0,1)).mul(open).mul(direct);
    leafCol=leafCol.add(base.mul(vec3(1.05,1.1,.55)).mul(back).mul(CARD_LOOK.through)).add(mix(base,vec3(1,.94,.7).mul(lum).mul(2.2),.45).mul(rim).mul(lit).mul(CARD_LOOK.rim));
    const fallbackLeaf=leafCol,L=CROWN_LIGHT;
    leafCol=webGPUNode(()=>sharedCrown(litColour,base,sun,N,V,sw,lit,direct,open,merged,look.shade,look.tip,
      uniform(new Vector4(...L.inside)),uniform(new Vector2(...L.optics)),...[L.growth,L.growthLift,L.transmit,L.rimTint].map(v=>uniform(new Vector3(...v)))),()=>fallbackLeaf);
    leafCol=mix(leafCol,mix(vec3(.4,.35,.34),vec3(...TREE_BARE_LOOK.twig),look.massed).mul(lit.mul(.4).add(.6)),look.twigged); // a bare cluster's twigs (a ball of them from further, TREE_BARE_LOOK)
    leafCol=mix(leafCol,vec3(.95,.42,.08).mul(lit.mul(.38).add(.62)).mul(open.mul(.4).add(.6)).mul(look.shade),look.fruit);
    // bark (round 2): pale and warm, furrowed up its length (TREE_LOOK.furrows: round the wood, by the wood's own normal),
    // lit on one side and dark on the other, darker toward its foot
    const P=positionGeometry, wn=normalize(normal), [rings,deep]=TREE_LOOK.furrows;
    const furrow=smoothstep(.5,.95,abs(fract(atan(wn.x,wn.z).mul(rings/(2*PI)).add(h1(floor(P.xz.mul(40))).mul(.15)).add(sin(P.y.mul(23)).mul(.06))).mul(2).sub(1)));
    const barkLit=wrap.mul(direct);
    const bark=barkOf(data.g).mul(furrow.mul(-deep).add(1)).mul(mix(.32,1.1,barkLit)).mul(open.mul(.55).add(.45));
    col=mix(bark,leafCol,leaf);
    snow=sw.w.mul(snowLies).mul(smoothstep(mix(.66,.8,look.isCard),mix(.93,.98,look.isCard),N.y)).mul(open.mul(.6).add(.4)).mul(look.fruit.oneMinus()).mul(mix(mix(.95,.8,look.isCard),.7,info.y));
    const drift=standSnow?.mul(smoothstep(.01,.24,inside)).mul(leaf).mul(mix(.66,1,info.y));
    if(drift) {
      const shoulder=mix(.46,1,smoothstep(-.5,.68,N.y)).mul(mix(.87,1,open));
      snow=max(snow,drift.mul(shoulder));
    }
    // the sun's shadow map on the crown and the wood (round 2; WebGPU, extra.sunShadow: the map's sun shadow node). The
    // shadow takes the sunlit share of the colour (TREE_SHADOW.strength); it is taken as a factor on the finished colour
    // (aoNode), so the shadow pass, which draws with the colour's alpha, never reads the map it is drawing.
    if(extra.sunShadow) {
      material.receivedShadowPositionNode=positionWorld.add(sun.mul(scale.mul(TREE_SHADOW.lift)));
      const recv=mix(1,nodeObject(extra.sunShadow),TREE_SHADOW.strength), L3=vec3(.3,.59,.11);
      const Ls=dot(shade,L3), Ld=dot(sunlit.sub(shade),L3);
      const rise=smoothstep(...TREE_SHADOW.from,positionWorld.y.sub(pos.y).div(max(scale,.0001))); // (b5-shadow: dark underneath, light on top)
      const heightLight=mix(TREE_SHADOW.under,TREE_SHADOW.top,rise);
      if(grouped) {
        // The map shadow still lands per pixel. Interpolate its sunlit share
        // instead of reconstructing the whole palette a second time.
        material.receivedShadowNode=clusterShadow(extra.sunShadow);
        const sunShare=Ld.mul(lit).div(max(Ls.add(Ld.mul(lit)),.0001));
        const barkShare=barkLit.mul(.78).div(mix(.32,1.1,barkLit));
        // Snow scatters some light back into the lower, shaded lobes.
        const share=drift?sunShare.mul(mix(1,.52,drift)):sunShare;
        const lift=drift?mix(heightLight,1,drift.mul(.58)):heightLight;
        const factors=varying(vec2(mix(barkShare,share,leaf),mix(1,lift,leaf)));
        material.aoNode=mix(1,recv,factors.x).mul(factors.y);
      } else {
        const leafRatio=Ls.add(Ld.mul(lit).mul(recv)).div(max(Ls.add(Ld.mul(lit)),.0001));
        const barkRatio=mix(.32,1.1,barkLit.mul(recv)).div(mix(.32,1.1,barkLit));
        material.aoNode=mix(barkRatio,leafRatio.mul(heightLight),leaf);
      }
    }
  } else {
    const bark=barkOf(data.g).mul(mix(.32,1.1,wrap.mul(direct))).mul(.8);
    // (round 3: merged into its clump, a tree's own dark underside gives way to the clump's, WOOD_MASS.calm)
    col=mix(bark,litColour.mul(mix(mix(...TREE_LOOK.farInside,data.r),mix(...WOOD_MASS.calm,data.r),merged)),leaf);
    // a bare broadleaf far off (TREE_BARE): a grey-brown haze of twigs the snow shows through, not a solid crown
    col=mix(col,(SNOW_LOOK.on?mix(vec3(...TREE_BARE_LOOK.twig),vec3(...TREE_BARE.haze),lies.mul(WINTER_LAND.on?WINTER_LAND.through:TREE_BARE_LOOK.through)):vec3(...TREE_BARE.haze)).mul(mix(.45,1.1,lit)),bareY.mul(sw.w).mul(leaf).mul(TREE_BARE.tint));
    col=mix(col,vec3(.86,.88,.9).mul(mix(.62,1.05,lit)),bareY.mul(sw.w).mul(leaf).mul(snowLies).mul(TREE_BARE.snow)); // (round 3: the snow through the twigs)
    // (the crowned broadleaves take the snow by TREE_WINTER; the cedars and the bare trees as before)
    snow=SNOW_LOOK.on?sw.w.mul(crownLies).mul(data.r.mul(.65).add(.35)).mul(leaf).mul(mix(smoothstep(.7,.95,N.y).mul(mix(.75,.18,bareY)),
        smoothstep(...TREE_WINTER.ramp,N.y.clamp()).mul(TREE_WINTER.top),info.y.sub(bareY)))
      :sw.w.mul(lies).mul(smoothstep(.7,.95,N.y)).mul(data.r.mul(.65).add(.35)).mul(leaf).mul(mix(.75,.18,info.y));
  }
  // (round 3) from afar: the seams between clumps and stands, the wood's dark inside under the open crown tops, and a
  // cedar stand darker and cooler (WOOD_MASS)
  const crownTop=close?open:data.r;
  col=col.mul(mass.dark).mul(mix(1,mix(WOOD_MASS.inside,1,crownTop),inside.mul(merged).mul(leaf)))
    .mul(mix(vec3(1),vec3(...WOOD_MASS.conifer.shade),merged.mul(info.y.oneMinus()).mul(leaf)));
  let finished=mix(col,mix(vec3(...treeSnow[0]),vec3(...treeSnow[1]),lit),snow);
  // (far view, ?far=1: far-view.js) from afar a tree is its crown's own lit colour (no bark, no dark inside, no
  // speckle), a step darker with the wooded hills; in winter toward the far mountain as the ground under it
  // (winter line 12-11) a winter with little snow: cold only where snow lies, and a bare broadleaf keeps its own light and
  // shade (WINTER_LAND.farTree): painted the far hills' one flat colour it stood on the lit snow as a grey disc
  if(FAR_VIEW.on&&WINTER_FAR){ // (winter, WINTER_FAR) the winter column in three: snowy, bare, and the conifers keep their dark green
    const wood=winterFarWood(mix(litColour,finished,sw.z.mul(FAR_VIEW.autumn)),sw.w,winterLand?mix(lies,1,farAsWas):float(1),pos.y);
    finished=farMix(finished,wood,(winterLand?bareFar.mul(WINTER_LAND.farTree).oneMinus():float(1)).mul(sw.w.mul(info.y.oneMinus()).mul(WINTER_FAR.conifer).oneMinus()).mul(FAR_VIEW.trees),pos);
  } else
  if(FAR_VIEW.on)finished=winterLand
    ?farMix(finished,farWood(mix(litColour,finished,sw.z.mul(FAR_VIEW.autumn)),sw.w.mul(mix(lies,1,farAsWas)),pos.y),bareFar.mul(WINTER_LAND.farTree).oneMinus().mul(FAR_VIEW.trees),pos)
    :farMix(finished,farWood(mix(litColour,finished,sw.z.mul(FAR_VIEW.autumn)),sw.w,pos.y),FAR_VIEW.trees,pos);
  // (summer line 12-11, greens.js; ?greens=0) from the middle distance out the woods take their own place in hue and
  // value (cooler and deeper than the rice plain, cedar stands apart from the broadleaves, broad patches, a step
  // toward the far mountain on high ground); a tree in blossom keeps its blossom; nothing in winter
  if(GREENS.on){
    // Both adjustments vanish inside the same radius. Keep all texture
    // sampling and derivative-dependent coverage outside the colour branch.
    const original=finished;
    finished=Fn(()=>{
      const colour=original.toVar();
      If(cameraPosition.distance(pos).greaterThan(GREENS.range[0]),()=>{
        colour.assign(toned(colour,woodTone({season:sw,broad:info.y,p:pos.xz,height:pos.y}),pos,blossom.oneMinus().clamp()));
        If(sw.x.notEqual(0).and(info.y.notEqual(0)),()=>{
          colour.assign(bloomed(colour,{season:sw,p:pos.xz,height:pos.y},pos,info.y));
        });
      });
      return colour;
    })();
  }
  // Clusters have a centre vertex and a ring of rim normals. Interpolate
  // their seasonal light, leaving the leaf pattern and coverage per pixel.
  if(grouped) {
    const light=varying(vec4(finished,snow));
    finished=light.rgb.mul(mix(look.pattern,1,light.a));
  }
  // The clouds' drifting shade (cloud-shade.js). The close trees take it with the sun's shadow map (extra.sunShadow, whose
  // node carries it: map-sun-shadow.js). The rest take no shadow map, and in the model's look their sunlit and shaded
  // colours lie close (the crowns' light is mostly their own forms), so through `direct` the shade hardly showed: it
  // darkened only the ground between the crowns, a dirty speckle (12-17). So it takes the finished colour as a shadow
  // takes a close crown's (TREE_SHADOW.strength): under the default shade's core .68 of it, which reads as the ground
  // beside it (the ground keeps about .78 of its shown brightness there, measured 12-17). Per vertex: a card's corners
  // lie within one tree, a patch of shade is some map units across.
  const cloudShade=extra.sunShadow?float(1):webGPUNode(()=>mix(1,varying(cloudSunlightAt(positionWorld.xz)),TREE_SHADOW.strength),()=>float(1));
  material.colorNode=finished.mul(ref(U.uWoodsDay?'uWoodsDay':'uDayLight','color')).mul(cloudShade); // (the woods' own night, daytime.js uWoodsDay)
  // The shadow (round 2): where the picture hands a tree from one form to the next pixel by pixel, the shadow map hands
  // it over a whole tree at a time (each tree its own lot, lotOf), so a tree's shadow is one mass and never a stipple of
  // two forms; between the close tiers the tree's shadow is its main tier's.
  const lotOf=k=>fract(tone.mul(k).add(.371));
  // (地面线 12-10, ?snowlook) in winter the picture hands over a whole tree at a time too, by the shadow's own lots: the
  // two forms' outlines do not match, and pixel by pixel their gaps let the dark ground through the snowy crowns as a
  // grid of dots all over the band where the forms meet (at the foot of the hills, the whole wood). Off winter, as it was.
  const handoff=(x,y,lot)=>SNOW_LOOK.on?sw.w.greaterThan(.5).select(lotOf(lot),noise(x,y)):noise(x,y);
  // Leave a margin at the .5 season boundary for varying interpolation.
  const wholeWinter=SNOW_LOOK.on?sw.w.greaterThan(.501):null;
  let visible=handoff(17,5,17.93).lessThan(smoothstep(...PIXELS.mark,shown).mul(kept));
  let cast=lotOf(17.93).lessThan(smoothstep(...PIXELS.mark,shown).mul(kept));
  const clear=ref('uSceneClear','vec4'), street=ref('uSceneEdge','vec3');
  const cleared=clear.z.greaterThan(0).and(tone.lessThan(100)).and(pos.xz.distance(clear.xy).lessThan(clear.z)).and(dot(pos.xz,street.xy).lessThanEqual(street.z));
  // With an earlier atlas handoff the billboard may be in the foreground.
  // Thin snowy broadleaves by distance from the view eye, not by which
  // representation won. The sun pass uses that same eye, not the light.
  const early = LARGE_AUTO_MAP && QUALITY_BUILD.vegetationLod < 1;
  let snowDrop = winterLand && !close ? info.y.mul(sw.w).mul(crownLies).mul(WINTER_LAND.onSnow.drop).mul(woods) : float(0);
  if (early && winterLand && !close) snowDrop = snowDrop.mul(smoothstep(5,9,dist));
  // (round 3) the trees in a seam between clumps step out, each at its own lot (WOOD_MASS gap), so the seam is a gap
  const inGap=fract(tone.mul(41.37).add(.19)).lessThan(mass.gap.mul(mix(.4,1,inside)))
    .or(fract(tone.mul(29.71).add(.43)).lessThan(bareY.mul(sw.w).mul(TREE_BARE.drop).mul(smoothstep(...TREE_BARE.dropPx,ppu.mul(.11))).mul(woods))) // (a bare wood from afar, TREE_BARE.drop)
    .or(fract(tone.mul(61.17).add(.29)).lessThan(FAR_VIEW.on?bareFar.mul(farWeight(pos)).mul(WINTER_LAND.farDrop).mul(woods):float(0)))
    .or(fract(tone.mul(83.41).add(.57)).lessThan(snowDrop));
  // (snow-cover.js WINTER_MERGE) a wood's broadleaf on snow from afar: left out, not a grey disc
  const atlasMerge = early && atlas ? smoothstep(5,10,dist) : 1;
  const mergedOnSnow=WINTER_MERGE&&!close?info.y.mul(sw.w).mul(smoothstep(...WINTER_MERGE.lies,lies)).mul(woods).mul(atlas?atlasMerge:smoothstep(...WINTER_MERGE.from,cameraPosition.distance(pos))).greaterThan(fract(tone.mul(19.19).add(.37))):null;
  if(mergedOnSnow){visible=visible.and(mergedOnSnow.not());cast=cast.and(mergedOnSnow.not());}
  if(grouped) visible=visible.and(varying(cleared.not().and(inGap.not()).select(1,0)).greaterThan(.5));
  else visible=visible.and(cleared.not()).and(inGap.not());
  cast=cast.and(cleared.not()).and(inGap.not());
  // from afar there is no grain of trees: each steps out at its own lot across the far view's range, and the wooded
  // ground carries the hills (FAR_DETAIL.trees; a yard's and a village's trees with them: a hamlet is under 3 px there)
  if(farGone){visible=visible.and(farGone.not()); cast=cast.and(farGone.not());}
  let shadowed=null;
  if(!card) {
    const near=ref('uNearEnabled').mul(smoothstep(TREE_LOD.start,TREE_LOD.end,dist.div(clamp(info.x.div(.11),.2,1.2))).oneMinus());
    visible=visible.and(atlas?handoff(0,0,23.71).greaterThanEqual(near):handoff(0,0,23.71).lessThan(near));
    cast=cast.and(atlas?lotOf(23.71).greaterThanEqual(near):lotOf(23.71).lessThan(near));
    if(!atlas){
      const px=size.mul(ref('uShowFocal')).div(max(dist,.01));
      const closer=varying(closeWeight);
      visible=visible.and(close?handoff(31,11,31.17).lessThan(closer):handoff(31,11,31.17).greaterThanEqual(closer));
      cast=cast.and(close?lotOf(31.17).lessThan(closer):lotOf(31.17).greaterThanEqual(closer));
      if(!close) {
        // Only in winter do colour and sun use identical per-tree lots. Fold
        // the lost mesh at its root before rasterising its overlapping lobes.
        // The bare-branch dither below is per pixel, never a reason to fold.
        if(wholeWinter) material.positionNode=wholeWinter.and(cast.not()).select(pos,geometry);
        shadowed=cast.and(noise(3,41).lessThan(bareY.mul(sw.w).mul(SNOW_LOOK.on?TREE_BARE_LOOK.thin:TREE_BARE.thin).mul(leaf)).not());
      }
      if(close) {
        const b=ref('uTierPx','vec4'), force=ref('uForceTier');
        const w0=smoothstep(b.x,b.y,px), w2=smoothstep(b.z,b.w,px).oneMinus().mul(w0.oneMinus()), n=handoff(7,23,7.23);
        const inTier=tier===0?n.lessThan(w0):tier===1?n.greaterThanEqual(w0).and(n.lessThan(w2.oneMinus())):n.greaterThanEqual(w2.oneMinus());
        if(tier===2 && wholeWinter) {
          // Winter hands off whole trees. The main pass can collapse a lost
          // lot or a bare clump with no twigs at either width. The sun keeps
          // its own position, threshold and mask.
          const chosen=force.greaterThan(-.5).select(force.equal(tier),lotOf(7.23).greaterThanEqual(w2.oneMinus()));
          const absent=cast.and(chosen).not().or(look.empty);
          material.positionNode=wholeWinter.and(absent).select(pos,geometry);
        }
        const mainTier=tier===0?w0.greaterThan(.5):tier===2?w2.greaterThan(.5):w0.lessThanEqual(.5).and(w2.lessThanEqual(.5));
        visible=visible.and(force.greaterThan(-.5).select(force.equal(tier),inTier));
        // The sun uses the dominant tier, not the colour handoff. Skip only
        // cards whose entire shadow mask is false, at either twig width.
        const castsTier=cast.and(force.greaterThan(-.5).select(force.equal(tier),mainTier));
        material.castShadowPositionNode=castsTier.not().or(look.empty).select(pos,shadowGeometry);
        shadowed=castsTier.and(look.solid); // the shadow stays where the tree makes way for the camera
        if(extra.makeWay && U.uViewFocus && U.uMakeWay) {
          // Trees make way for the camera: whatever of a tree stands in a cone between the eye and the point in
          // view, or right before the eye, is thinned out pixel by pixel.
          const M=extra.makeWay, toFocus=ref('uViewFocus','vec3').sub(cameraPosition), reach=max(length(toFocus),.0001), line=toFocus.div(reach), rel=positionWorld.sub(cameraPosition);
          const along=dot(rel,line), aside=length(rel.sub(line.mul(along))), off=aside.div(max(along,.0001));
          // (round 3: the cone no wider than a couple of trees, M.radius: from high up it had cleared a whole hillside)
          const before=smoothstep(reach.mul(M.before[0]),reach.mul(M.before[1]),along).oneMinus(), inCone=smoothstep(...M.cone,off).oneMinus().mul(smoothstep(...M.radius,aside).oneMinus());
          const atEye=smoothstep(reach.mul(M.eye[0]),reach.mul(M.eye[1]),length(rel)).oneMinus();
          visible=visible.and(fract(noise(31,11).add(.37)).lessThan(max(inCone.mul(before),atEye).mul(ref('uMakeWay'))).not());
        }
      }
    }
  }
  const opacity=visible.select(close?coverage:coverage.mul(bareY.mul(sw.w).mul(SNOW_LOOK.on?TREE_BARE_LOOK.thin:TREE_BARE.thin).mul(leaf).oneMinus()),0);
  if(atlas) {
    // Winter uses the same whole-tree lots in colour and depth. When both
    // reject the instance, no part of its billboard needs rasterising.
    if(wholeWinter) material.positionNode=wholeWinter.and(cast.not()).select(pos,geometry);
    const paint=material.colorNode, alpha=opacity.toVar();
    material.colorNode=Fn(()=>{
      // Keep implicit texture gradients and twig derivatives outside the
      // branch. Alpha-to-coverage still sees every neighbour's original alpha.
      normal.toStack(); coverage.toStack();
      const result=vec3(0).toVar();
      If(alpha.greaterThan(alphaTest),()=>{result.assign(paint);});
      return result;
    })();
    material.opacityNode=alpha;
  } else material.opacityNode=opacity;
  if(shadowed) material.maskShadowNode=shadowed;
  // A leaf's soft edge reaches the picture as cover (alphaToCoverage), so wherever it lands the stored alpha must stay
  // whole: the picture pass reads alpha as how much of the pixel is map, and an edge with less let the pale backdrop
  // through as an outline round every card. Colour replaces; alpha only fills up what was open.
  Object.assign(material,{blending:CustomBlending,blendSrc:OneFactor,blendDst:ZeroFactor,blendSrcAlpha:OneMinusDstAlphaFactor,blendDstAlpha:OneFactor});
  material.alphaTest=alphaTest; material.uniforms=U; material.defines={...definitions};
  return material;
}
// mountain cherries in flower (spring; midview 12-13): their pink as a hue, at `lift` times the lightness of the crown
// they replace. What the numbers have to carry (fix round 12-13, looked at from Nagaoka 9 and 14): a crown that is not
// green is drawn with TREE_LOOK.other's gain and light (1.2 and a warm sun low in blue, against the greens' 1.9 and a
// sun strong in green), some half of what a green crown gets, so lift 1.7 came out no lighter than the wood and, with
// the pale hue [1, .6, .7] and a fifth of the green left in the mix, a grey-brown mauve like dead trees. 2.8 is a step
// lighter than the green crowns in the sun; the hue is deeper in red than the old albedo (1.2/.72/.86, which washed to
// white) so it stays pink there, and its blue is held back so the shaded side is not purple.
export const CHERRY_BLOSSOM = Object.freeze({ hue: [1, .48, .64], lift: 2.8 });
