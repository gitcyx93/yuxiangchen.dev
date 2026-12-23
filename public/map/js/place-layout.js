// Fixed plans for a street settlement, a woodland and a roadside institution.
// Buildings face the street; only their own courts are levelled by relief.js.
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function routePoint(points, t) {
  const lengths = points.slice(1).map((p, i) => Math.hypot(p[0] - points[i][0], p[1] - points[i][1]));
  let left = clamp(t, 0, 1) * lengths.reduce((a, b) => a + b, 0);
  for (let i = 0; i < lengths.length; i++) {
    if (left <= lengths[i] || i === lengths.length - 1) {
      const a = points[i], b = points[i + 1], k = lengths[i] ? left / lengths[i] : 0;
      return { x: a[0] + (b[0] - a[0]) * k, z: a[1] + (b[1] - a[1]) * k,
        tx: (b[0] - a[0]) / lengths[i], tz: (b[1] - a[1]) / lengths[i] };
    }
    left -= lengths[i];
  }
  return { x: points[0][0], z: points[0][1], tx: 1, tz: 0 };
}

function streetPlan({ street, plots, ...rest }) {
  const buildings = plots.map((p, i) => {
    const at = routePoint(street.points, p.at), setback = street.width / 2 + (p.setback ?? .012) + p.d / 2;
    return { ...p, id: p.id || 'frontage-' + i, x: at.x - at.tz * p.side * setback,
      z: at.z + at.tx * p.side * setback, rotation: Math.atan2(at.tz * p.side, -at.tx * p.side) };
  });
  return { ...rest, template: 'street', buildings, roads: [street, ...(rest.roads || [])],
    pads: [...buildings.map(b => ({ id: b.id, x: b.x, z: b.z, rx: b.w / 2 + .012, rz: b.d / 2 + .013,
      rotation: b.rotation, feather: .045 })), ...(rest.pads || [])] };
}

