import { mountBranchReview } from './branch-review.js';
import { setSeason } from './seasons.js';
import { pilotImpostors } from './mountain.js';
import { scene, lonOf, latOf } from './scene.js';
import { NATURE } from './nature-models.js';
import { TERRAIN_DETAIL } from './terrain-detail.js';
export function mountTrees3dReview() {
  if (new URLSearchParams(location.search).get('review') !== 'trees3d') return;
  const look = (distance, tilt) => globalThis.niigataMap.look(139.4, 37.94, distance, tilt);
  const q = new URLSearchParams(location.search);
  const season = q.get('season') === 'winter' ? 'winter' : 'autumn';
  const distance = Math.max(9, Math.min(85, Number(q.get('distance')) || 9));
  queueMicrotask(() => { globalThis.niigataMap.time(14); setSeason(season, { immediate: true }); look(distance, q.get('view') === 'low' ? 1.25 : undefined); });
  mountBranchReview({ id: 'trees3d', title: '立体树 × 真实山体 · 白天', controls: [
    { label: '近景 · 9', type: 'button', actionLabel: '查看', run: () => look(9) },
    { label: '低角度 · 9', type: 'button', actionLabel: '查看', run: () => look(9, 1.25) },
    { label: '林内细看', type: 'button', actionLabel: '查看', run: () => globalThis.niigataMap.look(139.5, 38.08, 9, 1.25) },
    { label: '中近景 · 15', type: 'button', actionLabel: '查看', run: () => look(15) },
    { label: '中景 · 32', type: 'button', actionLabel: '查看', run: () => look(32) },
    { label: '远景 · 85', type: 'button', actionLabel: '查看', run: () => look(85) },
    { label: '山顶岩石', type: 'button', actionLabel: '查看', run: () => {
      const mesh = scene.children.find(o => o.isInstancedMesh && o.material.customProgramCacheKey?.() === 'pilot-rocks');
      if (mesh) { const a = mesh.instanceMatrix.array; globalThis.niigataMap.look(lonOf(a[12]), latOf(a[14]), 10); }
    } },
    { label: '秋天', type: 'button', actionLabel: '切换', run: () => setSeason('autumn', { immediate: true }) },
    { label: '冬天', type: 'button', actionLabel: '切换', run: () => setSeason('winter', { immediate: true }) },
    { label: '近景使用立体模型', type: 'boolean', get: () => pilotImpostors()?.some(m => m.uniforms.uNearEnabled.value > 0) ?? false,
      set: on => pilotImpostors()?.forEach((m, i) => { m.uniforms.uNearEnabled.value = on && NATURE[i].geometry ? 1 : 0; }) },
    { label: '真实山面细节', type: 'boolean', get: () => TERRAIN_DETAIL.enabled.value > 0,
      set: on => { TERRAIN_DETAIL.enabled.value = +on; } },
  ] });
}
