import * as THREE from 'three';
import { COAST } from '../assets/scenes/sights-coast.js';
import { coastGrass } from '../assets/ground/coast.js';
import { SEASONS } from '../assets/core/context.js';
import { mixc } from '../assets/parts/pieces.js';
import { buildAsset, makeContext } from '../assets/index.js';

export const COAST_PLACES = Object.fromEntries(COAST.map(([id, , , w, d], i) => [id, {
  yard: [-w, w, -d, d], items: [['coast-' + id, {}, 0, 0, 0, 410 + i]],
}]));

export function coastFar(id, g, unit, gain, seasonal) {
  const [[name, , , , , seed]] = COAST_PLACES[id].items;
  const ctx = makeContext({ seed, unit, gain: { value: gain } });
  const { object } = buildAsset(name, { distant: true }, ctx);
  object.traverse(m => {
    if (!m.isMesh) return;
    m.material.userData.sightForm = 'far';
    if (!seasonal || !m.userData.meadow) return;
    const summer = coastGrass(ctx.look, 'summer');
    seasonal(m.material, Object.fromEntries(SEASONS.map(k => {
      const grass = coastGrass(ctx.look, k);
      const tint = k === 'winter' ? mixc(grass, ctx.look.albedo.village.snowShade, .55) : grass;
      return [k, tint.map((c, i) => c / summer[i])];
    })));
  });
  const top = new THREE.Box3().setFromObject(object).max.y;
  g.add(object);
  return top;
}
