// Stable geographic frames for comparing builds. Distances and bearings use
// scene-recipe.js's public convention; these do not depend on a selected model.
const shot = (id, zh, ja, en, pose) => Object.freeze({ id, label: Object.freeze({ zh, ja, en }), pose: Object.freeze(pose) });
export const CAMERA_PRESETS = Object.freeze([
  shot('home', '全县俯瞰', '県全体', 'Prefecture', [138.82, 37.58, 85, .65, -20]),
  shot('border', '县界低视角', '県境を低く', 'Low border view', [138.795, 36.96, 18, 1.42, -36]),
  shot('niigata', '新潟市', '新潟市', 'Niigata city', [139.045, 37.916, 9, 1.18, -25]),
  shot('kiyotsu', '清津峡', '清津峡', 'Kiyotsu Gorge', [138.7499, 36.97282, 9, 1.13, -26]),
  shot('hoshi', '星峠梯田', '星峠の棚田', 'Hoshitoge terraces', [138.52952, 37.12424, 9, 1.14, -35]),
  shot('tsukioka', '月冈温泉', '月岡温泉', 'Tsukioka Onsen', [139.3128014, 37.87961724, 9, 1.12, -22]),
  shot('bijin', '美人林', '美人林', 'Bijinbayashi', [138.6196333, 37.1011616, 9, 1.1, -30]),
  shot('tsubame_museum', '产业史料馆', '燕市産業史料館', 'Tsubame museum', [138.919568, 37.652797, 9, 1.1, -25]),
  shot('sado', '佐渡', '佐渡', 'Sado', [138.35, 38.015, 32, .9, 22])
]);

const NIGHT_START = Object.freeze([138.90, 37.71, 145, .3, -48]);
export const CAMERA_SHOWS = Object.freeze({
  // One continuous arrival at the overview. Keep the first pose aligned with the existing opening posters.
  opening: { duration: 4.2, period: 'day', frames: [
    { at: 0, pose: [138.75, 37.52, 170, .19, 0] },
    { at: 4.2, home: true }
  ] },
  // Automatic night visits land at the same overview; the optional city showcase keeps its longer route.
  night: { duration: 12, period: 'night', automatic: { duration: 5.2, frames: [
    { at: 0, pose: NIGHT_START },
    { at: 5.2, home: true }
  ] }, frames: [
    { at: 0, pose: NIGHT_START },
    { at: 3.5, pose: [139.0, 37.85, 73, .75, -36] },
    { at: 8, pose: [139.045, 37.916, 24, 1.15, -23] },
    { at: 12, pose: [139.045, 37.916, 12, 1.22, -12] }
  ] },
  lighting: { duration: 8, lighting: true, frames: [
    { at: 0, current: true, light: 0 },
    { at: 1.6, current: true, light: 0 },
    { at: 6.2, current: true, light: 1 },
    { at: 8, current: true, light: 1 }
  ] }
});
