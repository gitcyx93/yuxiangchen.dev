import { assetSurfaceNodes } from './asset-surface-nodes.js';
import { paneNodes } from './pane-nodes.js';
import { SNOW_PARTIAL, SNOW_LOOK, WINTER_TREE, WINTER_LAND, WINTER_FAR, treeLot, bareSpindle, snowCover, snowDepth, snowTone } from './snow-cover.js';
import { roofLook, capLook, bodyLook, landmarkLook, massLook } from './house-look-nodes.js';
import { ROUTE_COVERAGE_WGSL, ROUTE_DETAIL_WGSL, ROUTE_NOISE_WGSL } from './look-wgsl/route.wgsl.js';
import { roadHighlightGain, ROAD_NEAR, ROAD_KIND, ROAD_PAINT_RGB, roadLampRows } from './route-look.js';
import { ROAD_SURFACE_WGSL } from './look-wgsl/road-surface.wgsl.js';
import { ROAD_LAMPS_WGSL } from './look-wgsl/road-lamps.wgsl.js';
import * as hoshitogeNodes from './scenes/hoshitoge-nodes.js';
import { PLACE_SCENES } from './near-scenes.js';
import { mapAttribute as attribute, prepareMapInputs } from './map-vertex-input.js';
// Many map materials are cloned and then wrapped by fade, city and street rules.
// Collect their node operations in the same order as the original shader hooks.
// Three r186 invokes library.fromMaterial when compiling each draw variant.
import { StorageBufferAttribute, StorageInstancedBufferAttribute } from 'three/webgpu';
import { InstancedBufferAttribute, Material, ShaderLib, Vector2, Vector3, Vector4 } from 'three';
import { Fn, Loop, OnBeforeFrameUpdate, buffer, instanceIndex, storage, materialEmissive, modelWorldMatrix, abs,  clamp, diffuseColor, dot, float, floor, fract, fwidth, max, min, mix, normalWorld,
  modelPosition, positionGeometry, positionLocal, positionWorld, reference, renderGroup, screenCoordinate, sin, smoothstep, step, uniform, uniformArray, vec2, vec3, vec4 } from 'three/tsl';

export function live(U,key,type='float') {
  const source=U[key];
  // WGSL still uses vec3, but Three's upload must read r/g/b rather than x/y/z.
  if(type==='vec3' && source?.value?.isColor)type='color';
  const vector={vec2:Vector2,vec3:Vector3,vec4:Vector4}[type];
  // Some legacy uniforms are flat arrays representing a single vector. A TSL
  // ReferenceNode would infer an array binding and generate invalid swizzles.
  if(vector && (Array.isArray(source.value) || ArrayBuffer.isView(source.value))){
    return uniform(new vector().fromArray(source.value)).onRenderUpdate((_,node)=>node.value.fromArray(source.value));
  }
  return reference('value',type,source);
}
// Use only for sources with one value across every object in a render.
export const sharedLive=(U,key,type)=>live(U,key,type).setGroup(renderGroup);
const hash = p => fract(sin(dot(floor(p),vec3(12.9898,78.233,37.719))).mul(43758.5453));
const screenNoise = () => fract(fract(dot(screenCoordinate.xy,vec2(.06711056,.00583715))).mul(52.9829189));
const has = (flags,key) => Object.hasOwn(flags||{},key);

export function houseInstanceMatrix(renderer, array) {
  // The instanced storage subclass is required for Three's stock Instance node.
  const Attribute = renderer.backend?.isWebGPUBackend ? StorageInstancedBufferAttribute : InstancedBufferAttribute;
  return new Attribute(array, 16);
}

export function storeStaticInstanceMatrices(renderer, mesh) {
  if (!renderer.backend?.isWebGPUBackend) return;
  // Called after placement, before the first draw. Keep the full matrix array
  // even if a visibility rule has already reduced mesh.count.
  mesh.instanceMatrix = houseInstanceMatrix(renderer, mesh.instanceMatrix.array);
}

const materialPrep=new WeakMap();
export function prepareMapMaterialKey(renderer,object,material){
  if(!object.isInstancedMesh)materialPrep.get(renderer)?.(material);
}

export function installMapMaterialNodes(renderer) {
  const backend = renderer.backend;
  // installMapMaterialNodes runs after WebGPU initialization; device limits are immutable.
  const vertexBufferLimit = backend.device?.limits?.maxVertexBuffers;
  const createBuilder = backend.createNodeBuilder;
  backend.createNodeBuilder = function(object, r) {
    const builder = createBuilder.call(this, object, r);
    // Compute kernels use the same builder factory without a render object.
    const matrix = object?.instanceMatrix;
    if (!matrix?.isStorageInstancedBufferAttribute || matrix.itemSize !== 16) return builder;
    // r186 emits runtime arrays for storage, but invents a per-node WGSL name.
    // Both the stock transform and map stages read this same matrix in the vertex
    // stage. Give them one read-only binding with a stable name per shader.
    const getUniform = builder.getUniformFromNode;
    let matrixNode;
    builder.getUniformFromNode = function(node, type, stage, name) {
      if (node.value === matrix && type === 'storageBuffer' && stage === 'vertex') {
        matrixNode ??= node.toReadOnly();
        return getUniform.call(this, matrixNode, type, stage, 'mapInstanceMatrices');
      }
      return getUniform.call(this, node, type, stage, name);
    };
    return builder;
  };
  const keyed = new WeakMap();
  function separateBindings(material){
    if(material.isNodeMaterial || material.onBeforeCompile===Material.prototype.onBeforeCompile || keyed.get(material)===material.customProgramCacheKey)return;
    const ownKey=material.customProgramCacheKey;
    // Converted materials bind map-owned uniform objects. Their values can
    // diverge even when two non-instanced meshes compile to identical WGSL.
    material.customProgramCacheKey=function(){return ownKey.call(this)+'|bindings:'+this.uuid;};
    keyed.set(material,material.customProgramCacheKey);
  }
  materialPrep.set(renderer,separateBindings);
  // ShadowNode replaces the dispatch hook but still calls renderObject, as
  // does the main pass. Prepare once per draw, before either builds a pipeline.
  const renderObject=renderer.renderObject, early=new WeakSet();
  renderer.renderObject=function(object,scene,camera,geometry,material,...rest){
    // An asset's leaf cards (and an evergreen's sheet normal) live on the source's own nodes, which the sun's pass reads
    // there: convert such a source once before its first draw of either pass (asset-surface-nodes.js placeNode).
    if(material?.userData?.nativeFirst && !early.has(material)){early.add(material);lib.fromMaterial(material);}
    const slots=(object.instanceMatrix?1:0)+(object.instanceColor?1:0);
    prepareMapInputs(geometry,slots,vertexBufferLimit);
    if(!object.isInstancedMesh)separateBindings(material);
    return renderObject.call(this,object,scene,camera,geometry,material,...rest);
  };
  const lib=renderer.library, convert=lib.fromMaterial.bind(lib);
  lib.fromMaterial=source=>{
    const m=convert(source);
    if(!m || m===source || source.onBeforeCompile===Material.prototype.onBeforeCompile)return m;
    const stages={position:[],colour:[],light:[],emission:[],normal:[]};
    const shader={uniforms:{},defines:{...source.defines},vertexShader:ShaderLib.standard.vertexShader,
      fragmentShader:ShaderLib.standard.fragmentShader,mapNodes:(stage,apply)=>stages[stage].push(apply),
      mapAssetSurface: options => assetSurfaceNodes(shader, options, live, mapInstanceMatrix),
      mapPanes: kind => paneNodes(shader, kind, live, mapInstanceMatrix), source};
    shader.hoshitogeNodes = hoshitogeNodes;
    source.onBeforeCompile(shader,renderer);
    // (a node the hook just put on the source: this copy was taken before it)
    for(const k of ['positionNode','normalNode'])if(source[k]?.isNode && !m[k])m[k]=source[k];
    if (Object.values(stages).some(ops => ops.length)) {
      // r186 inspects the original material for node properties. The nodes added
      // during conversion still need their per-object uniforms refreshed when
      // the camera and mesh are static (e.g. seasonal snow or a steady wind).
      const setup = m.setupObserver;
      m.setupObserver = function(builder) {
        const observer = setup.call(this, builder);
        observer.hasNode = true;
        return observer;
      };
    }
    if(stages.position.length){
      const base=m.setupPosition;
      m.setupPosition=function(builder){
        for(const apply of stages.position)apply(shader.uniforms,builder,source);
        return base.call(this,builder);
      };
    }
    if(stages.colour.length){
      const base=m.setupDiffuseColor;
      m.setupDiffuseColor=function(builder){
        base.call(this,builder);
        for(const apply of stages.colour)apply(shader.uniforms,builder,source);
      };
    }
    // The builder still points at the source MeshStandardMaterial. Attach the field normal to the converted material
    // itself, before Three builds the lighting graph, rather than setting builder.material in the colour hook.
    for(const apply of stages.normal)m.normalNode=apply(shader.uniforms);
    if(stages.emission.length){
      const initial=m.emissiveNode||materialEmissive;
      m.emissiveNode=stages.emission.reduce((node,apply)=>apply(shader.uniforms,node),initial);
    }
    if(stages.light.length){
      const base=m.setupOutput;
      m.setupOutput=function(builder,output){
        for(const apply of stages.light)output=apply(shader.uniforms,output,builder);
        return base.call(this,builder,output);
      };
    }
    return m;
  };
}
export function seasonAt(U,p) {
  const weights=[0,1,2,3].map(i=>uniform(new Vector4()).onRenderUpdate((_,node)=>node.value.fromArray(U.uSeasonWeights.value,4*i)));
  const axis=live(U,'uSeasonAxis','vec3'),height=live(U,'uSeasonHeight','vec2');
  const a=dot(p.xz,axis.xy).add(axis.z).clamp(),h=p.y.sub(height.x).mul(height.y).clamp();
  return live(U,'uSeasonActive').lessThan(.5).select(weights[0],mix(mix(weights[0],weights[1],a),mix(weights[2],weights[3],a),h));
}
export function paletteAt(colours,weights,place,cover) {
  // (winter redo sketch) a palette that names its snowless winter colour shows it where no snow lies (snow-cover.js)
  const own=(colour,i)=>i===3&&SNOW_PARTIAL&&colours.bare?mix(uniform(colours.bare,'color'),uniform(colour,'color'),cover ?? snowCover(place)):uniform(colour,'color');
  return colours.map((colour,i)=>own(colour,i).mul(weights.element(i))).reduce((a,b)=>a.add(b));
}
const matrixOrigins=new WeakMap();
const holeArrays=new WeakMap();
export function holeList(source,count) {
  if(!holeArrays.has(source)){
    const vectors=Array.from({length:count},()=>new Vector3());
    const holes=uniformArray(vectors,'vec3');
    // UniformArrayNode packs vec3 values into one padded buffer. Keep the
    // externally-owned packed Float32Array as its sole source of truth.
    const pack=holes.update.bind(holes);
    holes.update=function(frame){for(let i=0;i<count;i++)vectors[i].fromArray(source.value,i*3);return pack(frame);};
    holeArrays.set(source,holes);
  }
  return holeArrays.get(source);
}
export function mapInstanceMatrix(builder) {
  const matrix = builder.object.instanceMatrix;
  if (!matrix) return null;
  if (matrix.isStorageInstancedBufferAttribute || matrix.isStorageBufferAttribute) {
    return storage(matrix, 'mat4').toReadOnly().element(instanceIndex);
  }
  if (matrix.count * 64 <= builder.getUniformBufferLimit()) {
    return buffer(matrix.array, 'mat4', Math.max(1, matrix.count)).element(instanceIndex);
  }
  // A storage binding leaves the renderer's vertex slots available to the model.
  let stream = matrixOrigins.get(matrix);
  if (!stream) {
    stream = new StorageBufferAttribute(matrix.array, 16);
    matrixOrigins.set(matrix, stream);
  }
  OnBeforeFrameUpdate(() => {
    if (stream.version !== matrix.version) { stream.array = matrix.array; stream.version = matrix.version; }
  });
  return storage(stream, 'mat4', matrix.count).toReadOnly().element(instanceIndex);
}

