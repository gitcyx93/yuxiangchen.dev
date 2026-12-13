// Opt-in review only; the shared map does not acquire a permanent control panel.
import { mountBranchReview } from './branch-review.js';
import { TERRAIN_DETAIL } from './terrain-detail.js';
import { setSeason } from './seasons.js';

export function initTerrainReview() {
  if (new URLSearchParams(location.search).get('review') !== 'terrain') return;
  const q = new URLSearchParams(location.search);
  const season = q.get('season') === 'winter' ? 'winter' : 'autumn';
  const distance = Math.max(9, Math.min(85, Number(q.get('distance')) || 15));
  const look = d => window.niigataMap.look(139.61, 37.94, d, 1.03, -65);
  setSeason(season); look(distance);
  mountBranchReview({ id: 'terrain', title: '真实山体 · DEM10B', controls: [
    { label: '10 米地形细节', type: 'boolean', get: () => TERRAIN_DETAIL.enabled.value, set: on => { TERRAIN_DETAIL.enabled.value = +on; } },
    { label: '近景 · 15', type: 'button', actionLabel: '查看', run: () => look(15) },
    { label: '中景 · 32', type: 'button', actionLabel: '查看', run: () => look(32) },
    { label: '远景 · 70', type: 'button', actionLabel: '查看', run: () => look(70) },
    { label: '秋天', type: 'button', actionLabel: '查看', run: () => setSeason('autumn') },
    { label: '冬天', type: 'button', actionLabel: '查看', run: () => setSeason('winter') }
  ] });
}
