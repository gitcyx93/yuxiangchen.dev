// The sky, the sun and the moon, and the light they put into the sky around them (daytime.js moves them).
// One shell around the camera, drawn before everything else that is see-through, behind the land. When a view shows
// the sky (12-16) it is the sky's own colour too, opaque (sky-nodes.js); before that the sky was the page's gradient
// behind the canvas, and in a close view a second shell (createSkyBackdrop, below, no longer drawn). On it, where you look,
//   · the sun: a clean disc as a poster draws it, pale gold when high, larger and red as it nears the horizon, in its glow
//   · the glow along the horizon on the sun's side at sunrise and sunset, staying a while after the sun has gone under
//   · the moon: a ball lit from where the sun is, so its phase and the side its bright edge faces come out by
//     themselves; the dark part shows faintly at night (earthshine) and not at all by day; its seas; its halo
// Hills in front hide them; the haze does not touch them.
import * as THREE from 'three';
import { createSkyDomeNodeMaterial, createSkyBackdropNodeMaterial } from './sky-nodes.js';

// nodes:false keeps the original shader available for visual migration checks.
export function createSkyDome({ nodes = true } = {}) {
  const uniforms = {
    uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunColour: { value: new THREE.Color(1, .95, .8) },
    uSunGlow: { value: new THREE.Color(1, .8, .5) }, uSun: { value: 1 }, uSunSize: { value: .02 },
    uHorizon: { value: new THREE.Color(0, 0, 0) }, uHorizonDir: { value: new THREE.Vector2(1, 0) },
    uMoonDir: { value: new THREE.Vector3(0, 1, 0) }, uMoonLight: { value: new THREE.Vector3(0, 0, 1) },
    uMoon: { value: 0 }, uMoonSize: { value: .018 }, uEarthshine: { value: 0 }, uMoonHalo: { value: 0 },
    // the sky behind them, when a view shows it (12-16: sky-nodes.js; the WebGL shader below is frozen and leaves it out)
    uSky: { value: 0 }, uSkyTop: { value: new THREE.Color(.2, .45, .8) }, uSkyHorizon: { value: new THREE.Color(.8, .85, .9) },
  };
  const material = nodes ? createSkyDomeNodeMaterial(uniforms) : new THREE.ShaderMaterial({
    uniforms, side: THREE.BackSide, transparent: true, depthWrite: false, fog: false, toneMapped: false,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, // colour already times alpha
    vertexShader: `varying vec3 vDir;
      void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1. ); }`,
    fragmentShader: `varying vec3 vDir;
      uniform vec3 uSunDir, uSunColour, uSunGlow, uHorizon, uMoonDir, uMoonLight;
      uniform vec2 uHorizonDir;
      uniform float uSun, uSunSize, uMoon, uMoonSize, uEarthshine, uMoonHalo;
      void main() {
        vec3 d = normalize( vDir );
        vec3 c = vec3( 0. ); float a = 0.;

        // the glow along the horizon toward the sun: widest and brightest right at the horizon, on the sun's side
        float toward = dot( normalize( d.xz + vec2( 1e-5 ) ), uHorizonDir ) * .5 + .5;
        float low = exp( - max( d.y, 0. ) / .075 );
        vec3 horizon = uHorizon * low * ( .25 * toward + .75 * pow( toward, 6. ) );
        c += horizon; a += max( horizon.r, max( horizon.g, horizon.b ) ) * .8;

        // the sun
        float sa = acos( clamp( dot( d, uSunDir ), -1., 1. ) ), sw = fwidth( sa ) + 1e-5;
        float glow = .5 * exp( - sa / ( uSunSize * 1.5 ) ) + .2 * exp( - sa / ( uSunSize * 6. ) );
        float disc = 1. - smoothstep( uSunSize - sw, uSunSize + sw, sa );
        // (a paler middle and a deeper rim: the disc reads as a ball of light, not a sticker)
        vec3 face = mix( uSunColour, min( uSunColour * 1.12 + .08, vec3( 1. ) ), 1. - smoothstep( 0., uSunSize, sa ) );
        c = mix( c + uSunGlow * glow * uSun, face, disc * uSun );
        a = mix( min( a + glow * uSun * .85, 1. ), 1., disc * uSun );

        // the moon: a ball at uMoonDir, lit along uMoonLight
        vec3 right = normalize( cross( vec3( 0., 1., 0. ), uMoonDir ) ), up = cross( uMoonDir, right );
        vec2 p = vec2( dot( d, right ), dot( d, up ) ) / uMoonSize;
        float r = length( p ), mw = fwidth( r ) + 1e-5, ahead = step( 0., dot( d, uMoonDir ) );
        float ma = acos( clamp( dot( d, uMoonDir ), -1., 1. ) );
        float halo = uMoonHalo * ( .3 * exp( - ma / ( uMoonSize * 2.2 ) ) + .12 * exp( - ma / ( uMoonSize * 7. ) ) );
        c += vec3( .78, .85, 1. ) * halo; a = min( a + halo * .8, 1. );
        float ball = ( 1. - smoothstep( 1. - mw, 1. + mw, r ) ) * ahead * uMoon;
        if ( ball > 0. ) {
          vec3 n = p.x * right + p.y * up - sqrt( max( 1. - r * r, 0. ) ) * uMoonDir;
          float lit = smoothstep( -.03, .05, dot( n, uMoonLight ) );
          float seas = 0.; // a few soft seas on its face
          seas = max( seas, 1. - smoothstep( .24, .32, distance( p, vec2( -.33, .33 ) ) ) );
          seas = max( seas, 1. - smoothstep( .15, .22, distance( p, vec2( .4, .07 ) ) ) );
          seas = max( seas, 1. - smoothstep( .18, .25, distance( p, vec2( -.13, -.4 ) ) ) );
          seas = max( seas, 1. - smoothstep( .08, .14, distance( p, vec2( .27, .6 ) ) ) );
          vec3 bright = mix( vec3( .97, .95, .88 ), vec3( .84, .83, .79 ), seas ) * ( .9 + .1 * sqrt( max( 1. - r * r, 0. ) ) );
          vec3 dark = mix( vec3( .2, .25, .42 ), vec3( .16, .2, .36 ), seas );
          float ka = mix( uEarthshine, 1., lit ) * ball;
          c = mix( c, mix( dark, bright, lit ), ka ); a = mix( a, 1., ka );
        }
        gl_FragColor = vec4( c, clamp( a, 0., 1. ) );
      }`
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), material);
  mesh.renderOrder = -2; mesh.frustumCulled = false;
  return { mesh, uniforms };
}