// (winter redo) where a house or a thing stands, for the snow on it (snow-cover.js): its foot on the ground, not the
// height of its roof, so a roof whitens with the field beside it. Null for what is not drawn by instances.
export function standsAt(builder) {
  const matrix = SNOW_PARTIAL ? mapInstanceMatrix(builder) : null;
  return matrix ? modelWorldMatrix.mul(matrix.element(3)).xyz : null;
}
export function instanceOrigin(builder) {
  const matrix = mapInstanceMatrix(builder);
  return matrix ? modelWorldMatrix.mul(matrix.element(3)).xyz.toVarying() : modelPosition;
}
function cityViewWeight(U,p,r) {
  return live(U,'uCityViewStrength').mul(smoothstep(1,1+r.feather,p.xz.sub(vec2(r.x,r.z)).div(vec2(r.radiusX,r.radiusZ)).length()).oneMinus());
}
export function fadeNodes(sh,{ rise,veil,swap,region,mark,houseSize,holeCount,objectFade=false }) {
  const fade=objectFade?reference('userData.tileFadeDraw','float'):null;
  const alpha=U=>fade??live(U,'uFade');
  sh.mapNodes?.('position',(U,b,m)=>{
    const flags=m.defines, f=alpha(U);
    if(has(flags,'FADE_SHRINK'))positionLocal.mulAssign(live(U,'uShrink'));
    if(has(flags,'CITY_VIEW')){
      const w=cityViewWeight(U,instanceOrigin(b),region);
      if(has(flags,'CITY_VIEW_HOUSE')){
        let y=mix(1,live(U,'uCityHouseScaleY'),w);
        if(has(flags,'CITY_REGION_MEMBER'))y=mix(y,1,attribute('aCityRegion','float'));
        positionLocal.mulAssign(vec3(1,y,1).mul(live(U,'uHouseTypify')));
      }else if(has(flags,'CITY_VIEW_TREE')){
        const target=live(U,'uCityTreeScale'),shrink=live(U,'uShrink');
        positionLocal.mulAssign(has(flags,'FADE_SHRINK')?mix(shrink,target,w.mul(live(U,'uCityViewProportions'))).div(max(.001,shrink)):mix(1,target,w));
      }
    }
    if(has(flags,'FADE_CITY')){
      const limit=attribute('aCityLimit','float');
      positionLocal.y.mulAssign(smoothstep(limit.mul(.95),limit,live(U,'uCityDistance')).oneMinus());
    }
    if(has(flags,'FADE_RISE')){
      const x=f.mul(f).mul(float(3).sub(f.mul(2))).sub(1), k=x.mul(x).mul(x.mul(rise+1).add(rise)).add(1);
      const base=b.object.isInstancedMesh?float(0):attribute('aBase','float');
      positionLocal.y.assign(base.add(positionLocal.y.sub(base).mul(k)));
    }
  });
  sh.mapNodes?.('colour',(U,b,m)=>{
    const f=alpha(U), flags=m.defines;
    let v=b.object.isInstancedMesh && b.geometry.hasAttribute('aDelay')?clamp(f.mul(1.6).sub(attribute('aDelay','float')).div(.4),0,1):f;
    if(has(flags,'FADE_RISE'))v=smoothstep(0,veil,f);
    if(has(flags,'FADE_CITY')){const limit=attribute('aCityLimit','float');v=v.mul(step(.02,smoothstep(limit.mul(.95),limit,live(U,'uCityDistance')).oneMinus()));}
    const instanced=!!b.object.instanceMatrix;
    const at=instanced?instanceOrigin(b):positionWorld;
    if(has(flags,'NEAR_SCENE') || has(flags,'NEAR_SWAP')&&instanced){
      let scene=float(0);
      for(const site of PLACE_SCENES.filter(s=>s.enabled)){
        const centre=vec2(...site.center);
        scene=max(scene,smoothstep(0,site.feather,at.xz.distance(centre).sub(site.radius)).oneMinus());
      }
      const cell=floor(at.xz.mul(997));
      const lot=fract(sin(dot(cell,vec2(12.9898,78.233))).mul(43758.5453)).mul(.9).add(.05);
      const keep=smoothstep(lot.sub(.05),lot.add(.05),scene);
      if(has(flags,'NEAR_SCENE'))v=v.mul(instanced?keep:scene);
      if(has(flags,'NEAR_SWAP')&&instanced){
        const range=live(U,'uNearRange','vec2'), d=at.distance(live(U,'uNearEye','vec3'));
        const start=fract(sin(dot(cell.add(vec2(7,3)),vec2(39.346,11.135))).mul(43758.5453)).mul(.7).add(.15);
        const arrival=smoothstep(start.sub(.08),start.add(.08),smoothstep(range.x,max(range.x.add(.00001),range.y),d).oneMinus());
        const k=smoothstep(...swap,arrival.mul(keep));
        v=v.mul(has(flags,'NEAR_SWAP_FINE')?k:k.oneMinus());
      }
    }
    if(has(flags,'FADE_HOLE')){
      const home=instanced?null:attribute('aHome','vec3');
      const anchor=instanced?at:modelWorldMatrix.mul(vec4(home.x,0,home.y,1)).xyz;
      const local=live(U,'uHoleInv','mat4').mul(vec4(anchor,1)).xz,c=live(U,'uHoleC','vec3');
      let gap=float(1e5);
      for(const box of U.uHoleBox.value){const bound=uniform(box);gap=min(gap,max(max(bound.xy.sub(local),local.sub(bound.zw)),0).length());}
      gap=max(gap,local.distance(c.xy).sub(c.z)).mul(live(U,'uHoleK')).sub(instanced?live(U,'uHoleTree'):home.z);
      v=v.mul(smoothstep(0,.012,gap));
    }
    if(!has(flags,'SCENE_OWN')){
      const clear=live(U,'uSceneClear','vec4'),edge=live(U,'uSceneEdge','vec3');
      const hide=clear.z.greaterThan(0).and(at.xz.distance(clear.xy).lessThan(clear.z)).and(dot(at.xz,edge.xy).lessThanEqual(edge.z));
      v=hide.select(0,v);
    }
    if(has(flags,'CITY_VIEW'))v=v.mul(Fn(()=>{
      let city=float(1);
      const origin=instanceOrigin(b),depth=max(.01,dot(origin.sub(live(U,'uCityViewCameraPosition','vec3')),live(U,'uCityViewForward','vec3')));
      if(has(flags,'CITY_VIEW_HOUSE') || has(flags,'CITY_VIEW_TREE')){
        let gap=float(1e5);
        for(const box of U.uCityLandmarkBoxes.value){const bounds=uniform(box);gap=min(gap,max(max(bounds.xy.sub(origin.xz),origin.xz.sub(bounds.zw)),0).length());}
        city=city.mul(mix(1,smoothstep(.015,.085,gap),smoothstep(0,.35,live(U,'uCityLandmarkBlend'))));
      }
      if(has(flags,'CITY_VIEW_HOUSE')){
        city=city.mul(smoothstep(...mark,live(U,'uCityViewPixelScale').mul(houseSize).div(depth)));
        const keepHoles=float(1).toVar(),holes=holeList(U.uPlaceHoles,holeCount);
        Loop(holeCount,({i})=>{
          const hole=holes.element(i);
          keepHoles.mulAssign(hole.z.greaterThan(0).and(origin.xz.distance(hole.xy).sub(hole.z).lessThan(.03)).select(0,1));
        });
        city=city.mul(keepHoles);
        const typify=live(U,'uHouseTypify'),keep=typify.mul(typify).reciprocal(),lot=fract(sin(dot(origin.xz,vec2(12.9898,78.233))).mul(43758.5453));
        city=city.mul(smoothstep(keep.sub(.03),keep.add(.03),lot).mul(step(1.001,typify)).oneMinus());
      }
      if(has(flags,'CITY_VIEW_DETAIL')){
        let weight=cityViewWeight(U,origin,region);
        if(has(flags,'CITY_REGION_MEMBER'))weight=mix(weight,live(U,'uCityRegionDetail'),attribute('aCityRegion','float'));
        city=city.mul(weight).mul(smoothstep(6,16,attribute('aCityDetailHeight','float').mul(live(U,'uCityViewPixelScale')).div(depth)));
      }
      return city;
    })().toVarying());
    const n=screenNoise();
    if(has(flags,'CITY_REGION_MEMBER')){
      const district=live(U,'uCityRegionDistrict');
      attribute('aCityRegion','float').greaterThan(.5).and(has(flags,'CITY_REGION_COARSE')?n.lessThan(district):n.greaterThanEqual(district)).discard();
    }
    (has(flags,'FADE_INVERSE')?n.lessThan(v.oneMinus()):n.greaterThanEqual(v)).discard();
  });
}
import { ART, FARM_TRACK_ALBEDO } from './art.js';
import { PADDY_BASIN } from './field-policy.js';
import { FAR_VIEW, farMix, farPlain } from './far-view.js';
import { GREENS } from './greens.js';
import { SEASON_LIFE } from './season-life.js';
import { cutLimitNode, swellTone } from './season-life-nodes.js';
import { atan, cameraPosition, wgslFn } from 'three/tsl';
import { BANK_LOOK } from './look-wgsl/tables.js';
import { MAP_FIELD_NOISE_WGSL, MAP_FIELD_BANK_WGSL, MAP_FIELD_DRY_WGSL } from './look-wgsl/field-bank.wgsl.js';
import { fixedLookTable } from './webgpu-uniform-uploads.js';
const fieldLookNodes=fixedLookTable(BANK_LOOK);
const sharedFieldNoise=wgslFn(MAP_FIELD_NOISE_WGSL);
const sharedBank=wgslFn(MAP_FIELD_BANK_WGSL,[sharedFieldNoise]);
const sharedDry=wgslFn(MAP_FIELD_DRY_WGSL,[sharedFieldNoise]);
const fieldLook=i=>fieldLookNodes.element(i).xyz;
import { TOWN, fieldMask, fieldScene, fieldNoise, fieldWind, paddyGround, paddyLight, paddyMirrorAmount, paddyNearAmount, paddyFar, paddySnowNormal, ridgeSnowNormal } from './field-detail-nodes.js';