function grovePlan({ edge, spacing = .117, ...rest }) {
  const trees = [];
  let seed = 61723;
  const random = () => ((seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296);
  const xs = edge.map(p => p[0]), zs = edge.map(p => p[1]);
  for (let z = Math.min(...zs) + .035; z <= Math.max(...zs); z += spacing) {
    for (let x = Math.min(...xs) + .035; x <= Math.max(...xs); x += spacing) {
      const tx = x + (random() - .5) * spacing * .58, tz = z + (random() - .5) * spacing * .58;
      const h = .275 + random() * .115, crown = .065 + random() * .023, turn = random() * Math.PI * 2;
      if (!insidePolygon(edge, tx, tz)) continue;
      if ((rest.walks || []).some(r => pathDistance(r.points, tx, tz) < r.width / 2 + .022)) continue;
      trees.push({ x: tx, z: tz, h, crown, turn, leaf: trees.length % 6 === 0 ? 0 : 1 });
    }
  }
  return { ...rest, template: 'grove', edge, trees };
}

function offsetPlan({ offset = [0, 0], ...plan }) {
  const [dx, dz] = offset;
  const point = ([x, z, ...rest]) => [x + dx, z + dz, ...rest];
  const plot = p => ({ ...p, x: p.x + dx, z: p.z + dz });
  return { ...plan, offset, focus: point(plan.focus), buildings: plan.buildings.map(plot), pads: plan.pads.map(plot),
    roads: plan.roads.map(r => ({ ...r, points: r.points.map(point) })), planting: plan.planting.map(point) };
}

// Local +x is east and +z is south before the site's common rotation.
// Named plots describe spatial roles; the builders do not branch on spot IDs.
export const PLACE_SITES = {
  tsukioka: streetPlan({
    viewKind: 'village', span: 1.24, rotation: 0, focus: [0, 0],
    street: { id: 'main-street', width: .050, stage: 'always', points: [[-.61, .055], [-.32, .035], [-.08, 0], [.19, -.015], [.43, -.055], [.61, -.09]] },
    plots: [
      { at: .09, side: -1, kind: 'shop', w: .105, d: .085, h: .078, rh: .038 },
      { at: .24, side: -1, kind: 'inn', w: .150, d: .105, h: .112, rh: .038 },
      { at: .40, side: -1, kind: 'shop', w: .106, d: .088, h: .087, rh: .036 },
      { at: .55, side: -1, kind: 'shop', w: .108, d: .090, h: .077, rh: .034 },
      { at: .80, side: -1, kind: 'hotel', w: .225, d: .158, h: .168, rh: .014, setback: .020 },
      { at: .15, side: 1, kind: 'hotel', w: .202, d: .150, h: .149, rh: .014, setback: .020 },
      { at: .37, side: 1, kind: 'shop', w: .110, d: .085, h: .082, rh: .033 },
      { at: .80, side: 1, kind: 'inn', w: .180, d: .125, h: .126, rh: .041 }
    ],
    roads: [
      { id: 'bath-lane', width: .033, stage: 'district', points: [[.23, -.02], [.225, .07], [.225, .185], [.205, .27], [.15, .29]] },
      { id: 'footbath-walk', width: .024, stage: 'district', points: [[.225, .155], [.18, .155], [.085, .145]] }
    ],
    pads: [
      { id: 'footbath', x: .085, z: .145, rx: .105, rz: .075, feather: .045, kind: 'footbath', rotation: -.06 },
      { id: 'parking', x: .14, z: .315, rx: .117, rz: .063, feather: .055, kind: 'parking', rotation: 0 }
    ],
    planting: [[-.57, -.13, .16], [-.50, .22, .18], [-.02, .325, .15], [.52, .16, .19], [.52, -.30, .16]]
  }),
  bijin: grovePlan({
    viewKind: 'grove', span: 1.03, rotation: 0, focus: [0, -.03],
    edge: [[-.34, -.13], [-.30, -.30], [-.12, -.38], [.08, -.34], [.27, -.28], [.34, -.11], [.28, .10], [.12, .21], [-.08, .18], [-.27, .10]],
    roads: [
      { id: 'forest-road', width: .045, stage: 'always', points: [[-.43, .41], [-.18, .38], [.14, .39], [.40, .35], [.51, .24]] },
      { id: 'parking-entry', width: .034, stage: 'district', points: [[.24, .375], [.24, .30], [.24, .265]] }
    ],
    walks: [
      { id: 'woodland-walk', width: .023, stage: 'detail', points: [[.145, .26], [.065, .205], [.006, .12], [-.057, .022], [-.09, -.08], [-.025, -.19], [.095, -.255], [.18, -.20], [.21, -.08], [.15, .037], [.055, .115]] }
    ],
    pads: [
      { id: 'parking', x: .25, z: .265, rx: .119, rz: .069, feather: .07, kind: 'parking', rotation: -.11 },
      { id: 'stall', x: -.11, z: .285, rx: .065, rz: .052, feather: .055, kind: 'stall', rotation: -.06 }
    ],
    planting: [[-.39, -.20, .28], [-.35, .14, .29], [.36, -.24, .31], [.34, .10, .27]]
  }),
  tsubame_museum: offsetPlan({
    template: 'court', viewKind: 'facility', span: .89, rotation: 0, focus: [-.04, -.02],
    offset: [-.22, 0],
    buildings: [{ id: 'museum', kind: 'museum', x: -.045, z: -.075, w: .425, d: .235, h: .123, rotation: 0 }],
    roads: [
      { id: 'front-road', width: .047, stage: 'always', points: [[-.61, .28], [-.39, .28], [-.14, .28], [.045, .275]] },
      { id: 'drive', width: .037, stage: 'district', points: [[-.39, .28], [-.39, .19], [-.39, .115]] },
      { id: 'entry-walk', width: .037, stage: 'district', points: [[-.025, .28], [-.025, .17], [-.025, .070], [-.025, .03]] },
      { id: 'parking-walk', width: .023, stage: 'detail', points: [[-.288, .14], [-.20, .14], [-.13, .11]] }
    ],
    pads: [
      { id: 'museum', x: -.045, z: -.075, rx: .224, rz: .137, feather: .07, rotation: 0 },
      { id: 'forecourt', x: -.025, z: .11, rx: .105, rz: .045, feather: .045, kind: 'court', rotation: 0 },
      { id: 'parking', x: -.39, z: .08, rx: .102, rz: .105, feather: .055, kind: 'parking', rotation: 0 }
    ],
    planting: [[-.55, -.08, .16], [-.24, -.25, .18], [-.31, .22, .15], [.03, -.26, .16]]
  })
};

export const isPlaceSite = s => !!PLACE_SITES[typeof s === 'string' ? s : s?.id];

export function placePoint(s, x, z, project) {
  const [sx, sz] = project(...s.lonlat), a = PLACE_SITES[s.id]?.rotation || 0;
  return [sx + Math.cos(a) * x + Math.sin(a) * z, sz - Math.sin(a) * x + Math.cos(a) * z];
}

export function placePads(s, project) {
  const layout = PLACE_SITES[s.id];
  return layout ? layout.pads.map(p => {
    const [sx, sz] = placePoint(s, p.x, p.z, project);
    return { ...p, sx, sz, rotation: layout.rotation + (p.rotation || 0) };
  }) : [];
}

export function segmentDistance(x, z, a, b) {
  const dx = b[0] - a[0], dz = b[1] - a[1], d = dx * dx + dz * dz;
  const t = d ? clamp(((x - a[0]) * dx + (z - a[1]) * dz) / d, 0, 1) : 0;
  return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t);
}

export function pathDistance(points, x, z) {
  return Math.min(...points.slice(1).map((b, i) => segmentDistance(x, z, points[i], b)));
}

function insidePolygon(points, x, z) {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const a = points[i], b = points[j];
    if ((a[1] > z) !== (b[1] > z) && x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}

export function placeContains(s, x, z, margin = 0, project) {
  const p = PLACE_SITES[s.id]; if (!p) return false;
  const [sx, sz] = project(...s.lonlat), a = p.rotation, dx = x - sx, dz = z - sz;
  const lx = Math.cos(a) * dx - Math.sin(a) * dz, lz = Math.sin(a) * dx + Math.cos(a) * dz;
  for (const pad of p.pads) {
    const turn = pad.rotation || 0, px = lx - pad.x, pz = lz - pad.z;
    const u = Math.cos(turn) * px - Math.sin(turn) * pz, v = Math.sin(turn) * px + Math.cos(turn) * pz;
    if (Math.hypot(Math.max(0, Math.abs(u) - pad.rx), Math.max(0, Math.abs(v) - pad.rz)) <= margin + .006) return true;
  }
  if ([...p.roads, ...(p.walks || [])].some(r => pathDistance(r.points, lx, lz) < r.width / 2 + margin)) return true;
  if (p.edge && (insidePolygon(p.edge, lx, lz) || p.edge.some((b, i) => segmentDistance(lx, lz, p.edge[(i + p.edge.length - 1) % p.edge.length], b) < margin))) return true;
  return (p.planting || []).some(([tx, tz]) => Math.hypot(lx - tx, lz - tz) < .025 + margin);
}
