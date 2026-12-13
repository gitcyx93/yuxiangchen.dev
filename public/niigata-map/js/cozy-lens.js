// A camera lens for close views (the cozy pilot's Japanese town), so a close view reads as a photographed miniature:
// depth of field (LensPass), then a film look (FilmPass): the filmic tone curve in place of the map's neutral one, a touch
// more colour, a vignette and a little grain. Both sit on the map's existing composer (night-grade.js) and only run while
// LENS.amount > 0; at amount 0 the picture is exactly the map's own. The sky behind the canvas is CSS, so colour stays
// premultiplied and alpha is kept.
import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { MAP_OUTPUT_GLSL } from './map-post-policy.js';
import { ART, MINI, MINI_GLSL } from './art.js';

// aperture is what the passes read: the full lens (APERTURE) times the viewer's blur (settings, 0…1; ?blur=0…1 for one visit).
// The default is light (user 11-17: the full blur hid the close-up detail it was meant to show).
const APERTURE = .42, BLUR_KEY = 'nm-lens-blur', BLUR_DEFAULT = .3;
function readBlur() {
  const asked = new URLSearchParams(globalThis.location?.search || '').get('blur');
  let v = asked === null ? NaN : +asked;
  if (!Number.isFinite(v)) try { const saved = localStorage.getItem(BLUR_KEY); v = saved === null ? NaN : +saved; } catch { /* the default */ }
  return Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : BLUR_DEFAULT;
}
// The film look is kept light (tg4/air, 11-18: switched off one by one, the grain, the glow and the strong vignette each
// took a little of the close-up's crispness and gave nothing a viewer could name): a faint vignette, grain below what
// an eye picks out as noise, the glow only on what is truly bright.
//   tone: 'agx' (the close view's curve, FilmPass) or 'filmic' (ACES, as before); agxExposure: AgX's own exposure, so
//   a lit wall sits as bright as under the old curve; contrast: the S in the mid-tones; colour: the colour given back
//   after AgX; split: warm lights, cool shade
export const LENS = { amount: 0, focus: 3, blur: readBlur(), aperture: 0, vignette: .18, grain: .05, saturation: 1.08, bloom: .1, bloomThreshold: .96,
  tone: 'agx', agxExposure: 1.65, contrast: .45, colour: 1.3, split: 1 };
LENS.aperture = APERTURE * LENS.blur;
export function setLensBlur(value, { save = true } = {}) {
  LENS.blur = Math.max(0, Math.min(1, +value || 0)); LENS.aperture = APERTURE * LENS.blur;
  if (save) try { localStorage.setItem(BLUR_KEY, String(LENS.blur)); } catch { /* this visit only */ }
}

// What the lens keeps sharp (tg4/air, 11-18): at the full blur only the focus itself, as before; at the default light
// blur a band from a little before the focus to over three times as far, so the whole village around the place in view
// stays sharp and only the far land and the grass at your feet soften. The band narrows as the blur is turned up.
export function lensBand(blur = LENS.blur) { const open = 1 - Math.max(0, Math.min(1, blur)); return [1 - .6 * open, 1 + 4 * open ** 1.5]; }
function lensUniforms(u, camera) {
  u.near.value = camera.near; u.far.value = camera.far; u.focus.value = LENS.focus; u.aperture.value = LENS.aperture * LENS.amount; u.band.value.set(...lensBand());
}

const VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4( position.xy, 0., 1. ); }';
const LENS_CELL = 16; // the legacy foreground flag samples adjacent cells only
const BOUND_GATHER = new URLSearchParams(globalThis.location?.search || '').get('streetlens') === 'bound';