export function fieldNodes(sh,{paddy,wave,planted=1,shade=1,kinds=null}) {
  sh.mapNodes?.('position',U=>positionLocal.y.addAssign(attribute('aSnowLift','float')
    .mul(seasonAt(U,modelWorldMatrix.mul(vec4(positionGeometry,1)).xyz).w).mul(live(U,'uSnowLies')).mul(snowDepth(modelWorldMatrix.mul(vec4(positionGeometry,1)).xyz))));
  if(paddy)sh.mapNodes?.('normal',U=>paddySnowNormal(U,seasonAt(U,positionWorld)));
  else if(SNOW_LOOK.on)sh.mapNodes?.('normal',U=>ridgeSnowNormal(U,seasonAt(U,positionWorld))); // (地面线 12-10)
  const mirror=paddy?paddyMirrorAmount():null,near=paddy?paddyNearAmount():null;
  sh.mapNodes?.('colour',(U,b,source)=>{
    const season=seasonAt(U,positionWorld).toVar(),p=positionWorld.xz;
    const nearOff=new URLSearchParams(globalThis.location?.search).get('near')==='off';
    const area=live(U,'uFieldNear','vec4'),scene=ART.model?float(1):fieldScene(p);
    // how much the near paint takes over (below); where it takes all (1) the far colour under it is not worked out
    // (it has no reads or derivatives: it may sit in a per-pixel branch). A dry field's soil takes only .92 of it
    // (aPaddy.w past .5): there the far colour is always worked out.
    const paint=nearOff?float(0):area.z.mul(scene).mul(season.w.oneMinus()).toVar();
    const farShows=paddy?paint.lessThan(1).or(attribute('aPaddy','vec4').w.greaterThanEqual(.5)):paint.lessThan(1);
    diffuseColor.rgb.assign(vec3(0));
    if(paddy){mirror.assign(0);near.assign(0);}
    If(farShows,()=>{
      let c=paletteAt(U.uFieldColours.value,season);
      if(paddy)c=c.mul(fieldWind(U,p).mul(wave).mul(season.y.add(season.z)).add(1));
      const quiet=season.y.add(season.x.mul(.6)).mul(.3);
      diffuseColor.rgb.assign(mix(c,vec3(dot(c,vec3(.299,.587,.114))),quiet).mul(quiet.mul(-.12).add(1)));
      if(paddy){
        // from afar a flooded paddy is the sky over its mud too (field-detail-nodes.js paddyFar; second round), not the
        // palette's flat colour: the near paint takes over from it in place
        // (a dry field is drawn by the paddies' materials too: aPaddy.w past .5)
        const far=paddyFar(season.mul(season.w.oneMinus()),planted),open=step(.5,attribute('aPaddy','vec4').w).oneMinus().toVar();
        if(ART.model)diffuseColor.rgb.assign(mix(diffuseColor.rgb,far.floor,far.wet.mul(open).clamp()));
        mirror.assign(ART.model?far.mirror.mul(open):float(0));
      }
    });
    const variant=source.customProgramCacheKey().split('|',1)[0];
    if(variant.endsWith('-flooded'))b.material.roughnessNode=mix(.95,.35,season.x);
    if(nearOff)return;
    // Three also reads this normal during lighting; initialize it even when
    // the paint branch is skipped under snow, or ridges shade with a zero normal.
    const up=paddy?null:abs(normalWorld.y).toVar();
    If(paint.greaterThan(0),()=>{
      const tile=attribute('aPaddy','vec4');
      if(paddy){
        // (variables, not expressions: a value first worked out inside one branch reads as zero in the other, which is
        // how the dry fields lost their furrows in the move to nodes)
        const dry=step(.5,tile.w).toVar(),size=vec2(tile.z,tile.w.sub(dry.mul(.5))).toVar(),at=tile.xy.mul(size).toVar();
        If(dry.lessThan(.5),()=>{
          // The town's paddy (field-detail-nodes.js paddyGround): its mud, its wet rim, its mirror, and from afar
          // its rows as stripes. Where the plants themselves are drawn (the close view's clumps, the layered rice
          // while a row is still a few pixels wide) the stripes leave off.
          const edge=min(min(at.x,size.x.sub(at.x)),min(at.y,size.y.sub(at.y)));
          const seed=attribute('aPlant','vec2',vec2(0)),rows=seed.x.greaterThanEqual(100).select(vec2(seed.y,seed.x.sub(100)),seed);
          const number=fract(seed.y.sub(at.y)),cut=number.greaterThanEqual(TOWN.fallow).and(number.lessThan(cutLimitNode(positionWorld.xz,TOWN.fallow,TOWN.cut))).select(season.z,0); // (season-life.js harvest)
          const layered=smoothstep(.22,.4,max(fwidth(rows.x.div(TOWN.row)),1e-4)).oneMinus().mul(cut.oneMinus());
          const drawn=ART.model ? fieldMask(U,p) : max(fieldMask(U,p),layered);
          const ground=paddyGround(U,{p,edge,rows,season,cut,drawn,planted,shade});
          diffuseColor.rgb.assign(mix(diffuseColor.rgb,ground.colour,paint));
          mirror.assign(mix(mirror,ground.mirror,paint));near.assign(paint);
        }).Else(()=>{
          if(b.renderer.backend?.isWebGPUBackend){
            const soil=sharedDry(p,at,size,float(TOWN.crop.row),...[14,15,16,17].map(fieldLook));
            diffuseColor.rgb.assign(mix(diffuseColor.rgb,soil,paint.mul(.92)));return;
          }
          const grain=fieldNoise(p.mul(420)).toVar(),fine=fieldNoise(p.mul(1700)).toVar();
          // The rows' spacing is the near crop's (field-detail-nodes.js TOWN.crop.row). (second round) The furrows read:
          // each row a rounded ridge of loose earth, lit along its crest, the furrow between them a narrow, darker and
          // moister trough; from afar, as the furrows come under a few pixels, they go over to their mean.
          const along=size.x.greaterThanEqual(size.y).select(at.y,at.x).div(TOWN.crop.row).toVar();
          const crest=sin(along.mul(6.2832)).mul(.5).add(.5),seen=smoothstep(.25,.6,fwidth(along)).oneMinus();
          const furrow=mix(float(.62),smoothstep(0,.55,crest),seen);
          const soil=mix(mix(vec3(.30,.22,.14),vec3(.52,.40,.27),furrow),mix(vec3(.24,.18,.12),vec3(.41,.32,.22),furrow),grain).mul(fine.mul(.14).add(.93));
          diffuseColor.rgb.assign(mix(diffuseColor.rgb,soil,paint.mul(.92)));
        });
      }else{
        if(b.renderer.backend?.isWebGPUBackend){
          const piece=sharedBank(p,tile,up,season,float(variant.endsWith('-track')?1:0),paletteAt(U.uFieldGrass.value,season),
            meadowGrass(season),...[0,1,2,3,4,5,6,7,8,9].map(fieldLook),fieldLookNodes.element(10));
          diffuseColor.rgb.assign(mix(diffuseColor.rgb,piece,paint));return;
        }
        const grain=fieldNoise(p.mul(520)).toVar(),fine=fieldNoise(p.mul(1900)).toVar();
        const turf=paletteAt(U.uFieldGrass.value,season).mul(grain.mul(.2).add(.6)).mul(mix(.9,1,up));
        const earth=mix(vec3(.44,.36,.25),vec3(.34,.28,.2),grain);
        // a side of the piece (fields.js patch: aPaddy (0, how far down, 0, its depth))
        const side=tile.z.lessThan(1e-5).and(tile.w.greaterThan(1e-5)).select(float(1),float(0)).toVar();
        // (b6) a sunk block's side down to its water (fields.js patch: aPaddy.x .25): a short bank of wet clay, muted
        // toward the sward so it does not outshout the water and the grass (.35; ours, by eye)
        const wet=side.mul(step(.1,tile.x)).mul(step(tile.x,.4)).toVar(),down=side.mul(tile.y).mul(tile.w).mul(BANK_DEPTH);
        let piece;
        if(variant.endsWith('-track')){
          // (second round) the track's grass is the ridges' sward (the town's bank colours), so its verges, the block's
          // outer bank (fields.js BANK_SLOPE.track) and the ridges read as one grass; a little clay shows through the
          // bank where it is steep or slumped
          const q=p.div(TOWN.metre),lumps=fieldNoise(q.mul(1.4)).mul(.42).add(fieldNoise(q.mul(7.6)).mul(.28)).add(fine.mul(.3));
          const sward=mix(mix(mix(mix(bank('#84945c'),bank('#8b9f60'),grain),mix(bank('#899e5d'),bank('#83945a'),grain),fieldNoise(q.mul(.9))),meadowGrass(season),MEADOW_SHARE),bank('#b6a15f'),season.z.mul(.55)).toVar();
          const across=abs(tile.z.lessThan(tile.w).select(tile.x,tile.y).sub(.5));
          const rut=smoothstep(.05,.12,abs(across.sub(.23))).oneMinus();
          // (the verges reach in a little further, ragged, so the track's edge is grass going over into earth, not a line)
          const grown=max(smoothstep(.03,.13,across).oneMinus(),smoothstep(.31,.45,across.add(fieldNoise(q.mul(2.3)).sub(.5).mul(.08))));
          const way=bank(FARM_TRACK_ALBEDO).mul(mix(1.08,.92,grain)).mul(fine.mul(.1).add(.95)).mul(rut.mul(-.26).add(1));
          piece=min(tile.z,tile.w).greaterThan(.0001).select(mix(way,sward.mul(lumps.mul(.4).add(.78)),grown.mul(fine.mul(.7).add(.45)).clamp()),mix(earth,turf,.7));
          const bare=smoothstep(.62,.85,fieldNoise(p.mul(75).add(9)).add(smoothstep(.9,.6,up).mul(.3)));
          piece=mix(piece,mix(sward,bank('#806c4c'),bare.mul(.45)).mul(lumps.mul(.4).add(.78)),side);
          piece=mix(piece,mix(mix(bank('#6e5c46'),bank('#806c4c'),fine),sward,.35),wet.mul(smoothstep(PADDY_BASIN.bank*.35,PADDY_BASIN.bank*.8,down)));
          // (b5) its side down to the meadow goes over to the meadow's grass toward the foot (fields.js patch: aPaddy.x)
          piece=mix(piece,meadowGrass(season).mul(lumps.mul(.3).add(.85)),side.mul(step(.5,tile.x)).mul(smoothstep(0,.9,tile.y).mul(.35).add(.55)));
        }else{
          // The town's ridge (paddy-draw.mjs embankments, appearance.mjs turfMaterial): clay at its foot, grass over
          // its shoulders and crest, lumpy; straw in it by autumn (verge.mjs).
          const q=p.div(TOWN.metre),lumps=fieldNoise(q.mul(1.4)).mul(.42).add(fieldNoise(q.mul(7.6)).mul(.28)).add(fine.mul(.3));
          const grass=mix(mix(bank('#84945c'),bank('#8b9f60'),grain),mix(bank('#899e5d'),bank('#83945a'),grain),fieldNoise(q.mul(.9)));
          const sward=mix(mix(grass,meadowGrass(season),MEADOW_SHARE),bank('#b6a15f'),season.z.mul(.55)),clay=mix(bank('#6e5c46'),bank('#806c4c'),fine);
          const broken=fieldNoise(p.mul(240)),slump=smoothstep(.64,.8,fieldNoise(p.mul(75).add(9)));
          piece=mix(mix(clay,sward,smoothstep(.3,.62,broken)),sward,smoothstep(.45,.85,up));
          piece=mix(piece,clay,slump.mul(.6));
          // (second round) down a side (fields.js BANK_SLOPE): the grass of the crest runs over the shoulder and gives way
          // to the clay toe, ragged, where the paddy's water meets it (the town's bank colours, crest to toe)
          // (b5) a side facing out of the block (fields.js patch: aPaddy.x) is the bank down to the meadow: no clay toe,
          // and its grass is mostly the meadow's (.55 at the crest, .9 at the foot; ours, by eye), so the block meets the
          // grass without a line and a terrace's tall bank reads as a slope of the meadow, not a wall
          const meadow=side.mul(step(.5,tile.x)).toVar(),below=side.mul(tile.y).mul(tile.w).mul(BANK_DEPTH);
          piece=mix(piece,clay.mul(fine.mul(.15).add(.8)),smoothstep(PADDY_BASIN.bank*.35,PADDY_BASIN.bank*.8,below.add(broken.sub(.5).mul(PADDY_BASIN.bank*.5))).mul(side).mul(meadow.oneMinus()));
          piece=mix(piece,mix(piece,sward,.35),wet);
          piece=piece.mul(lumps.mul(.53).add(.70));
          piece=mix(piece,meadowGrass(season).mul(lumps.mul(.3).add(.85)),meadow.mul(smoothstep(0,.9,tile.y).mul(.35).add(.55)));
          // (b6) a sunk block's grass edge lies level with the meadow (fields.js patch: its size 1): the meadow's grass, so
          // the meadow runs on to the bank without a frame (.85; ours, by eye)
          piece=mix(piece,meadowGrass(season).mul(lumps.mul(.3).add(.85)),step(.99,tile.z).mul(side.oneMinus()).mul(.85));
        }
        diffuseColor.rgb.assign(mix(diffuseColor.rgb,piece,paint));
      }
    });
  });
  // (far view, ?far=1: far-view.js) from afar a field is its own palette colour, without the paint over it
  if(FAR_VIEW.on)sh.mapNodes?.('colour',U=>diffuseColor.rgb.assign(farMix(diffuseColor.rgb,farPlain(paletteAt(U.uFieldColours.value,seasonAt(U,positionWorld))),FAR_VIEW.fields)));
  // (summer line 12-11, greens.js; ?greens=0) from the middle distance out a paddy shows what kind of field it is: its
  // tint's kind for the season (`kinds`: spring, summer, autumn), and by its own number the near view's own states —
  // reaped early in autumn (stubble), left to the weeds — which the fine paint drew only close up. Not on a dry field
  // (it keeps its earth), not in winter, not within GREENS.range[0] of the camera.
  if(GREENS.on&&paddy&&kinds)sh.mapNodes?.('colour',U=>{
    const season=seasonAt(U,positionWorld).toVar(),tile=attribute('aPaddy','vec4'),dry=step(.5,tile.w);
    const size=vec2(tile.z,tile.w.sub(dry.mul(.5))),at=tile.xy.mul(size),seed=attribute('aPlant','vec2',vec2(0));
    const number=fract(seed.y.sub(at.y)),fallow=step(number,TOWN.fallow),cut=step(TOWN.fallow,number).mul(step(number,cutLimitNode(positionWorld.xz,TOWN.fallow,TOWN.cut))).mul(season.z); // (season-life.js harvest)
    const out=season.x.add(season.y).add(season.z).clamp(),of=table=>table.map((c,i)=>vec3(...c).mul(season.element(i))).reduce((a,b)=>a.add(b));
    const far=smoothstep(...GREENS.fieldRange,cameraPosition.distance(positionWorld)).mul(dry.oneMinus());
    // the kind: a tone over the paddy's own colour (1 in winter), so the rows, the mud and the far view's step stay
    diffuseColor.rgb.assign(diffuseColor.rgb.mul(mix(vec3(1),of(kinds).add(vec3(1).mul(out.oneMinus())),far)));
    // its own state, where the fine paint (which draws the same states) is not: stubble, weeds
    const unpainted=live(U,'uFieldNear','vec4').z.mul(season.w.oneMinus()).oneMinus().clamp();
    const state=mix(mix(diffuseColor.rgb,vec3(...(SEASON_LIFE.on?SEASON_LIFE.harvest.stubble:GREENS.stubble)),cut),of(GREENS.weeds).div(max(out,.001)),fallow);
    diffuseColor.rgb.assign(mix(diffuseColor.rgb,state,far.mul(unpainted).mul(out).mul(GREENS.state)));
  });
  // (summer line 12-11, season-life.js swell; ?seasonlife=0) the wind in the rice: the gusts that bend the near view's
  // plants run over the paddies as bands of light and dark — summer's rice, and autumn's where it still stands
  if(SEASON_LIFE.on&&paddy)sh.mapNodes?.('colour',U=>{
    const season=seasonAt(U,positionWorld).toVar(),tile=attribute('aPaddy','vec4'),dry=step(.5,tile.w);
    const size=vec2(tile.z,tile.w.sub(dry.mul(.5))),at=tile.xy.mul(size),seed=attribute('aPlant','vec2',vec2(0)),number=fract(seed.y.sub(at.y));
    const grown=step(TOWN.fallow,number),reaped=step(number,cutLimitNode(positionWorld.xz,TOWN.fallow,TOWN.cut));
    const standing=season.y.add(season.z.mul(reaped.oneMinus()).mul(SEASON_LIFE.swell.autumn)).mul(grown).mul(dry.oneMinus());
    // (the gusts' own pattern, fieldWind's form in broader bands and without the wind's strength: in a light wind the bands are fainter, not gone)
    const q=positionWorld.xz,dir=live(U,'uWindDir','vec2'),t=live(U,'uWindT'),along=dot(q,dir),across=dot(q,vec2(dir.y.negate(),dir.x));
    const B=SEASON_LIFE.swell.band,gust=sin(along.mul(B[0]).sub(t.mul(B[2])).add(sin(across.mul(B[0]*.26).add(along.mul(B[0]*.08))).mul(1.7))).mul(.7).add(sin(along.mul(B[1]).sub(t.mul(B[2]*2.2)).add(across.mul(B[1]*.22))).mul(.3));
    diffuseColor.rgb.assign(diffuseColor.rgb.mul(swellTone(gust.mul(mix(SEASON_LIFE.swell.calm,1,live(U,'uWind').clamp())),standing)));
  });
  if(paddy)sh.mapNodes?.('light',(U,output)=>paddyLight(U,output));
}
const bank=hex=>{const c=new RoadColor(hex);return vec3(c.r,c.g,c.b);};
const BANK_DEPTH=.05; // (fields.js BANK_SLOPE.depth: a side's aPaddy.w is its depth over this)
// (second round) the banks' grass leans this far toward the meadow's own (grass-carpet.js GRASS_CARPET.albedo, by the
// season): with the town's bank colours alone, a sunlit bank read tan beside the greener meadow (ours, by eye)
const MEADOW_SHARE=.6;
const meadowGrass=season=>{const a=GRASS_CARPET.albedo,sum=max(season.x.add(season.y).add(season.z),.001);
  return vec3(...a.spring).mul(season.x).add(vec3(...a.summer).mul(season.y)).add(vec3(...a.autumn).mul(season.z)).div(sum);};
