import { SNOW_PARTIAL, SNOW_LOOK, SNOW_AMOUNT, SNOW_RULE, SNOW_EARLY, SNOW_SPACE, FROZEN_LAKE, WINTER_LAND, WINTER_FAR, WINTER_READ, earlyLine, snowFacing, snowCover, snowTone } from './snow-cover.js';
import { mapAttribute as attribute, mapFloatAttributeOrZero } from './map-vertex-input.js';
import { DataTexture, FloatType, LinearFilter, RGBAFormat, Vector4 } from 'three';
import { instanceOrigin, seasonAt, paletteAt, live } from './map-material-nodes.js';
import { TERRAIN_FADE } from './terrain-detail-contract.js';
import { SHRINE } from './yahiko.js';
import { GROUND_DETAIL } from './ground-detail.js';
import { liteGroundNodes, liteReliefNodes } from './ground-detail-nodes.js';
import { PAPER } from './paper.js';
import { ART, MODEL_NIGHT } from './art.js';
import { paperWidths, paperAtWidths, paperColour } from './paper-nodes.js';
import { PLACE_SCENES } from './near-scenes.js';
import { grassCarpet, grassTint, groundSeasonAt, groundWearAt, groundWearWhere, groundFieldsAt, groundLampsAt } from './grass-carpet-nodes.js';
import { Fn, If, Loop, Break, float, dFdx, dFdy, normalWorld, normalLocal, varyingProperty, abs, atan, cameraPosition, cameraViewMatrix, cos, normalViewGeometry, clamp, dot, fract, fwidth, max, min, mix,
  bool, int, ivec2, textureLoad, diffuseColor, normalWorldGeometry, positionLocal, positionView, positionWorld, sin, smoothstep, step, texture, textureSize, uniform, uniformArray, vec2, vec3, vec4, wgslFn } from 'three/tsl';
import { TERRAIN_LOOK } from './look-wgsl/tables.js';
import { MAP_TERRAIN_RELIEF_WGSL, MAP_TERRAIN_GREEN_WGSL } from './look-wgsl/terrain.wgsl.js';
const dryRelief=wgslFn(MAP_TERRAIN_RELIEF_WGSL), dryGrass=wgslFn(MAP_TERRAIN_GREEN_WGSL);
const surfaceLook=uniformArray(TERRAIN_LOOK.map(row=>new Vector4(...row)),'vec4');
const onWebGPU=(native,fallback)=>Fn(([],builder)=>builder.renderer.backend?.isWebGPUBackend?native():fallback())();
// 1 where this pixel or any other of its 2×2 quad has 1 (`k` 0 or 1): fine derivatives see the row and the column
// neighbour, twice over the diagonal. Taken in uniform flow, so a branch on it is the same for the whole quad.
const quadAny=wgslFn('fn groundQuadAny(k: f32) -> f32 { let a = max(k, max(abs(dpdxFine(k)), abs(dpdyFine(k)))); return max(a, max(abs(dpdxFine(a)), abs(dpdyFine(a)))); }');
const dryGreen=(relief,k)=>onWebGPU(()=>dryGrass(relief,k,surfaceLook.element(5).xyz),()=>relief.mul(mix(vec3(1),vec3(.78,.96,.66),k)));
import { FAR_RIVERS, HOUSE_SIZE, PIXELS, TREE_SIZE, TREE_THINNING } from './show-law.js';
import { FIXED_HOUSE, SCALE_TUNING } from './scale-law.js';
import { WATER_WIDEN } from './water-distance.js';
import { woodMass, WOOD_MASS, TREE_LOOK } from './forest-nodes.js';
import { CELL, W100 } from './water-map.js';
import { P } from './scene.js';
import { FIELD_SINK } from './field-policy.js';
import { GROUND_BLEND } from './ground-blend.js';
import { quietGround, sharedGround, groundPatch, winterGround, winterFarWood, shade, shown, spread, toneOf } from './ground-blend-nodes.js';
import { FAR_VIEW, farMix, farPlain, farWood, farWeight } from './far-view.js';
import { FAR_DETAIL, FAR_GEAR } from './far-detail.js';
import { GREENS } from './greens.js';
import { SEASON_LIFE } from './season-life.js';
import { riverside, snowShape } from './season-life-nodes.js';
import { bloomed, toned, townBlock, woodTone, plainTone } from './greens-nodes.js';
import { CITY_ENABLED, CITY_WATER_BOUNDS } from './city-layout.js';
import { lakeBodyNode, lakeTiltNode, waterFieldNode, waterLightNodes } from './inland-water-nodes.js';
import { WATER_LOOK } from './water-look.js';
import { groundWaterLook, inlandBed, seaLook } from './water-look-nodes.js';

const unit = live;
const gridUV = (p, grid) => p.sub(grid.xy).div(grid.zw);
const edge = uv => min(min(uv.x,uv.x.oneMinus()),min(uv.y,uv.y.oneMinus()));
// (round 3, B3-FOREST) how far the far woods' clumps lean the ground's light: their outward lean, as a height slope (so
// negative), at about the trees' own strength (forest-nodes.js WOOD_MASS). Set by eye.
const WASH_LEAN = -.8;
// the wash's colour against the trees': it takes their saturation and gain (TREE_LOOK sat, gain; conifers TREE_LOOK.conifer
// and from afar WOOD_MASS.conifer; the broadleaves' mean TREE_LOOK.hue), times this for the ground's own light against the
// trees' (measured on screen, a zoom out over the same woods, summer 15:00: the trees at 15 about 129/160/101, the wash at
// 40–52 about 126/142/82 with a single gain .74; the ground's warm light yellows it, so the gain is per channel)
const WASH_GAIN = [.74 * .98, .74 * 1.1, .74 * 1.22];
const grain = p => fract(sin(dot(p, vec2(127.1,311.7))).mul(43758.5453));
const noise = p => {
  const i = p.floor(), f = p.fract(), u = f.mul(f).mul(vec2(3).sub(f.mul(2)));
  return mix(mix(grain(i),grain(i.add(vec2(1,0))),u.x),mix(grain(i.add(vec2(0,1))),grain(i.add(1)),u.x),u.y);
};
const cut = (v, at) => {
  const aa = max(fwidth(v).mul(.7), .012);
  return smoothstep(aa.negate().add(at), aa.add(at), v);
};

function landuseUV(p,grid) {
  const warp = vec2(noise(p.mul(9)),noise(p.mul(9).add(17))).sub(.5).mul(.035)
    .add(vec2(noise(p.mul(40)),noise(p.mul(40).add(5))).sub(.5).mul(.014));
  return gridUV(p.add(warp),grid).flipY();
}

// away: the point's distance from the camera, where the far view keeps only the trunk rivers (show-law.js FAR_RIVERS): a stream
// narrower than a trunk draws in from both banks as the view pulls out and is gone; it grows back where it was. hills:
// where the small ponds go with it (FAR_RIVERS.pond: in the hills, not on the plain)
function waterDistanceNode(p,source,grid,away,hills = 0) {
  const uv = gridUV(p,grid), margin = vec2(.5).div(vec2(textureSize(source,0)));
  // One read: a select would sample again inside its branch (same texel, same LOD). The read and the branch are one
  // Fn, so the texel's variable is assigned where the distance is first used, never only inside the branch.
  const widthOf = b => b.mul(255/20), insetOf = (w,g) => w.sub(1.6).mul(.6).clamp(0,1.4).mul(g.oneMinus());
  const read = Fn(() => {
    const river = source.sample(uv).level(0).toVar(), width = widthOf(river.b), inset = insetOf(width,river.g);
    const tributary = away ? smoothstep(...FAR_RIVERS.beyond,away).mul(max(smoothstep(...FAR_RIVERS.trunk,width).oneMinus(),river.a.oneMinus().mul(hills)))
      .mul(river.g.oneMinus()).mul(FAR_RIVERS.close) : 0;
    const out = float(99).toVar();
    If(min(min(uv.x,uv.x.oneMinus()).sub(margin.x),min(uv.y,uv.y.oneMinus()).sub(margin.y)).greaterThanEqual(0), () => {
      out.assign(river.r.mul(255).sub(128).div(12).sub(WATER_WIDEN).add(inset).add(tributary));
    });
    return vec4(out, river.gba);
  })();
  const sd = read.x, river = { g: read.y, b: read.z, a: read.w }, width = widthOf(river.b), inset = insetOf(width,river.g);
  // The water survey already distinguishes enclosed irrigation ponds from channels in alpha.
  const pond=ART.model ? river.a.oneMinus() : float(0);
  const shore=ART.model ? sd.add(noise(p.mul(31)).sub(.5).mul(.42).mul(pond)) : sd;
  return { uv, sd:shore, width, inset, lake:river.g, pond };
}

// the hills' large light and shade (far-detail.js FAR_DETAIL.large): a column a season, weighted by the season here
const bySeason=(column,season)=>season.x.mul(column[0]).add(season.y.mul(column[1])).add(season.z.mul(column[2])).add(season.w.mul(column[3]));
const byRow=(rows,season)=>vec3(...rows[0]).mul(season.x).add(vec3(...rows[1]).mul(season.y)).add(vec3(...rows[2]).mul(season.z)).add(vec3(...rows[3]).mul(season.w));
const farToned=FAR_DETAIL.large.tone.lit.map((lit,i)=>[...lit,...FAR_DETAIL.large.tone.shade[i]].some(v=>v!==1)?1:0); // (which seasons tone at all)
// the tone by the form smoothed over `wide`: `k` how much of it applies here. One sample, and only where it applies.
function farTone(U,p,season,k) {
  const T=FAR_DETAIL.large.tone;
  return Fn(()=>{
    const result=vec3(1).toVar(),amount=k.mul(bySeason(farToned,season)).toVar();
    If(amount.greaterThan(0),()=>{
      const fuv=gridUV(p,unit(U,'uFarReliefGrid','vec4')),sun=unit(U,'uFarSun','vec3');
      const slope=texture(U.uFarRelief.value,fuv).level(0).zw.mul(2).sub(1).mul(U.uFarReliefWide.value*T.steep);
      const lean=dot(vec3(slope.x.negate(),1,slope.y.negate()).normalize(),sun).sub(sun.y);
      const lit=smoothstep(0,T.lean,lean),shade=smoothstep(0,T.lean,lean.negate());
      const tone=mix(mix(vec3(1),byRow(T.shade,season),shade),byRow(T.lit,season),lit);
      result.assign(mix(vec3(1),tone,amount.mul(smoothstep(0,.03,edge(fuv)))));
    });
    return result;
  })();
}

// a town's built-up share from afar (greens.js GREENS.town: blur, feather), four samples of the blurred mask
// (perf/ground) townBlock weighs it by smoothstep(T.range, the camera's distance): nearer than T.range[0] it is not
// read (the block is 0 there, every season). The level comes from explicit gradients, 2^blur times the pixel's, which
// is the bias's own level, so the reads may sit in the per-pixel branch.
function townDense(U,uv) {
  return Fn(() => {
  const T = GREENS.town, tex = texture(U.uMask.value), scale = 2 ** T.blur;
  const dx = vec2(0).toVar(), dy = vec2(0).toVar(), dense = float(0).toVar();
  dx.assign(dFdx(uv).mul(scale)); dy.assign(dFdy(uv).mul(scale));
  const at = o => texture(U.uMask.value,uv.add(o)).grad(dx,dy).b;
  If(cameraPosition.distance(positionWorld).greaterThan(T.range[0]), () => {
    if (!T.feather) { dense.assign(at(vec2(0))); return; }
    const o = vec2(T.feather * scale).div(vec2(textureSize(tex,0)));
    dense.assign(at(o).add(at(o.negate())).add(at(vec2(o.x,o.y.negate()))).add(at(vec2(o.x.negate(),o.y))).mul(.25));
  });
  return dense;
  })();
}

function cityWeightNode(U,p) {
  const bounds = unit(U,'uCityBounds','vec4'), d = min(p.sub(bounds.xy),bounds.zw.sub(p));
  return smoothstep(0,.14,min(d.x,d.y)).mul(unit(U,'uCityOn'));
}

function townRoofNode(p, px, street, snowK = null, winterK = null) {
  const warp = vec2(noise(p.mul(2.1).add(3)), noise(p.mul(2.1).add(40))).sub(.5);
  const point = p.add(warp.mul(.05)), lot = point.div(.026), id = lot.floor(), f = lot.fract();
  const h = grain(id), h2 = grain(id.add(17.3));
  const roof = h.lessThan(.58).select(vec3(.18,.19,.21), h.lessThan(.78).select(vec3(.25,.13,.095),
    h.lessThan(.9).select(vec3(.085,.15,.25),vec3(.16,.055,.04)))).mul(h2.mul(.36).add(.82));
  const half = vec2(h2, h2.mul(7.3).fract()).mul(.14).add(.3), d = f.sub(.5).abs();
  const aa = px.mul(1.2/.026).clamp(.02,.3), on = smoothstep(half.sub(aa),half.add(aa),d).oneMinus();
  const pitch = h2.greaterThan(.5).select(f.x, f.y).lessThan(.5).select(1.18,.8);
  // (fifth round, WINTER_FAR) winter: under snow white roofs between dark walls, from afar one blue-grey block; without
  // snow a deeper tile colour
  const F = snowK && WINTER_FAR, yard = F ? mix(street.mul(.9),vec3(...F.wall),snowK.mul(.85)) : street.mul(.9);
  const mean = F ? mix(mix(yard,mix(vec3(.1,.105,.12),vec3(...F.tile),winterK),.88),vec3(...F.town),snowK) : mix(yard,vec3(.1,.105,.12),.88);
  const fine = mix(yard,(F?mix(roof,vec3(.9,.92,.95),snowK):roof).mul(pitch),on.x.mul(on.y).mul(step(.12,h.mul(5.7).fract())));
  const roofs = mix(mean,fine,smoothstep(1.6,4,float(.026).div(max(px,.00001))));
  const block = point.div(.17).add(vec2(noise(p.mul(.7)),noise(p.mul(.7).add(9))).mul(.5)).fract().sub(.5).abs();
  const lane = smoothstep(.03,.07,min(block.x,block.y)).oneMinus().mul(smoothstep(1.5,5,float(.17).div(max(px,.00001))));
  return mix(roofs, street.mul(1.04), lane.mul(.7));
}

// These textures can arrive after boot; bind a valid placeholder until then. Each gets its own (one texture shared by all
// three folded their reads into one binding: the slopes read the detail map), filtered like the real ones (a nearest one
// built the reads as unfiltered level-0 loads, kept after the real texture came). When the texture the shader was
// built with is replaced, the material is rebuilt so the reads take the real one's sampling.
function delayedTerrainTextures(mat, U) {
  const made = [];
  mat.addEventListener('dispose', () => made.forEach(t => t.dispose()), { once:true });
  return key => {
    const placeholder = new DataTexture(new Uint8Array([128,128,128,255]),1,1);
    placeholder.magFilter = placeholder.minFilter = LinearFilter; placeholder.needsUpdate = true; made.push(placeholder);
    return texture(U[key].value || placeholder).onRenderUpdate((_,node) => {
      const now = U[key].value || placeholder;
      if (node.value !== now) { node.value = now; mat.needsUpdate = true; }
    });
  };
}

// One gate for the entire cell search. Both uses (floor and normal) are weighted
// by cover * inWoods. Above the largest merge start all woodMass weights are
// zero too (treePx = ppu * .11 in forest-nodes.js); keep the bare winter floor.
const lastMergeStart = Math.max(...WOOD_MASS.levels.map(level => level.merge[0]));
function groundMass(p, ppu, broad, winter, coverage) {
  const packed = Fn(() => {
    // Materialize the implicit-LOD woods sample outside divergent flow.
    const species = broad.toVar(), bare = winter.mul(species).toVar();
    const result = vec4(0, 0, 1, 0).toVar();
    If(coverage.greaterThan(0).and(ppu.mul(.11).lessThanEqual(lastMergeStart)), () => {
      const mass = woodMass(p, ppu, species, bare);
      result.assign(vec4(mass.lean, mass.dark, mass.merge));
    });
    return result;
  })();
  return { lean: packed.xy, dark: packed.z, merge: packed.w };
}

