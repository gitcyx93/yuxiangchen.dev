import { NativeMapPost } from './native-map-post.js';
import { FastMapPost } from './fast-map-post.js';
// Night as a colour, not as darkness (user 11-07: many games keep the light at night). After dusk the finished picture
// is graded toward a cool moonlit blue and loses some of its colour, while the lights stay bright and the values stay
// readable — the way a game's night LUT works — and the lights glow. By day nothing extra runs: the map is drawn
// straight to the screen.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { nightColourPass } from './map-post-nodes.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';
import { renderer, scene, camera, sun, hemi, mapDistanceHaze, NEAR_LIGHT, lonOf, latOf, SURF } from './scene.js';
import { terrainBakeData } from './relief.js';
import { belowLens } from './lens-footprint.js';
import { LITE, QUALITY_BUILD, SOFTWARE_GRAPHICS, liveAA, liveBloom } from './quality.js';
import { ROOF_SNOW } from './kit.js';
import { SNOW_LIES, SNOW_SLIDE } from './season-blend.js';
import { DAY_UNIFORMS } from './daytime.js';
import { seasonWeights } from './season-blend.js';
import { SNOW_LINE } from './ground.js';
import { CITY_DISTANCE, NEAR_SWAP } from './fade.js';
import { layerShown } from './far-layers.js';
import { NATIVE_MAP_REQUESTED } from './native-map/registry.js';
import { NATIVE_PLACES_REQUESTED } from './native-map/places.js';
import { NATIVE_TRAFFIC_REQUESTED } from './native-map/traffic.js';
import { nativeMapReport } from './native-map/index.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { LENS, LensPass, FilmPass } from './cozy-lens.js';
import { fastStreetPost, groundLens, nearLightFrame, SCENE_DRAW } from './near-light.js';
import { finishLens, lensBloom } from './map-post-policy.js';
import { prepareSoftwareScene } from './software-scene.js';

const postParams = new URLSearchParams(globalThis.location?.search || '');
const SKIP_DIM_BLOOM = postParams.get('streetbloom') !== 'always';
const FUSE_LENS = postParams.get('streetfinish') !== 'off';
const QUARTER_BLOOM = postParams.get('streetbloom') === 'quarter';
const REFERENCE_WEBGPU_POST = postParams.get('gpupost') === 'reference';
const NATIVE_MAP_SUN = postParams.get('nativemapsun') !== 'off';
class QuarterBloomPass extends UnrealBloomPass {
  constructor(...args) {
    super(...args);
    // Retain all five weighted halo bands. Starting at 1/4 instead of 1/2
    // doubles the texel size, so halve each blur support in texels.
    const radii = [3, 5, 7, 9, 11];
    this.separableBlurMaterials.forEach((material, i) => {
      material.dispose(); this.separableBlurMaterials[i] = this._getSeparableBlurMaterial(radii[i]);
    });
  }
  setSize(w, h) { super.setSize(Math.max(2, w / 2), Math.max(2, h / 2)); }
}
export const mapPostReport = () => ({ webgpuPath: lastWebGPUPath, nativeMap: nativeMapFrame ? nativeMapReport(renderer) : null,
  gpuPost:lastWebGPUPath==='direct'?null:nativePost?.report??null,
  shadows:{enabled:renderer.shadowMap.enabled,size:renderer.shadowMap.enabled?sun.shadow.mapSize.x:0,taps:renderer.isWebGPURenderer&&renderer.shadowMap.enabled?QUALITY_BUILD.shadowTaps:0},
  amount: LENS.amount, grade: GRADE.amount, bloomStrength: bloomPass?.strength ?? 0,
  bloom: bloomPass?.enabled ?? false, film: filmPass?.enabled ?? false, night: grade?.enabled ?? false,
  output: outputPass?.enabled ?? false, filmEncoding: filmPass?.outputEncoding ?? 0, gradeEncoding: grade?.uniforms.uOutput.value ?? 0 });

export const GRADE = { amount: 0 }; // 0 day … 1 full night (daytime.js sets it)