import { GRASS_CARPET } from './grass-carpet.js';
import { Color as RoadColor, DataTexture as RoadTexture, LinearFilter as RoadLinear } from 'three';
import { exp, If, texture } from 'three/tsl';

// Match ROAD_NEAR in roads.js without importing the scene/road builder.
const roadPaving=ROAD_NEAR.asphalt;
const roadSurfacePaint=wgslFn(ROAD_SURFACE_WGSL);
// Compile with the same linear sampler before and after the village grid arrives.
const emptyRoadVillage=new RoadTexture(new Uint8Array(4),1,1);
emptyRoadVillage.minFilter=emptyRoadVillage.magFilter=RoadLinear;
emptyRoadVillage.needsUpdate=true;
const roadTint=hex=>{const c=new RoadColor(hex);return vec3(c.r,c.g,c.b);};
const roadHash=p=>fract(sin(dot(p,vec2(127.1,311.7))).mul(43758.5453));
const roadNoise=p=>{
  const i=floor(p),f=fract(p),v=f.mul(f).mul(vec2(3).sub(f.mul(2)));
  return mix(mix(roadHash(i),roadHash(i.add(vec2(1,0))),v.x),mix(roadHash(i.add(vec2(0,1))),roadHash(i.add(1)),v.x),v.y);
};
const roadCell=Fn(([p])=>{
  const i=floor(p),f=fract(p),first=float(9).toVar(),second=float(9).toVar();
  Loop({start:-1,end:1,condition:'<='},{start:-1,end:1,condition:'<='},({i:y,j:x})=>{
    const g=vec2(x,y),cell=i.add(g),d=g.add(vec2(roadHash(cell),roadHash(cell.add(31.7)))).sub(f).length().toVar();
    second.assign(min(second,max(first,d)));
    first.assign(min(first,d));
  });
  return second.sub(first);
});
const roadCoverage=wgslFn(ROUTE_COVERAGE_WGSL),routeNoise=wgslFn(ROUTE_NOISE_WGSL),roadDetail=wgslFn(ROUTE_DETAIL_WGSL);
const roadLamps=wgslFn(ROAD_LAMPS_WGSL);
// (nightroad 12-12) the street lamps' light on a road's surface and its junctions' pads, added to what the road gives
// back like the ground's pool (map-surface-nodes.js lampPool): look-wgsl/road-lamps.wgsl.js, numbers from route-look.js.
// WebGPU only (the WebGL fallback is frozen); nothing by day, when the night's share is 0.
function roadLampNodes(sh,kind,surface){
  sh.mapNodes?.('light',(U,out,builder)=>{
    if(!builder.renderer.backend?.isWebGPUBackend||!U.uSettled||!U.uLights)return out;
    const rows=roadLampRows(1),rw=positionWorld.xz,grid=live(U,'uSettledGrid','vec4');
    const lamp=uniform(new Vector4()).onRenderUpdate((_,node)=>node.value.fromArray(roadLampRows(U.uLights.value).lamp));
    const look=uniform(new Vector4()).onRenderUpdate((_,node)=>node.value.fromArray(rows.look)); // (the same rows the native pass reads)
    const houses=texture(U.uSettled.value,rw.sub(grid.xy).div(grid.zw)).r;
    const coord=surface?attribute('aRoadCoord','vec2'):vec2(0),paint=surface&&kind!=='lane'?attribute('aRoadPaint','float'):float(surface?1:0); // (a lane's paint is 0 all along: no markings)
    const pixel=max(fwidth(rw.x),fwidth(rw.y));
    const lit=roadLamps(coord,float(rows.half[ROAD_KIND[kind]]),paint,float(surface?0:1),houses,pixel,lamp,
      vec4(...rows.rule),look,vec4(...rows.share),vec4(...rows.ease));
    return vec4(out.rgb.add(lit),out.a);
  });
}
export function roadNodes(sh,{kind,detail,surface,range,markings,owners}) {
  roadLampNodes(sh,kind,surface); // (only the surface and the junctions' pads are given the houses' map, roads.js; dark unless roadLampsShown)
  sh.mapNodes?.('colour',(U,builder,source)=>{
    const d=positionWorld.distance(live(U,'uRoadEye','vec3'));
    const keep=live(U,'uRoadKeep'),glow=live(U,'uRoadGlow'),gain=roadHighlightGain(kind);
    const gpu=builder.renderer.backend?.isWebGPUBackend;
    let v;
    if(gpu){
      v=roadCoverage(d,vec2(range[1],range[0]),float(gain),glow,detail?float(1):keep);
      if(detail)v=v.mul(roadDetail(d,vec2(markings[1],markings[0]))).mul(keep);
    }else{
      v=smoothstep(range[1],range[0],d).oneMinus();
      if(gain)v=max(v,glow.mul(gain));
      if(detail)v=v.mul(smoothstep(markings[1],markings[0],d).oneMinus());
      v=v.mul(keep);
    }
    const n=gpu?routeNoise(screenCoordinate.xy):screenNoise();
    for(const region of owners){
      const r=live(U,'uNearRange','vec2');
      const own=smoothstep(.3,.7,smoothstep(r.x,r.y,positionWorld.distance(live(U,'uNearEye','vec3'))).oneMinus());
      positionWorld.xz.distance(vec2(...region.center)).lessThan(region.radius).and(n.lessThan(own)).discard();
    }
    v.lessThan(.012).or(n.greaterThanEqual(v)).discard();
    // (地面线 12-10) the road snows where the land does (snow-cover.js): elsewhere its snowy parts keep their winter colour
    // without snow, and the packed snow up close (roadSurfacePaint) lies only there
    const lies=SNOW_LOOK.on?snowCover():float(1);
    if(SNOW_LOOK.on&&U.uRoadBare)diffuseColor.rgb.assign(mix(diffuseColor.rgb,live(U,'uRoadBare','vec3'),live(U,'uRoadSnow').mul(lies.oneMinus())));
    // Only junction aprons also use the paving grain, without wheel/paint coordinates.
    const apron=source?.customProgramCacheKey().split('|',1)[0]===`niigata-road-v7:${kind}:apron`;
    if(!surface && !apron)return;
    const local=kind==='local'||kind==='lane',rw=positionWorld.xz;
    const roadNear=smoothstep(3.6,9,d).oneMinus().toVar();
    const px=max(fwidth(rw.x),fwidth(rw.y)).toVar();
    const coord=surface?attribute('aRoadCoord','vec2'):null, x=surface?abs(coord.x):null;
    const roadPaint=surface?attribute('aRoadPaint','float'):null;
    let village=float(0);
    if(surface && kind!=='expressway' && kind!=='local'){
      const grid=live(U,'uRoadVillageGrid','vec4');
      const image=()=>U.uRoadVillage.value.magFilter===RoadLinear?U.uRoadVillage.value:emptyRoadVillage;
      village=texture(image(),rw.sub(grid.xy).div(grid.zw))
        .onRenderUpdate((_,node)=>{node.value=image();}).r.toVar();
    }
    if(gpu){
      const uv=coord??vec2(0),palette=ROAD_PAINT_RGB;
      const metric=vec4(d,px,max(fwidth(uv.x),.012),min(.26,fwidth(uv.y.div(.12))));
      const state=vec4(roadPaint??float(0),village,live(U,'uRoadSnow').mul(lies),float(ROAD_KIND[kind]));
      const out=roadSurfacePaint(diffuseColor.rgb,rw,uv,metric,state,vec4(...palette.asphalt[kind],+surface),
        vec3(...palette.dust),vec3(...palette.moss),vec4(...palette.concrete,ROAD_NEAR.metre)).toVar();
      out.a.lessThan(.5).discard();diffuseColor.rgb.assign(out.rgb);return;
    }
    If(roadNear.greaterThan(.003),()=>{
      const broad=roadNoise(rw.mul(46)).toVar(),fine=roadNoise(rw.mul(190).add(7.3)).toVar();
      const grain=roadHash(floor(rw.mul(1100))).sub(.5).mul(smoothstep(.0004,.0013,px).oneMinus());
      const paving=roadTint(roadPaving[kind]).mul(broad.mul(local?.1:.17).add(local?.94:.9)
        .add(fine.sub(.5).mul(.05)).add(grain.mul(local?.11:.05))).toVar();
      if(surface){
        if(local){
          const track=smoothstep(.1,.24,abs(x.sub(.48))).oneMinus();
          paving.assign(mix(paving,roadTint(0xa3a37f),smoothstep(.04,fine.mul(.14).add(.2),x).oneMinus().mul(broad.mul(.35).add(.25))));
          paving.mulAssign(track.mul(.07).add(1));
        }else{
          const track=max(smoothstep(.07,.17,abs(x.sub(.28))).oneMinus(),smoothstep(.07,.17,abs(x.sub(.64))).oneMinus());
          paving.mulAssign(track.mul(.06).mul(fine.mul(.5).add(.5)).add(1));
          paving.mulAssign(smoothstep(.62,.75,roadNoise(vec2(coord.y.mul(9),floor(coord.x.add(1))).add(3.1)))
            .mul(smoothstep(0,.12,abs(x.sub(.45)).sub(.3)).oneMinus()).mul(-.1).add(1));
        }
        paving.assign(mix(paving,roadTint(0xb9ae93),smoothstep(fine.mul(.24).add(.6),1.02,x).mul(local?.7:kind==='expressway'?0:.55)));
        if(kind!=='expressway'){
          const metre=.0085,along=coord.y.div(metre),pxm=px.div(metre),rm=rw.div(metre);
          const domain=vec2(along.div(6),coord.x.add(1)),cell=floor(domain),f=fract(domain);
          const lo=vec2(roadHash(cell.add(1.1)).mul(.3).add(.1),roadHash(cell.add(2.2)).mul(.25).add(.08));
          const hi=vec2(roadHash(cell.add(4.4)).mul(.45).add(.5),roadHash(cell.add(5.5)).mul(.4).add(.55));
          const q=min(f.sub(lo),hi.sub(f)).mul(vec2(6,1.6));
          const pd=min(q.x,q.y).add(roadNoise(rm.mul(8)).sub(.5).mul(.04)).toVar();
          const patch=step(kind==='local'?.8:.7,roadHash(cell.add(3.3))).mul(smoothstep(.82,.96,x).oneMinus());
          const inside=patch.mul(smoothstep(0,pxm.add(.03),pd)).toVar();
          paving.mulAssign(mix(vec3(1),vec3(.76,.76,.79),inside));
          paving.mulAssign(patch.mul(smoothstep(0,pxm.add(.05),abs(pd)).oneMinus()).mul(-.42).add(1));
          If(pxm.lessThan(.5),()=>{
            const cp=rm.mul(1.1).add(vec2(roadNoise(rm.mul(1.9)),roadNoise(rm.mul(1.9).add(5))).sub(.5).mul(.7));
            const crack=smoothstep(.008,pxm.add(.022),roadCell(cp).div(1.1)).oneMinus()
              .mul(smoothstep(.55,.66,roadNoise(rm.mul(.11).add(9)))).mul(smoothstep(.3,.5,roadNoise(rm.mul(.8).add(3))))
              .mul(inside.oneMinus()).mul(smoothstep(.2,.5,pxm).oneMinus());
            paving.mulAssign(crack.mul(-.3).add(1));
          });
          if(kind!=='local'){
            const inVillage=kind==='lane'?float(1):village.mul(smoothstep(.3,.8,roadPaint));
            const pipe=kind==='lane'?.09:.045,band=smoothstep(pipe,pipe*1.25,x).oneMinus().mul(inVillage).toVar();
            const seam=smoothstep(0,.02,abs(fract(along.div(3)).sub(.5)).mul(3)).oneMinus();
            paving.assign(mix(paving,roadTint(0xbab7ac).mul(fine.mul(.14).add(.9)).mul(seam.mul(-.3).add(1)),band));
            const sprayer=abs(fract(along.div(1.5).add(.5)).sub(.5)).mul(1.5);
            const streak=roadNoise(vec2(along.mul(5),x.mul(2).add(3))).mul(roadNoise(vec2(along.mul(19),1)).mul(.4).add(.6));
            const fan=exp(x.mul(-1.7)).mul(streak.mul(.65).add(.35)).mul(exp(sprayer.mul(-2)).mul(.4).add(.6))
              .mul(roadNoise(rm.mul(.1).add(4)).mul(.6).add(.65));
            paving.mulAssign(mix(vec3(1),vec3(1.2,.86,.58),fan.mul(1.45).clamp().mul(.8).mul(inVillage)));
            paving.mulAssign(band.mul(smoothstep(.05,pxm.add(.09),vec2(sprayer,x.mul(1.2)).length()).oneMinus()).mul(-.55).add(1));
            if(kind==='lane'){
              paving.mulAssign(smoothstep(.86,1,x).mul(-.16).add(1));
              x.greaterThan(mix(2.32,roadNoise(rm.mul(1.5)).sub(.5).mul(.3).add(1.06)
                .add(roadNoise(rm.mul(6)).sub(.5).mul(.1)),roadNear)).discard();
            }
          }
        }
      }
      diffuseColor.rgb.assign(mix(diffuseColor.rgb,paving,roadNear));
    });
    if(!surface)return;
    const aa=max(fwidth(coord.x),.012);
    let edge=smoothstep(float(.017).sub(aa),aa.add(.017),abs(x.sub(.88))).oneMinus();
    const detailWeight=roadPaint.mul(smoothstep(17,31,d).oneMinus());
    let centre;
    if(kind==='expressway'){
      const median=smoothstep(float(.055).sub(aa),aa.add(.055),x).oneMinus();
      diffuseColor.rgb.assign(mix(diffuseColor.rgb,vec3(.22,.29,.25),median.mul(detailWeight).mul(.48)));
      centre=smoothstep(float(.016).sub(aa),aa.add(.016),abs(x.sub(.105))).oneMinus();
    }else{
      const phase=coord.y.div(.12),daa=min(.26,fwidth(phase));
      const dash=smoothstep(float(.27).sub(daa),daa.add(.27),abs(fract(phase).sub(.5))).oneMinus();
      centre=smoothstep(float(.025).sub(aa),aa.add(.025),x).oneMinus().mul(dash)
        .mul(kind==='local'?roadNear.oneMinus():village.oneMinus());
      edge=edge.mul(kind==='local'?roadNear.oneMinus():village.mul(-.45).add(1));
    }
    const coverage=smoothstep(.14,.65,aa).oneMinus();
    const wear=smoothstep(.22,.6,roadNoise(rw.mul(vec2(140,820))).mul(.55).add(roadNoise(rw.mul(2300)).mul(.45)));
    const paint=max(edge.mul(.78),centre.mul(.85)).mul(coverage).mul(detailWeight).mul(mix(1,wear,roadNear.mul(.85)));
    const rut=max(smoothstep(.07,.12,abs(x.sub(.28))).oneMinus(),smoothstep(.07,.12,abs(x.sub(.64))).oneMinus());
    const patchy=sin(coord.y.mul(37).add(sin(coord.y.mul(11)).mul(2))).mul(.25).add(.75);
    const winter=rut.mul(.85).oneMinus().mul(patchy).mul(live(U,'uRoadSnow')).mul(smoothstep(9,16,d).oneMinus()).mul(coverage);
    diffuseColor.rgb.assign(mix(mix(diffuseColor.rgb,vec3(.88,.88,.79),paint),vec3(.93,.95,.97),winter));
  });
}
export const houseRoofNodes=(sh,tile)=>roofLook(sh,sharedLive,tile);
export const roofSnowNodes=(sh,full)=>capLook(sh,sharedLive,full);