// The snowless winter wood under the cached atlas (see the `cache` branch): it
// comes in under `reach` [whole, gone] of camera distance (gone before the county
// view at 62), `share` of the way; `blot` two noise scales of the stand patches,
// `edge` where a patch starts and is whole, `dark` its factor on the ground,
// `tint` the winter ground drawn a step toward the main line's grey.
// By eye against the main line's winter at 8 to 30. Linear.
const WINTER_WOOD = { reach: [40, 54], share: .9, blot: [11, 29], edge: [.5, .62], dark: [.42, .41, .41], tint: [.97, 1.01, 1.08] };
// A town's winter ground close up. The atlas holds the far view's dark town grid (snow-cover.js WINTER_READ.grid:
// cleared roads and dark walls between white roofs), made for where the houses are blocks (FAR_GEAR.town); nearer, with
// the houses drawn one by one, it was bare brown earth between them however much snow lay. There the built-up area
// takes the winter palette's own ground: white where the snow lies, the bare winter colour where none does.
// `share` of the way, so the town keeps a little of its own tone.
const WINTER_TOWN = { share: .92 };
// Only the full map supplies the stand raster (blue is crown relief, not species).
export function setGroundNodes(mat, U, { surf, woods, grass, model, stands = false, bake, cache }) {
  const p = positionWorld.xz, prefMask = texture(U.uPref.value, gridUV(p, unit(U, 'uPrefGrid', 'vec4')));
  const woodUV = gridUV(p, unit(U, 'uWoodsGrid', 'vec4')), wood = texture(U.uWoods.value, woodUV);
  const litGrass = model && new URLSearchParams(globalThis.location?.search).get('grass') !== '0';
  const lite = U.uLiteRelief && liteReliefNodes(U, p);
  const detail = lite && liteGroundNodes(U, p, edge(woodUV).greaterThan(0).select(wood.g.oneMinus(), .35));
  let rawHeight = mapFloatAttributeOrZero('aRelief'), rawRidge = mapFloatAttributeOrZero('aRidge');
  // A regional cell (.052 units across) goes from 2.4 to 1.4 CSS pixels.
  // Also require the map's far-view fade, so a small window keeps close detail.
  const overviewLOD = litGrass && !lite && GROUND_BLEND.on && FAR_DETAIL.on && FAR_VIEW.on;
  const overviewWeight = (point,depth) => farWeight(point).mul(smoothstep(.022,.036,depth.abs().div(max(1,unit(U,'uShowFocal')))));
  if (overviewLOD) {
    // Only change this material's vertices. Three copies positionNode to
    // the shadow override, which must keep its own fixed terrain indices.
    const before = mat.setupPosition, profile = varyingProperty('vec2','vOverviewRelief');
    mat.setupPosition = function(builder) {
      const vertex = before.call(this,builder);
      if (builder.geometry.hasAttribute('aOverviewPosition')) {
        const target = attribute('aOverviewPosition','vec3'), shape = attribute('aOverviewShape','vec4');
        const depth = cameraViewMatrix.mul(vec4(positionLocal,1)).z;
        const k = overviewWeight(positionLocal,depth).toVar('foldGround');
        profile.assign(vec2(attribute('aRelief','float').add(target.y.sub(positionLocal.y).mul(k)),
          mix(attribute('aRidge','float'),shape.w.mul(8),k)));
        normalLocal.assign(mix(normalLocal,shape.xyz,k));
        positionLocal.assign(mix(positionLocal,target,k));
      }
      return vertex;
    };
    const projected = (input,channel) => Fn(([],builder) => builder.geometry.hasAttribute('aOverviewPosition') ? profile[channel] : input)();
    rawHeight = projected(rawHeight,'x');
    rawRidge = projected(rawRidge,'y');
  }
  const h = lite ? mix(rawHeight, lite.height, lite.weight) : rawHeight;
  const ridgeValue = lite ? mix(rawRidge, lite.ridge, lite.weight) : rawRidge;
  // (ground-blend round 2, ?blend=1) the county's edge: the land does not stop on the outline; it runs out past it in
  // a frayed band (as far as the wide falloff says, pushed in and out by a noise) and thins onto the paper there, the
  // way paint runs out at a model's base. Inside the outline nothing changes. GROUND_BLEND.edge
  const frayAt = (falloff, frayed) => {
    const E = GROUND_BLEND.edge;
    const rough = noise(p.div(E.grain[0])).mul(.5).add(noise(p.div(E.grain[1]).add(31)).mul(.3)).add(noise(p.div(E.grain[2]).add(57)).mul(.2));
    const reach = falloff.sub(mix(.47, E.far, rough)).div(float(.5).sub(mix(.47, E.far, rough))).clamp(); // 1 on the outline, 0 where the band ends
    // (four sizes of noise, every other one on turned axes and all pushed about by a larger one: two sizes on the
    // map's own axes showed the noise's square cells along the edge)
    const turned = vec2(p.x.mul(.8).sub(p.y.mul(.6)), p.x.mul(.6).add(p.y.mul(.8)));
    const push = vec2(noise(p.div(E.tooth[0]*2.3).add(91)), noise(p.div(E.tooth[0]*2.3).add(47))).sub(.5).mul(E.tooth[0]*1.6);
    const tooth = noise(p.add(push).div(E.tooth[0]).add(3)).mul(.34).add(noise(turned.add(push).div(E.tooth[0]*.47).add(19)).mul(.28))
      .add(noise(p.add(push).div(E.tooth[1]).add(61)).mul(.22)).add(noise(turned.div(E.tooth[1]*.43).add(7)).mul(.16));
    return shown(reach, tooth).mul(E.cover).mul(frayed).mul(reach.mul(.5).add(.5));
  };
  const landMask = smoothstep(.38, .62, prefMask.r);
  const paperK = GROUND_BLEND.on && model ? Fn(() => {
    // (12-11) from afar the thinned band read as a ring of dirty olive round the county (and grey-yellow round the
    // snow): there the land ends on its outline, a board lying on the paper (E.board, the shadow below)
    const frayed = smoothstep(...FAR_GEAR.edge, cameraPosition.distance(positionWorld)).oneMinus().toVar();
    // The fringe can only raise the mask, never past 1 (E.cover = .9).
    // Keep the filtered mask read unconditional; only noise varies by lane.
    const falloff = prefMask.b.toVar(), land = landMask.toVar();
    If(land.lessThan(1).and(frayed.greaterThan(0)), () => {
      land.assign(max(land, frayAt(falloff, frayed)));
    });
    return land.oneMinus();
  })() : landMask.oneMinus();
  const border = prefMask.r.sub(.5).abs().div(max(fwidth(prefMask.r), .0001)).negate().add(1.2).clamp().mul(GROUND_BLEND.on && model ? GROUND_BLEND.edge.line : 1);
  let water, waterData, lean, warmGround, terrainOcclusion, lightMask, canopyLight, townShared;
  const delayed = delayedTerrainTextures(mat, U);
  const col = key => unit(U,key,'color'), grid = key => unit(U,key,'vec4');
  const sample = (key,uv) => texture(U[key].value,uv);
  // (perf/ground) the detail map read once for the colour (its steepness, .b) and the normal (its lean, .xy): two reads
  // of one texel through two uniforms before, which the compiler could not merge
  const detailMap = { uv: gridUV(positionWorld.xz,grid('uDetailGrid')) };
  detailMap.texel = delayed('uDetail').sample(detailMap.uv).toVar('detailTexel');
  const season=groundSeasonAt(U,positionWorld); // (12-09: seasonAt read zero here; grass-carpet-nodes.js)
  const shoreSnow = unit(U,'uShoreSnow');
  const lies = SNOW_PARTIAL ? Fn(() => {
    const cover = float(0).toVar('snowLies');
    // A moving season front can leave the shore snowy after local winter has ended.
    If(season.w.notEqual(0).or(shoreSnow.notEqual(0)), () => {
      // (snow-cover.js snowIndex) the index is a height and inland term plus four noises, together never more than
      // `reach` either way; well inside the white or well below the line the cover is exactly 1 or 0 without them
      const R = SNOW_RULE, line = earlyLine(a => R.none + (R.all - R.none) * a, SNOW_EARLY.first), [ax, az, a0] = SNOW_SPACE.inland;
      const reach = R.drift + R.grain + R.patch[0] + R.patch[1] + .01;
      const base = dot(p, vec2(ax, az)).add(a0).clamp().mul(R.inland).add(positionWorld.y.sub(SNOW_SPACE.surface).max(0).mul(R.height)).toVar();
      If(base.sub(reach).greaterThanEqual(line + R.band), () => { cover.assign(1); })
        .ElseIf(base.add(reach).greaterThan(line - R.edge), () => { cover.assign(snowCover(positionWorld)); });
    });
    return cover;
  })() : float(1);
  mat.groundColorNode = (() => {
    const coarse = overviewLOD && overviewWeight(positionWorld,positionView.z).toVar('coarseGround');
    const fineShare = overviewLOD ? coarse.oneMinus() : 1;
    const detailed = condition => overviewLOD ? condition.and(coarse.lessThan(1)) : condition;
    const maskUV = landuseUV(p,grid('uGrid'));
    const mask = sample('uMask',maskUV);
    const pref = smoothstep(.02,.92,prefMask.g);
    waterData = waterDistanceNode(p,texture(U.uWater100.value),grid('uWater100Grid'),cameraPosition.distance(positionWorld),smoothstep(...FAR_RIVERS.pond.hills,rawHeight));
    // The city's own water counts only inside the city's bounds (its weight is exactly 0 outside): read it only there.
    // The land-use raster (100 m cells) is magnified at every view, so its level-0 read is the filtered read; the cut's
    // screen-space width is taken there from the reads one pixel over (a derivative cannot be taken in the branch).
    const cityK = cityWeightNode(U,p).toVar();
    const cityWater = Fn(() => {
      const cityUV = gridUV(p,grid('uGrid')).flipY().toVar(), cityDx = dFdx(cityUV).toVar(), cityDy = dFdy(cityUV).toVar();
      const c = float(0).toVar();
      If(cityK.greaterThan(0), () => {
        const at = uv => texture(U.uMask.value,uv).level(0).a.oneMinus();
        const v = at(cityUV).toVar(), aa = max(abs(at(cityUV.add(cityDx)).sub(v)).add(abs(at(cityUV.add(cityDy)).sub(v))).mul(.7),.012);
        c.assign(smoothstep(aa.negate().add(.47),aa.add(.47),v));
      });
      return c;
    })();
    water = mix(cut(waterData.sd.negate(),0),cityWater,cityK).mul(smoothstep(0,.3,pref)).toVar();
    const detailWeight = smoothstep(0,.3,pref), townCover = cut(mask.b,.55).mul(detailWeight);
    if (!cache) townShared = townCover; // (the cached ground reads it only in its own branches: townCoverHere)
    const lightsOn = unit(U,'uLights').greaterThan(0);
    const n = noise(p.mul(7)).mul(.6).add(noise(p.mul(23).add(5)).mul(.4));
    // towns at night. The map's: patches of a noise over the land-use town block. The model's (art.js MODEL_NIGHT.pool):
    // the light lies where the houses actually stand (ground.js SETTLED: a soft disc round each house), brightest
    // among them and fading out with them, so it reads as thrown by their windows; the town block keeps only a low
    // even glow, for the overview, where the houses are not drawn one by one. Both are 0 by day: the cached ground
    // leaves them out then (a branch on one value for the frame, so its derivatives and filtered reads are valid).
    // (the town cover is used by day too, by the terrain materials and the fields: it is taken before the branch)
    // The cached ground uses the town cover only at night and in the near winter woods, each a branch on one value for the
    // frame: each takes its own read of it there (a node shared by both would be assigned only in the first).
    const townCoverHere = () => cut(sample('uMask',landuseUV(p,grid('uGrid'))).b,.55).mul(detailWeight);
    const glow = make => cache ? Fn(() => {
      const out = vec3(0).toVar('settlementGlow');
      If(lightsOn, () => { out.assign(make(townCoverHere())); });
      return out;
    })() : make(townCover).toVar('settlementGlow');
    if (model && MODEL_NIGHT.on) warmGround = glow(town => lampPool(U, p, town).mul(water.oneMinus()));
    else warmGround = glow(town => vec3(1,.5,.17).mul(unit(U,'uLights')).mul(town).mul(water.oneMinus())
      .mul(smoothstep(.6,.86,n).mul(1.7).add(.04)));
    if (cache) {
      const county = () => texture(cache.texture,gridUV(p,uniform(cache.grid,'vec4'))).level(0);
      let texel = cache.inset ? null : county().toVar();
      if (cache.inset) {
        const uv=gridUV(p,uniform(cache.inset.grid,'vec4'));
        const insetWeight=smoothstep(.006,.085,edge(uv)).mul(smoothstep(15,32,unit(U,'uTerrainDistance')).oneMinus()).mul(season.w.oneMinus()).toVar();
        // (perf/ground) where the inset covers fully (weight 1: well inside its square, nearer than 15, no snow season)
        // the county texel under it has weight 0: not read (an explicit-LOD read, so the per-pixel branch is fine)
        texel=Fn(()=>{
          const c=vec4(0).toVar();
          If(insetWeight.lessThan(1),()=>{ c.assign(county()); });
          return c;
        })();
        // Read the inset only where it shows: outside its square, from 32 out and in full snow season its weight is
        // exactly 0 and the mix keeps the county texel. An explicit-LOD read, so a per-pixel branch is fine.
        const farm=Fn(()=>{
          const f=vec4(0).toVar();
          If(insetWeight.greaterThan(0),()=>{ f.assign(texture(cache.inset.texture,uv).level(0)); });
          return f;
        })();
        texel=mix(texel,farm,insetWeight).toVar();
        // Keep some relief even where the ground itself is completely in shade.
        // The stored colour changes from foliage to autumn and snow with the stand.
        canopyLight=texel.rgb.mul(texel.rgb).mul(.50).add(vec3(.041,.066,.052)).mul(texel.a).mul(insetWeight);
      }
      terrainOcclusion = float(1);
      let ground=texel.rgb.mul(texel.rgb).mul(mix(1,unit(U,'uWoodsNight'),texel.a));
      // The atlas is painted as from 60 out: a snowless wood is one withered brown
      // there. Closer in it is the winter ground again, broken by the stands into
      // darker patches (the main line's near ground). Gone by the county view.
      if(WINTER_LAND.on&&SNOW_PARTIAL&&model){
        const B=WINTER_WOOD, reach=smoothstep(...B.reach,unit(U,'uTerrainDistance')).oneMinus();
        const before=ground;
        ground=Fn(()=>{
          const out=before.toVar();
          // Water and the snow are shared with the rest of the material: their
          // variables must be declared here, never first inside the branch below.
          const dry=lies.oneMinus().mul(water.oneMinus()).toVar();
          // The camera's distance is one value for the frame: from the county view
          // out this costs one uniform branch and nothing else (the woods and town reads are inside it).
          // (perf/ground) the town cover and the woods are read only where the snow season shows (season.w > 0) in the
          // pixel's 2×2 group: a branch on the group's own value, so the filtered reads in it stay valid (WebGL: always)
          const wintry=onWebGPU(()=>quadAny(season.w.greaterThan(0).select(float(1),float(0))).greaterThan(0),()=>bool(true));
          If(reach.greaterThan(0).and(wintry),()=>{
            const bare=dry.mul(townCoverHere().oneMinus()).toVar();
            const closure=smoothstep(.09,.76,wood.r).mul(step(0,edge(woodUV))).toVar();
            If(season.w.greaterThan(0),()=>{
              const woods=max(closure,smoothstep(.3,.8,h));
              const k=season.w.mul(bare).mul(woods).mul(reach).toVar();
              If(k.greaterThan(0),()=>{
                const blot=noise(p.mul(B.blot[0])).mul(.62).add(noise(p.mul(B.blot[1]).add(13)).mul(.38));
                const dark=smoothstep(B.edge[0],B.edge[1],blot).mul(smoothstep(.05,.6,woods));
                const floor=winterGround(p).mul(vec3(...B.tint)).mul(mix(vec3(1),vec3(...B.dark),dark));
                out.assign(mix(out,floor,k.mul(B.share)));
              });
            });
          });
          return out;
        })();
      }
      if(WINTER_READ&&model){
        // the level the atlas read the built-up area at (townSeen below, at far 1: 2^4 of the atlas's own pixel)
        const texelAt=(tex,width)=>width/(tex.image?.width||1), level=Math.max(0,Math.log2(texelAt(cache.texture,cache.grid.z)/texelAt(U.uMask.value,U.uGrid.value.z))+4);
        const before=ground, reach=smoothstep(...GREENS.town.range,unit(U,'uTerrainDistance')).oneMinus().mul(WINTER_TOWN.share);
        ground=Fn(()=>{
          const out=before.toVar(), k=season.w.mul(water.oneMinus()).mul(reach).toVar(), cover=float(lies).toVar();
          // (level-0 and explicit-level reads, so the branch is fine; nothing is read outside winter or in the far view)
          If(k.greaterThan(0),()=>{
            const uv=landuseUV(p,grid('uGrid')).toVar(), town=smoothstep(...GREENS.town.winter.at,texture(U.uMask.value,uv).level(level).b);
            // the fields and open lowland too: the atlas has them brown between the towns. Its alpha is the woods and
            // the hills, which it draws under snow already, a little darker: those stay
            const built=max(town,texel.a.oneMinus()).mul(k).toVar();
            If(built.greaterThan(0),()=>{
              const w=vec4(0,0,0,1), tone=name=>paletteAt(U[name].value,w,positionWorld,cover);
              const floor=mix(tone('uSeasonTop'),tone('uSeasonTown'),smoothstep(.3,.7,texture(U.uMask.value,uv).level(0).b));
              const lit=SNOW_LOOK.on?mix(floor,floor.mul(snowTone(normalWorld,vec3(.95)).div(.95)),cover):floor;
              out.assign(mix(out,lit,built));
            });
          });
          return out;
        })();
      }
      const albedo=ground;
      if(!cache.inset)return albedo;
      // Only the survey colours are cached. Retain live ground wear at the camera,
      // grain on the grass and the contact shadows. No snapshot of moving water.
      // (no wear shows through lying snow, as in the live ground above: dryLand)
      const wear=groundWearWhere(p).mul(season.w.mul(lies).oneMinus());
      const pressed=mix(albedo,albedo.mul(vec3(1.09,1.01,.84)),max(wear.r,wear.a.mul(.85)));
      const worn=mix(pressed,vec3(.288,.232,.14),smoothstep(.24,.77,wear.g));
      const detail=mix(worn,vec3(.35,.30,.224),smoothstep(.22,.8,wear.b));
      const close=smoothstep(6,17,unit(U,'uTerrainDistance')).oneMinus();
      // The grain is gone (a factor of exactly 1) from 17 out: one value for the frame, so skip its noise there.
      const grainK=Fn(()=>{
        const k=float(1).toVar();
        If(close.greaterThan(0),()=>{ k.assign(noise(p.mul(47.8)).sub(.5).mul(.21).mul(close).add(1)); });
        return k;
      })();
      let colour=detail.mul(grainK);
      // The broad directional shade is live, even when the albedo is cached.
      const distant=farWeight(positionWorld);
      if(WINTER_READ){
        const facing=mix(WINTER_READ.calm[1],WINTER_READ.calm[0],snowFacing(normalWorld));
        colour=colour.mul(mix(1,facing,season.w.mul(lies).mul(distant).mul(smoothstep(.12,.65,h))));
      }
      if(FAR_DETAIL.on && FAR_DETAIL.large.on && U.uFarRelief?.value) colour=colour.mul(farTone(U,p,season,
        distant.mul(mix(1,lies,season.w)).mul(smoothstep(.18,.65,rawHeight)).mul(water.oneMinus())));
      return colour;
    }
    const terrainGrid = grid('uTerrainGrid'), terrainUV = gridUV(p,terrainGrid);
    const terrainForm = delayed('uTerrainFeatures').sample(terrainUV).toVar('terrainForm');
    const terrainWeight = unit(U,'uTerrainReady').mul(unit(U,'uTerrainEnabled'))
      .mul(smoothstep(TERRAIN_FADE.start,TERRAIN_FADE.end,unit(U,'uTerrainDistance')).oneMinus())
      .mul(smoothstep(0,.65,min(min(terrainUV.x,terrainUV.x.oneMinus()).mul(terrainGrid.z),min(terrainUV.y,terrainUV.y.oneMinus()).mul(terrainGrid.w))))
      .mul(smoothstep(.18,.65,h)).mul(water.oneMinus()).mul(townCover.oneMinus()).mul(smoothstep(.85,.99,pref)).toVar();
    const terrainMaterial = terrainWeight.mul(unit(U,'uTerrainMaterials')).toVar();
    const cliff = smoothstep(.16,.72,terrainForm.b).mul(max(terrainForm.r,smoothstep(2,4.5,h)).mul(.55).add(.45)).toVar();
    const scree = terrainForm.r.mul(smoothstep(.04,.24,terrainForm.b)).mul(smoothstep(.38,.72,terrainForm.b).oneMinus()).mul(smoothstep(1.3,3.3,h));
    terrainOcclusion = mix(1,terrainForm.a.mul(terrainForm.r.mul(.13).oneMinus()).mul(terrainForm.g.mul(.07).add(1)),terrainMaterial);
    const palette = name => paletteAt(U[name].value, season, positionWorld, lies);
    const seasonal = (name,base) => SNOW_PARTIAL ? palette(name) : unit(U,'uSeasonActive').lessThan(.5).select(col(base),palette(name));
    const land=seasonal('uSeasonTop','uTopColour'), pad = cut(mask.r,.48), forest = cut(mask.g,.48).toVar(), town = cut(mask.b,.55);
    // (winter redo) where the snow lies (snow-cover.js). (winter line 12-11, WINTER_LAND) `snowed`: how much of the snow
    // season's snow lies at this point — the blend below stood down for the whole snow season (season.w); now only
    // under the snow, so a winter with little snow keeps its bands and drifts on the snowless land
    const bareWinter=WINTER_LAND.on&&SNOW_PARTIAL, snowed=bareWinter?season.w.mul(lies).toVar('snowSeason'):season.w;
    let open = land, paddy = seasonal('uSeasonPad','uPad'), street = seasonal('uSeasonTown','uTown'), woodEdge = forest;
    if (stands && model && !lite) {
      // Let a stand read as a single patch on a distant slope. Share the **live** terrain,
      // soil and wear rasters with the foreground; the colour cache only stores albedo.
      const far = bake ? float(1) : smoothstep(11,36,cameraPosition.distance(positionWorld));
      // The camera-local masks move under a pan. Never burn them into the atlas.
      const wear=bake ? vec4(0) : groundWearAt(p).toVar(), fieldGap=bake ? float(0) : groundFieldsAt(p).g;
      const speckle=mix(noise(p.mul(47.8)),.5,far);
      const soil=noise(p.mul(2.18)).mul(.60).add(noise(p.mul(7.6)).mul(.27)).add(speckle.mul(.13)).toVar();
      const tuft=soil.sub(.5).mul(mix(.50,.15,far)).add(1).toVar();
      const openGrass=sharedGround(season,p,land,grassTint(season,p),snowed);
      const meadow=mix(land,openGrass,.87).mul(tuft).mul(vec3(.93,.97,.91));
      const continuous=smoothstep(.09,.76,wood.r).mul(step(0,edge(woodUV))).toVar('standClosure');
      const planted=max(continuous,forest.mul(.87));
      const cover=max(planted,smoothstep(.035,.40,h).mul(.98)).toVar();
      const valley=smoothstep(-.11,.15,ridgeValue);
      const grove=mix(soil.mul(.54).add(wood.g.mul(.46)),valley.mul(.67).add(.14),far);
      const green=mix(vec3(.031,.076,.052),vec3(.091,.164,.069),grove);
      const dye=mix(green,mix(vec3(.127,.098,.046),vec3(.30,.193,.048),grove),season.z.mul(.79));
      const shade=mix(1,wood.b.mul(.64).add(.64),continuous);
      const seasonalDye=mix(dye,vec3(.21,.165,.114),season.w);
      const woodFloor=seasonalDye.mul(mix(vec3(1),vec3(.85,.96,1.08),smoothstep(.12,1.44,h).mul(far))).mul(tuft).mul(shade);
      const ground=mix(meadow,woodFloor,cover);
      const press=mix(ground,ground.mul(vec3(1.09,1.01,.84)),max(wear.r,wear.a.mul(.85)));
      const path=mix(press,vec3(.288,.232,.14).mul(tuft),smoothstep(.24,.77,wear.g.add(soil.sub(.5).mul(.29))));
      const townBase=mix(path,vec3(.261,.225,.157).mul(tuft),smoothstep(.17,.77,mask.b).mul(.58));
      const earth=mix(townBase,vec3(.35,.30,.224).mul(tuft),smoothstep(.22,.8,wear.b));
      // The 100 m land-use raster calls part of the little park paddy. The town's actual
      // fields stop at its boundary. Do not paint standing water inside the entrance garden.
      const local=p.sub(vec2(...P(...SHRINE)));
      const garden=smoothstep(.48,.68,max(abs(local.x),abs(local.y.sub(.17)).mul(.79))).oneMinus();
      // The flooded plots draw their own water. Keep their unflooded shoulders
      // grassy even where the survey calls the entire village a spring paddy.
      const wetTint=mix(.46,.12,season.x);
      const beds=mix(earth,paddy,max(pad.mul(wetTint),fieldGap.mul(.34)).mul(cover.oneMinus()).mul(townCover.oneMinus()));
      const crop=mix(beds,mix(press,meadow,.46).mul(mix(.94,1.04,speckle)),garden);
      const gravel=smoothstep(.105,.145,abs(local.x)).oneMinus().mul(smoothstep(.05,.14,local.y)).mul(smoothstep(.26,.31,local.y).oneMinus());
      const paddies=mix(crop,vec3(.34,.287,.195).mul(tuft),gravel.mul(.66));
      const bare=smoothstep(.625,.799,normalWorld.y.abs()).oneMinus().mul(smoothstep(.045,.23,h));
      const rockTone=mix(vec3(.169,.166,.141),vec3(.309,.284,.227),terrainForm.g);
      const slope=mix(paddies,rockTone,bare.mul(mix(.66,.19,far)));
      const shoreGrid=grid('uShoreGrid'),q=p.sub(shoreGrid.xy);
      const suv=vec2(dot(q,shoreGrid.zw),dot(q,vec2(shoreGrid.w.negate(),shoreGrid.z))).div(unit(U,'uShoreSize','vec2'));
      const shore=sample('uShoreField',suv);
      const sand=shore.g.mul(smoothstep(-.2,-.04,shore.r)).mul(smoothstep(0,.03,edge(suv))).mul(step(.006,shore.b));
      const coast=mix(slope,mix(vec3(.46,.38,.235),vec3(.32,.29,.19),smoothstep(-.09,.08,shore.r)),sand);
      const bank=smoothstep(.04,.45,waterData.sd).oneMinus().mul(water.oneMinus());
      const bed=mix(coast,vec3(.156,.113,.068).mul(tuft),bank.mul(.73));
      let result=mix(bed,vec3(.69,.77,.84),season.w.mul(lies));
      const canopy=cover.mul(garden.oneMinus()).mul(sand.oneMinus()).mul(townCover.oneMinus());
      if (bake) lightMask=canopy;
      else canopyLight=result.mul(.50).add(vec3(.041,.066,.052)).mul(canopy);
      if (!bake && FAR_DETAIL.on && FAR_DETAIL.large.on && U.uFarRelief?.value)
        result=result.mul(farTone(U,p,season,far.mul(smoothstep(.12,.65,h)).mul(water.oneMinus())));
      return mix(land,result,pref);
    }
    const riceBase = paddy; // (far view: the paddies' own colour, before the blend below folds the shared ground into it)
    // (12-10, ground-blend.js; ?blend=1) one ground under the woods, the open land and the slopes, and the woods' edge
    // a band: `woodK` is how much the woods cover here (the hard `forest` before), `ground` the shared ground
    const blend = GROUND_BLEND.on && model && !lite, B = GROUND_BLEND;
    let woodK = forest, shadeK = forest, scrubK = float(0), ground = null, nearBands;
    // (12-10) the blend is a near and middle view's: from B.far[0] to B.far[1] units from the camera it hands the land
    // back to the stock colours, so the county view keeps the plain and the hills apart in tone and hue (far-view line)
    const nearK = blend ? smoothstep(B.far[0],B.far[1],cameraPosition.distance(positionWorld)).oneMinus().mul(snowed.clamp().oneMinus()).toVar('blendNear') : null; // (and in the snow season: that ground is the winter line's)
    // Mountains replace the base in both relief mixes, but the carpet fades later
    // and valley rice is laid on top of the mountain at any elevation.
    const valleyPaddy = smoothstep(.38,.72,mask.r).mul(water.oneMinus()).mul(town.oneMinus()).mul(smoothstep(.04,.2,h)).toVar('valleyPaddy');
    const grassSlope = smoothstep(.25,.6,h).oneMinus().toVar('grassSlope');
    const plainVisible = blend && h.lessThanEqual(Math.max(.35,TERRAIN_LOOK[4][0])).toVar('plainVisible');
    const lowlandNeeded = blend && detailed(plainVisible.or(grassSlope.notEqual(0)).or(valleyPaddy.notEqual(0))).toVar('lowlandNeeded');
    const plots = blend && litGrass ? groundFieldsAt(p).toVar('fieldPlots') : null;
    const groundVisible = () => {
      const needed = plainVisible.or(nearK.notEqual(0));
      return detailed(plots ? needed.or(plots.r.notEqual(0)) : needed);
    };
    // The wood and town fringes use the same neighbourhood. Fade to the
    // filtered centre, then skip both rings. Gradients precede the branch.
    const spreadMask = blend && Fn(() => {
      const extent = grid('uGrid').zw;
      if (!overviewLOD) return spread(uv=>sample('uMask',uv),maskUV,extent,'gb');
      const dx = dFdx(maskUV).toVar(), dy = dFdy(maskUV).toVar(), bands = mask.gb.toVar();
      If(coarse.lessThan(1), () => {
        const full = spread(uv=>sample('uMask',uv).grad(dx,dy),maskUV,extent,'gb');
        bands.assign(mix(full,bands,coarse));
      });
      return bands;
    })();
    const grassPatch = blend && vec3(0).toVar('grassPatch');
    if (blend) {
      const height = smoothstep(.22,.78,noise(p.div(B.grain[0]).add(7)).mul(.45).add(noise(p.div(B.grain[1]).add(23)).mul(.33)).add(noise(p.div(B.grain[2]).add(41)).mul(.22)))
        .add(smoothstep(-.10,.14,ridgeValue).sub(.5).mul(B.lean).mul(smoothstep(.02,.25,h))).clamp();
      const woodsSpread = spreadMask.x;
      // where the woods stand: the spread mask against a threshold the height moves across the whole band, so the edge
      // is ragged and has a width (the game's idea — a height decides which layer shows — with our own curve, 编)
      woodK = smoothstep(-B.soft,B.soft,woodsSpread.sub(mix(1-B.keep,B.keep,height))).toVar('woodK');
      ground = Fn(() => {
        const result = vec3(0).toVar('sharedGround');
        grassPatch.toStack();
        If(groundVisible(), () => {
          grassPatch.assign(grassTint(season,p));
          result.assign(sharedGround(season,p,land,grassPatch,bareWinter?snowed:null));
        });
        return result;
      })().toVar();
      // the shade lies where trees do stand (the trees' own cover map), only a share of it where the map says woods
      // but none are planted; a treeless slope takes scrub instead, in patches a few hundred metres across
      const standing = smoothstep(.05,.6,wood.r).mul(step(0,edge(woodUV)));
      nearBands = Fn(() => {
        const pair = vec2(0).toVar();
        If(nearK.notEqual(0), () => {
          const scrub = smoothstep(.38,.66,noise(p.div(B.scrub[0]).add(61)).mul(.6).add(noise(p.div(B.scrub[1]).add(83)).mul(.4)));
          const fringe = noise(p.div(B.fringe.grain[0]).add(71)).mul(.6).add(noise(p.div(B.fringe.grain[1]).add(13)).mul(.4));
          pair.assign(vec2(scrub, fringe));
        });
        return pair;
      })();
      shadeK = max(standing,woodK.mul(B.unplanted)).toVar('shadeK');
      scrubK = nearBands.x.mul(smoothstep(.05,.3,h)).mul(standing.oneMinus()).toVar('scrubK');
      open = mix(land,ground,nearK);
      paddy = mix(paddy,mix(ground,paddy,B.rice),nearK); // the rice's own colour is the field blocks'; the land between them is the same ground
    }
    if (detail) {
      const f = detail.fields, field = GROUND_DETAIL.fields;
      paddy = paddy.mul(f.x.mul(2 * field.strength).mul(f.z).mul(vec3(1.06,1,.82)).add(1)).mul(f.y.mul(field.bund).mul(f.z).add(1));
      open = open.mul(f.x.mul(2 * field.strength * field.open).mul(f.z).mul(vec3(1.05,1,.86)).add(1));
      woodEdge = mix(forest, smoothstep(.4, .6, forest.add(detail.edge.y.sub(.4).mul(.6))), detail.edge.w);
    }
    const px = max(dFdx(p).length(), dFdy(p).length()).toVar();
    const bare = cut(mask.b,.12).mul(town.oneMinus()).toVar(), crops = cut(mask.r,.12).mul(pad.oneMinus()).toVar();
    const wps = abs(dFdx(p)).add(abs(dFdy(p))).length(), seen = smoothstep(3,9,float(.35).div(max(wps,1e-5))).toVar();
    // (perf/ground) with the blend the lee of woods is weighed by 1 - nearK: where nearK is 1 (nearer than B.far[0], no
    // snow) it is not read. The two levels from explicit gradients (2^bias times the pixel's), so they may sit in the branch.
    const woodsNear = !blend ? max(sample('uMask',maskUV).bias(3.2).g, sample('uMask',maskUV).bias(4.6).g.mul(.8)).toVar() : Fn(() => {
      const dx = vec2(0).toVar(), dy = vec2(0).toVar(), lee = float(0).toVar();
      dx.assign(dFdx(maskUV)); dy.assign(dFdy(maskUV));
      If(nearK.lessThan(1), () => {
        lee.assign(max(sample('uMask',maskUV).grad(dx.mul(2 ** 3.2),dy.mul(2 ** 3.2)).g, sample('uMask',maskUV).grad(dx.mul(2 ** 4.6),dy.mul(2 ** 4.6)).g.mul(.8)));
      });
      return lee;
    })();
    // (12-09, art-ground) the open land's broad variation, as WebGL draws it (ground.js): it had been left out here, so
    // on WebGPU the open ground was one flat lime. In order: a soft meadow unevenness, the soil of bare and cropped land
    // showing through, the model's few-hundred-metre patches on paddy and open land, then (after the woods and paddies)
    // the darker ground in the lee of woods, the damp ground and wet bank by water, kilometre-wide drier and lusher drifts.
    let exposed = float(0);
    if (!lite) {
      const meadow = noise(p.mul(1.25)).mul(.65).add(noise(p.mul(3.2).add(17)).mul(.35));
      open = open.mul(meadow.sub(.5).mul(model ? .16 : .06).add(1));
      const soil = mix(mix(street.mul(vec3(.86,.81,.68)),land,.12),land,snowed.mul(.88));
      exposed = max(bare.mul(.6),crops.mul(.28)).mul(noise(p.mul(.8).add(9)).mul(.25).add(.75));
      if (model) exposed = exposed.mul(season.x.add(season.y).mul(.7).oneMinus());
      if (blend) { // the earth shows through the grass by its own small height, darker, not as a flat patch
        const soilHeight = noise(p.div(B.soilGrain[0]).add(3)).mul(.6).add(noise(p.div(B.soilGrain[1]).add(19)).mul(.4));
        exposed = shown(exposed,soilHeight).mul(.85);
        open = mix(open,mix(soil.mul(B.soil),ground,.2),exposed.mul(max(pad,woodK).oneMinus()));
      } else
      open = mix(open,soil,exposed.mul(max(pad,forest).oneMinus()));
      if (model) {
        const fine = noise(p.mul(5.3).add(31)), mid = noise(p.mul(1.9).add(13));
        paddy = paddy.mul(seen.mul(fine.sub(.5).mul(.14).add(mid.sub(.5).mul(.12))).add(1));
        paddy = mix(paddy,paddy.mul(vec3(.93,1.02,.86)),seen.mul(smoothstep(.55,.8,mid)).mul(.5));
        open = open.mul(seen.mul(fine.sub(.5).mul(.1)).add(1));
      }
    }
    const stockPlanted = () => mix(mix(open,seasonal('uSeasonForest','uForest'),woodEdge),paddy,pad);
    let planted = blend ? mix(stockPlanted(),mix(shade(open,B.floor,shadeK),paddy,pad),nearK) : stockPlanted();
    if (!lite) {
      // (地面线 12-10, ?snowlook) in winter the open land's summer tints below (the lee of woods, the damp ground, the
      // drier and lusher drifts, the paddies' darker block) are gone, snow or none: on the snow they had read as a straw
      // and lime cast over the plain, a green glow along every wood's edge; on the bare winter land as mustard
      const tinted = SNOW_LOOK.on ? season.w.oneMinus() : float(1);
      const plain = planted;
      planted = Fn(() => {
        // Use the local season, not the calendar: only skip these two noise
        // bands and tints when every one of their weights is exactly zero.
        const colour = plain.toVar(), amount = tinted.toVar('landTint');
        woodsNear.toStack();
        If(amount.notEqual(0), () => {
          const openLand = woodK.oneMinus().mul(water.oneMinus()).mul(amount);
          let c = mix(colour,colour.mul(vec3(.74,.9,.7)),smoothstep(.08,.7,woodsNear).mul(openLand).mul(blend ? nearK.oneMinus().mul(.75) : .75));
          const damp = smoothstep(0,5,waterData.sd).oneMinus().mul(openLand), bank = smoothstep(0,.7,waterData.sd).oneMinus().mul(openLand);
          c = mix(c,c.mul(vec3(.8,.97,.78)),damp.mul(.55)).mul(bank.mul(.2).oneMinus());
          const broad = noise(p.mul(.33).add(2)).mul(.6).add(noise(p.mul(.9).add(11)).mul(.4));
          c = mix(c,mix(c.mul(vec3(1.04,1,.9)),c.mul(vec3(.9,1,.9)),smoothstep(.25,.75,broad)),amount);
          colour.assign(mix(c,c.mul(vec3(.8,.86,.72)),(blend ? pad.mul(town.oneMinus()).mul(nearK.oneMinus()) : pad.mul(town.oneMinus())).mul(amount)));
        });
        return colour;
      })();
    }
    const settled = smoothstep(.1,.62,sample('uSettled',gridUV(p,grid('uSettledGrid'))).r);
    let townShare = lite ? town : max(town, settled);
    let townSeen = null;
    if (model || lite) {
      const far = smoothstep(.008, .025, px).toVar('townFar');
      // (perf/ground) everything it gives is weighed by far: at far 0 (a near view) it is not read. Its level from explicit
      // gradients, 2^(far × 3 + 1) times the pixel's (the bias's own level), so it may sit in the branch.
      const expanded = Fn(() => {
        const dx = vec2(0).toVar(), dy = vec2(0).toVar(), out = float(0).toVar();
        dx.assign(dFdx(maskUV)); dy.assign(dFdy(maskUV));
        If(far.greaterThan(0), () => {
          const k = far.mul(3).add(1).exp2();
          out.assign(sample('uMask',maskUV).grad(dx.mul(k),dy.mul(k)).b);
        });
        return out;
      })();
      townSeen = { dense: expanded, far }; // (the town share at a level coarser the further off: greens-nodes.js townBlock, winter)
      townShare = max(townShare, smoothstep(.06,.24,expanded).mul(far).mul(water.oneMinus()));
      if (WINTER_FAR) townShare = max(townShare, smoothstep(...WINTER_FAR.spreadTo,expanded).mul(far).mul(water.oneMinus()).mul(season.w));
      const roofShare = lite ? float(1) : smoothstep(...PIXELS.mark, unit(U, 'uShowFocal').mul(HOUSE_SIZE * (SCALE_TUNING.fixed ? FIXED_HOUSE : 1)).div(max(.01, positionView.z.abs()))).div(unit(U, 'uHouseTypify').pow(2)).oneMinus();
      // Where the actual houses fully take over there is no roof pattern
      // left in the ground. Keep screen derivatives out of the branch.
      const streetBase=street;
      street=Fn(()=>{
        const colour=streetBase.toVar(), pixel=px.toVar(), amount=roofShare.toVar();
        If(amount.notEqual(0),()=>{
          const roofs=WINTER_FAR ? townRoofNode(p,pixel,colour,season.w.mul(lies),season.w) : townRoofNode(p,pixel,colour);
          colour.assign(mix(colour,roofs,amount));
        });
        return colour;
      })();
    }
    if (blend) { // a village's ground: packed earth showing through the same grass, its edge spread and broken up
      const townSpread = spreadMask.y;
      const earth = noise(p.div(B.soilGrain[0]).add(31)).mul(.6).add(noise(p.div(B.soilGrain[1]).add(57)).mul(.4));
      const worn = smoothstep(-B.soft,B.soft,max(townSpread,townShare.mul(.75)).sub(mix(1-B.keep,B.keep,earth)));
      street = mix(street,mix(ground,street.mul(B.soil),B.village),nearK);
      // (round 3) a village's edge is a band too. Outside the packed earth a belt of rank grass, garden plots and
      // hedge shade — darker and greener than the field land — in broken patches (B.fringe), so the earth does not
      // stop on the fields or the open land in one line; and where trees stand the earth gives way to their shade,
      // so a village under a wood's edge keeps the wood's floor between its houses.
      const V = B.fringe, belt = smoothstep(V.reach[0],V.reach[1],townSpread).mul(worn.oneMinus());
      const beltK = max(shown(belt.mul(V.amount).clamp(),nearBands.y),belt.mul(V.base));
      planted = mix(planted,bareWinter?shade(shade(planted,V.tone,beltK.mul(season.w.oneMinus())),WINTER_LAND.fringe,beltK.mul(season.w)):shade(planted,V.tone,beltK),nearK.mul(water.oneMinus()));
      townShare = max(worn,townShare.mul(B.yard)).mul(water.oneMinus()).mul(shadeK.mul(V.underTrees).mul(nearK).oneMinus()).toVar();
    }
    const base = mix(planted,street,townShare);
    const ridge = smoothstep(-.10,.14,ridgeValue).toVar();
    const forestColour = seasonal('uSeasonForest','uForest'), slopeColour = seasonal('uSeasonSlope','uSlope');
    const mountain = mix(forestColour.mul(vec3(.62,.78,.86)),slopeColour.mul(vec3(1.06,1.08,.97)),ridge);
    const quietMountain = mix(vec3(dot(mountain,vec3(.299,.587,.114))),mountain,.82);
    const detailUV = detailMap.uv;
    const steep = detailMap.texel.b.mul(step(0,edge(detailUV))).mul(step(.5,unit(U,'uDetailOn'))).toVar();
    const rock = unit(U,'uRock').mul(steep).mul(smoothstep(2.2,3.2,h).mul(.12).add(smoothstep(3.6,4.8,h).mul(.88))).toVar('bareRock');
    const mountainRelief = plain => onWebGPU(()=>dryRelief(plain,forestColour,slopeColour,ridgeValue,h,rock,
      surfaceLook.element(0).xyz,surfaceLook.element(1).xyz,surfaceLook.element(2).xyz,surfaceLook.element(3),surfaceLook.element(4).x),
      ()=>mix(mix(plain,quietMountain,smoothstep(.03,.35,h)),vec3(.6,.56,.5),rock));
    let relief;
    if (blend) {
      const soil = exposed;
      const surface = Fn(() => {
        // TSL emits a node on first use. Pin shared values and quad derivatives outside the altitude branch.
        for (const input of [ridge,nearK,ground,bare,crops,woodK,seen,forest,shadeK,woodsNear,water,townShare,px,scrubK]) input.toStack();
        float(0).toVar('woodsLee').assign(woodsNear); // (an assign: toStack does not place a Fn's own branch, and woodsNear's derivatives go before the altitude branch)
        const plain = vec3(0).toVar('lowland'), rice = vec3(0).toVar('valleyRice'), earth = float(0).toVar('bareSoil');
        If(lowlandNeeded, () => {
          plain.assign(base);
          rice.assign(paddy);
          earth.assign(soil);
        });
        const slope = shade(shade(ground,B.floor,shadeK),B.scrubTone,scrubK).mul(toneOf(B.valley,B.ridge,ridge));
        const local = mix(mix(plain,slope,smoothstep(.03,.35,h)),vec3(.6,.56,.5),rock);
        return vec4(mix(mix(mountainRelief(plain),local,nearK),rice,valleyPaddy),earth);
      })();
      relief = surface.xyz;
      exposed = surface.w;
    } else relief = mix(mountainRelief(base),paddy,valleyPaddy);
    const hill = smoothstep(.02,.25,h);
    const patch = lite
      ? ridge.sub(.5).mul(.8).add(mix(normalWorldGeometry,lite.normal,lite.weight).normalize().z.mul(3).clamp(-1,1).mul(.4))
        .sub(smoothstep(-.14,.04,ridgeValue).oneMinus().mul(.2)).mul(hill)
        .add(smoothstep(.5,2.6,h).mul(.5)).add(noise(p.mul(.6).add(3)).sub(.5).mul(.3)).add(.25)
      : p.x.mul(.9).add(p.y.mul(.7).sin().mul(1.5)).sin().mul(p.y.mul(.8).sub(p.x.mul(.3)).cos())
        .add(h.greaterThan(.6).select(.5,h.greaterThan(.15).select(.2,-.15)));
    relief = mix(relief,vec3(.86,.55,.24),smoothstep(-.7,.9,patch).mul(.22).mul(max(woodK,smoothstep(.05,.4,h)))
      .mul(water.oneMinus()).mul(seasonal('uSeasonAutumn','uAutumn').r));
    const rag = p.x.mul(7).add(p.y.mul(5).sin().mul(2)).sin().mul(p.y.mul(6).sub(p.x.mul(2)).sin()).mul(.18);
    const lines=live(U,'uSeasonSnowLines','vec4');
    const snow=unit(U,'uSeasonActive').lessThan(.5).select(smoothstep(unit(U,'uSnowLine').sub(.25),unit(U,'uSnowLine').add(.35),h.add(rag)),
      dot(season,smoothstep(lines.sub(.25),lines.add(.35),vec4(h.add(rag)))))
      .mul(rock.mul(.6).oneMinus()).mul(terrainMaterial.mul(cliff).mul(.88).oneMinus())
      // (summer line 12-11, season-life.js snowShape; ?seasonlife=0) spring's last snow lies in the gullies and on the north faces
      .mul(SEASON_LIFE.on && model && !lite ? snowShape({ spring: season.x, h: h.add(rag), line: lines.x, ridge, south: normalWorldGeometry.z, p }) : 1).toVar('slopeSnow');
    relief = mix(relief,vec3(.95,.97,.98),snow);

    const con=palette('uConifer'), broad=palette('uBroad');
    const fall=wood.b.clamp().mul(3), autumn=U.uFall.value.map(colour=>uniform(colour,'color'));
    const leaves=mix(mix(autumn[0],autumn[1],fall.clamp()),mix(autumn[2],autumn[3],fall.sub(2).clamp()),fall.sub(1).clamp());
    let canopy=mix(con,broad.add(leaves.sub(uniform(U.uBroad.value[2],'color')).mul(season.z)),wood.g);
    // (round 3, B3-FOREST) the wash stays out to the farthest view, in the same clumps and stands as the trees (WOOD_MASS)
    const overview=smoothstep(110,190,cameraPosition.distance(positionWorld));
    const cover = lite ? smoothstep(0, .85, wood.r).mul(woods.strength) : smoothstep(.05,.6,wood.r);
    if (lite) canopy = mix(vec3(dot(canopy, vec3(.2126, .7152, .0722))), canopy, woods.colour);
    if (!lite) { // (round 3) the trees' own colour (forest-nodes.js: muted, conifer), so the wash and the trees agree
      const greenK = season.x.add(season.y).clamp();
      canopy = mix(vec3(dot(canopy,vec3(.3,.59,.11))),canopy,mix(TREE_LOOK.other.sat,TREE_LOOK.sat,greenK))
        .mul(mix(TREE_LOOK.other.gain,TREE_LOOK.gain,greenK)).mul(vec3(...WASH_GAIN)).mul(mix(TREE_LOOK.conifer,1,wood.g))
        .mul(mix(vec3(...WOOD_MASS.conifer.shade),vec3(1),wood.g))
        .mul(mix(vec3(1),mix(vec3(...TREE_LOOK.hue[0]),vec3(...TREE_LOOK.hue[1]),.5),greenK.mul(wood.g))); // (the trees' mean hue)
      if (model && TREE_LOOK.foliage) { // (the broadleaves' spring and summer albedo, as forest-nodes.js)
        const foliage = vec3(1).add(vec3(...TREE_LOOK.foliage.spring).sub(1).mul(season.x)).add(vec3(...TREE_LOOK.foliage.summer).sub(1).mul(season.y));
        canopy = canopy.mul(mix(vec3(1),foliage,wood.g));
      }
    }
    // (round 3: under a bare wood more of the snow shows, .55 before, and the floor is not in the trees' shade)
    // (winter redo) only where snow lies (snow-cover.js); elsewhere the bare wood's own grey-brown
    const tint=mix(canopy,SNOW_PARTIAL?mix(vec3(.2,.18,.15),vec3(.93,.95,.97),lies):vec3(.93,.95,.97),season.w.mul(wood.g).mul(lite ? .55 : .72)); // (no snow: the fallen leaves under the bare wood; 地面线 12-10: grey-brown, (.33,.27,.2) read rust under the model's lamp)
    const gone = lite ? float(1) : smoothstep(...PIXELS.mark,unit(U,'uShowFocal').mul(TREE_SIZE).div(max(.01,positionView.z.abs())))
      .mul(unit(U,'uTreeTypify').pow(2-TREE_THINNING)).oneMinus();
    const inWoods = step(0,edge(woodUV));
    // (round 3) the floor between the trees takes the trees' colour as they merge into clumps (dark only in the seams),
    // and the cells' rounded tops lean the ground's light (groundReliefNodes), so where the trees thin out to this wash
    // the clumps and stands carry on unchanged
    const mass = lite ? null : groundMass(p,unit(U,'uShowFocal').div(max(.01,positionView.z.abs())),wood.g,season.w,cover.mul(inWoods).mul(fineShare));
    const floor = lite ? mix(.6,.92,gone) : mix(mix(.6,.92,gone),.92,max(mass.merge,season.w.mul(wood.g))).mul(mass.dark);
    const washed = cover.mul(mix(.8,1,gone)).mul(season.w.mul(.7).mul(gone.oneMinus()).oneMinus()).mul(overview.mul(.75).oneMinus()).mul(inWoods);
    relief = mix(relief,tint.mul(floor),washed);
    if (!lite) lean = mass.lean.mul(washed).mul(WASH_LEAN).mul(fineShare);
    const alpine = mix(vec3(.133,.18,.07).mul(season.x).add(vec3(.105,.147,.06).mul(season.y))
      .add(vec3(.195,.1,.043).mul(season.z)).add(mix(vec3(.24,.22,.18),vec3(.8,.8,.82),lies).mul(season.w))
      .mul(noise(p.mul(7)).mul(.6).add(noise(p.mul(23).add(4)).mul(.4)).mul(.36).add(.78)),
    vec3(.2,.19,.18),smoothstep(.25,.7,steep).mul(.6));
    relief = mix(relief,alpine.mul(rock.mul(.25).oneMinus()),smoothstep(.05,.6,wood.a).mul(cover.mul(.7).oneMinus())
      .mul(snow.oneMinus()).mul(overview.mul(.6).oneMinus()).mul(inWoods));
    if (detail) {
      const wooded = max(woodEdge, smoothstep(.04,.14,h).mul(valleyPaddy.oneMinus())
        .mul(smoothstep(3.6,4.6,h.add(steep.mul(1.1)).add(ridge.sub(.5).mul(.5))).oneMinus()).mul(rock.oneMinus()))
        .mul(snow.mul(.8).oneMinus()).mul(water.oneMinus()).mul(town.oneMinus());
      const crown = detail.crowns, k = wooded.mul(crown.w), c = GROUND_DETAIL.canopy;
      relief = relief.mul(crown.x.add(c.lift).mul(2*c.strength).mul(k).mul(vec3(1.08,1,.8)).add(1))
        .mul(crown.z.mul(c.hue).mul(k).mul(vec3(.55,.12,-.9)).add(1));
      lean = detail.slope.mul(wooded).mul(c.lean);
      const baseNormal = mix(normalWorldGeometry, lite.normal, lite.weight).normalize();
      const warm = baseNormal.add(vec3(lean.x.negate(),0,lean.y.negate())).normalize().sub(baseNormal).dot(unit(U,'uCrownSun','vec3').normalize()).clamp(-.5,.5);
      relief = relief.mul(warm.mul(unit(U,'uCrownDirect')).mul(c.lit).mul(vec3(1.15,1,.55)).add(1));
    }
    const rockFace = mix(mix(vec3(.225,.235,.23),vec3(.38,.335,.27),terrainForm.g),vec3(.29,.32,.35),season.w.mul(.55));
    relief = mix(relief,mix(rockFace.mul(1.3),slopeColour,.25),terrainMaterial.mul(scree).mul(.55).mul(snow.oneMinus()));
    relief = mix(relief,rockFace,terrainMaterial.mul(cliff).mul(.86).mul(snow.oneMinus()));
    let carpetInputs;
    if (model) {
      const green = season.x.add(season.y).add(season.z.mul(.6)), nearGrass = forest.oneMinus().mul(town.oneMinus()).mul(water.oneMinus()).mul(season.w.oneMinus());
      if (litGrass) {
        // (12-09) the grass carpet (grass-carpet-nodes.js): the open land's own grass colour and clumps in place of the
        // tinted lime, only where the ground is open grass — not on the slopes' mountain colour, the woods, paddies,
        // the towns' ground, bare or cropped soil, rock or snow
        const openGrass = nearGrass.mul(green.clamp()).mul(townShare.oneMinus()).mul(pad.oneMinus()).mul(grassSlope)
          .mul(valleyPaddy.oneMinus()).mul(cover.mul(inWoods).oneMinus()).mul(rock.oneMinus()).mul(snow.oneMinus()).mul(exposed.mul(.8).oneMinus());
        const bankK = smoothstep(0,.12,waterData.sd).oneMinus().mul(water.oneMinus());
        if (blend) { // the carpet over the woods' floor too (shaded there), and only the rice keeps the lime tint
          const land = water.oneMinus().mul(season.w.oneMinus()).mul(town.oneMinus());
          const carpet = land.mul(green.clamp()).mul(townShare.oneMinus()).mul(pad.oneMinus()).mul(grassSlope)
            .mul(valleyPaddy.oneMinus()).mul(cover.mul(inWoods).oneMinus()).mul(rock.oneMinus()).mul(snow.oneMinus()).mul(exposed.mul(.8).oneMinus());
          const result = relief.toVar(), weight = carpet.toVar('carpetWeight');
          const wear = groundWearAt(p).toVar(), pixel = px.toVar();
          carpetInputs = [result, weight, wear, pixel];
          relief = Fn(() => {
            if (!FAR_VIEW.on) for (const input of carpetInputs) input.toStack();
            If(detailed(weight.notEqual(0)), () => {
              If(groundVisible().not(), () => { grassPatch.assign(grassTint(season,p)); });
              const grass = grassCarpet({ base: result, p, px: pixel, season, open: float(1), bank: bankK, wear, tint: grassPatch });
              result.assign(mix(result,shade(quietGround(grass,season),B.floor,shadeK),weight));
            });
            const dryLand = water.oneMinus().mul(snow.oneMinus()).mul(snowed.oneMinus()).toVar();
            // Zero wear and field channels leave only fray, at most .15 at the crop's .15 threshold.
            const coverage = dot(wear,vec4(1)).add(plots.r).add(plots.g);
            If(detailed(dryLand.notEqual(0).and(coverage.notEqual(0))), () => {
              const fray = noise(p.div(.013)).mul(.6).add(noise(p.div(.004).add(3)).mul(.4));
              // a house's foot: short pale grass round it, then the yard's gravel showing through by its height, on every
              // kind of ground (the carpet did this only on open grass; GROUND_BLEND.house)
              const yardTone = quietGround(seasonal('uSeasonTown','uTown').mul(vec3(.95,.92,.84)),season).mul(fray.mul(.14).add(.9));
              let colour = mix(result,result.mul(vec3(...B.road.press)),shown(wear.a.mul(B.house.verge).clamp(),fray).mul(.7).mul(dryLand).mul(weight.oneMinus()));
              colour = mix(colour,yardTone,shown(wear.b.mul(B.house.yard).clamp(),fray).mul(dryLand).mul(weight.oneMinus()));
              // (round 3) a house's plot stands on a shaded step (house-models.js SHADE): right at the plot the yard takes
              // that step's colour, so the step's square edge has the same colour on both sides and the plot's foot is a
              // soft dark apron fading into the gravel, not a tray on the grass
              colour = mix(colour,quietGround(vec3(...B.house.apron),season).mul(fray.mul(.12).add(.92)),smoothstep(B.house.apronAt[0],B.house.apronAt[1],wear.b).mul(dryLand).mul(.85));
              // a field block's edge answered from the land's side (GROUND_BLEND.field)
              // (the bands come and go along the edge: a noise several band-widths long, so none of them is an even outline)
              const patchy = smoothstep(.2,.7,noise(p.div(.06).add(23)).mul(.6).add(noise(p.div(.022).add(7)).mul(.4))).mul(1.1).add(.12);
              const F = B.field;
              const crop = quietGround(seasonal('uSeasonPad','uPad'),season);
              colour = mix(colour,crop,smoothstep(.15,.75,plots.g.add(fray.sub(.5).mul(.3))).mul(F.share).mul(dryLand));
              colour = mix(colour,ground.mul(vec3(...F.turf)).mul(fray.mul(.16).add(.9)),shown(plots.r.mul(1.7).mul(patchy.sub(.25).max(0)).clamp(),fray).mul(dryLand));
              colour = mix(colour,colour.mul(vec3(...B.road.press)),shown(wear.r.mul(B.road.pressK).clamp(),noise(p.div(.02).add(41)).mul(.5).add(fray.mul(.5))).mul(.8).mul(dryLand));
              const roadSoil = quietGround(seasonal('uSeasonTown','uTown').mul(vec3(.86,.81,.68)).mul(B.soil),season).mul(fray.mul(.2).add(.86));
              colour = mix(colour,roadSoil,shown(wear.g.mul(2.6).mul(patchy).clamp(),fray).mul(dryLand));
              result.assign(colour);
            });
            return result;
          })();
        } else
        relief = grassCarpet({ base: dryGreen(relief,nearGrass.mul(green)), p, px, season, open: openGrass, bank: bankK });
      } else relief = dryGreen(relief,nearGrass.mul(green));
    }
    if (blend) { // (round 2) the bank as a band: reeds and rank grass, then mud showing through by its own height, wet at the waterline
      const K = B.bank, beforeBank = relief, maxBar = 2.2;
      relief = Fn(() => {
        const result = beforeBank.toVar(), sd = waterData.sd.toVar(), pixel = px.toVar(), town = townShare.toVar();
        const dry = water.oneMinus().mul(snow.oneMinus()).mul(snowed.clamp().oneMinus()).toVar();
        const end = max(K.reed,float(maxBar).mul(K.mud));
        If(detailed(K.mud > 0 ? dry.notEqual(0).and(sd.lessThanEqual(end)) : bool(true)), () => {
          const reeds = smoothstep(.3,.7,noise(p.div(K.reedGrain).add(71)).mul(.6).add(noise(p.div(K.reedGrain*.3).add(5)).mul(.4)));
          const reedK = smoothstep(0,K.reed,sd).oneMinus().mul(reeds).mul(dry).mul(town.mul(.7).oneMinus());
          const bank = bareWinter ? shade(shade(result,K.reedTone,reedK.mul(season.w.oneMinus())),WINTER_LAND.reed,reedK.mul(season.w)) : shade(result,K.reedTone,reedK); // (winter: the reed belt withered, tawny)
          const width = noise(p.div(K.bar).add(4)).mul(.6).add(noise(p.div(K.bar*.3).add(17)).mul(.4)).mul(3.6).sub(1.1).clamp(.02,maxBar).mul(K.mud);
          const pebble = noise(p.div(K.grain[0]).add(13)).mul(.6).add(noise(p.div(K.grain[1]).add(29)).mul(.4));
          const seen = smoothstep(.5,1.5,width.mul(CELL).div(max(pixel,1e-6)));
          const mudK = shown(sd.div(width).oneMinus().clamp(),pebble).mul(dry).mul(seen);
          const mud = vec3(...K.colour).mul(pebble.mul(.25).add(.88));
          result.assign(mix(bank,mix(mud,mud.mul(.75),smoothstep(0,K.wet,sd).oneMinus()),mudK));
        });
        return result;
      })();
    }
    // (far view, ?far=1: far-view.js) from afar the plain and the wooded hills show the palette's own colour for their
    // kind in place of the detail painted over it (in autumn the woods' own turned leaves, as the wash under the trees
    // has them); towns, water, snow caps and beaches stay as they are drawn
    if (FAR_VIEW.on) {
      const wooded = max(forest, smoothstep(.3,.8,h)).toVar();
      // (winter line 12-11, WINTER_LAND.far / farTo) in a winter with little snow, out to farTo: the far plain keeps the
      // ground's broad patches (it was one flat colour), the far hills are cold only where snow lies, and the slopes'
      // own snow shows; beyond farTo the far view as it was
      const farAsWas = bareWinter ? smoothstep(...WINTER_LAND.farTo,cameraPosition.distance(positionWorld)) : float(1);
      const farCold = bareWinter ? season.w.mul(mix(lies,1,farAsWas)) : season.w;
      const farRice = bareWinter ? Fn(() => {
        const result = riceBase.toVar(), weight = season.w.mul(lies.oneMinus()).mul(farAsWas.oneMinus()).mul(WINTER_LAND.far).toVar();
        If(weight.notEqual(0), () => { result.mulAssign(mix(vec3(1),groundPatch(p),weight)); });
        return result;
      })() : riceBase;
      // (summer line 12-11, greens.js) open land that is not rice is the palette's own open-land colour from afar, not the rice's
      const farOpen = GREENS.on ? mix(land, farRice, mix(pad, 1, season.w.clamp())) : farRice;
      const zone = mix(mix(farPlain(farOpen), (WINTER_FAR?winterFarWood(mix(quietMountain, canopy, season.z.mul(cover).mul(inWoods).mul(FAR_VIEW.autumn)), season.w, bareWinter?mix(lies,1,farAsWas):float(1), h):farWood(mix(quietMountain, canopy, season.z.mul(cover).mul(inWoods).mul(FAR_VIEW.autumn)), farCold, h)), wooded), vec3(.95,.97,.98), snow.mul(farCold.mul(FAR_VIEW.snow).oneMinus()));
      // The residual under the far palette used to require the entire near
      // material. Replace it smoothly with the same zone and local town ink.
      if (overviewLOD) {
        const mean = mix(zone, seasonal('uSeasonTown','uTown'), townShare);
        relief = mix(relief, mean, coarse);
      }
      relief = farMix(relief, zone, townShare.oneMinus().mul(water.oneMinus()).mul(FAR_VIEW.strength));
      if (carpetInputs) {
        const painted = relief, reliefVisible = pref.notEqual(0).toVar('reliefVisible');
        relief = Fn(() => {
          for (const input of carpetInputs) input.toStack();
          const colour = vec3(0).toVar();
          If(reliefVisible, () => { colour.assign(painted); });
          return colour;
        })();
      }
      // (fifth round, WINTER_FAR.rim) the snowy hills end on the paper with a band of the snow's shade
      if (WINTER_FAR) relief = mix(relief, relief.mul(vec3(...SNOW_LOOK.shade)).mul(.7), smoothstep(.5,1,prefMask.g).oneMinus().mul(season.w).mul(lies).mul(WINTER_FAR.rim));
      if (WINTER_READ && !bake) { // (sixth round, snow-cover.js WINTER_READ)
        const farK = farWeight(positionWorld), R = WINTER_READ;
        relief = relief.mul(mix(1, mix(R.calm[1], R.calm[0], snowFacing(normalWorld)), season.w.mul(lies).mul(wooded).mul(farK)));
        // (the towns' built-up ground from afar in winter: R.grid / R.bareGrid, drawn by the one town structure below — greens-nodes.js townBlock)
      }
      // the hills' large light and shade, the tone (far-detail.js FAR_DETAIL.large.tone: winter's): by the smoothed form,
      // the mesh's creases kept; in winter only where the snow lies
      if (!bake && FAR_DETAIL.on && FAR_DETAIL.large.on && U.uFarRelief?.value) relief = relief.mul(farTone(U,p,season,
        farWeight(positionWorld).mul(mix(1,lies,season.w.clamp())).mul(smoothstep(.18,.65,rawHeight)).mul(townShare.oneMinus()).mul(water.oneMinus())));
    }
    // (summer line 12-11, greens.js; ?greens=0) from the middle distance out each kind of land takes its own place in
    // hue and value, in broad patches: the woods and the wooded slopes cooler and deeper, cedar apart from broadleaf,
    // valleys from ridges, high ground a step toward the far mountain; the open land drier than the rice. Towns,
    // water, rock, snow and beaches stay as they are; nothing in winter (the tones are 1 there).
    if (GREENS.on && model && !lite) {
      // (high ground no tree stands on, marked by open-ground.js as alpine cover with no autumn band, is grass and rock,
      // not woods: it stays out of the far woods' blue-green)
      const openG = smoothstep(.3,.8,wood.a).mul(smoothstep(.04,.2,wood.b).oneMinus()).mul(inWoods);
      const woodedG = max(woodK, smoothstep(.3,.8,h)).clamp().mul(openG.oneMinus());
      const beforeGreens=relief;
      relief=Fn(()=>{
        const result=beforeGreens.toVar(), forestWeight=woodedG.toVar();
        const broad=mix(.6,wood.g,cover.mul(inWoods)).toVar(), rice=pad.toVar(), fold=ridge.toVar();
        const share=townShare.oneMinus().mul(water.oneMinus()).mul(snow.oneMinus()).mul(rock.oneMinus()).toVar();
        // Both colour layers have zero reach close up. All filtered inputs
        // are already available; only the procedural patches are conditional.
        If(cameraPosition.distance(positionWorld).greaterThan(GREENS.range[0]).and(share.notEqual(0)),()=>{
          const woodsTone=woodTone({season,broad,p,height:h,ridge:fold});
          result.assign(toned(result,mix(plainTone({season,rice,p}),woodsTone,forestWeight),positionWorld,share));
          If(season.x.notEqual(0).and(forestWeight.notEqual(0)),()=>{
            result.assign(bloomed(result,{season,p,height:h},positionWorld,forestWeight.mul(share)));
          });
        });
        return result;
      })();
    }
    // (summer line 12-11, season-life.js riverside; ?seasonlife=0) the big rivers' banks: rape blossom in spring, pampas in autumn
    if (SEASON_LIFE.on && model && !lite && waterData) relief = riverside(relief, { season, sd: waterData.sd, width: waterData.width, p }, positionWorld,
      water.oneMinus().mul(townShare.oneMinus()).mul(snow.oneMinus()).mul(forest.oneMinus()));
    // towns from afar, one structure for the four seasons (greens.js town; winter's column is the winter line's WINTER_READ)
    if (model && !lite && (GREENS.on || WINTER_READ)) relief = townBlock(relief, { season, dense: townDense(U,maskUV), lies, seen: townSeen }, positionWorld, water.oneMinus());
    const shoreGrid=grid('uShoreGrid'),delta=p.sub(shoreGrid.xy);
    const shoreUV=vec2(dot(delta,shoreGrid.zw),dot(delta,vec2(shoreGrid.w.negate(),shoreGrid.z))).div(unit(U,'uShoreSize','vec2'));
    const strip=sample('uShoreField',shoreUV),wetSand=smoothstep(-.09,.08,strip.r);
    // (?blend=1: the ground's own sand in the beach strip's colour, so where the strip is cut away at a river's mouth the
    // sand under it is the same sand, not a second darker one)
    if (bake && model) {
      // Paint the lowland soil in the survey atlas, once per season. The grass
      // between flooded plots must not be the water colour of a distant paddy.
      const town=smoothstep(.18,.66,mask.b).toVar();
      const plain=max(smoothstep(.10,.48,h).oneMinus(),smoothstep(.24,.74,mask.r));
      const amount=plain.mul(season.w.oneMinus()).mul(water.oneMinus()).mul(forest.oneMinus());
      const clouds=noise(p.mul(2.9)).mul(.72).add(noise(p.mul(9.1)).mul(.28)).toVar();
      const patch=smoothstep(.37,.56,clouds.add(noise(p.mul(22)).sub(.5).mul(.1)));
      const tint=vec3(.162,.227,.064).mul(season.y).add(vec3(.193,.261,.081).mul(season.x)).add(vec3(.33,.216,.072).mul(season.z));
      const plot=mix(tint,vec3(.206,.176,.101),town.mul(.68)).mul(clouds.mul(.32).add(patch.mul(.22)).add(.68));
      relief=mix(relief,plot,amount.mul(.85));
    }
    const sand=mix(GROUND_BLEND.on ? vec3(.93,.85,.66) : vec3(.84,.74,.53),vec3(.53,.51,.37),wetSand);
    const beach=strip.g.mul(smoothstep(-.2,-.04,strip.r)).mul(smoothstep(0,.03,edge(shoreUV))).mul(step(.006,strip.b));
    relief=mix(relief,mix(sand,vec3(.9,.93,.95),shoreSnow.mul(lies).mul(.72)),beach.mul(water.oneMinus()));
    // the woods by night: their ground a step brighter than the rest of the dark land, like their trees (daytime.js
    // uWoodsNight, art.js MODEL_NIGHT.deep.woods), so the county line through the mountains reads by brightness too
    if (model && U.uWoodsNight) {
      const underTrees = max(woodK, smoothstep(.3,.8,h)).clamp().mul(water.oneMinus()).mul(townShare.oneMinus());
      if (bake) lightMask = underTrees;
      else relief = relief.mul(mix(float(1), unit(U,'uWoodsNight'), underTrees));
    }
    if (SNOW_LOOK.on) { // (winter redo) the snow's own colour wherever the ground is white with snow (snow-cover.js snowTone)
      const white=smoothstep(.5,.8,min(relief.r,min(relief.g,relief.b))).mul(season.w).mul(lies);
      relief=mix(relief,relief.mul(snowTone(normalWorld,vec3(.95)).div(.95)),white);
    }
    return mix(land,relief,pref);
  })();
  // (重做水) under the water the ground is the bed: the bank's wet mud carried on (water-look.js); cached or not
  if (WATER_LOOK.on) mat.groundColorNode = mix(mat.groundColorNode,inlandBed(),water);
  if (bake) {
    // Square-root encoding preserves dark shades in RGBA8. Alpha holds the
    // woodland mask, so the map can still light the forest floor at night.
    mat.fragmentNode = vec4(mat.groundColorNode.max(0).sqrt(), lightMask);
    return;
  }
  // r186 also evaluates colorNode.a in the shadow override. Ground is opaque:
  // keep its RGB graph on the lit pass and share only the paddy mask below.
  // A discarded fragment still runs the rest of the shader (WGSL's discard demotes it to a helper for its quad's
  // derivatives): under the sunk fields that was half the village's ground fragments doing all the colour work. The
  // colour is taken only where some pixel of the quad is kept (the branch is the same for all four, so its derivatives
  // and filtered reads stay valid); a quad wholly in a hole skips it. (WebGL has no fine derivative: no skip there.)
  mat.setupDiffuseColor = function() {
    if (!this.maskNode) { diffuseColor.assign(vec4(this.groundColorNode, 1)); return; }
    const keep = this.maskNode.toVar('groundKept');
    keep.not().discard();
    // what the colour shares with the light and the glow after it, taken here: built first inside the branch, it
    // would be built a second time after it
    const shared = [rawRidge, rawHeight, prefMask, water, waterData.sd, lies, townShared].filter(Boolean); // (the terrain inputs in their old order)
    float(0).toVar('groundShared').assign(shared.reduce((sum, n) => sum.add(vec4(n).x), float(0)));
    const shaded = onWebGPU(() => quadAny(keep.select(float(1), float(0))).greaterThan(0), () => bool(true)).toVar('groundShaded');
    const colour = vec3(0).toVar('groundColour');
    If(shaded, () => { colour.assign(this.groundColorNode); });
    diffuseColor.assign(vec4(colour, 1));
  };
  groundReliefNodes(mat,U,lite,lean,delayed,rawHeight,detailMap);
  // (b6) the ground leaves a hole under the sunk paddy blocks, which draw their own floor and banks (field-policy.js
  // FIELD_SINK, fields.js sinkLookup): the cell under the point lists the blocks over it, each tested by its corners.
  // The tables arrive once the fields are laid; until then they are empty.
  if (FIELD_SINK.on) mat.maskNode = sinkMaskNode(mat);
  const original = mat.setupOutput;
  mat.setupOutput = function(builder, originalOutput) {
    // Inside the county (paperK exactly 0) the paper and the board's shadow are mixed in with a weight of 0: draw
    // them only where paperK > 0. That is per pixel, so everything with a derivative (the two contour widths, the
    // border line) is taken before the branch; the board's shadow reads at an explicit LOD.
    const height = positionWorld.y.sub(surf), widths = paperWidths(height);
    const printed = Fn(() => {
      // (the normal too: where nothing before needs it, its own derivatives would otherwise be first taken in here)
      const fit = { blend: widths.blend.toVar(), width: widths.width.toVar() }, edgeLine = border.toVar(), facing = normalWorld.toVar();
      const out = vec3(0).toVar();
      If(paperK.greaterThan(0), () => {
        const paper = paperAtWidths(height, facing, p, paperK, fit);
        const withWater = mix(paper, paperColour(PAPER.water), water);
        let print = mix(withWater, paperColour(PAPER.border), edgeLine.mul(.85)).mul(PAPER.light).mul(unit(U,'uPaperLight','color'));
        if (GROUND_BLEND.on && model) { // the board's shadow on the paper: thrown away from the paper's own light (the north-west), and a thin one all round
          const B = GROUND_BLEND.edge.board, zoom = unit(U,'uSeaZoom'), away = cameraPosition.distance(positionWorld), grid = unit(U,'uPrefGrid','vec4');
          const length = zoom.mul(B.length[0]).clamp(B.length[1],B.length[2]), toLight = vec2(-.7071,-.7071);
          const landAt = k => smoothstep(.3,.6,texture(U.uPref.value,gridUV(p.add(toLight.mul(length.mul(k))),grid)).level(0).r);
          // (the land's wide falloff, prefMask.b, a blur 2.5 units across, is 0 only far beyond the .55 the shadow reaches:
          // there the three reads toward the light cannot find land)
          const thrown = Fn(() => {
            const t = float(0).toVar();
            If(prefMask.b.greaterThan(0), () => { t.assign(landAt(1).add(landAt(.6)).add(landAt(.3)).div(3)); });
            return t;
          })(), contact = smoothstep(.5-B.contact[0],.5,prefMask.b).mul(B.contact[1]);
          const shade = max(thrown,contact).mul(B.strength).mul(smoothstep(...FAR_GEAR.edge,away));
          print = print.mul(mix(vec3(1),vec3(...B.colour),shade));
        }
        out.assign(print);
      });
      return out;
    })();
    const k = paperK.greaterThan(0).select(max(paperK, border), 0);
    // WebGL adds the town glow to outgoing light, before terrain occlusion and fog.
    let groundLight = originalOutput.rgb.add(warmGround).mul(terrainOcclusion);
    // Distant gaps reveal the next tier of leaves, not unlit soil. Limit only the
    // shadow trough; the lit side, drawn crowns, roads and shore retain their own light.
    if(ART.model && canopyLight){
      const woodland=canopyLight.mul(smoothstep(3,23,cameraPosition.distance(positionWorld)).mul(.76).add(.24))
        .mul(smoothstep(26,41,unit(U,'uTerrainDistance')).oneMinus()).mul(season.w.oneMinus());
      const bounce=col('uDayLight').mul(woodland);
      groundLight=max(groundLight,bounce);
    }
    const lit = groundWaterLight(U,p,water,waterData,groundLight,surf,season.w,lies);
    const unfogged = vec4(mix(lit, printed, k), originalOutput.a).toVar();
    const fogged = original.call(this, builder, unfogged);
    return vec4(mix(fogged.rgb, unfogged.rgb, paperK.mul(PAPER.clearOfAir)), fogged.a);
  };
}

