// How a close-up scene looks when it stands alone on a page (app/trip-stops, app/scene-solo) rather than inside the map.
// The user, 11-26: the scenes were far too dark beside the map; a trip is a bright, holiday thing, Japanese-game bright.
// Measured with tools/look-stats.py: the map's model look round Ouchi-juku in autumn has a mean of 136/129/65 and its
// darkest quarter at 88/87/45; the scenes stood at 46–64 in the shade. So, alone, a scene:
//   · lifts its shadows with a warm fill from the sky and the ground (Dorfromantik: one sun, "lifting the darkness of
//     shadows", 80.lv/articles/how-dorfromantik-expands-its-cozy-world-through-minimalist-design);
//   · lights the asset library's dark albedo more (ctx.gain: the stage 1, Hoshitoge in the map 2, alone 2.7).
// Inside the map neither applies: the map's daytime system lights the scene as it lights everything else.
import * as THREE from 'three';

export const ALONE_GAIN = 2.7, MAP_GAIN = 2;
export function liftShadows(group) {
  const fill = new THREE.HemisphereLight('#fff4e2', '#e2d2a8', 1.15); fill.name = 'fill (alone on a page)';
  group.add(fill); return fill;
}
