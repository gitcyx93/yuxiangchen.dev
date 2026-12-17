// Shared field material inputs. The ordinary map owns its paint and layered rice;
// the historic paddy builder is not needed to initialize either.
import { Vector4 } from 'three';
import { NEAR_SCENE_GLSL } from './near-scenes.js';

export const FIELD_FORM = Object.freeze({ reach: Object.freeze([.8, 1.15]), cropRow: .012, riceTall: .0064 });
export const FIELD_NEAR = { value: new Vector4(0, 0, 0, 0) }; // target x/z, table-top paint, retired clump mask
export const FIELD_NEAR_GLSL = `${NEAR_SCENE_GLSL}
uniform vec4 uFieldNear;
float fieldHash( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
float fieldNoise( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3. - 2. * f );
  return mix( mix( fieldHash( i ), fieldHash( i + vec2( 1., 0. ) ), f.x ), mix( fieldHash( i + vec2( 0., 1. ) ), fieldHash( i + vec2( 1., 1. ) ), f.x ), f.y ); }
float fieldNearMask( vec2 place ) { return uFieldNear.w * nearScene( place ) * ( 1. - smoothstep( ${FIELD_FORM.reach[0].toFixed(3)}, ${FIELD_FORM.reach[1].toFixed(3)}, distance( place, uFieldNear.xy ) ) ); }
`;