function riverStrokes(U,data,inward,halfWidth,t,wet) {
  // The strokes are drawn only on the water: read their direction where this pixel or the one next to it in its quad is
  // wet, so the gradients below (taken outside the branch) still see a pair that both read it.
  const along = vec4(0).toVar();
  If(wet, () => { along.assign(texture(U.uWater100Along.value,data.uv).level(0)); });
  const sc = along.rg.mul(255/127).sub(128/127).toVar(), len2 = dot(sc,sc);
  // Only these gradients need the whole quad. Leave the phase, dash lengths
  // and trig inside the water branch, not on every dry pixel of the county.
  const dx = dFdx(sc).toVar(), dy = dFdy(sc).toVar();
  const phase = atan(sc.x,sc.y.add(len2.lessThanEqual(1e-6).select(1,0))).div(2*Math.PI);
  const phaseWidth = abs(sc.y.mul(dx.x).sub(sc.x.mul(dx.y))).add(abs(sc.y.mul(dy.x).sub(sc.x.mul(dy.y)))).div(max(len2.mul(2*Math.PI),1e-6));
  const lv = float(170).div(max(unit(U,'uSeaZoom'),1)).log2().clamp(0,5), n = lv.floor().exp2();
  const dash = count => {
    const u = phase.add(t.div(16)).mul(count), aa = phaseWidth.mul(count).mul(1.2).add(.01);
    const id = u.floor().add(count.mul(13)), f = u.fract(), len = grain(vec2(id,7)).mul(.25).add(.45);
    return smoothstep(0,aa.add(.06),f).mul(smoothstep(len.sub(aa).sub(.06),len,f).oneMinus()).mul(step(.15,grain(vec2(id,3))));
  };
  const mid = inward.div(max(halfWidth,.6));
  const width=fwidth(mid).toVar();
  return mix(dash(n),dash(n.mul(2)),smoothstep(.6,1,lv.fract())).mul(smoothstep(.68,width.add(.8),mid)).mul(step(.5,along.b));
}

