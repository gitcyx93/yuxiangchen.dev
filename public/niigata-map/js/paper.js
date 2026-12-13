// The land the map has not painted is a printed paper map (user 11-26): beyond Niigata's border (ground.js) and the rest
// of Japan around the region (tabletop.js), the same paper, so the two meet without a seam.
// Why paper: what was there read smeared — a height grid of 1.75 × 2.2 km a cell beyond the border, smoothed, lit as a
// solid — and every veil laid over it read as a blur, as dirt, or as snow. Paper does not depend on the light or on how
// coarse the heights are: its colour is a tint per height band, its contour lines are drawn per pixel from the height,
// so they stay sharp at any zoom. It is lit flat, by the day's light only.
//   interval: height units between contours (.45 ≈ 160 m); index: every how many a heavier line and a new tint
//   line / indexLine: their widths in pixels; tints: low → high (sRGB), as on a topographic map; ink: the contours
//   shade: the cartographer's hillshade (from the north-west, whatever the sun does); light: how bright the paper sits
//   border: the prefecture's line; water: lakes; clearOfAir: how much of the distance haze the paper keeps off
// (user 11-26: bright, it stood out beside the painted land; toned down and fogged it went grey and dull. Now an old
// matte parchment: warm, never loud, with the mottling and fibres of real paper, and the height tints only a gentle
// warming of it; inkStrength: how dark the lines and the index lines print; mottle / fibre: how much of each)
export const PAPER = Object.freeze({ interval: .45, index: 4, line: 1.1, indexLine: 1.8, shade: .14, light: 1.12, clearOfAir: .7,
  inkStrength: [.32, .5], mottle: .09, fibre: .035,
  tints: [[.86, .84, .70], [.90, .85, .71], [.89, .82, .67], [.86, .78, .63], [.84, .77, .66], [.89, .85, .76]],
  ink: [.5, .36, .24], border: [.52, .34, .42], water: [.68, .78, .78] });

const lin = c => `vec3( ${c.map(v => Math.pow(v, 2.2).toFixed(4)).join(', ')} )`;
// paperAt( height above the land's surface, world normal, world xz ): the paper's colour there, linear, before the light
export const PAPER_GLSL = /* glsl */`
float paperHash( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
float paperNoise( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3. - 2. * f );
  return mix( mix( paperHash( i ), paperHash( i + vec2( 1., 0. ) ), f.x ), mix( paperHash( i + vec2( 0., 1. ) ), paperHash( i + vec2( 1., 1. ) ), f.x ), f.y ); }
vec3 paperAt( float hm, vec3 wn, vec2 xz ) {
  hm = max( hm, 0. );
  // elevation tints, stepping at the index contours as a printed map does (a narrow blend, so they never flicker)
  float x = hm / ${PAPER.interval.toFixed(3)}, band = x / ${PAPER.index.toFixed(1)}, bi = floor( band ), bf = fract( band );
  vec3 tints[6] = vec3[6]( ${PAPER.tints.map(lin).join(', ')} );
  float bw = max( fwidth( band ) * 1.5, .02 );
  vec3 paper = mix( tints[ int( clamp( bi, 0., 5. ) ) ], tints[ int( clamp( bi + 1., 0., 5. ) ) ], smoothstep( 1. - bw, 1., bf ) );
  // a light cartographer's hillshade: from the north-west, whatever the sun is doing
  vec3 L = normalize( vec3( -1., 1.6, -1. ) );
  paper *= 1. + ${PAPER.shade.toFixed(2)} * ( clamp( dot( normalize( wn ), L ), 0., 1. ) / L.y - 1. );
  // the contours: thin lines every interval, a heavier one every index; a fixed width in pixels, faded where they would
  // crowd closer than a few pixels (on steep ground from afar) so they never turn to a grey smear
  float fw = max( fwidth( x ), 1e-4 ), f = fract( x ), dl = min( f, 1. - f ) / fw;
  float isIndex = 1. - step( .5, abs( mod( floor( x + .5 ), ${PAPER.index.toFixed(1)} ) ) );
  float lw = mix( ${PAPER.line.toFixed(2)}, ${PAPER.indexLine.toFixed(2)}, isIndex );
  float line = clamp( lw * .5 - dl + .5, 0., 1. ) * ( 1. - smoothstep( .18, .4, fw ) * ( 1. - isIndex * .6 ) ) * smoothstep( .05, .2, hm );
  paper = mix( paper, ${lin(PAPER.ink)}, line * mix( ${PAPER.inkStrength[0].toFixed(2)}, ${PAPER.inkStrength[1].toFixed(2)}, isIndex ) );
  // parchment: broad soft mottling (old stains, a few units across), then long faint fibres, then a fine grain; matte, so
  // only the colour varies, never a shine
  float mott = paperNoise( xz * .21 ) * .55 + paperNoise( xz * .63 + 7.1 ) * .3 + paperNoise( xz * 2.3 + 3.7 ) * .15;
  vec2 fq = mat2( .94, .34, -.34, .94 ) * xz;
  float fib = paperNoise( vec2( fq.x * 3., fq.y * 38. ) ) * .6 + paperNoise( vec2( fq.x * 7., fq.y * 90. ) + 5. ) * .4;
  paper *= 1. - ${PAPER.mottle.toFixed(3)} * smoothstep( .35, .8, mott );
  paper *= 1. + ( fib - .5 ) * ${PAPER.fibre.toFixed(3)} * 2.;
  return paper * ( 1. + ( paperNoise( xz * 61. ) - .5 ) * .03 );
}
const vec3 PAPER_WATER = ${lin(PAPER.water)}, PAPER_BORDER = ${lin(PAPER.border)};
`;
