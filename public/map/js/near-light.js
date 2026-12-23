// Close views: one light for everything, and things that sit on the ground (tg/light, first version).
// Three parts, all of them fading in with NEAR_LIGHT.amount (scene.js: 1 close, 0 on the open map), none of them
// running on the open map:
//   1. nearLit(material, kind)   the shared shading added to a kind's material: darker toward the foot of a wall
//                                and under a tree's crown. applyNearLight(root) puts it on every house and tree it
//                                finds (show-law.js kindOf), so the files that build them stay as they are.
//   2. GroundPass                on the finished picture, from its depth alone: a short shadow traced toward the sun
//                                where a thing meets the ground (the shadow map leaves a gap there), a light
//                                darkening in corners (wall foot, under eaves, under trees), both near grey, and
//                                a gentler range of tones (darks lifted, brights held back).
//   3. the shadow map is refined near the camera (scene.js updateNearShadows), without changing the shared sun or sky fill.
// ?nearlight=off disables these close-view refinements.
import { SUN_SOFT } from './sun-soft.js';
import * as THREE from 'three';
import { nearFootNodes } from './map-material-nodes.js';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { scene, camera, sun, controls, NEAR_LIGHT } from './scene.js';
import { kindOf } from './show-law.js';
import { ART } from './art.js';
import { LENS } from './cozy-lens.js';
import { SUN_DEPTH, updateSkyShadowMatrix } from './ground-post-nodes.js';
import { liveOcclusion, liveDof } from './quality.js';

// ---------- 1. the shared shading of a kind ----------
// reach: up to this height above the thing's own foot (map units) it is darker; dark: by how much at the foot
export const KIND_LIGHT = Object.freeze({
  house: { reach: .016, dark: .34 },
  tree: { reach: .07, dark: .38 }
});
// (piece-houses.js reads uNearLight: its pieces measure the foot from their house's foot, not their own)
export const uNearLight = { value: 0 };
const uNearShade = { value: new THREE.Vector3(.56, .64, .84) };
// The ground paints its own light (ground.js: banded, the same at every hour's sun), so the lights do not reach it
// and a cast shadow leaves it as it was. Up close the sun's shadow is laid over that painting: cool, not black.
const GROUND_SHADOW = `
  #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
    if ( uNearLight > 0. ) {
      DirectionalLightShadow nearSun = directionalLightShadows[ 0 ];
      float nearLitShare = getShadow( directionalShadowMap[ 0 ], nearSun.shadowMapSize, nearSun.shadowIntensity, nearSun.shadowBias, nearSun.shadowRadius, vDirectionalShadowCoord[ 0 ] );
      outgoingLight *= mix( vec3( 1. ), mix( uNearShade, vec3( 1. ), nearLitShare ), uNearLight * NEAR_DRY );
    }
  #endif
  #include <opaque_fragment>`;