function groundWaterLight(U,p,water,data,ground,surf,winter,lies) {
  if (WATER_LOOK.on) return groundWaterLook(U,{ p, water, data, ground, surf, winter, lies, tiltOf: px => lakeTiltNode(U,p,unit(U,'uWaterT'),px) }); // (重做水: water-look-nodes.js)
  return Fn(() => {
    const col = key => unit(U,key,'color'), t = unit(U,'uWaterT'), zoom = unit(U,'uSeaZoom');
    // All screen-space derivatives are evaluated before the per-pixel water branch.
    const dx = dFdx(p).toVar(), dy = dFdy(p).toVar(), px = abs(dx).add(abs(dy)).length().toVar();
    const inward = data.sd.negate().toVar(), lake = smoothstep(.3,.7,data.lake).toVar(), river = lake.oneMinus();
    const halfWidth = data.width.add(.8).sub(data.inset);
    const wet = water.greaterThan(0).or(fwidth(water).greaterThan(0)).toVar();
    const strokes = riverStrokes(U,data,inward,halfWidth,t,wet);
    const current=ART.model ? data.pond.oneMinus().mul(smoothstep(.42,.78,noise(p.mul(7.6)))).mul(.38) : float(1);
    const output = ground.toVar();
    If(water.greaterThan(0), () => {
      const { view, lit, path } = waterLightNodes(U);
      const tilt = lakeTiltNode(U,p,t,px).mul(lake).toVar();
      const bank = smoothstep(0,1.3,inward).oneMinus();
      const lakeBody = mix(col('uLakeDeep'),col('uLakeShallow'),smoothstep(0,3.5,inward).oneMinus().mul(.75));
      const riverBody = mix(col('uRiverDeep'),col('uRiverShallow'),bank.mul(.7));
      const glint = smoothstep(0,.12,abs(inward.sub(.45))).oneMinus()
        .mul(smoothstep(.6,.85,noise(p.mul(70).add(vec2(.35,.2).mul(t.add(unit(U,'uRiverRun')))))))
        .mul(smoothstep(.004,.012,px).oneMinus());
      const melt = unit(U,'uMelt');
      // (ground-blend round 2, ?blend=1) at the bank you see the bed: the wet mud through the water, not a teal rim
      const riverBase = GROUND_BLEND.on
        ? mix(riverBody.mul(.95),vec3(...GROUND_BLEND.bank.colour).mul(.75),smoothstep(0,.7,inward).oneMinus().mul(GROUND_BLEND.bank.clear).mul(seasonAt(U,positionWorld).w.clamp().oneMinus()))
        : mix(riverBody.mul(.95),mix(riverBody,vec3(.4,.65,.57),.2),smoothstep(.58,1,bank));
      const running = mix(mix(riverBase,vec3(.8,.92,.95),melt.mul(.32)),vec3(.82,.93,.95),glint.mul(melt.mul(.45).add(.35)));
      const colour = lit(running,tilt,px,.6,320).toVar();
      If(lake.greaterThan(0), () => {
        colour.assign(mix(colour,lit(lakeBodyNode(p,t,dx,dy,tilt,lakeBody),tilt,px,.85,700),lake));
      });
      If(data.lake.greaterThan(.3).and(zoom.lessThan(60)), () => {
        const away = view.xz.add(.00001).normalize().negate(), origin = p.add(tilt.mul(.6));
        const hit = float(0).toVar('bankHit'), reflected = vec3(0).toVar('bankReflection');
        const g = unit(U,'uGrid','vec4'), rGrid = unit(U,'uWater100Grid','vec4');
        const source = texture(U.uMask.value), riverMap = texture(U.uWater100.value);
        Loop({ start:1,end:10,condition:'<=' }, ({ i }) => {
          const q = origin.add(away.mul(float(i).mul(.024))).toVar();
          const uv = landuseUV(q,g).toVar(), gx = landuseUV(q.add(dx),g).sub(uv).toVar(), gy = landuseUV(q.add(dy),g).sub(uv).toVar();
          const m = source.sample(uv).grad(gx,gy).gb.toVar();
          const aa = max(abs(source.sample(uv.add(gx)).grad(gx,gy).gb.sub(m))
            .add(abs(source.sample(uv.add(gy)).grad(gx,gy).gb.sub(m))).mul(.7),.012);
          const covers = smoothstep(vec2(.48,.55).sub(aa),vec2(.48,.55).add(aa),m);
          const waterAA = max(px.mul(.7/CELL),.012);
          const waterMask = smoothstep(waterAA.negate(),waterAA,waterDistanceNode(q,riverMap,rGrid).sd.negate());
          const cityMask = smoothstep(.458,.482,source.sample(gridUV(q,g).flipY()).grad(dx.div(g.zw).mul(vec2(1,-1)),dy.div(g.zw).mul(vec2(1,-1))).a.oneMinus());
          const pref = texture(U.uPref.value,gridUV(q,unit(U,'uPrefGrid','vec4'))).level(0).g;
          const detail = smoothstep(0,.3,smoothstep(.02,.92,pref));
          const land = mix(waterMask,cityMask,cityWeightNode(U,q)).mul(detail).oneMinus();
          const weight = land.mul(hit.oneMinus()).mul(float(i).sub(1).mul(.1).oneMinus().pow(1.5)).mul(.55).toVar();
          const forest = col('uForest');
          reflected.addAssign(mix(forest.mul(mix(.6,.45,covers.x.mul(detail))),col('uTown').mul(.55),covers.y.mul(detail)).mul(weight));
          hit.addAssign(weight);
          If(hit.greaterThan(.95), () => { Break(); });
        });
        const look = smoothstep(.1,.6,view.y.oneMinus()).mul(smoothstep(35,60,zoom).oneMinus());
        colour.assign(mix(colour,reflected.div(max(hit,.001)),hit.clamp().mul(.85).mul(look).mul(lake)));
      });
      const wide = smoothstep(1.2,2.6,halfWidth.mul(2*CELL).div(max(px,1e-5)));
      if(ART.model){
        const shallow=mix(vec3(.079,.251,.22),vec3(.226,.297,.174),smoothstep(.04,1.35,inward).oneMinus());
        const wind=sin(p.x.mul(61).add(p.y.mul(96)).add(t.mul(1.15)));
        const pools=mix(colour,shallow,.55).mul(wind.mul(.028).add(1));
        colour.assign(mix(colour,pools,data.pond));
      }
      colour.assign(mix(colour,vec3(.94,.98,1),strokes.toVar('riverStrokes').mul(.85).mul(wide).mul(river).mul(current)));
      let shown = colour.mul(col('uDayLight')).add(path(tilt));
      if (FROZEN_LAKE.on && SNOW_AMOUNT > FROZEN_LAKE.amount[0]) { // (winter redo, 水线: a high lake under snow; water.js FROZEN_LAKE)
        const F = FROZEN_LAKE, high = smoothstep(F.high[0],F.high[1],positionWorld.y.sub(surf));
        const frozen = lake.mul(high).mul(winter).mul(lies).mul(smoothstep(...F.amount,SNOW_AMOUNT));
        const iced = mix(vec3(...F.ice),snowTone(vec3(0,1,0),vec3(F.snow)),smoothstep(0,F.ring,inward));
        shown = mix(shown,iced.mul(col('uDayLight')),frozen);
      }
      output.assign(mix(output,shown,water));
    });
    return output;
  })();
}