// The sky of a close view (scene.js NEAR_LIGHT.amount; 0 on the open map, where nothing of it is drawn). From above
// the sky behind the map is the page's gradient (CSS), laid out on the screen; a close view looks low across the land
// toward the horizon, and there that gradient met the far land at whatever height of the screen it happened to be,
// in another colour than the haze (and outside the close view's tone curve), so the far hills stood as pale cut-outs.
// Here the sky is drawn on the shell around the camera instead, by how high you look: the haze's own colour at the
// horizon, so the far land melts into it, rising to the top colour of the page's gradient, with a few soft clouds.
// It is drawn behind the stars and the sun and moon (renderOrder), and only where nothing else is.
// (the uniforms are made at once, for daytime.js to keep up to date; the mesh only on the first close view: a material
// made at start-up shifts the ids every later material gets, and with them the drawing order of things that lie at the
// same depth, so the open map would come out a few pixels different)
export function skyBackdropUniforms() {
  return {
    uTop: { value: new THREE.Color(.4, .6, .85) }, uHorizon: { value: new THREE.Color(.8, .85, .9) },
    uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunGlow: { value: new THREE.Color(1, .8, .5) },
    uAmount: { value: 0 }, uClouds: { value: 1 }
  };
}
export function createSkyBackdrop(uniforms, { nodes = true } = {}) {
  const material = nodes ? createSkyBackdropNodeMaterial(uniforms) : new THREE.ShaderMaterial({
    uniforms, side: THREE.BackSide, transparent: true, depthWrite: false, fog: false, toneMapped: false,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    vertexShader: `varying vec3 vDir;
      void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1. ); }`,
    fragmentShader: `varying vec3 vDir; uniform vec3 uTop, uHorizon, uSunDir, uSunGlow; uniform float uAmount, uClouds;
      float sh( vec2 p ) { vec3 q = fract( vec3( p.xyx ) * vec3( .1031, .1030, .0973 ) ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.x + q.y ) * q.z ); }
      float sn( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3. - 2. * f );
        return mix( mix( sh( i ), sh( i + vec2( 1, 0 ) ), f.x ), mix( sh( i + vec2( 0, 1 ) ), sh( i + vec2( 1, 1 ) ), f.x ), f.y ); }
      float fbm( vec2 p ) { float a = 0., w = .5; for ( int i = 0; i < 5; i ++ ) { a += sn( p ) * w; p = p * 2.03 + 3.1; w *= .5; } return a; }
      void main() {
        vec3 d = normalize( vDir ); float h = d.y;
        // the haze colour at and below the horizon, the top colour higher up
        vec3 c = mix( uHorizon, uTop, pow( smoothstep( -.01, .55, h ), .75 ) );
        // a little of the sun's warmth in the sky on its side, low down
        float s = max( dot( d, uSunDir ), 0. );
        c += uSunGlow * ( pow( s, 5. ) * .07 ) * ( 1. - smoothstep( 0., .5, h ) );
        // soft cumulus on a dome, thinning toward the zenith and melting into the haze at the horizon
        if ( h > 0. && uClouds > 0. ) {
          vec2 uv = d.xz / ( h + .12 ) * 1.4;
          float n = fbm( uv + vec2( 4.1, 1.7 ) ), m = smoothstep( .52, .8, n ) * smoothstep( .02, .16, h ) * ( 1. - smoothstep( .5, .9, h ) );
          float lit = clamp( .6 + ( fbm( uv + normalize( uSunDir.xz + 1e-4 ) * .08 + vec2( 4.1, 1.7 ) ) - n ) * -6. + s * .3, 0., 1. );
          vec3 cloud = mix( mix( uHorizon, uTop, .3 ) * .94, mix( uHorizon, vec3( 1. ), .6 ) * mix( vec3( 1. ), uSunGlow, .15 ) * 1.04, lit );
          c = mix( c, cloud, m * .8 * uClouds );
        }
        gl_FragColor = vec4( c * uAmount, uAmount );
      }`
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), material);
  mesh.renderOrder = -4; mesh.frustumCulled = false; mesh.visible = false;
  return { mesh, uniforms };
}