// A conservative foreground flag per 16×16 depth texels. Where the pixel itself
// is sharp and none of the 3×3 cells touched by its blur ring contains foreground
// blur, every one of the existing 32 gathers is a no-op. The blur itself stays full-size.
class LensForeground {
  constructor(depth) {
    this.target = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false, format: THREE.RedFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    this.material = new THREE.ShaderMaterial({ vertexShader: VERT, depthTest: false, depthWrite: false,
      uniforms: { tDepth: { value: depth }, focusNear: { value: 0 }, uNear: { value: 1 }, uFar: { value: 100 }, uFront: { value: 0 }, uAperture: { value: 0 } },
      defines: BOUND_GATHER ? { BOUND_GATHER: 1 } : {},
      fragmentShader: `#include <packing>
        uniform sampler2D tDepth; uniform float focusNear, uNear, uFar, uFront, uAperture;
        void main() {
          ivec2 start = ivec2( gl_FragCoord.xy ) * ${LENS_CELL}, edge = textureSize( tDepth, 0 ) - 1;
          #ifdef BOUND_GATHER
          float depth = 1.;
          for ( int y = 0; y < ${LENS_CELL}; y++ ) for ( int x = 0; x < ${LENS_CELL}; x++ ) {
            depth = min( depth, texelFetch( tDepth, min( start + ivec2( x, y ), edge ), 0 ).r );
          }
          float z = -perspectiveDepthToViewZ( depth, uNear, uFar );
          float radius = clamp( uAperture * 3.4 * ( uFront / z - 1. ), 0., 1. );
          // Round up to the next byte, never down. This is a bound, not a blur image.
          gl_FragColor = vec4( min( 1., ceil( radius * 255. + .001 ) / 255. ) );
          #else
          for ( int y = 0; y < ${LENS_CELL}; y++ ) for ( int x = 0; x < ${LENS_CELL}; x++ ) {
            if ( texelFetch( tDepth, min( start + ivec2( x, y ), edge ), 0 ).r < focusNear ) { gl_FragColor = vec4( 1. ); return; }
          }
          gl_FragColor = vec4( 0. );
          #endif
        }` });
    this.quad = new FullScreenQuad(this.material);
    if (BOUND_GATHER) {
      const opts = { depthBuffer: false, format: THREE.RedFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter };
      this.wide = new THREE.WebGLRenderTarget(1, 1, opts);
      this.expanded = new THREE.WebGLRenderTarget(1, 1, opts);
      this.expand = new THREE.ShaderMaterial({ vertexShader: VERT, depthTest: false, depthWrite: false,
        uniforms: { inputTiles: { value: null }, reach: { value: 0 }, horizontal: { value: true } },
        fragmentShader: `uniform sampler2D inputTiles; uniform int reach; uniform bool horizontal;
          void main() {
            ivec2 p = ivec2( gl_FragCoord.xy ), hi = textureSize( inputTiles, 0 ) - 1;
            float maxRadius = 0.;
            for ( int j = -reach; j <= reach; j++ ) {
              ivec2 o = horizontal ? ivec2( j, 0 ) : ivec2( 0, j );
              maxRadius = max( maxRadius, texelFetch( inputTiles, clamp( p + o, ivec2( 0 ), hi ), 0 ).r );
            }
            gl_FragColor = vec4( maxRadius );
          }` });
      this.expandQuad = new FullScreenQuad(this.expand);
    }
  }
  render(renderer, u, out) {
    const n = u.near.value, f = u.far.value, d = u.focus.value * u.band.value.x;
    this.target.setSize(Math.ceil(out.width / LENS_CELL), Math.ceil(out.height / LENS_CELL));
    const m = this.material.uniforms;
    m.focusNear.value = f * (d - n) / (d * (f - n)) + 1e-6;
    m.uNear.value = n; m.uFar.value = f; m.uFront.value = d; m.uAperture.value = u.aperture.value;
    renderer.setRenderTarget(this.target); this.quad.render(renderer);
    if (!this.expand) return this.target.texture;
    // Expand over every tile the gather could reach, including for drawing
    // buffers taller than 941 px. Two separable max passes on the tile grid.
    this.wide.setSize(this.target.width, this.target.height); this.expanded.setSize(this.target.width, this.target.height);
    const p = this.expand.uniforms; p.reach.value = Math.ceil(u.maxR.value / LENS_CELL);
    p.inputTiles.value = this.target.texture; p.horizontal.value = true;
    renderer.setRenderTarget(this.wide); this.expandQuad.render(renderer);
    p.inputTiles.value = this.wide.texture; p.horizontal.value = false;
    renderer.setRenderTarget(this.expanded); this.expandQuad.render(renderer);
    return this.expanded.texture;
  }
  dispose() {
    this.target.dispose(); this.material.dispose(); this.quad.dispose();
    this.wide?.dispose(); this.expanded?.dispose(); this.expand?.dispose(); this.expandQuad?.dispose();
  }
}

