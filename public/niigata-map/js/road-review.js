import { mountBranchReview } from './branch-review.js';
import { setSeason } from './seasons.js';
import { getRoadPaths } from './roads.js';
import { P, lonOf, latOf } from './scene.js';
import { sampleRoad } from './road-network.js';
import { SPOTS } from './data.js';
import { flyHome } from './camera.js';

// Kept behind the branch URL; the ordinary map has no road-review controls.
export function mountRoadReview() {
  const query = new URLSearchParams(location.search);
  if (query.get('review') !== 'roads') return;
  let current = 'muikamachi', distance = 9, tilt = 1.05;
  function anchor(view) {
    const target = { muikamachi: [138.856, 37.074], yahiko: [138.82602, 37.70671], kiyotsu: [138.7499, 36.97282], tunnel: [138.80, 37.10], highway: [138.89, 37.55], bridge: [138.83, 37.42], sado: [138.29, 38.05] }[view];
    if (['yahiko', 'kiyotsu'].includes(view)) return SPOTS.find(s => s.id === view)?.lonlat || target;
    if (view === 'muikamachi') return target;
    const [x, z] = P(...target); let selected = null, score = Infinity;
    for (const route of getRoadPaths()) {
      if (view === 'sado' ? route.kind !== 'national' : route.kind !== 'expressway') continue;
      for (const section of route.sections) {
        if (view === 'tunnel' && (section.structure !== 'tunnel' || !section.startPortal)) continue;
        if (view === 'bridge' && (section.structure !== 'bridge' || section.end - section.start < .12)) continue;
        if ((view === 'highway' || view === 'sado') && section.structure !== 'surface') continue;
        const p = sampleRoad(route, view === 'tunnel' ? Math.max(0, section.start - .12) : (section.start + section.end) / 2);
        const d = Math.hypot(p.x - x, p.z - z);
        if (d < score) { score = d; selected = p; }
      }
    }
    return selected ? [lonOf(selected.x), latOf(selected.z)] : target;
  }
  const show = view => {
    current = view;
    const [lon, lat] = anchor(view);
    globalThis.niigataMap.look(lon, lat, distance, tilt);
  };
  queueMicrotask(() => {
    globalThis.niigataMap.time(14);
    setSeason(query.get('season') === 'winter' ? 'winter' : 'autumn', { immediate: true });
    show(['muikamachi', 'yahiko', 'kiyotsu', 'tunnel', 'highway', 'bridge', 'sado'].includes(query.get('view')) ? query.get('view') : 'muikamachi');
  });
  mountBranchReview({ id: 'roads', title: '地形、场地与道路', collapsible: true, toggleLabel: '地形检查', controls: [
    { type: 'buttons', label: '位置', buttons: [
      { label: '六日町', run: () => show('muikamachi') },
      { label: '弥彦', run: () => show('yahiko') }, { label: '清津峡', run: () => show('kiyotsu') }
    ] },
    { type: 'buttons', label: '路段', buttons: [
      { label: '山中隧道', run: () => show('tunnel') }, { label: '高速', run: () => show('highway') },
      { label: '跨河桥', run: () => show('bridge') }, { label: '佐渡', run: () => show('sado') }
    ] },
    { type: 'buttons', label: '角度', buttons: [
      { label: '俯瞰', run: () => { tilt = .35; show(current); } },
      { label: '斜视', run: () => { tilt = 1.05; show(current); } },
      { label: '低视角', run: () => { tilt = 1.38; show(current); } }
    ] },
    { type: 'buttons', label: '距离', buttons: [
      { label: '近景', run: () => { distance = 9; show(current); } },
      { label: '中景', run: () => { distance = 28; show(current); } },
      { label: '全县', run: () => flyHome() }
    ] },
    { type: 'buttons', label: '季节', buttons: [
      { label: '秋天', run: () => setSeason('autumn', { immediate: true }) },
      { label: '冬天', run: () => setSeason('winter', { immediate: true }) }
    ] }
  ] });
}