function sinkMaskNode(mat) {
  const empty = new DataTexture(new Float32Array(4),1,1,RGBAFormat,FloatType); empty.needsUpdate = true;
  mat.addEventListener('dispose', () => empty.dispose(), { once:true });
  const table = textureLoad(empty).onRenderUpdate((_,node) => { node.value = FIELD_SINK.table || empty; });
  const grid = uniform(new Vector4(0,0,1,0)).onRenderUpdate((_,node) => { node.value.fromArray(FIELD_SINK.grid); });
  const offsets = uniform(new Vector4()).onRenderUpdate((_,node) => { node.value.fromArray(FIELD_SINK.offsets); });
  const read = n => table.load(ivec2(n.mod(1024), n.div(1024)));
  return Fn(() => {
    const p = positionWorld.xz, keep = bool(true).toVar();
    const c = p.sub(grid.xy).mul(grid.z).floor(), ci = int(c.x), cj = int(c.y);
    If(c.x.greaterThanEqual(0).and(c.y.greaterThanEqual(0)).and(c.x.lessThan(grid.w)).and(c.y.lessThan(offsets.x)), () => {
      const here = read(cj.mul(int(grid.w)).add(ci)), from = int(here.x), count = int(here.y), first = int(offsets.y);
      Loop({ start: int(0), end: count, type: 'int', condition: '<' }, ({ i }) => {
        const b = int(read(from.add(i)).x), a = read(first.add(b.mul(2))), d = read(first.add(b.mul(2)).add(1));
        const side = (u, v) => v.x.sub(u.x).mul(p.y.sub(u.y)).sub(v.y.sub(u.y).mul(p.x.sub(u.x)));
        If(min(min(side(a.xy, a.zw), side(a.zw, d.xy)), min(side(d.xy, d.zw), side(d.zw, a.xy))).greaterThan(0), () => { keep.assign(false); Break(); });
      });
    });
    return keep;
  })();
}