export class LensPass extends Pass {
  constructor(scene, camera) {
    super(); this.scene = scene; this.camera = camera; this.needsSwap = true;
    this.target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4, depthTexture: new THREE.DepthTexture(4, 4) });
    this.material = new THREE.ShaderMaterial({
      uniforms: { tColor: { value: this.target.texture }, tDepth: { value: this.target.depthTexture }, tForeground: { value: this.target.depthTexture }, fastBlur: { value: false }, near: { value: 1 }, far: { value: 100 }, focus: { value: 3 }, aperture: { value: 0 }, maxR: { value: 14 }, px: { value: new THREE.Vector2() }, band: { value: new THREE.Vector2(1, 1) } },
      vertexShader: VERT,
      defines: BOUND_GATHER ? { BOUND_GATHER: 1 } : {},
      fragmentShader: `#include <packing>
        varying vec2 vUv; uniform sampler2D tColor, tDepth, tForeground; uniform bool fastBlur; uniform float near, far, focus, aperture, maxR; uniform vec2 px, band;
        const int N = 32; const float GA = 2.39996323;
        // one pixel that is not a number (the map's sun disc gives some) would be spread over the whole picture by the blur and the glow
        vec4 tex( vec2 uv ) { vec4 c = texture2D( tColor, uv ); return c.r == c.r && c.g == c.g && c.b == c.b && c.a == c.a ? clamp( c, 0., 48. ) : vec4( 0. ); }
        float ign( vec2 p ) { return fract( 52.9829189 * fract( dot( p, vec2( .06711056, .00583715 ) ) ) ); }
        // signed blur radius in pixels: negative in front of the focus, positive behind; nothing within the band
        float coc( vec2 uv ) { float z = - perspectiveDepthToViewZ( texture2D( tDepth, uv ).x, near, far );
          float k = z > focus ? max( 0., 1. - focus * band.y / z ) : min( 0., 1. - focus * band.x / z ); return clamp( aperture * 3.4 * k, -1., 1. ) * maxR; }
        bool hasForeground() {
          ivec2 center = ivec2( gl_FragCoord.xy ) / ${LENS_CELL}, edge = textureSize( tForeground, 0 ) - 1;
          for ( int y = -1; y <= 1; y++ ) for ( int x = -1; x <= 1; x++ ) {
            if ( texelFetch( tForeground, clamp( center + ivec2( x, y ), ivec2( 0 ), edge ), 0 ).r > 0. ) return true;
          }
          return false;
        }
        #ifdef BOUND_GATHER
        float foregroundRadius() {
          ivec2 center = ivec2( gl_FragCoord.xy ) / ${LENS_CELL}, edge = textureSize( tForeground, 0 ) - 1;
          return texelFetch( tForeground, clamp( center, ivec2( 0 ), edge ), 0 ).r * maxR;
        }
        #endif
        void main() {
          vec4 c0 = tex( vUv ); float k0 = coc( vUv ), cc = abs( k0 );
          #ifdef BOUND_GATHER
          float radius = maxR;
          if ( fastBlur ) {
            float behind = clamp( aperture * 3.4 * ( 1. - focus * band.y / far ), 0., 1. ) * maxR;
            radius = max( foregroundRadius(), min( behind, cc * 2. ) ) + .02;
          }
          #else
          if ( fastBlur && cc * 2. <= sqrt( .5 / float( N ) ) * maxR - .5 && !hasForeground() ) { gl_FragColor = c0; return; }
          #endif
          vec4 acc = c0; float tot = 1.; float jit = ign( gl_FragCoord.xy ) * 6.2831853;
          for ( int i = 0; i < N; i ++ ) {
            float fi = float( i ) + .5, r = sqrt( fi / float( N ) ) * maxR;
            #ifdef BOUND_GATHER
            if ( r - .5 >= radius ) break; // all remaining taps leave acc/tot unchanged
            #endif
            float a = fi * GA + jit; vec2 uv = vUv + vec2( cos( a ), sin( a ) ) * r * px;
            float ks = coc( uv ), sc = abs( ks ); if ( ks > k0 ) sc = min( sc, cc * 2. ); // what lies behind does not smear over what is sharp in front
            float m = smoothstep( r - .5, r + .5, sc );
            if ( fastBlur && m == 0. ) { acc += acc / tot; tot += 1.; continue; }
            vec4 s = tex( uv ); float w = 1. + dot( s.rgb, vec3( .3 ) ) * m * .6; acc += mix( acc / tot, s, m ) * w; tot += w;
          }
          gl_FragColor = acc / tot;
        }` });
    this.quad = new FullScreenQuad(this.material);
  }
  setSize(w, h) { this.target.setSize(w, h); this.material.uniforms.px.value.set(1 / w, 1 / h); this.material.uniforms.maxR.value = h * .017; }
  update() { lensUniforms(this.material.uniforms, this.camera); }
  renderBlur(renderer, color, out, optimize = false) {
    const u = this.material.uniforms; u.tColor.value = color;
    // Only the unexpanded legacy flag is limited to immediate neighbours.
    u.fastBlur.value = optimize && (BOUND_GATHER || u.maxR.value <= LENS_CELL);
    if (u.fastBlur.value) {
      this.foreground ||= new LensForeground(this.target.depthTexture);
      u.tForeground.value = this.foreground.render(renderer, u, this.target);
    }
    renderer.setRenderTarget(out); this.quad.render(renderer);
  }
  render(renderer, writeBuffer) {
    this.update();
    renderer.setRenderTarget(this.target); renderer.clear(); renderer.render(this.scene, this.camera);
    this.renderBlur(renderer, this.target.texture, this.renderToScreen ? null : writeBuffer);
  }
  dispose() { this.target.dispose(); this.material.dispose(); this.quad.dispose(); this.foreground?.dispose(); }
}

