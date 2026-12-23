// [朝海方位（从北顺时针，度），离水线的米数，模型转角]。方位只选岬角哪一面；
// 落点由海面着色器用的 d - FOOT - apron 决定，不能只拟合行政轮廓。
const coast = {
  sasagawa: [-68, 17, .92],
  onogame: [-65, 3, .64],
  manjojiki: [-53, 12, .92],
  oyashirazu: [-26, 1, Math.PI + .48],
  echigo_nanaura: [-47, 3, -.72],
  futatsugame: [8, 14, -.14],
  sado_nanaura: [-71, 19, .96],
  benten_iwa: [-24, 17, 2.47],
};

export function coastAnchor(id, x, z, metre, shoreAt, foot) {
  if (!Object.hasOwn(coast, id)) return null;
  const [bearing, offset, rotation] = coast[id], a = bearing * Math.PI / 180;
  const dx = Math.sin(a), dz = -Math.cos(a);
  const edge = (u, v) => {
    const s = shoreAt(u, v);
    return s ? s.d - foot - s.apron : NaN;
  };
  const distance = t => edge(x + dx * t, z + dz * t);
  // The rounded coastal bevel and the drawn beach extend past the geographical pin.
  let lo = 0, hi = 0;
  while (hi < 2 && distance(hi) < 0) { lo = hi; hi += .04; }
  if (!(distance(hi) >= 0)) return null;
  // At Sasagawa a narrow channel runs behind a second sand bar. The boat belongs outside it.
  if (id === 'sasagawa') {
    const channel = hi;
    for (let t = channel; t <= channel + .48; t += .02) {
      if (distance(t) < 0 && distance(t + .02) >= 0) { lo = t; hi = t + .02; }
    }
  }
  for (let i = 0; i < 10; i++) {
    const mid = (lo + hi) / 2;
    if (distance(mid) < 0) lo = mid; else hi = mid;
  }
  const t = hi + offset * metre;
  const anchor = { x: x + dx * t, z: z + dz * t, rotation };
  if (id !== 'oyashirazu' && id !== 'echigo_nanaura') return anchor;

  // Both ends of the road must land on the beach, but the seaward toe must still be wet.
  // The gallery runs along local x, the tunnel along z. Fit their actual approaches, not a round footprint.
  const tunnel = id === 'echigo_nanaura', length = tunnel ? 25 : 35.5, toe = tunnel ? 20 : 13;
  let best = anchor, cost = Infinity;
  for (let i = -7; i <= 7; i++) for (let j = -3; j <= 3; j++) for (let k = -12; k <= 4; k++) {
    const turn = rotation + i * .08, c = Math.cos(turn), s = Math.sin(turn);
    const u = anchor.x + .025 * k * dx - .06 * j * dz, v = anchor.z + .025 * k * dz + .06 * j * dx;
    const sample = (along, across) => {
      const px = tunnel ? -across : along, pz = tunnel ? along : across;
      return edge(u + (px * c + pz * s) * metre, v + (pz * c - px * s) * metre);
    };
    const a = sample(-length, tunnel ? 0 : 5), b = sample(length, tunnel ? 0 : 5);
    const surf = sample(0, toe);
    const error = Math.abs(a + .052) + Math.abs(b + .052) + Math.abs(surf - .045) +
      6 * (Math.max(0, a + .02) + Math.max(0, b + .02) + Math.max(0, .012 - surf)) +
      .004 * (Math.abs(i) + Math.abs(j) + Math.abs(k));
    if (error < cost) { cost = error; best = { x: u, z: v, rotation: turn }; }
  }
  return best;
}