function groundReliefNodes(mat,U,lite,crownLean,delayed,height,detailMap=null) {
  const L=FAR_DETAIL.large,large=FAR_DETAIL.on&&L.on&&U.uFarRelief?.value;
  // (from afar the hills' own cast shadows are creases too: FAR_DETAIL.large.swap.shadow)
  if(large)mat.receivedShadowNode=Fn(([shadow])=>mix(shadow,1,farWeight().mul(smoothstep(.18,.65,height)).mul(bySeason(L.swap.shadow,groundSeasonAt(U,positionWorld)))));
  const slopes=delayed('uTerrainNormal'),detail=delayed('uDetail');
  mat.normalNode=Fn(()=>{
    const p=positionWorld.xz,g=unit(U,'uTerrainGrid','vec4'),st=gridUV(p,g),d=unit(U,'uTerrainDistance'),geom=unit(U,'uTerrainGeometry');
    const reach=unit(U,'uTerrainReady').mul(unit(U,'uTerrainEnabled')).mul(smoothstep(TERRAIN_FADE.start,TERRAIN_FADE.end,d).oneMinus()).toVar();
    const weight=reach
      .mul(smoothstep(0,.65,min(min(st.x,st.x.oneMinus()).mul(g.z),min(st.y,st.y.oneMinus()).mul(g.w)))).mul(smoothstep(.18,.65,height)).toVar();
    const scales=unit(U,'uTerrainScales','vec2');
    const fine=smoothstep(TERRAIN_FADE.fineStart,TERRAIN_FADE.fineEnd,d).oneMinus().mul(smoothstep(.016,.06,fwidth(p).length()).oneMinus()).toVar();
    // The slopes only count times `weight`, which is exactly 0 from TERRAIN_FADE.end out, on the low ground and off
    // the raster: read them only where it is not. (`fine` fades their xy alone, from fineEnd; zw stays till end.)
    // The read sits in a per-pixel branch, so it takes its screen gradients from outside it (an explicit-gradient
    // sample: the mip choice of the plain filtered read, legal in divergent flow). Assigned, not just declared: a bare
    // toVar is written where it is first read, here inside the branch.
    const ds=detailMap?detailMap.uv:gridUV(p,unit(U,'uDetailGrid','vec4')),detailLean=(detailMap?detailMap.texel:detail.sample(ds)).xy.toVar();
    const dem=vec2(0).toVar(), stDx=vec2(0).toVar(), stDy=vec2(0).toVar();
    stDx.assign(dFdx(st)); stDy.assign(dFdy(st));
    If(weight.greaterThan(0),()=>{
      const gradients=slopes.sample(st).grad(stDx,stDy).mul(255).sub(128).div(127);
      dem.assign(gradients.zw.mul(scales.y).mul(mix(1,.2,geom)).add(gradients.xy.mul(scales.x).mul(fine)));
    });
    const coarse=detailLean.mul(2).sub(1).mul(unit(U,'uDetailLean')).mul(unit(U,'uDetailOn'))
      .mul(smoothstep(0,.02,edge(ds))).mul(smoothstep(.05,.45,height)).mul(weight.oneMinus()).mul(mix(1,.3,geom));
    let terrainLean=coarse.add(dem.mul(weight).mul(unit(U,'uTerrainStrength')));
    let n = normalViewGeometry;
    if (lite) n = mix(n, cameraViewMatrix.mul(vec4(lite.normal,0)).xyz, lite.weight).normalize();
    if (crownLean) { // (the light scene's crowns; round 3, the full scene's clumps and stands: WOOD_MASS)
      const crown = crownLean;
      n = n.add(cameraViewMatrix.mul(vec4(crown.x.negate(),0,crown.y.negate(),0)).xyz).normalize();
    }
    if (lite) {
      if (new URLSearchParams(globalThis.location?.search).get('literelief') === 'normal') terrainLean = terrainLean.mul(lite.weight.oneMinus());
    }
    const lit=n.add(cameraViewMatrix.mul(vec4(terrainLean.x.negate(),0,terrainLean.y.negate(),0)).xyz).normalize();
    if(!large)return lit;
    // from afar the hills are lit by their large form (FAR_DETAIL.large.swap): a few lit faces and shaded ones, not
    // creases; not in winter (its share 0 there), and one sample only where it applies
    const fuv=gridUV(p,unit(U,'uFarReliefGrid','vec4')),result=lit.toVar();
    const amount=farWeight().mul(smoothstep(0,.03,edge(fuv))).mul(bySeason(L.swap.share,groundSeasonAt(U,positionWorld))).toVar();
    If(amount.greaterThan(0),()=>{
      const slope=texture(U.uFarRelief.value,fuv).level(0).xy.mul(2).sub(1).mul(U.uFarReliefScale.value*L.swap.steep);
      const form=cameraViewMatrix.mul(vec4(vec3(slope.x.negate(),1,slope.y.negate()).normalize(),0)).xyz;
      result.assign(mix(lit,form,amount).normalize());
    });
    return result;
  })();
}