// The tone curve is applied here, not by the composer's OutputPass (renderMap switches that one's off while the lens is
// on): the map's neutral curve at amount 0, the close view's own at amount 1. The close view's curve (tg4/air, 11-18,
// chosen by eye against ACES filmic and the map's neutral one, as the piecewise study does): AgX, which keeps the
// sunlit colours from going to flat yellow-white and lays the shade down without crushing it, then a gentle S in the
// mid-tones and the colour AgX takes out given back, and a split: the lit tones a touch warmer, the shade a touch
// cooler. LENS.tone = 'filmic' gives the ACES curve of before (with its colour and contrast as they were).
// three's AgX curve, as the film look uses it; also the light scene's own curve (LITE_FILM_GLSL below)
export const AGX_GLSL = /* glsl */`
        vec3 agxContrast( vec3 x ) { vec3 x2 = x * x, x4 = x2 * x2; return 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + .4298 * x2 + .1191 * x - .00232; }
        vec3 agxCurve( vec3 color ) { // three's AgXToneMapping
          const mat3 toRec2020 = mat3( vec3( .6274, .0691, .0164 ), vec3( .3293, .9195, .0880 ), vec3( .0433, .0113, .8956 ) );
          const mat3 fromRec2020 = mat3( vec3( 1.6605, -.1246, -.0182 ), vec3( -.5876, 1.1329, -.1006 ), vec3( -.0728, -.0083, 1.1187 ) );
          const mat3 inset = mat3( vec3( .856627153315983, .137318972929847, .11189821299995 ), vec3( .0951212405381588, .761241990602591, .0767994186031903 ), vec3( .0482516061458583, .101439036467562, .811302368396859 ) );
          const mat3 outset = mat3( vec3( 1.1271005818144368, -.1413297634984383, -.14132976349843826 ), vec3( -.11060664309660323, 1.157823702216272, -.11060664309660294 ), vec3( -.016493938717834573, -.016493938717834257, 1.2519364065950405 ) );
          color = inset * ( toRec2020 * color ); color = clamp( ( log2( max( color, 1e-10 ) ) + 12.47393 ) / 16.5, 0., 1. );
          color = pow( max( outset * agxContrast( color ), 0. ), vec3( 2.2 ) );
          return clamp( fromRec2020 * color, 0., 1. ); }
`;
// The light scene's colour (scene.js): it has no picture pass, so each material takes the same film look the whole
// scene's picture pass gives (FilmPass with the model's grade, at rest: no vignette, grain or lens), in three's
// custom tone-mapping slot. (Until 11-26 it took three's neutral curve and then the miniature grade: the neutral curve
// keeps the full saturation of yellow-greens that AgX draws in, so the same grade came out darker and mustard, user.)
export const LITE_FILM_GLSL = /* glsl */`
${AGX_GLSL}
vec3 CustomToneMapping( vec3 color ) {
  vec3 film = agxCurve( max( color, 0. ) * toneMappingExposure * ${(LENS.agxExposure / 1.08).toFixed(4)} );
  film = mix( film, film * film * ( 3. - 2. * film ), ${LENS.contrast.toFixed(3)} );
  float fl = dot( film, vec3( .2126, .7152, .0722 ) );
  film = max( mix( vec3( fl ), film, ${LENS.colour.toFixed(3)} ), 0. );
  film *= mix( vec3( ${MINI.shade.join(', ')} ), vec3( ${MINI.lit.join(', ')} ), smoothstep( .04, .5, fl ) ) * ${LENS.split.toFixed(3)} + ${(1 - LENS.split).toFixed(3)};
  return miniGrade( film );
}`;