export function nearLit(material, kind) {
  const spec = KIND_LIGHT[kind], ground = kind === 'ground';
  if (!(spec || ground) || !material?.isMeshStandardMaterial || material.userData.nearLit) return material;
  const compile = material.onBeforeCompile, key = material.customProgramCacheKey;
  material.onBeforeCompile = function (shader, renderer) {
    compile.call(this, shader, renderer);
    shader.uniforms.uNearLight = uNearLight;
    if(spec)nearFootNodes(shader,spec);
    if (ground) {
      const at = shader.fragmentShader.lastIndexOf('#include <opaque_fragment>'); if (at < 0) return;
      shader.uniforms.uNearShade = uNearShade;
      // (water keeps most of its own light: a shadow lies on it only faintly)
      const dry = shader.fragmentShader.includes('waterKinds') ? '( 1. - .75 * waterKinds.w )' : '1.';
      shader.fragmentShader = 'uniform float uNearLight; uniform vec3 uNearShade;\n' + shader.fragmentShader.slice(0, at) + GROUND_SHADOW.replace('NEAR_DRY', dry) + shader.fragmentShader.slice(at + 26);
      return;
    }
    if (!shader.vertexShader.includes('#include <project_vertex>') || !shader.fragmentShader.includes('#include <aomap_fragment>')) return;
    // height above the thing's own foot: only an instanced thing knows where its foot is
    shader.vertexShader = 'varying float vNearUp;\n' + shader.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
  #ifdef USE_INSTANCING
    vNearUp = ( modelMatrix * instanceMatrix * vec4( transformed, 1. ) ).y - ( modelMatrix * instanceMatrix * vec4( 0., 0., 0., 1. ) ).y;
  #else
    vNearUp = 1e3;
  #endif`);
    shader.fragmentShader = 'varying float vNearUp; uniform float uNearLight;\n' + shader.fragmentShader.replace('#include <aomap_fragment>', `{
    float nearFoot = 1. - ${spec.dark.toFixed(3)} * uNearLight * ( 1. - smoothstep( 0., ${spec.reach.toFixed(4)}, vNearUp ) );
    reflectedLight.indirectDiffuse *= nearFoot; reflectedLight.directDiffuse *= mix( 1., nearFoot, .6 ); }
  #include <aomap_fragment>`);
  };
  material.customProgramCacheKey = function () { return key.call(this) + '|near-light:' + kind; };
  material.userData.nearLit = kind; material.needsUpdate = true;
  return material;
}
// Is this the ground's painted light? Asked of the material's own shader patch, once per material.
const asked = new WeakMap(), STANDARD = THREE.ShaderLib.standard;
function painted(material) {
  if (asked.has(material)) return asked.get(material);
  let yes = false;
  try { const probe = { uniforms: {}, defines: {}, vertexShader: STANDARD.vertexShader, fragmentShader: STANDARD.fragmentShader }; material.onBeforeCompile(probe, null); yes = probe.fragmentShader.includes('uPaint'); } catch { /* not the ground */ }
  asked.set(material, yes); return yes;
}
export function applyNearLight(root = scene) {
  let count = 0;
  root.traverse(o => {
    if (!o.isMesh) return;
    const kind = kindOf(o), ground = !kind && !o.isInstancedMesh && o.receiveShadow;
    if (ground && ART.model) return; // (the model's ground takes the lights and their shadows itself: ground.js PAINT)
    if (!ground && !(o.isInstancedMesh && KIND_LIGHT[kind])) return;
    for (const m of [o.material].flat()) if (m?.isMeshStandardMaterial && !m.userData.nearLit && (!ground || painted(m))) { nearLit(m, ground ? 'ground' : kind); count++; }
  });
  return count;
}