function seaCaps(p,size,density,seed,t,wind) {
  const side=vec2(wind.y.negate(),wind.x);
  const q0=vec2(dot(p,side),dot(p,wind).sub(t.mul(size*.1))).div(size);
  const q=q0.add(vec2(q0.y.floor().mul(.37),0)),id=q.floor().add(seed),h=grain(id),h2=grain(id.add(7.3)),h3=grain(id.add(3.1));
  const c=q.fract().sub(.5).sub(vec2(h2,h3).sub(.5).mul(.45)),life=t.mul(h2.mul(.03).add(.035)).add(h3.mul(7)).fract();
  const fade=smoothstep(0,.2,life).mul(smoothstep(.55,.95,life).oneMinus());
  const len=h2.mul(.16).add(.22),th=h3.mul(.008).add(.016),aa=fwidth(q).length().mul(.7);
  const y=c.y.add(sin(c.x.div(len).mul(Math.PI)).mul(th).mul(1.6));
  return smoothstep(len.mul(.6),len,abs(c.x)).oneMinus().mul(smoothstep(th.sub(aa),th.add(aa),abs(y)).oneMinus())
    .mul(fade).mul(smoothstep(th.mul(.6),th.mul(1.8),aa).oneMinus()).mul(step(h,density));
}
function shoreWaterNode(U,p,d,k,sand,apron,city,riverOut,wind,t,px,foot,base) {
  const c = base.toVar();
  const warp = noise(p.mul(9)).sub(.5);
  const ph = d.div(.075).add(t.mul(.28)).add(warp.mul(.6));
  const reach = wind.mul(.14).add(.12);
  const crest = smoothstep(.87,.97,ph.fract()).mul(smoothstep(.35,.6,noise(p.mul(30).add(ph.floor().mul(7)))));
  const breakers = crest.mul(smoothstep(0,.025,d)).mul(smoothstep(reach,reach.add(.08),d).oneMinus());
  c.assign(mix(c,vec3(.97,.99,1),breakers.mul(apron).mul(k).mul(wind.mul(.5).add(.5)).mul(riverOut.oneMinus())));

  const show = unit(U,'uShow','vec3'), radius = max(show.z,.00001), shoreT = unit(U,'uShoreT');
  const showcase = smoothstep(radius.mul(.65),radius,p.distance(show.xy)).oneMinus().mul(step(.00001,show.z)).mul(sand).mul(k).toVar();
  If(showcase.greaterThan(0), () => {
    const q = p.mul(160), net = abs(noise(q.add(vec2(.6,.4).mul(shoreT))).sub(noise(q.mul(1.3).sub(vec2(.5,-.3).mul(shoreT)))));
    let clear = mix(mix(vec3(.42,.86,.78),vec3(.22,.7,.8),smoothstep(.03,.45,d)),vec3(.16,.5,.68),smoothstep(.4,.95,d));
    clear = clear.add(vec3(.14,.16,.12).mul(smoothstep(0,.08,net).oneMinus()).mul(smoothstep(.003,.012,px).oneMinus()).mul(smoothstep(.05,.35,d).oneMinus()));
    const u = d.div(.085).add(shoreT.mul(.32)).add(warp.mul(.6)), f = u.fract();
    const foam = smoothstep(.86,.97,f).mul(smoothstep(.38,.6,noise(p.mul(30).add(u.floor().mul(7)))))
      .add(smoothstep(0,.25,f).oneMinus().mul(smoothstep(.5,.75,noise(p.mul(70).add(u.floor().mul(3))))).mul(.5));
    clear = mix(clear,vec3(.97,.99,1),foam.mul(smoothstep(.015,.05,d)).mul(smoothstep(.22,.36,d).oneMinus()).clamp());
    c.assign(mix(c,clear,showcase.mul(smoothstep(-.02,0,d))));
  });

  const plume = float(0).toVar('riverPlume'), mouthFoam = float(0).toVar();
  const mouths = uniformArray(U.uMouth.value,'vec4'), scales = uniformArray(U.uMouthK.value,'float');
  Loop(U.uMouth.value.length, ({ i }) => {
    const scale = scales.element(i);
    If(scale.greaterThan(0), () => {
      const m = mouths.element(i), q = p.sub(m.xy), a = dot(q,m.zw);
      const b = dot(q,vec2(m.w.negate(),m.z)).add(a.mul(2.2).div(scale).add(noise(p.mul(1.5)).mul(2)).sin().mul(.3).mul(scale).mul(smoothstep(.3,1.5,a)));
      const w = max(a,0).mul(.5).add(scale.mul(.07));
      const wob = noise(p.mul(7).add(vec2(.03,-.02).mul(t))).sub(.5).mul(.2).mul(scale);
      plume.assign(max(plume,smoothstep(w.mul(.45),w,abs(b).add(wob)).oneMinus().mul(smoothstep(-.1,.05,a))
        .mul(smoothstep(scale.mul(1.1),scale.mul(2.6),a).oneMinus())));
      mouthFoam.assign(max(mouthFoam,smoothstep(0,.06,abs(a.sub(foot+.12))).oneMinus()
        .mul(smoothstep(w.mul(.5),w.mul(.9),abs(b)).oneMinus()).mul(smoothstep(.45,.72,noise(p.mul(40).add(vec2(t.mul(.5),0)))))));
    });
  });
  c.assign(mix(c,vec3(.46,.6,.5),plume.mul(.42).mul(k)));
  const wob = noise(p.mul(9).add(vec2(t.mul(.05),0))).sub(.5).mul(.024);
  const surf = smoothstep(.05,.075,d.add(wob)).oneMinus().mul(plume.oneMinus()).mul(showcase.mul(.7).oneMinus())
    .mul(mix(1,smoothstep(-.025,.005,d.add(wob)),city));
  const line = smoothstep(.014,.026,abs(d.sub(.15).sub(wob.mul(1.5)))).oneMinus()
    .mul(smoothstep(.3,.7,noise(p.mul(7).add(vec2(0,t.mul(.08)))))).mul(sand);
  c.assign(mix(c,vec3(.98,.99,1),k.mul(surf.add(line.mul(.45).mul(plume.oneMinus())).add(mouthFoam.mul(.8)).clamp()).mul(riverOut.mul(.85).oneMinus())));

  const rocky = smoothstep(.3,.6,sand).oneMinus();
  const shelfWidth = noise(p.mul(9)).mul(.07).add(.04).mul(smoothstep(.48,.62,noise(p.mul(3.2))));
  const rockEdge = d.sub(shelfWidth).add(noise(p.mul(70)).sub(.5).mul(.03));
  const shelf = smoothstep(-.004,.004,rockEdge).oneMinus().mul(rocky);
  const pool = mix(mix(vec3(.55,.51,.45),vec3(.4,.38,.35),noise(p.mul(120))),vec3(.25,.5,.55),smoothstep(.62,.7,noise(p.mul(160))).mul(.8));
  const burst = smoothstep(0,.05,rockEdge).oneMinus().mul(smoothstep(.35,.75,noise(p.mul(45).add(vec2(.7,-.4).mul(t))))).mul(shelf.oneMinus()).mul(rocky);
  return mix(c,mix(pool,vec3(.98,.99,1),shelf.oneMinus()),shelf.add(burst.mul(.9)).clamp().mul(k).mul(riverOut.oneMinus()));
}

function seaTilt(p,px,t,z,wind,exposure,bands,base) {
  const strength = wind.mul(.6).add(.55).mul(mix(.45,1,exposure)).mul(mix(1,.35,smoothstep(15,120,z)));
  const slope = vec2(0).toVar();
  Loop(6, ({ i }) => {
    const f = float(i), wavelength = float(1.1).mul(float(.52).pow(f));
    const visible = smoothstep(.06,.18,px.div(wavelength)).oneMinus();
    If(visible.lessThanEqual(0).or(f.greaterThanEqual(bands)), () => { Break(); });
    const angle = f.mod(3).sub(1).mul(.65).add(f.mul(2.3).sin().mul(.25));
    const d = vec2(base.x.mul(cos(angle)).sub(base.y.mul(sin(angle))),base.x.mul(sin(angle)).add(base.y.mul(cos(angle))));
    const phase = dot(d,p).sub(wavelength.mul(.22).mul(t)).mul(float(2*Math.PI).div(wavelength))
      .add(f.mul(1.7)).add(noise(p.mul(.9)).mul(1.6).mul(f.mul(.5).add(1)));
    const group = smoothstep(.2,.8,noise(p.div(wavelength.mul(3)).add(vec2(3.1,1.3).mul(f)).add(d.mul(t).mul(.05).div(wavelength))));
    slope.addAssign(d.mul(cos(phase)).mul(.075).mul(strength).mul(visible).mul(group));
  });
  const chop = smoothstep(.02,.07,px.mul(12)).oneMinus();
  If(bands.greaterThanEqual(6).and(chop.greaterThan(0)),()=>{
    slope.addAssign(waterFieldNode(p.mul(12).sub(base.mul(t).mul(.6))).yz.mul(.012).mul(chop).mul(strength));
  });
  return slope;
}