export class FilmPass extends Pass {
  constructor() {
    super(); this.needsSwap = true; this.exposure = 1; this.neutralExposure = 1.08; this.outputEncoding = 0;
    this.material = new THREE.ShaderMaterial({
      uniforms: { tDiffuse: { value: null }, amount: { value: 0 }, look: { value: 0 }, expN: { value: 1 }, expF: { value: 1 }, sat: { value: 1 }, vig: { value: 0 }, grain: { value: 0 }, time: { value: 0 },
        agx: { value: 1 }, mini: { value: 0 }, contrast: { value: 0 }, colour: { value: 1 }, split: { value: 0 }, outputEncoding: { value: 0 } },
      vertexShader: VERT,
      fragmentShader: `varying vec2 vUv; uniform sampler2D tDiffuse; uniform float amount, look, expN, expF, sat, vig, grain, time, agx, contrast, colour, split, mini; uniform int outputEncoding;
        ${MAP_OUTPUT_GLSL}
        ${MINI_GLSL}
        vec3 neutral( vec3 color ) { // three's NeutralToneMapping
          const float start = .76, desat = .15; float x = min( color.r, min( color.g, color.b ) ), offset = x < .08 ? x - 6.25 * x * x : .04; color -= offset;
          float peak = max( color.r, max( color.g, color.b ) ); if ( peak < start ) return color;
          float d = 1. - start, newPeak = 1. - d * d / ( peak + d - start ); color *= newPeak / peak;
          return mix( color, vec3( newPeak ), 1. - 1. / ( desat * ( peak - newPeak ) + 1. ) ); }
        vec3 fit( vec3 v ) { vec3 a = v * ( v + .0245786 ) - .000090537, b = v * ( .983729 * v + .4329510 ) + .238081; return a / b; }
        vec3 filmic( vec3 color ) { // three's ACESFilmicToneMapping
          const mat3 inM = mat3( vec3( .59719, .07600, .02840 ), vec3( .35458, .90834, .13383 ), vec3( .04823, .01566, .83777 ) );
          const mat3 outM = mat3( vec3( 1.60475, -.10208, -.00327 ), vec3( -.53108, 1.10813, -.07276 ), vec3( -.07367, -.00605, 1.07602 ) );
          return clamp( outM * fit( inM * ( color / .6 ) ), 0., 1. ); }
        ${AGX_GLSL}
        float hash( vec2 p ) { return fract( sin( dot( p, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ); }
        void main() {
          // the curve is for the colour itself, not the colour times its coverage: else soft edges against the sky turn bright
          vec4 t = texture2D( tDiffuse, vUv ); vec3 c = max( t.rgb, 0. ) / max( t.a, 1e-4 ); float l = dot( c, vec3( .2126, .7152, .0722 ) );
          vec3 film = max( mix( vec3( l ), c, sat ), 0. ) * expF;
          film = agx > .5 ? agxCurve( film ) : filmic( film );
          // the close view's grade (in the display's linear light, as the study page does it)
          film = mix( film, film * film * ( 3. - 2. * film ), contrast );
          float fl = dot( film, vec3( .2126, .7152, .0722 ) );
          film = max( mix( vec3( fl ), film, colour ), 0. );
          // the miniature grade (art.js MINI): shade stays warm (a model lit by a low sun and the light the table throws
          // back, never sky-blue shade), no colour louder than a painted model's, greens toward olive, blues toward teal
          vec3 shade = mix( vec3( .97, .99, 1.05 ), vec3( ${MINI.shade.join(', ')} ), mini ), lit = mix( vec3( 1.03, 1., .95 ), vec3( ${MINI.lit.join(', ')} ), mini );
          film *= mix( shade, lit, smoothstep( .04, .5, fl ) ) * split + ( 1. - split );
          if ( mini > 0. ) film = miniGrade( film );
          vec2 q = ( vUv - .5 ) * vec2( 1., .85 ); film *= mix( 1., smoothstep( .95, .25, length( q ) * 1.25 ), vig * look );
          film += ( hash( gl_FragCoord.xy + fract( time ) * 311. ) - .5 ) * grain * look * .16 * ( .15 + sqrt( l ) );
          gl_FragColor = mapOutput( vec4( mix( neutral( c * expN ), max( film, 0. ), amount ) * t.a, t.a ), outputEncoding );
        }` });
    this.quad = new FullScreenQuad(this.material);
  }
  render(renderer, writeBuffer, readBuffer, deltaTime) {
    const u = this.material.uniforms; u.tDiffuse.value = readBuffer.texture; u.time.value = (u.time.value + (deltaTime || 0)) % 64;
    u.expN.value = this.exposure; u.expF.value = this.exposure / this.neutralExposure; // the map raises its exposure at night; the film look follows it
    // (tried: the close curve also where the lens is still at rest, dist 2.5–3.4: the wider view went grey and flat
    // under it, so it keeps the map's neutral curve there)
    // In lite miniature mode the direct material pass is already fully graded. Crossing into the lens
    // changes the blur and lens effects, while keeping the same tone curve and miniature colours.
    const liteMini = ART.mini && !ART.model;
    const agx = liteMini || LENS.tone !== 'filmic';
    u.look.value = LENS.amount; u.amount.value = liteMini ? 1 : LENS.amount;
    u.agx.value = agx ? 1 : 0; u.expF.value *= agx ? LENS.agxExposure : 1;
    u.sat.value = agx ? 1 : LENS.saturation; u.contrast.value = agx ? LENS.contrast : 0; u.colour.value = agx ? LENS.colour : 1; u.split.value = agx ? LENS.split : 0;
    u.vig.value = LENS.vignette; u.grain.value = LENS.grain; u.outputEncoding.value = this.outputEncoding; u.mini.value = ART.mini ? 1 : 0;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer); this.quad.render(renderer);
  }
  dispose() { this.material.dispose(); this.quad.dispose(); }
}
