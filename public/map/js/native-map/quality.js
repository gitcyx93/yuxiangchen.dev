import { QUALITY_BUILD, QUALITY_PRESETS } from '../quality.js';

// Native's three forest tiers are solid / crossed / single card, not Three's
// spatial grouping cells. Use the same active level budget, preferring the
// cheapest tier when the preferred representation was disabled.
export function nativeForestTierMask(preset=QUALITY_BUILD) {
  return 4 | (preset.forestLevels.length>=2?1:0) | (preset.forestLevels.length>=3?2:0);
}

export function nativeForestGeometry(preset=QUALITY_BUILD) {
  return {crownSides:preset.treeCone,trunkSides:preset.treeTrunk};
}

// Native houses have a short PCF kernel, not Three's blocker search. Scale
// its existing sample budget relative to the very same preset table.
export function nativeHouseShadowTaps(preset=QUALITY_BUILD) {
  return Math.max(1,Math.round(3*preset.shadowTaps/QUALITY_PRESETS.high.shadowTaps));
}

export function writeNativeHouseShadowQuality(out,radius,width,height,preset=QUALITY_BUILD) {
  out[20]=radius*preset.shadowRadius/width;
  out[21]=radius*preset.shadowRadius/height;
  out[22]=nativeHouseShadowTaps(preset);
}
