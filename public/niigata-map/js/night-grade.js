// Night as a colour, not as darkness (user 11-07: many games keep the light at night). After dusk the finished picture
// is graded toward a cool moonlit blue and loses some of its colour, while the lights stay bright and the values stay
// readable — the way a game's night LUT works — and the lights glow. By day nothing extra runs: the map is drawn
// straight to the screen.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { renderer, scene, camera, NEAR_LIGHT } from './scene.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { LENS, LensPass, FilmPass } from './cozy-lens.js';
import { fastStreetPost, groundLens, nearLightFrame } from './near-light.js';
import { finishLens, lensBloom, MAP_OUTPUT_GLSL } from './map-post-policy.js';

const postParams = new URLSearchParams(globalThis.location?.search || '');
const SKIP_DIM_BLOOM = postParams.get('streetbloom') !== 'always';
const FUSE_LENS = postParams.get('streetfinish') !== 'off';
const QUARTER_BLOOM = postParams.get('streetbloom') === 'quarter';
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
export const mapPostReport = () => ({ amount: LENS.amount, grade: GRADE.amount, bloomStrength: bloomPass?.strength ?? 0,
  bloom: bloomPass?.enabled ?? false, film: filmPass?.enabled ?? false, night: grade?.enabled ?? false,
  output: outputPass?.enabled ?? false, filmEncoding: filmPass?.outputEncoding ?? 0, gradeEncoding: grade?.uniforms.uOutput.value ?? 0 });

export const GRADE = { amount: 0 }; // 0 day … 1 full night (daytime.js sets it)

let composer, streetComposer, grade, scenePass, lensPass, bloomPass, filmPass, outputPass;
const size = new THREE.Vector2();
let w = 0, h = 0, ratio = 0;
function prepareGrade() {
  const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
  composer = new EffectComposer(renderer, target);
  scenePass = new RenderPass(scene, camera); composer.addPass(scenePass);
  lensPass = new LensPass(scene, camera); lensPass.enabled = false; groundLens(lensPass); composer.addPass(lensPass); // close-view lens (cozy-lens.js): draws the scene itself when on
  const Bloom = QUARTER_BLOOM ? QuarterBloomPass : UnrealBloomPass;
  bloomPass = new Bloom(new THREE.Vector2(4, 4), 0, .7, .92); bloomPass.enabled = false; composer.addPass(bloomPass);
  filmPass = new FilmPass(); filmPass.enabled = false; composer.addPass(filmPass);
  grade = new ShaderPass({
  uniforms: { tDiffuse: { value: null }, uAmount: { value: 0 }, uTint: { value: new THREE.Color(.84, .92, 1.1) }, uLift: { value: 1.3 }, uTexel: { value: new THREE.Vector2(1, 1) }, uOutput: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1. ); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uAmount, uLift; uniform vec3 uTint; uniform vec2 uTexel; uniform int uOutput; varying vec2 vUv;
  ${MAP_OUTPUT_GLSL}
  // what glows: only what is bright (lit windows, lamps, the towns' light on the ground, the moon and the big stars)
  vec3 bright( vec2 uv ) { vec3 c = texture2D( tDiffuse, uv ).rgb; return c * smoothstep( .5, .95, dot( c, vec3( .2126, .7152, .0722 ) ) ); }
  void main() {
    vec4 t = texture2D( tDiffuse, vUv ); vec3 c = t.a > 0. ? t.rgb / t.a : t.rgb; // (the sky behind is CSS: keep its alpha)
    float l = dot( c, vec3( .2126, .7152, .0722 ) );
    // a little of the colour gone, cooled a little toward moonlight (user 11-10: the tint was too strong; the map
    // stays clear first), and lifted: the night is readable as a blue night, where
    // lighting it brighter would only turn it back into a day (user 11-10)
    vec3 night = mix( vec3( l ), c, .78 ) * uTint * uLift;
    night = mix( night, c, smoothstep( .32, .62, l ) );       // lamps and lit windows (bright) keep their own warm colour
    // The lights of the night glow (user 11-10: a night is beautiful by its lights): the brightness around each point,
    // gathered on three rings, is laid softly over the picture. One pass, at night only.
    vec3 glow = vec3( 0. );
    for ( int i = 0; i < 8; i ++ ) {
      float a = float( i ) * .7854; vec2 d = vec2( cos( a ), sin( a ) ), e = vec2( cos( a + .3927 ), sin( a + .3927 ) );
      glow += bright( vUv + d * uTexel * 2.5 ) * .5 + bright( vUv + e * uTexel * 6.5 ) * .32 + bright( vUv + d * uTexel * 13. ) * .18;
    }
    glow *= uAmount * .1;
    float ga = min( dot( glow, vec3( .2126, .7152, .0722 ) ), 1. );
    gl_FragColor = mapOutput( vec4( mix( c, night, uAmount ) * t.a + glow, min( t.a + ga, 1. ) ), uOutput );
  }`
  });
  composer.addPass(grade);
  outputPass = premultipliedOutput(); composer.addPass(outputPass);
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

// offscreen: the finished picture is not put on the screen but returned as a texture (colour times coverage, the tone
// and sRGB curves applied): scene-switch.js lays a scene over the map with it.
export function renderMap({ offscreen = false } = {}) {
  nearLightFrame();
  // (a close view's grounding is drawn by the lens pass too, also while the lens itself is still at rest: near-light.js)
  const blur = LENS.amount > .002, lens = blur || NEAR_LIGHT.post > .002;
  if (GRADE.amount < .002 && !lens && !offscreen) { renderer.render(scene, camera); return null; }
  if (!composer) prepareGrade();
  const street = fastStreetPost(), bloom = lensBloom(LENS.amount, LENS.bloom, GRADE.amount, { street, allowSkip: SKIP_DIM_BLOOM });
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
