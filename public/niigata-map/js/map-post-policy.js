export const DAY_BLOOM_FLOOR = .02;
// WebGL's fused canvas pass has no implicit target colour space in r186.
// Use explicit sRGB (2) to match WebGPU; 1 restores the legacy canvas output.
const WEBGL_CANVAS_ENCODING = 2;

export function lensBloom(amount, bloom, grade, { street = false, allowSkip = true } = {}) {
  const strength = amount * bloom;
  // Only the layered street view, and only in full daylight. Dusk and night
  // keep the highlight pyramid even when the lens is just coming into view.
  return { strength, enabled: amount > .002 && bloom > 0 && (!street || !allowSkip || grade !== 0 || strength >= DAY_BLOOM_FLOOR) };
}

export function finishLens({ lens, fast, grade, offscreen, srgb, fuse }) {
  const direct = lens && (fast || (fuse && srgb));
  const gradeEnabled = !direct || grade !== 0;
  // Offscreen Scene overlays consume display-encoded premultiplied color, not
  // the linear color ShaderMaterial would normally write into a target.
  const encoding = direct ? (offscreen ? 2 : WEBGL_CANVAS_ENCODING) : 0;
  return { gradeEnabled, outputEnabled: !direct, filmOutput: gradeEnabled ? 0 : encoding, gradeOutput: gradeEnabled ? encoding : 0 };
}

// Native canvas presentation transfers straight colour in Three's RenderOutputNode.
// Offscreen overlays instead require a texture already encoded for display.
export function nativePostPlan(lens, grade, offscreen) {
  const night = lens ? grade !== 0 : grade >= .002;
  const colour = lens ? ['film', ...(night ? ['night'] : [])] : [...(night ? ['night'] : []), 'tone'];
  // Keep both night chains on the original presentation path, even when tone is last.
  return { colour, encoding: offscreen ? 2 : 0, directToScreen: !offscreen && !night };
}

export const MAP_OUTPUT_GLSL = /* glsl */`
vec4 mapOutput( vec4 color, int encoding ) {
  if ( encoding == 0 ) return color;
  vec4 straight = vec4( color.rgb / max( color.a, 1e-4 ), color.a );
  return vec4( ( encoding == 2 ? sRGBTransferOETF( straight ) : linearToOutputTexel( straight ) ).rgb * color.a, color.a );
}`;