export function seaSurfaceNode(U, foot, japanSea) {
  const col = key => unit(U,key,'color');
  return Fn(() => {
    const p = positionWorld.xz, fieldUV = gridUV(p,unit(U,'uSeaGrid','vec4'));
    let inBox = step(0, edge(fieldUV)), open = vec4(40, 1, 0, .5);
    if (japanSea) {
      const w = smoothstep(0, .07, fieldUV).mul(smoothstep(0, .07, fieldUV.oneMinus()));
      inBox = w.x.mul(w.y);
      const japanUV = gridUV(p, unit(japanSea, 'grid', 'vec4')).clamp();
      const coast = japanSea.tex.sample(japanUV);
      open = vec4(coast.r.greaterThan(.995).select(40, coast.r.mul(japanSea.reach)), 1, 0, .5);
    }
    const field = mix(open, texture(U.uSeaField.value, fieldUV.clamp()), inBox);
    const sg = unit(U,'uShoreGrid','vec4'), q = p.sub(sg.xy);
    const suv = vec2(dot(q,sg.zw),dot(q,vec2(sg.w.negate(),sg.z))).div(unit(U,'uShoreSize','vec2'));
    const shore = texture(U.uShoreField.value,suv.clamp(0,1)), k = smoothstep(0,.03,edge(suv)).mul(smoothstep(.8,1.1,field.x).oneMinus()).mul(inBox);
    const [west,east,south,north] = CITY_WATER_BOUNDS, [x0,z0] = P(west,north), [x1,z1] = P(east,south);
    const city = CITY_ENABLED ? smoothstep(0,.25,min(min(p.x.sub(x0),float(x1).sub(p.x)),min(p.y.sub(z0),float(z1).sub(p.y)))) : float(0);
    const fine = shore.x.clamp(-1.2,1.2).sub(foot).sub(shore.b).add(city.mul(.325).mul(smoothstep(.005,.02,shore.b).oneMinus()));
    const e = mix(field.x.sub(foot),fine,k).toVar();
    const w = e.add(field.z), near = col('uSeaNear');
    const shelf = mix(near,col('uSeaShelf'),smoothstep(.05,1.1,w));
    const deep = mix(shelf,col('uSeaDeep2'),smoothstep(1,5,w));
    const ramp = mix(deep,col('uSeaOpen'),smoothstep(5,18,w));
    const base = mix(ramp,mix(near,vec3(.86,.96,.92),.45),smoothstep(0,.13,e).oneMinus()).mul(field.w.mul(.06).add(.97));
    const time = unit(U,'uWaterT'), z = unit(U,'uSeaZoom'), seaWind = unit(U,'uSeaWind'), px = fwidth(p).length().toVar();
    const seaDir = unit(U,'uSeaWindDir','vec2').normalize().toVar(); // the map's wind (season-blend.js WIND.direction), as the GLSL sea reads it
    const riverOut = float(0).toVar('riverOut'), riverSd = float(9).toVar('riverSd');
    If(e.lessThan(1), () => {
      const sd = waterDistanceNode(p,texture(W100.tex),uniform(W100.grid,'vec4')).sd;
      riverSd.assign(sd);
      riverOut.assign(smoothstep(-.3,.3,sd).oneMinus().mul(smoothstep(.3,.9,e).oneMinus()));
    });
    if (WATER_LOOK.on) return seaLook(U,{ p, e, warp: field.z, sand: mix(1,shore.g,k), riverOut, riverSd, k, tiltOf: px => { // (重做水: water-look-nodes.js; the waves only close in, as before)
      const tilt = vec2(0).toVar();
      If(z.lessThan(30), () => { tilt.assign(seaTilt(p,px,time,z,seaWind,field.y,unit(U,'uSeaWaveBands'),seaDir).mul(smoothstep(14,30,z).oneMinus())); });
      return tilt; } });
    const body = mix(base,mix(col('uRiverDeep'),near,smoothstep(0,.6,e)),riverOut).toVar();
    const wobble = noise(p.mul(9).add(vec2(time.mul(.05),0))).sub(.5).mul(.024);
    const plain = z.greaterThan(45).select(1,k.oneMinus());
    const foam = smoothstep(.03,.08,e.add(wobble)).oneMinus().mul(smoothstep(-.05,0,e)).mul(.8).mul(plain).mul(riverOut.oneMinus());
    body.assign(mix(body,vec3(.95,.98,1),foam));
    const wind=seaWind.mul(.55).add(.45).mul(mix(.3,1,field.y)).mul(smoothstep(.3,1.5,e));
    const detail=smoothstep(10,32,cameraPosition.distance(positionWorld)).oneMinus(),gust=smoothstep(.45,.85,noise(p.mul(.09).add(vec2(time.mul(.004),0))));
    // The large caps are multiplied by step(10,z), the small by step(z,40): z is one value for the frame, so only the
    // layer that is not 0 is drawn (both between 10 and 40). Their shared inputs are taken before either branch.
    const capPair=Fn(()=>{
      const g=gust.toVar(),w=wind.toVar(),near=detail.toVar(),large=float(0).toVar(),small=float(0).toVar();
      If(z.greaterThanEqual(10),()=>{ large.assign(seaCaps(p,2.4,g.mul(.4).add(.10).mul(w),0,time,seaDir).mul(step(10,z)).mul(near.oneMinus())); });
      If(z.lessThanEqual(40),()=>{ small.assign(seaCaps(p,.55,g.mul(.4).add(.08).mul(w),11,time,seaDir).mul(step(z,40)).mul(near)); });
      return vec2(large,small);
    })();
    const large=capPair.x,small=capPair.y;
    const u=e.div(.21).add(time.mul(.09)).add(noise(p.mul(1.6)).sub(.5).mul(.7)),aa=fwidth(u).mul(1.2);
    const line=smoothstep(.05,aa.add(.05),min(u.fract(),u.fract().oneMinus())).oneMinus().mul(smoothstep(.4,.62,noise(p.mul(2.4).add(vec2(u.floor().mul(3.7),0)))));
    const shoreLine=line.mul(smoothstep(.06,.18,e)).mul(smoothstep(.6,1.3,e).oneMinus()).mul(smoothstep(.12,.3,aa).oneMinus()).mul(smoothstep(18,30,z));
    // Evaluate the derivatives for the offshore marks before entering the shore branch.
    const caps = large.mul(.75).add(small.mul(.6)).add(shoreLine.mul(.45).mul(riverOut.oneMinus())).clamp().toVar();
    If(e.lessThan(.5).and(k.greaterThan(0)).and(z.lessThanEqual(45)), () => {
      body.assign(shoreWaterNode(U,p,fine,k,shore.g,shore.b,city,riverOut,seaWind,time,px,foot,body));
    });
    body.assign(mix(body,vec3(.93,.97,1),caps));
    const { lit,path } = waterLightNodes(U), close = smoothstep(14,30,z).oneMinus();
    If(close.greaterThan(0), () => {
      body.assign(mix(body,lit(body,seaTilt(p,px,time,z,seaWind,field.y,unit(U,'uSeaWaveBands'),seaDir).mul(.25),px,.5,260),close));
    });
    return body.mul(col('uDayLight')).add(path(vec2(0)));
  })();
}


export function beachNodes(shader, foot) {
  shader.mapNodes?.('colour', U => {
    const p = positionWorld.xz, grid = live(U,'uShoreGrid','vec4'), q = p.sub(grid.xy);
    const st = vec2(dot(q,grid.zw), dot(q,vec2(grid.w.negate(),grid.z))).div(live(U,'uShoreSize','vec2'));
    const strip = texture(U.uShoreField.value,st.clamp()), d = strip.r.sub(strip.b);
    // the beach band's outline (shore.js buildApron: the mesh reaches a cell past it), on the field's filtered values
    strip.b.lessThanEqual(.01).or(strip.r.lessThanEqual(-.04)).or(strip.r.greaterThanEqual(strip.b.add(foot+.08))).discard();
    const ruv = gridUV(p,live(U,'uWater100Grid','vec4')), r = texture(U.uWater100.value,ruv);
    // (?blend=1: the river's width and lake flag step cell by cell (100 m), and so did the cut; read them blurred over a
    // few cells so the cut follows the water's smooth distance)
    // (the raster has no mipmaps: four taps a cell and a half out, averaged with the centre)
    const cell = live(U,'uWater100Grid','vec4').zw.reciprocal().mul(.054), // (.054 units: a cell and a half of 100 m)
       tap = (x,y) => texture(U.uWater100.value,ruv.add(cell.mul(vec2(x,y))));
    const soft = GROUND_BLEND.on ? r.mul(2).add(tap(1,0)).add(tap(-1,0)).add(tap(0,1)).add(tap(0,-1)).div(6) : r;
    const inset = soft.b.mul(255/20).sub(1.6).mul(.6).clamp(0,1.4).mul(soft.g.oneMinus());
    edge(ruv).greaterThan(0).and(r.r.mul(255).sub(128).div(12).sub(WATER_WIDEN).add(inset).lessThan(0)).discard();
    const px = fwidth(p).length(), fine = smoothstep(.0015,.005,px).oneMinus();
    const large = noise(p.mul(7)).mul(.6).add(noise(p.mul(23)).mul(.4));
    let sand = ART.model
      ? mix(vec3(.67,.552,.367),vec3(.49,.403,.281),smoothstep(.30,.82,large))
      : mix(vec3(.98,.91,.72),vec3(.95,.85,.63),smoothstep(.3,.85,large).mul(.6));
    const ripple = sin(d.mul(1100).add(noise(p.mul(45)).mul(7)));
    sand = sand.mul(ripple.mul(.035).mul(smoothstep(.003,.01,px).oneMinus()).mul(smoothstep(foot-.14,foot-.11,d).oneMinus()).add(1))
      .mul(grain(p.mul(1400).floor()).sub(.5).mul(.08).mul(fine).add(1));
    const tuft = noise(p.mul(90)).mul(.5).add(grain(p.mul(500).floor()).sub(.5).mul(.3).mul(fine));
    const grass = smoothstep(.12,.38,attribute('aDune','float').mul(.8).add(tuft.mul(.35)).add(smoothstep(-.3,-.12,d).oneMinus().mul(.5))).mul(smoothstep(-.1,-.02,d).oneMinus());
    sand=mix(sand,live(U,'uDuneGrass','color').mul(noise(p.mul(60)).mul(.32).add(.82)),grass);
    const snow=live(U,'uShoreSnow').mul(snowCover());
    // the wet sand, its upper edge lapping up and down the beach (12-23: under the model's darker dry sand the old wet
    // colours were the lighter of the two, so the beach had no wet band at all)
    const lap=noise(p.mul(9)).sub(.5).mul(.055).add(noise(p.mul(31)).sub(.5).mul(.02)), wetSand=ART.model?[vec3(.40,.312,.208),vec3(.285,.222,.152)]:[vec3(.82,.62,.41),vec3(.7,.52,.35)];
    sand=mix(sand,mix(wetSand[0],vec3(.55,.45,.36),snow),smoothstep(snow.mul(-.05).add(foot-.125),foot-.065,d.add(lap)).mul(.9));
    sand=mix(sand,mix(wetSand[1],vec3(.45,.38,.32),snow),smoothstep(foot-.055,foot-.005,d.add(lap.mul(.4))).mul(.6));
    const cover=snow.mul(smoothstep(noise(p.mul(25)).sub(.5).mul(.08).add(foot-.24),foot-.15,d).oneMinus());
    sand=mix(sand,vec3(.95,.97,.99),cover.mul(grass.mul(smoothstep(.55,.8,tuft.add(.3))).mul(.8).oneMinus()));
    const wall=smoothstep(.03,.06,strip.r).oneMinus().mul(smoothstep(-.05,-.03,strip.r)).mul(strip.a);
    sand=mix(sand,(ART.model ? vec3(.395,.408,.391) : vec3(.78,.78,.75)).mul(step(.5,fract(strip.r.mul(160))).mul(.1).add(.9)),wall);
    const cycle=fract(live(U,'uShoreT').mul(.23).add(noise(p.mul(6)).mul(.35)));
    const reach=sin(cycle.pow(.7).mul(Math.PI)).mul(.085).mul(noise(p.mul(22)).mul(.5).add(.75)), height=d.negate().add(foot);
    const foam=smoothstep(0,.007,abs(height.sub(reach))).oneMinus().mul(step(.004,reach));
    const swash=smoothstep(reach.sub(.006),reach,height).oneMinus().mul(.55).add(foam).clamp();
    const show=live(U,'uShow','vec3'), amount=smoothstep(show.z.mul(.65),max(.00001,show.z),p.distance(show.xy)).oneMinus();
    // (重做水) the swash is a thin sheet of water over the sand: the sand wet and seen through it, no white line
    const sheet = WATER_LOOK.on ? sand.mul(vec3(...WATER_LOOK.sigma.map(s=>.75*Math.exp(-s*WATER_LOOK.extra)))) : mix(vec3(.55,.8,.8),vec3(.97,.99,1),foam);
    diffuseColor.rgb.assign(mix(sand,sheet,swash.mul(max(.75,amount)).mul(strip.b).mul(snow.mul(.3).oneMinus()).mul(wall.oneMinus())));
  });
}

// The lamps' light on the ground at night (art.js MODEL_NIGHT.pool): where the houses stand (ground.js SETTLED), a town
// block's low even glow from afar (`townCover`), and close in rings under the street lamps along the roads
// (ground-wear.js paints them; L.near). The map's ground and the close-up ground over it (near-surface.js) both add it,
// so the light does not go out where the close-up ground fades in (12-12: from about zoom 3 it hid the rings).
export function lampPool(U, p, townCover = float(0)) {
  const L = MODEL_NIGHT.pool, N = L.near, poolPx = max(dFdx(p).length(), dFdy(p).length());
  const houses = smoothstep(...L.range, texture(U.uSettled.value, gridUV(p, unit(U,'uSettledGrid','vec4'))).r);
  const lamps = groundLampsAt(p), ring = lamps.x.clamp(), near = smoothstep(...N.px, poolPx).oneMinus().mul(lamps.y);
  return vec3(...L.colour).mul(unit(U,'uLights'))
    .mul(max(houses.mul(houses).mul(L.gain).mul(smoothstep(...L.farPx, poolPx).mul(L.farGain - 1).add(1)).mul(mix(1, ring.mul(ring).mul(N.gain).add(N.base), near)), townCover.mul(L.far)));
}
export function nearSurfaceNodes(shader,{surface,flower}) {
  if(surface&&ART.model&&MODEL_NIGHT.on&&shader.uniforms?.uSettled)shader.mapNodes?.('light',(U,out)=>vec4(out.rgb.add(lampPool(U,positionWorld.xz)),out.a));
  if(flower)shader.mapNodes?.('position',(U,b)=>positionLocal.mulAssign(seasonAt(U,instanceOrigin(b)).w.oneMinus()));
  shader.mapNodes?.('colour',U=>{
    const snow=seasonAt(U,positionWorld).w.mul(snowCover());
    if(surface){
      const p=positionWorld.xz, coarse=noise(p.mul(170)), fine=noise(p.mul(620)), coverage=diffuseColor.a.toVar();
      diffuseColor.a.assign(coverage.mul(1.7).sub(coarse.oneMinus().mul(.7)).clamp().mul(mix(1,smoothstep(.8,1,coverage),snow)));
      const detail=smoothstep(.22,.6,max(fwidth(p.x),fwidth(p.y)).mul(1150)).oneMinus();
      const gravel=grain(p.mul(1150).floor()).sub(.5).mul(.3).mul(detail);
      diffuseColor.rgb.mulAssign(mix(coarse.mul(.12).add(.9).add(fine.sub(.5).mul(.1)).add(gravel),1,snow));
    }
    if(!flower)diffuseColor.rgb.assign(mix(diffuseColor.rgb,snowTone(normalWorld,vec3(.93,.95,.97)),snow.mul(.96)));
  });
}

export function rockSnowNodes(shader) {
  shader.mapNodes?.('colour',U=>{
    const season=seasonAt(U,positionWorld), cover=smoothstep(.35,.7,normalWorldGeometry.y).mul(season.w.mul(snowCover()).add(season.x.mul(.5)));
    diffuseColor.rgb.assign(mix(diffuseColor.rgb,snowTone(normalWorldGeometry,vec3(.97,.97,.95)),cover));
  });
}