// ---------- 2. the picture's own grounding ----------
const VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4( position.xy, 0., 1. ); }';
// The costly part is the number of looks at the depth: 5 for the surface's facing, then these two counts.
const AO_TAPS = 8, SUN_STEPS = 8;
const FIRST_CONTACT = new URLSearchParams(globalThis.location?.search || '').get('streetcontact') === 'first';
// (12-09, tg-light: the study's contact shadow is a short ray of 0.3 m toward the sun, 2–3 steps, 0.5 m thick, only for
// the ring at a thing's foot; a house there is about 7 m tall, here about .1, so 0.3 m is about .0045 here. Until 12-09
// the ray reached .055, half a house: a second, smudged cast shadow rather than the ring that seats a thing. The
// corners keep their reach (the study's ambient occlusion holds the sun at 60–100%: at most about 35% darker here).
// The darkening was cool, (.50, .57, .78): with the warm shade light (art.js MODEL_LIGHT) it turned the shade it fell in
// teal. Now it is near grey, a hair less in the red, so a lit wall's foot and a shaded corner both stay red > green > blue.)
export const GROUND = {
  ao: .7,          // corners: how dark at most (a small weight: it only seats things, it must not dirty the picture)
  radius: .03,     // … and how far they reach, map units (a house is about .1 tall)
  contact: .7,     // the short shadow toward the sun: how dark
  reach: .0045,    // … and how long, map units (0.3 m at a house's scale)
  thick: 1.67,     // … and how thick what it meets may be, × reach (the study's 0.5 m to its 0.3 m)
  shade: [.50, .52, .54], // what the darkening leaves of the colour: near grey, never black
  groundShade: [.5, .58, .8], // the sun's shadow on the painted ground: what it leaves of the colour
  range: .03,       // tones: 0 as lit … higher brings darks up and brights down toward the middle
  pivot: .3,       // the brightness that stays where it is
  colour: .92,     // how much of the colour is kept
  // (12-09, b4-shadow) the sky's share under things, WebGPU (ground-post-nodes.js skyCover): how dark at most, and how far
  // round a point its cover is looked for, map units (a tree is about .11 tall, a house .1). The model only.
  // (12-09, b5-shadow: the darkening is now the real share of the sky lost, ground-post-nodes.js skyCover; under a crown
  // about .5–.7 of it, so `sky` 1 takes the shade there to about 0.6–0.7 of its value, the study's lawn ambient occlusion
  // of 0.78–0.86 out in the open is reached a crown's width off. skyReach: about a tree's height and a half (a crown and
  // the slant of its shadow); skyFar: how far it may grow from the middle distance out, × that.)
  sky: 1,
  skyReach: .08,
  skyFar: 4
};
export function updateGroundUniforms(u) {
  u.uProj.value.copy(camera.projectionMatrix); u.uInvProj.value.copy(camera.projectionMatrixInverse);
  const dir=u.uSun.value;
  if(sun.userData.dir)dir.copy(sun.userData.dir);else dir.subVectors(sun.position,sun.target.position).normalize();
  dir.transformDirection(camera.matrixWorldInverse);
  // (the short shadow follows the cast ones: lighter in the morning and at dusk, gone while the light changes sides)
  // The model (art.js): the corners' darkening and the short shadow reach as far on screen from any distance. Their
  // lengths are a house's, so from the middle distance out they were under a pixel and woods and villages lay on the
  // land without touching it; beyond the close view's distance (near-site.js NEAR.swap[0], 2.2) they grow with it.
  const wide = ART.model ? Math.max(1, camera.position.distanceTo(controls.target) / 2.2) : 1;
  const occlusion=liveOcclusion()>0;
  u.uK.value = NEAR_LIGHT.post; u.uAo.value = occlusion?GROUND.ao:0; u.uRadius.value = GROUND.radius * wide; u.uContact.value = occlusion?GROUND.contact * Math.min(1, NEAR_LIGHT.shadow):0; u.uReach.value = GROUND.reach * wide; u.uThick.value = GROUND.thick;
  u.uShade.value.fromArray(GROUND.shade); u.uRange.value = GROUND.range; u.uPivot.value = GROUND.pivot; u.uColour.value = GROUND.colour;
  if (u.uSky) { // (WebGPU's pass only: the sun's own depth picture)
    const map = sun.shadow.map, cam = sun.shadow.camera, on = ART.model && !!map?.depthTexture && sun.castShadow && SUN_SOFT.built;
    SUN_DEPTH.set(on ? map.depthTexture : null);
    u.uSky.value = on && occlusion ? GROUND.sky : 0;
    if (u.uSky.value === 0) return; // only this branch of the shader reads the shadow uniforms
    // (12-09, b5-shadow: the reach grows with the view's distance as the square root of `wide`, up to skyFar, so from the
    // middle distance a village or a wood's edge gathers one soft pool and the reach stays a few of the sun picture's cells)
    u.uSkyReach.value = GROUND.skyReach * Math.min(GROUND.skyFar, Math.sqrt(wide));
    u.uViewToWorld.value.copy(camera.matrixWorld); updateSkyShadowMatrix(u,sun.shadow.matrix);
    u.uSunRes.value = sun.shadow.mapSize.x; u.uSunWide.value = cam.right - cam.left; u.uSunDeep.value = cam.far - cam.near;
  }
}
class GroundPass {
  constructor() {
    this.target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false });
    this.material = new THREE.ShaderMaterial({
      uniforms: { tColor: { value: null }, tDepth: { value: null }, uProj: { value: new THREE.Matrix4() }, uInvProj: { value: new THREE.Matrix4() }, uSun: { value: new THREE.Vector3(0, 1, 0) },
        uPx: { value: new THREE.Vector2() }, uK: { value: 0 }, uAo: { value: 0 }, uRadius: { value: 0 }, uContact: { value: 0 }, uReach: { value: 0 }, uThick: { value: 1 }, uShade: { value: new THREE.Vector3() },
        uRange: { value: 0 }, uPivot: { value: .3 }, uColour: { value: 1 }, tDark: { value: null }, tContact: { value: null } },
      vertexShader: VERT,
      fragmentShader: `varying vec2 vUv; uniform sampler2D tColor, tDepth, tDark, tContact; uniform mat4 uProj, uInvProj; uniform vec3 uSun, uShade; uniform vec2 uPx;
        uniform float uK, uAo, uRadius, uContact, uReach, uThick, uRange, uPivot, uColour;
        float ign( vec2 p ) { return fract( 52.9829189 * fract( dot( p, vec2( .06711056, .00583715 ) ) ) ); }
        vec3 at( vec2 uv ) { vec4 p = uInvProj * vec4( uv * 2. - 1., texture2D( tDepth, uv ).x * 2. - 1., 1. ); return p.xyz / p.w; } // in the camera's space
        #if defined( GROUND_RESOLVE ) || defined( GROUND_AO_RESOLVE )
        vec2 resolveDark( vec2 uv, float z, float tolerance ) {
          ivec2 sz = textureSize( tDark, 0 );
          vec2 p = uv * vec2( sz ) - .5, f = fract( p ); ivec2 base = ivec2( floor( p ) );
          float dark = 0., weight = 0.;
          for ( int y = 0; y < 2; y++ ) for ( int x = 0; x < 2; x++ ) {
            ivec2 o = ivec2( x, y ); vec2 d = texelFetch( tDark, clamp( base + o, ivec2( 0 ), sz - 1 ), 0 ).rg;
            vec2 b = mix( 1. - f, f, vec2( o ) );
            // Resolve only from the same approximate surface, not across silhouettes.
            float t = abs( z - d.y ) / tolerance;
            float w = b.x * b.y * max( 0., 1. - t );
            #ifdef GROUND_AO_RESOLVE
            if ( d.y <= 0. ) w = 0.;
            #endif
            dark += w * d.x; weight += w;
          }
          return vec2( dark / max( weight, 1e-4 ), weight );
        }
        #endif
        #if defined( GROUND_AO_GUIDE ) || defined( GROUND_CONTACT_ONLY ) || defined( GROUND_AO_COMPOSE )
        vec2 octSign( vec2 v ) { return mix( vec2( -1. ), vec2( 1. ), greaterThanEqual( v, vec2( 0. ) ) ); }
        vec2 packNormal( vec3 n ) {
          n /= max( dot( abs( n ), vec3( 1. ) ), 1e-5 );
          return n.z >= 0. ? n.xy : ( 1. - abs( n.yx ) ) * octSign( n.xy );
        }
        vec3 unpackNormal( vec2 p ) {
          vec3 n = vec3( p, 1. - abs( p.x ) - abs( p.y ) );
          n.xy -= max( 0., -n.z ) * octSign( n.xy );
          return normalize( n );
        }
        #endif
        #ifdef GROUND_AO_COMPOSE
        float bilateralAO( vec2 uv, float z, vec3 n ) {
          ivec2 sz = textureSize( tDark, 0 );
          vec2 p = uv * vec2( sz ) - .5, f = fract( p ); ivec2 base = ivec2( floor( p ) );
          float occlusion = 0., total = 0.;
          float invTolerance = 1. / max( z * .0015, z * ( 6. * uPx.y / uProj[ 1 ][ 1 ] ) );
          for ( int y = 0; y < 2; y++ ) for ( int x = 0; x < 2; x++ ) {
            ivec2 o = ivec2( x, y );
            vec4 a = texelFetch( tDark, clamp( base + o, ivec2( 0 ), sz - 1 ), 0 );
            vec2 b = mix( 1. - f, f, vec2( o ) );
            float depthMatch = max( 0., 1. - abs( z - a.y ) * invTolerance );
            float normalMatch = clamp( ( dot( n, unpackNormal( a.zw ) ) - .65 ) / .3, 0., 1. );
            float w = b.x * b.y * depthMatch * normalMatch;
            occlusion += a.x * w; total += w;
          }
          // If a thin surface has no matching sample, fade AO to zero rather
          // than copying it across the edge or re-running its ray kernel here.
          return occlusion / max( total, .15 );
        }
        #else
        float cornerAt( vec2 uv, vec3 p, vec3 n, float toUv, float jit ) {
          if ( uAo == 0. ) return 0.;
          float occ = 0.;
          for ( int i = 0; i < ${AO_TAPS}; i ++ ) {
            float fi = float( i ), a = ( fi + jit ) * 2.39996323, rr = sqrt( ( fi + .5 ) / ${AO_TAPS}. ) * uRadius;
            vec3 v = at( uv + vec2( cos( a ) * uPx.x / uPx.y, sin( a ) ) * rr * toUv ) - p; float len = length( v ) + 1e-6;
            occ += max( 0., dot( n, v ) / len - .18 ) * ( 1. - smoothstep( uRadius, uRadius * 2.5, len ) );
          }
          return min( 1., occ / ${AO_TAPS}. * 2.2 ) * uAo;
        }
        #endif
        void main() {
          vec2 uv = vUv;
          #if defined( GROUND_AO_HALF ) || defined( GROUND_AO_GUIDE )
          uv = ( floor( uv / uPx ) + .5 ) * uPx; // use a real full-size depth texel, not the boundary between them
          #endif
          vec4 c = texture2D( tColor, uv );
          if ( !( c.r == c.r && c.g == c.g && c.b == c.b && c.a == c.a ) ) { gl_FragColor = vec4( 0. ); return; }
          vec3 col = c.rgb / max( c.a, 1e-4 ); float dark = 0.;
          #ifdef GROUND_AO_COMPOSE
          vec4 contact = texture2D( tContact, uv );
          if ( contact.y > 0. && c.a > 0. ) {
            float corner = bilateralAO( uv, contact.y, unpackNormal( contact.zw ) );
            dark = uK * ( 1. - ( 1. - corner ) * ( 1. - contact.x ) );
          }
          #else
          float z = 0.; vec2 guide = vec2( 0. );
          if ( texture2D( tDepth, uv ).x < 1. && c.a > 0. ) {
            #ifdef GROUND_RESOLVE
            z = -at( uv ).z;
            dark = resolveDark( uv, z, max( z * .015, .002 ) ).x;
            #else
            vec3 P = at( uv ), r = at( uv + vec2( uPx.x, 0. ) ) - P, l = P - at( uv - vec2( uPx.x, 0. ) ), u = at( uv + vec2( 0., uPx.y ) ) - P, d = P - at( uv - vec2( 0., uPx.y ) );
            vec3 n = normalize( cross( abs( r.z ) < abs( l.z ) ? r : l, abs( u.z ) < abs( d.z ) ? u : d ) ); // the surface's facing, from the smoother side of each edge
            z = - P.z;
            #if defined( GROUND_AO_GUIDE ) || defined( GROUND_CONTACT_ONLY )
            guide = packNormal( n );
            #endif
            #if defined( GROUND_AO_HALF ) || defined( GROUND_AO_GUIDE )
            float jit = ign( uv / uPx );
            #elif defined( GROUND_HALF )
            float jit = ign( floor( uv / uPx ) + .5 );
            #else
            float jit = ign( gl_FragCoord.xy );
            #endif
            float depth = z, toUv = uProj[ 1 ][ 1 ] / depth * .5, pixel = depth / ( uProj[ 1 ][ 1 ] * .5 ) * uPx.y;
            #if defined( GROUND_AO_HALF ) || defined( GROUND_AO_GUIDE )
            dark = cornerAt( uv, P, n, toUv, jit );
            #else
            #ifndef GROUND_CONTACT_ONLY
            float corner;
            #ifdef GROUND_AO_RESOLVE
            // At a rail, silhouette or wall foot the adjacent slopes disagree.
            // Retain the original full-resolution AO there, or when no nearby
            // low-resolution sample belongs to this surface.
            float jump = max( abs( r.z - l.z ), abs( u.z - d.z ) );
            float tolerance = max( pixel * 3., z * .0015 );
            if ( jump > max( pixel * 2., z * .001 ) ) corner = cornerAt( uv, P, n, toUv, jit );
            else {
              vec2 ao = resolveDark( uv, z, tolerance );
              corner = ao.y < .15 ? cornerAt( uv, P, n, toUv, jit ) : ao.x;
            }
            #else
            corner = cornerAt( uv, P, n, toUv, jit );
            #endif
            #endif
            // The contact ray always uses the original full-resolution depth,
            // normal, jitter, bias and step count in the split path.
            float shadow = 0., facing = smoothstep( .02, .3, dot( n, uSun ) );
            if ( facing > 0.${FIRST_CONTACT ? ' && uContact != 0.' : ''} ) {
              vec3 from = P + n * pixel * 1.5;
              for ( int i = 0; i < ${SUN_STEPS}; i ++ ) {
                float t = ( float( i ) + jit ) / ${SUN_STEPS}.; vec3 q = from + uSun * t * uReach; vec4 s = uProj * vec4( q, 1. ); vec2 uv = s.xy / s.w * .5 + .5;
                if ( uv.x < 0. || uv.x > 1. || uv.y < 0. || uv.y > 1. ) break;
                float over = at( uv ).z - q.z; // above 0: what is drawn there is nearer the camera than the ray
                if ( over > pixel * 1.2 && over < uReach * uThick ) ${FIRST_CONTACT ? '{ shadow = 1. - t * .75; break; }' : 'shadow = max( shadow, 1. - t * .75 );'}
              }
            }
            #ifdef GROUND_CONTACT_ONLY
            dark = shadow * facing * uContact;
            #else
            dark = uK * ( 1. - ( 1. - corner ) * ( 1. - shadow * facing * uContact ) );
            #endif
            #endif
            #endif
          }
          #if defined( GROUND_AO_GUIDE ) || defined( GROUND_CONTACT_ONLY )
          gl_FragColor = vec4( dark, z, guide ); return;
          #endif
          #if defined( GROUND_HALF ) || defined( GROUND_AO_HALF )
          gl_FragColor = vec4( dark, z, 0., 1. ); return;
          #endif
          #endif
          col *= mix( vec3( 1. ), uShade, dark );
          // a gentler range: brightness drawn toward the middle, the colour kept; the darks take a little of the sky
          float lum = dot( col, vec3( .2126, .7152, .0722 ) );
          col *= mix( 1., pow( max( lum, 1e-3 ) / uPivot, - uRange ), uK );
          lum = dot( col, vec3( .2126, .7152, .0722 ) );
          col = mix( vec3( lum ), col, mix( 1., uColour, uK ) );
          col += vec3( .016, .0128, .0078 ) * uK * ( 1. - smoothstep( 0., .25, lum ) ); // (the darks take a little of the warm bounce, art.js MODEL_LIGHT.indirect; until 12-09 a little blue sky)
          gl_FragColor = vec4( col * c.a, c.a );
        }` });
    this.quad = new FullScreenQuad(this.material);
  }
  setSize(w, h) {
    this.target.setSize(w, h); this.contact?.setSize(w, h); this.half?.setSize(Math.ceil(w / 2), Math.ceil(h / 2));
    this.material.uniforms.uPx.value.set(1 / w, 1 / h);
  }
  render(renderer, color, depth, out, mode = '') {
    const u = this.material.uniforms; u.tColor.value = color; u.tDepth.value = depth;
    updateGroundUniforms(u);
    if (!mode) { this.quad.material = this.material; renderer.setRenderTarget(out); this.quad.render(renderer); return; }
    if (!this.half) {
      this.half = new THREE.WebGLRenderTarget(Math.ceil(this.target.width / 2), Math.ceil(this.target.height / 2), { type: THREE.HalfFloatType, depthBuffer: false });
      const variant = define => {
        const material = this.material.clone(); material.defines = { [define]: 1 }; material.uniforms = u;
        return material;
      };
      if (mode === 'separate') {
        this.contact = new THREE.WebGLRenderTarget(this.target.width, this.target.height, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
        this.contactOnly = variant('GROUND_CONTACT_ONLY');
        this.estimate = variant('GROUND_AO_GUIDE');
        this.resolve = variant('GROUND_AO_COMPOSE');
      } else {
        this.estimate = variant(mode === 'split' ? 'GROUND_AO_HALF' : 'GROUND_HALF');
        this.resolve = variant(mode === 'split' ? 'GROUND_AO_RESOLVE' : 'GROUND_RESOLVE');
      }
    }
    if (this.contact) {
      this.quad.material = this.contactOnly; renderer.setRenderTarget(this.contact); this.quad.render(renderer);
      u.tContact.value = this.contact.texture;
    }
    this.quad.material = this.estimate; renderer.setRenderTarget(this.half); this.quad.render(renderer);
    u.tDark.value = this.half.texture;
    this.quad.material = this.resolve; renderer.setRenderTarget(out); this.quad.render(renderer);
  }
}