let nativePost, composer, streetComposer, grade, scenePass, lensPass, bloomPass, filmPass, outputPass, fxaaPass;
class MapFXAAPass extends ShaderPass {
  constructor(){super(FXAAShader);this.enabled=false;}
  setSize(w,h){this.uniforms.resolution.value.set(1/w,1/h);}
}
let lastWebGPUPath = null, nativeMapFrame = false;
const nativeSunColour=new THREE.Color(), nativeSky=new THREE.Color(), nativeGround=new THREE.Color();
const nativePlaceSky=new THREE.Color(),nativePlaceGround=new THREE.Color();
const size = new THREE.Vector2();
let w = 0, h = 0, ratio = 0;
function prepareGrade() {
  const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: QUALITY_BUILD.aaSamples });
  composer = new EffectComposer(renderer, target);
  scenePass = new RenderPass(scene, camera); composer.addPass(scenePass);
  lensPass = new LensPass(scene, camera); lensPass.enabled = false; groundLens(lensPass); composer.addPass(lensPass); // close-view lens (cozy-lens.js): draws the scene itself when on
  const Bloom = QUARTER_BLOOM ? QuarterBloomPass : UnrealBloomPass;
  bloomPass = new Bloom(new THREE.Vector2(4, 4), 0, .7, .92); bloomPass.enabled = false; composer.addPass(bloomPass);
  filmPass = new FilmPass(); filmPass.enabled = false; composer.addPass(filmPass);
  grade = nightColourPass(SOFTWARE_GRAPHICS ? 0 : 8); // (24 texture reads a pixel for the glow are a frame of their own on a software renderer)
  composer.addPass(grade);
  outputPass = premultipliedOutput(); composer.addPass(outputPass);
  fxaaPass = new MapFXAAPass(); composer.addPass(fxaaPass);
  // EffectComposer already inherits the renderer's current pixel ratio.
  ratio = renderer.getPixelRatio();
}

// The canvas is see-through where the sky is (the sky behind it is the page's), so the composer's pictures hold colour
// times coverage. three's OutputPass applies the tone curve and the sRGB curve to that product as it stands: a pixel half
// covered came out far brighter than half its colour (sRGB(a·c) > a·sRGB(c)), and the browser, adding the sky behind
// it, showed a white fringe around everything against the sky, and where a faint thing lay over the sky (a cloud
// fading out, the blur's soft edge) a pale or, in a saved picture, black patch with a white rim. Here the colour is
// taken out of the coverage first and put back after, as every material does when it draws straight to the screen.
function premultipliedOutput() {
  const pass = new OutputPass(), m = pass.material;
  m.fragmentShader = m.fragmentShader.replace('gl_FragColor = texture2D( tDiffuse, vUv );',
    'gl_FragColor = texture2D( tDiffuse, vUv ); float covered = gl_FragColor.a; gl_FragColor.rgb /= max( covered, 1e-4 );')
    .replace(/}\s*$/, '\tgl_FragColor.rgb *= covered;\n}');
  if (!m.fragmentShader.includes('*= covered')) throw new Error('OutputPass shader changed');
  return pass;
}

// Reserve .12 map units above even the highest ground corner; taller
// independent props are resolved from their own depth by FastMapPost.
const clearForeground=(x0,x1,z0,z1,floor)=>belowLens(terrainBakeData(),lonOf(x0),lonOf(x1),latOf(z1),latOf(z0),floor-SURF-.12);