const snowColour=()=>snowTone(normalWorld,vec3(.93,.95,.97));
const vertexTint=b=>b.geometry.hasAttribute('color')?attribute('color','vec3'):vec3(1);
export function kitTintNodes(sh,tint,snow=false) {
  sh.mapNodes?.('colour',(U,b)=>{
    let c=mix(diffuseColor.rgb,vec3(...tint.slice(0,3)),tint[3]);
    if(snow)c=mix(c,snowColour(),live(U,'uRoofSnow').mul(snowCover(standsAt(b)?.toVarying()??positionWorld)));
    diffuseColor.rgb.assign(c);
  });
}
export function kitLeafNodes(sh,soft=false) {
  sh.mapNodes?.('colour',(U,b,m)=>{
    const brightness=dot(vertexTint(b),vec3(.299,.587,.114)).mul(2.9);
    let tint=uniform(m.color,'color');
    if(soft){
      const weights=seasonAt(U,positionWorld);
      if(SNOW_LOOK.on){ // (地面线 12-10) a yard's broadleaf in winter: crowned or bare by its lot, snow on what faces up (snow-cover.js WINTER_TREE)
        const T=WINTER_TREE,at=instanceOrigin(b),lies=snowCover(at),bare=step(treeLot(at),T.crowned).toVar();
        if(WINTER_LAND.on){ // (winter line 12-11, WINTER_TREE.ribs) limbs fanning from the trunk in place of a stipple of holes
          const g=positionGeometry,turn=atan(g.z,g.x).mul(T.ribs).add(treeLot(at).mul(6.2832)).add(g.y.mul(T.twist)).toVar();
          const fine=smoothstep(.5,1.4,fwidth(turn)).oneMinus(),limb=sin(turn).abs().add(hash(g.mul(vec3(31,7,31))).sub(.5).mul(.25));
          // (T.branch) where no snow lies every leafless crown opens, wider, and stays open when small
          if(T.branch)limb.lessThan(weights.w.mul(max(bare,lies.oneMinus())).mul(fine.max(T.branch.keep)).mul(T.branch.gap)).discard();
          else limb.lessThan(weights.w.mul(bare).mul(fine).mul(T.gap)).discard();
        } else
        hash(positionGeometry.mul(vec3(9,2.5,9))).lessThan(weights.w.mul(bare).mul(T.holes)).discard();
        const kept=mix(paletteAt(U.uSoftLeaf.value,weights),mix(vec3(...T.leaf),vec3(...T.twig),T.branch?max(bare,lies.oneMinus()):bare),weights.w).mul(brightness);
        const N=normalWorld,snow=weights.w.mul(lies).mul(mix(smoothstep(0,1,N.y.clamp()),smoothstep(...T.twigUp,N.y).mul(T.twigSnow),bare));
        diffuseColor.rgb.assign(mix(kept,snowTone(N,vec3(.95,.97,1)),snow));return;
      }
      hash(positionGeometry.mul(vec3(9,2.5,9))).lessThan(weights.w.mul(.72)).discard();
      tint=paletteAt(U.uSoftLeaf.value,weights);
    }
    diffuseColor.rgb.assign(tint.mul(brightness));
  });
}
export function harvestNodes(sh) {
  sh.mapNodes?.('colour',U=>screenNoise().greaterThanEqual(smoothstep(.35,.65,seasonAt(U,positionWorld).z)).discard());
}
export const houseBodyNodes=sh=>bodyLook(sh,sharedLive);
export const townMassLampNodes=sh=>massLook(sh,sharedLive);
export function scaleYNodes(sh,key) {
  sh.mapNodes?.('position',U=>positionLocal.y.mulAssign(live(U,key)));
}
// (地面线 12-10) the model's town blocks from afar (town-mass.js) under snow: on their tops, as much as on the houses'
// roofs (uRoofSnow), where the snow lies at the block's foot (snow-cover.js). They had none in any winter before.
export function townMassSnowNodes(sh) {
  sh.mapNodes?.('colour',(U,b)=>{
    const lies=snowCover(standsAt(b)?.toVarying()??positionWorld),top=smoothstep(.55,.85,normalWorld.y);
    if(WINTER_FAR){ // (winter, WINTER_FAR) dark walls under the tops, and without snow a deeper tile
      const rs=min(1,live(U,'uRoofSnow').mul(1.35));
      diffuseColor.rgb.mulAssign(mix(1,WINTER_FAR.massWall,rs.mul(top.oneMinus())).mul(mix(1,WINTER_FAR.massTile,rs.mul(lies.oneMinus()).mul(top))));
    }
    diffuseColor.rgb.assign(mix(diffuseColor.rgb,snowColour(),min(1,live(U,'uRoofSnow').mul(1.35)).mul(lies).mul(top).mul(.9)));
  });
}
// decid: whether the tree sheds its leaves (a broadleaf), or for the woods' one material (count > 1) by aLeaf
export function snowyTreeNodes(sh,load,count,decid=false) {
  sh.mapNodes?.('position',(U,b)=>{
    // (snow-cover.js WINTER_TREE.branch) a leafless tree where no snow lies on it: its lumps drawn in to twigs
    if(SNOW_LOOK.on&&WINTER_TREE.branch&&(count>1||decid)&&b.geometry.hasAttribute('aLump')){
      const im=mapInstanceMatrix(b),at=im?modelWorldMatrix.mul(im.element(3)).xyz:modelPosition,leaf=count>1?attribute('aLeaf','float'):null;
      const shed=leaf?step(1.5,leaf).mul(step(3.5,leaf).mul(step(leaf,4.5)).oneMinus()):float(1);
      const k=shed.mul(seasonAt(U,at).w).mul(max(step(treeLot(at),WINTER_TREE.crowned),snowCover(at).oneMinus()));
      positionLocal.assign(bareSpindle(positionLocal,attribute('aLump','vec3'),k));
    }
    // positionWorld depends on the fully deformed vertex. Use the model origin in
    // the vertex stage to keep this deformation upstream of instancing.
    const k=seasonAt(U,modelPosition).w.mul(live(U,'uSnowLies')).mul(snowCover(modelPosition));
    positionLocal.mulAssign(vec3(k.mul(load.wide).add(1),k.mul(-load.sag).add(1),k.mul(load.wide).add(1)));
  });
  sh.mapNodes?.('colour',(U,b)=>{
    const w=seasonAt(U,positionWorld), colours=U.uTreeColours.value;
    let tint=paletteAt(colours.slice(0,4),w);
    for(let i=1;i<count;i++)tint=attribute('aLeaf','float').greaterThanEqual(i-.5).select(paletteAt(colours.slice(4*i,4*i+4),w),tint);
    if(SNOW_LOOK.on){ // (地面线 12-10) a broadleaf crowned or bare by its lot, as the woods' and the yards' (snow-cover.js WINTER_TREE)
      const T=WINTER_TREE,at=instanceOrigin(b),lies=snowCover(at),N=normalWorld,leaf=attribute('aLeaf','float');
      const shed=count>1?step(1.5,leaf).mul(step(3.5,leaf).mul(step(leaf,4.5)).oneMinus()):float(decid?1:0);
      const bare=step(treeLot(at),T.crowned).mul(shed).mul(w.w).toVar(),crowned=shed.mul(bare.oneMinus());
      const kept=mix(tint.mul(vertexTint(b)),vec3(...T.twig),bare);
      const snow=w.w.mul(lies).mul(mix(mix(smoothstep(.3,.65,N.y).mul(.9),smoothstep(0,1,N.y.clamp()),crowned),smoothstep(...T.twigUp,N.y).mul(T.twigSnow),bare));
      diffuseColor.rgb.assign(mix(kept,snowTone(N,vec3(.95,.97,1)),snow));return;
    }
    diffuseColor.rgb.assign(mix(tint.mul(vertexTint(b)),snowTone(normalWorld,vec3(.95,.97,1)),w.w.mul(.9).mul(snowCover()).mul(smoothstep(.3,.65,normalWorld.y))));
  });
}
export const nearModelNodes=(sh,snow,glow)=>landmarkLook(sh,live,snow,glow);


export function nearFootNodes(shader,spec) {
  shader.mapNodes?.('colour',(U,b)=>{
    if(!b.object.instanceMatrix)return;
    const height=positionWorld.y.sub(instanceOrigin(b).y);
    const shade=smoothstep(0,spec.reach,height).oneMinus().mul(spec.dark).mul(live(U,'uNearLight'));
    diffuseColor.rgb.mulAssign(shade.mul(.8).oneMinus());
  });
}
