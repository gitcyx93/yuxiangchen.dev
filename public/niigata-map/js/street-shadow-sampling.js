// Keep Three's comparison sampler, tap count, bias and disk radius. The
// original evaluates sin/cos for each tap; constant disk vectors need only
// one rotation per pixel. The two patterns differ only by floating-point
// rounding, so keep this opt-in until it passes a native pixel comparison.
export function rotateShadowDisk(chunk) {
  const start = chunk.indexOf('float getShadow( sampler2DShadow shadowMap,');
  const end = chunk.indexOf('#elif defined( SHADOWMAP_TYPE_VSM )', start);
  if (start < 0 || end < 0) throw new Error('Unrecognized PCF shader chunk');
  let pcf = chunk.slice(start, end);
  const stable = 'float phi = 0.0;';
  const original = pcf.includes(stable) ? stable : 'float phi = interleavedGradientNoise( gl_FragCoord.xy ) * PI2;';
  if (!pcf.includes(original)) throw new Error('Unrecognized PCF rotation');
  pcf = pcf.replace('float shadow = 1.0;', 'if ( shadowIntensity == 0.0 ) return 1.0;\n\t\t\tfloat shadow = 1.0;');
  pcf = pcf.replace(original, `${original}\n\t\t\t\tfloat diskCos = cos( phi ), diskSin = sin( phi );\n\t\t\t\tmat2 diskRotation = mat2( diskCos, diskSin, -diskSin, diskCos );`);
  for (let i = 0; i < 5; i++) {
    const tap = `vogelDiskSample( ${i}, 5, phi )`;
    if (!pcf.includes(tap)) throw new Error(`Unrecognized PCF tap ${i}`);
    const angle = i * 2.399963229728653, r = Math.sqrt((i + .5) / 5);
    pcf = pcf.replace(tap, `( diskRotation * vec2( ${(r * Math.cos(angle)).toFixed(12)}, ${(r * Math.sin(angle)).toFixed(12)} ) )`);
  }
  return chunk.slice(0, start) + pcf + chunk.slice(end);
}