// offscreen: the finished picture is not put on the screen but returned as a texture (colour times coverage, the tone
// and sRGB curves applied): scene-switch.js lays a scene over the map with it.
export function renderMap({ offscreen = false } = {}) {
  nearLightFrame();
  // (a close view's grounding is drawn by the lens pass too, also while the lens itself is still at rest: near-light.js)
  const blur = LENS.amount > .002, lens = blur || NEAR_LIGHT.post > .002;
  const layered = SCENE_DRAW.fn;
  const nativeMap = NATIVE_MAP_REQUESTED && !REFERENCE_WEBGPU_POST && !LITE && renderer.isWebGPURenderer && !layered;
  nativeMapFrame = false;
  const aa=liveAA()==='fxaa'&&(offscreen||renderer.outputColorSpace===THREE.SRGBColorSpace);
  const direct = GRADE.amount < .002 && !lens && !offscreen && !nativeMap && !aa;
  prepareSoftwareScene(direct); // (a software renderer shows the ground as a picture; it is drawn here, never inside the renderer's own draw)
  if (direct) {
    renderer.render(scene, camera);
    if (renderer.isWebGPURenderer) lastWebGPUPath = 'direct';
    return null;
  }
  const street = fastStreetPost(), bloom = liveBloom()?lensBloom(LENS.amount, LENS.bloom, GRADE.amount, { street, allowSkip: SKIP_DIM_BLOOM }):{enabled:false,strength:0};
  if (renderer.isWebGPURenderer) {
    nativePost ||= REFERENCE_WEBGPU_POST ? new NativeMapPost() : new FastMapPost({quarterBloom:QUARTER_BLOOM,clearForeground,
      fromLiteDay:LITE && lastWebGPUPath === 'direct' && blur && !offscreen && !layered && !aa && GRADE.amount < .002});
    const light = nativeMap && !offscreen ? {
      direction:sun.userData.dir||sun.position, colour:nativeSunColour.copy(sun.color).multiplyScalar(sun.intensity/Math.PI),
      sky:nativeSky.copy(hemi.color).multiplyScalar(hemi.intensity/Math.PI),
      ground:nativeGround.copy(hemi.groundColor).multiplyScalar(hemi.intensity/Math.PI),
      fog:scene.fog.color, fogRange:{near:scene.fog.near,far:scene.fog.far,amount:mapDistanceHaze},
      snow:ROOF_SNOW.value, snowLies:SNOW_LIES.value, snowSlide:SNOW_SLIDE.value,
      night:DAY_UNIFORMS.uLights.value, sun:NATIVE_MAP_SUN ? sun : null,
      distance:CITY_DISTANCE.value,nearEye:NEAR_SWAP.uNearEye.value,nearFar:NEAR_SWAP.uNearRange.value.y,
      houses:layerShown('houses'),season:seasonWeights,snowLine:SNOW_LINE.value,
      foliageDay:DAY_UNIFORMS.uWoodsDay.value,direct:DAY_UNIFORMS.uDirect.value,
      ...((NATIVE_PLACES_REQUESTED||NATIVE_TRAFFIC_REQUESTED)&&{placeLighting:{sky:nativePlaceSky.copy(hemi.color).multiplyScalar(hemi.intensity/Math.PI),
        ground:nativePlaceGround.copy(hemi.groundColor).multiplyScalar(hemi.intensity/Math.PI),fog:scene.fog.color,
        fogRange:[scene.fog.near,scene.fog.far,.55,0]}})
    } : null;
    const picture = nativePost.render(renderer,scene,camera,GRADE.amount,NEAR_LIGHT.post,layered,offscreen,bloom,light);
    nativeMapFrame = !!light;
    lastWebGPUPath = REFERENCE_WEBGPU_POST ? 'reference' : 'fast';
    return picture;
  }
  if (!composer) prepareGrade();
  fxaaPass.enabled=aa;
  scenePass.enabled = !lens; lensPass.enabled = filmPass.enabled = lens; bloomPass.enabled = bloom.enabled; bloomPass.strength = bloom.strength; bloomPass.threshold = LENS.bloomThreshold; filmPass.exposure = renderer.toneMappingExposure;
  renderer.getSize(size);
  const pr = renderer.getPixelRatio();
  if (pr !== ratio) { ratio = pr; composer.setPixelRatio(pr); streetComposer?.setPixelRatio(pr); }
  if (size.x !== w || size.y !== h) { w = size.x; h = size.y; composer.setSize(w, h); streetComposer?.setSize(w, h); }
  const fast = lens && !offscreen && street;
  const finish = finishLens({ lens, fast, grade: GRADE.amount, offscreen, srgb: renderer.outputColorSpace === THREE.SRGBColorSpace, fuse: FUSE_LENS });
  grade.enabled = finish.gradeEnabled; outputPass.enabled = finish.outputEnabled;
  filmPass.outputEncoding = finish.filmOutput;
  grade.uniforms.uOutput.value = finish.gradeOutput;
  if (fast && !streetComposer) {
    // Geometry still has 4× MSAA in the lens target. These attachments only hold
    // full-screen shading, so per-sample color/depth and resolves are redundant.
    streetComposer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false }));
    streetComposer.setPixelRatio(pr); streetComposer.setSize(w, h);
    streetComposer.passes = composer.passes;
  }
  const chain = fast ? streetComposer : composer;
  grade.uniforms.uAmount.value = GRADE.amount;
  grade.uniforms.uTexel.value.set(1 / (size.x * pr), 1 / (size.y * pr)).multiplyScalar(pr); // the glow's reach in screen points
  // with the lens on, the film pass has already applied the tone curve: the output pass must not apply the map's again
  const curve = renderer.toneMapping; if (lens) renderer.toneMapping = THREE.NoToneMapping;
  chain.renderToScreen = !offscreen;
  chain.render();
  chain.renderToScreen = true;
  renderer.toneMapping = curve;
  return offscreen ? composer.readBuffer.texture : null;
}