// The close-view lens (cozy-lens.js LensPass) draws the scene into its own target, with depth, and blurs it. Here its
// drawing is kept and the grounding is put between the two: scene → grounding → blur. With the lens itself at rest
// (no blur to make) the grounded picture goes straight on.
// What the lens pass draws as "the scene". scene-switch.js sets fn while a scene shows, and draws the map's far side, its near
// ground and the scene one over the other into this one picture, so the grounding, the blur and the film run once a frame.
export const SCENE_DRAW = { fn: null };
const POST_PARAMS = new URLSearchParams(globalThis.location?.search || '');
const STREET_POST = POST_PARAMS.get('streetpost') !== 'off';
// Experimental: separate keeps the contact ray full-size and resolves AO without
// a full-resolution AO fallback. The original full pass stays the default.
const GROUND_MODE = POST_PARAMS.get('streetground');
const LOW_GROUND = ['half', 'split', 'separate'].includes(GROUND_MODE) ? GROUND_MODE : '';
export const fastStreetPost = () => STREET_POST && !!SCENE_DRAW.fn;
export function groundLens(lensPass) {
  const ground = new GroundPass(), setSize = lensPass.setSize.bind(lensPass), own = lensPass.target.texture;
  lensPass.setSize = (w, h) => { setSize(w, h); ground.setSize(w, h); };
  lensPass.render = function (renderer, writeBuffer) {
    const blur = !!liveDof() && LENS.amount > .002, grounded = NEAR_LIGHT.post > .002, out = this.renderToScreen ? null : writeBuffer;
    this.update();
    renderer.setRenderTarget(this.target); renderer.clear(); if (SCENE_DRAW.fn) { SCENE_DRAW.fn(renderer, this.scene, this.camera); this.update(); } else renderer.render(this.scene, this.camera); // (update again: the depth left is the last part's, measured with its near and far)
    if (grounded) ground.render(renderer, own, this.target.depthTexture, blur ? ground.target : out, fastStreetPost() ? LOW_GROUND : '');
    if (blur) this.renderBlur(renderer, grounded ? ground.target.texture : own, out, fastStreetPost());
    else if (!grounded) { this.material.uniforms.aperture.value=0; this.renderBlur(renderer,own,out,fastStreetPost()); }
  };
  return ground;
}

// ---------- each frame ----------
let frame = 0;
export function nearLightFrame() {
  uNearLight.value = NEAR_LIGHT.amount; uNearShade.value.fromArray(GROUND.groundShade);
  if (NEAR_LIGHT.on && frame++ % 30 === 0) applyNearLight(); // houses and trees are built as the map is used
}
