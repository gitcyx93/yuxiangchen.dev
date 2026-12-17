import { PLACE_SITES, placePoint } from './place-layout.js';
import { ART } from './art.js';
import { landmarkCrown } from './assets/parts/landmark-crown.js';

// The ground plan stays fixed. A few familiar illustrated features keep each
// place recognisable while the same streets and facilities resolve up close.
export function buildPlaceSite(s, api) {
  const plan = PLACE_SITES[s.id]; if (!plan) return null;
  const { THREE, M, add, box, cyl, ball, house, part, steam, P, SURF, heightAtXZ, treeMats, snowRoof } = api;
  const [sx, sz] = P(...s.lonlat);
  const layer = name => {
    const g = new THREE.Group(); g.name = s.id + ':' + name; g.userData.part = name;
    g.position.set(sx, SURF, sz); g.rotation.y = plan.rotation; return g;
  };
  const landscape = layer('landscape'), identity = layer('identity'), context = layer('context'), features = [], identityDetails = [];
  const district = part(context, 'place-district'), detail = part(context, 'place-detail'), small = part(context, 'place-small');
  detail.userData.detailStage = 'detail'; small.userData.detailStage = 'small';
  const stages = { always: landscape, district, detail, small };
  const ground = (x, z) => heightAtXZ(...placePoint(s, x, z, P));
  const cream = M(0xf0e9d9), warm = M(0xdfd1b4), timber = M(0x826449), dark = M(0x4c4e49);
  const stone = M(0xb3afa1), paving = M(0xd4cbbb), roadMat = M(0x999b90), asphalt = M(0x8c918b);
  const glass = M(0x64828b, { roughness: .35 }), bark = M(0xd9d4c8), barkShade = M(0x9a9488);
  const copper = M(0xb87949, { roughness: .55, metalness: .22 });
  const group = (parent, x = 0, y = 0, z = 0, ry = 0) => {
    const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = ry; parent.add(g); return g;
  };
  function feature(name, x, y, z, scale, maximum, rotation = 0) {
    const anchor = part(identity, name + '-anchor', x, z); anchor.position.y = y; anchor.rotation.y = rotation;
    const visual = part(anchor, name); visual.scale.setScalar(scale);
    features.push({ anchor, visual, nearScale: scale, farScale: scale * maximum }); return visual;
  }
  const rotated = (x, z, u, v, a = 0) => [x + Math.cos(a) * u + Math.sin(a) * v, z - Math.sin(a) * u + Math.cos(a) * v];
  const geometry = (positions, indices) => {
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    if (indices) geo.setIndex(indices); geo.computeVertexNormals(); return geo;
  };
  const vertex = (x, z, lift = .006) => [x, ground(x, z) + lift, z];
  function beam(parent, from, to, radius, material, endRadius = radius) {
    const a = new THREE.Vector3(...from), b = new THREE.Vector3(...to), dir = b.clone().sub(a);
    const m = add(parent, new THREE.CylinderGeometry(endRadius, radius, dir.length(), 6), material);
    m.position.copy(a).lerp(b, .5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize()); return m;
  }
  function ribbon(parent, points, width, material, lift = .006) {
    const samples = [];
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1], b = points[i], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / .018));
      for (let j = 0; j < n; j++) samples.push([a[0] + (b[0] - a[0]) * j / n, a[1] + (b[1] - a[1]) * j / n]);
    }
    samples.push(points[points.length - 1]);
    const vertices = [], indices = [];
    samples.forEach((p, i) => {
      const a = samples[Math.max(0, i - 1)], b = samples[Math.min(samples.length - 1, i + 1)];
      const k = width / 2 / Math.hypot(b[0] - a[0], b[1] - a[1]), nx = -(b[1] - a[1]) * k, nz = (b[0] - a[0]) * k;
      for (const f of [-1, 0, 1]) vertices.push(...vertex(p[0] + nx * f, p[1] + nz * f, lift));
      if (i) for (let side = 0; side < 2; side++) {
        const q = i * 3 + side; indices.push(q - 3, q - 2, q, q - 2, q + 1, q);
      }
    });
    return add(parent, geometry(vertices, indices), material);
  }
  function court(parent, p, material, lift = .008) {
    const nx = Math.max(2, Math.ceil(p.rx * 2 / .025)), nz = Math.max(2, Math.ceil(p.rz * 2 / .025));
    const vertices = [], indices = [];
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
      const [x, z] = rotated(p.x, p.z, (i / nx * 2 - 1) * p.rx, (j / nz * 2 - 1) * p.rz, p.rotation);
      vertices.push(...vertex(x, z, lift));
      if (i && j) { const q = j * (nx + 1) + i; indices.push(q - nx - 2, q - 1, q - nx - 1, q - nx - 1, q - 1, q); }
    }
    return add(parent, geometry(vertices, indices), material);
  }
  function buildingBase(b, parent = identity) {
    const edge = [[-b.w / 2, -b.d / 2], [b.w / 2, -b.d / 2], [b.w / 2, b.d / 2], [-b.w / 2, b.d / 2]];
    const points = edge.map(([u, v]) => rotated(b.x, b.z, u, v, b.rotation));
    const level = Math.max(ground(b.x, b.z), ...points.map(p => ground(...p))) + .004;
    const vertices = [];
    for (let i = 0; i < 4; i++) {
      const a = points[i], b = points[(i + 1) % 4], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / .025));
      for (let j = 0; j < n; j++) {
        const ax = a[0] + (b[0] - a[0]) * j / n, az = a[1] + (b[1] - a[1]) * j / n;
        const bx = a[0] + (b[0] - a[0]) * (j + 1) / n, bz = a[1] + (b[1] - a[1]) * (j + 1) / n;
        const bottomA = [ax, ground(ax, az) - .003, az], bottomB = [bx, ground(bx, bz) - .003, bz];
        vertices.push(...bottomA, ax, level, az, ...bottomB, ax, level, az, bx, level, bz, ...bottomB);
      }
    }
    add(parent, geometry(vertices), stone); return level;
  }
  function facade(parent, b) {
    const { w, d, h, kind } = b, floors = kind === 'hotel' ? 3 : kind === 'inn' ? 2 : 1;
    const windows = Math.max(2, Math.round(w / .052)), height = Math.min(.025, h / (floors + 1) * .65);
    for (let floor = 0; floor < floors; floor++) {
      const y = kind === 'shop' ? h * .38 : h * (.26 + floor * .24);
      for (let i = 0; i < windows; i++) {
        const x = w * ((i + .5) / windows - .5), ww = w / windows * .65;
        box(parent, ww + .004, height + .004, .002, warm, x, y - .002, d / 2 + .001);
        box(parent, ww, height, .002, glass, x, y, d / 2 + .0025);
      }
    }
    const entryX = kind === 'shop' ? w * .28 : 0;
    box(parent, w * .19, h * .38, .003, timber, entryX, 0, d / 2 + .004);
    box(parent, w * .14, h * .27, .003, glass, entryX, .008, d / 2 + .006);
    box(parent, w * .30, .004, .022, stone, entryX, .001, d / 2 + .012);
    if (kind === 'shop') {
      box(parent, w * .94, .006, .031, timber, 0, h * .73, d / 2 + .011);
      box(parent, w * .44, .010, .003, warm, -w * .12, h * .77, d / 2 + .005);
    } else {
      box(parent, w * .45, .007, .034, snowRoof, 0, h * .40, d / 2 + .017);
      for (const x of [-w * .19, w * .19]) cyl(parent, .0025, .003, h * .4, timber, x, 0, d / 2 + .027, 5);
    }
  }
  function streetBuilding(b, index) {
    const level = buildingBase(b), g = group(identity, b.x, level, b.z, b.rotation), d = group(detail, b.x, level, b.z, b.rotation);
    const wall = index % 4 === 2 ? warm : cream;
    if (b.kind === 'hotel') {
      box(g, b.w, b.h, b.d, wall);
      box(g, b.w + .008, .008, b.d + .008, snowRoof, 0, b.h, 0);
      box(g, b.w * .62, .025, b.d * .69, wall, -b.w * .10, b.h + .008, -.006);
      box(g, b.w * .66, .006, b.d * .72, snowRoof, -b.w * .10, b.h + .033, -.006);
      for (const y of [.34, .64]) box(g, b.w + .002, .006, b.d + .002, warm, 0, b.h * y, 0);
    } else {
      house(g, { w: b.w, d: b.d, h: b.h, rh: b.rh, wall, roof: snowRoof });
      box(g, b.w + .001, b.h * .22, b.d + .001, timber, 0, 0, 0);
    }
    facade(d, b);
  }
  function shadeTree(x, z, h, seed = 0) {
    const y = ground(x, z) - .004, mat = treeMats[seed % 2];
    cyl(identity, .0045, .007, h * .62, timber, x, y, z, 6);
    if(ART.model){
      const crown=add(identity,landmarkCrown(seed%2),mat,x,y+h*.68,z);
      crown.scale.set(.36*h,.32*h,.33*h);
      return;
    }
    for (const [dx, dz, dy, r] of [[0, 0, .72, .27], [-.14, .06, .61, .20], [.14, -.04, .70, .22]]) {
      const leaf = add(identity, new THREE.IcosahedronGeometry(h * r, 1), mat, x + h * dx, y + h * dy, z + h * dz);
      leaf.scale.y = .78;
    }
  }
  const leadTrees = new Set(Array.from({ length: 5 }, (_, i) => Math.floor((i + .5) * (plan.trees?.length || 0) / 5)));
  function beech(source, i) {
    const lead = leadTrees.has(i), t = lead ? { ...source, h: source.h * 1.65, crown: source.crown * 1.15 } : source;
    const y = ground(t.x, t.z) - .005;
    const g = lead ? feature('beech-' + i, t.x, y, t.z, 1, 1.8, t.turn) : group(identity, t.x, y, t.z, t.turn);
    const branches = lead ? part(g, 'beech-branches-' + i) : group(detail, t.x, y, t.z, t.turn);
    if (lead) identityDetails.push({ object: branches, stage: 'detail' });
    cyl(g, lead ? .007 : .0053, lead ? .011 : .009, t.h * .81, bark, 0, 0, 0, 7);
    for (const [dx, dz, h, r] of [[-.44, -.10, .79, .82], [.40, .10, .87, .90], [-.04, .18, 1.02, .78]]) {
      const geo=ART.model?landmarkCrown(i%3):new THREE.IcosahedronGeometry(t.crown*r,1);
      const leaf=add(g,geo,treeMats[t.leaf],t.crown*dx,t.h*h,t.crown*dz);
      leaf.scale.set(1.13,.70,1.02).multiplyScalar(ART.model?t.crown*r:1);
      beam(branches, [0, t.h * .54, 0], [t.crown * dx, t.h * h, t.crown * dz], .0038, bark, .0016);
    }
    // Fine horizontal bark marks read as beech texture, not large birch stripes.
    for (let j = 0; j < 3; j++) box(branches, .007 + j * .001, .0017, .0015, barkShade, (j % 2 ? -.002 : .001), t.h * (.19 + j * .16), .006);
    if (i % 4 === 0) beam(branches, [0, .025, 0], [.027, .002, -.015], .0038, barkShade, .0017);
  }
  function car(parent, x, y, z, ry, color) {
    const g = group(parent, x, y, z, ry), body = M(color);
    box(g, .023, .010, .044, body, 0, .006, 0); box(g, .020, .011, .024, glass, 0, .016, -.002);
    box(g, .022, .003, .026, body, 0, .026, -.002);
    for (const x of [-.012, .012]) for (const z of [-.014, .014]) box(g, .005, .009, .010, dark, x, .001, z);
  }
  function parking(p) {
    court(detail, p, asphalt);
    const y = ground(p.x, p.z) + .009, g = group(small, p.x, y, p.z, p.rotation);
    const count = Math.max(3, Math.round(p.rx * 2 / .040)), step = p.rx * 1.8 / count;
    for (let i = 0; i <= count; i++) box(g, .0017, .0018, p.rz * .83, cream, -p.rx * .9 + step * i, .001, -p.rz * .30);
    for (const i of [1, count - 2]) {
      const x = -p.rx * .9 + step * (i + .5), z = -p.rz * .25, [px, pz] = rotated(p.x, p.z, x, z, p.rotation);
      car(small, px, ground(px, pz) + .01, pz, p.rotation, i === 1 ? 0xe3dfd2 : 0x647e8b);
    }
    for (const sign of [-1, 1]) {
      const [x, z] = rotated(p.x, p.z, sign * p.rx, -p.rz * .3, p.rotation);
      const curb = group(detail, x, ground(x, z) + .009, z, p.rotation);
      box(curb, .006, .008, p.rz * 1.15, stone);
    }
  }
  function bench(parent, x, z, ry = 0) {
    const g = group(parent, x, ground(x, z) + .008, z, ry);
    box(g, .061, .005, .021, timber, 0, .026, 0);
    box(g, .061, .019, .004, timber, 0, .032, -.012);
    for (const x of [-.023, .023]) box(g, .004, .026, .017, dark, x, 0, 0);
  }
  function sign(parent, x, z, ry = 0, tall = false) {
    const g = group(parent, x, ground(x, z) + .008, z, ry), w = tall ? .023 : .052, h = tall ? .083 : .041;
    for (const x of [-w * .33, w * .33]) cyl(g, .0023, .003, h + .018, timber, x, 0, 0, 5);
    box(g, w, h, .005, timber, 0, .028, 0); box(g, w * .8, h * .76, .002, cream, 0, .033, .0035);
  }
  function footbath(p) {
    court(detail, p, paving);
    const y = ground(p.x, p.z) + .010, pool = part(identity, 'emerald-spring', p.x, p.z);
    pool.position.y = y; pool.rotation.y = p.rotation; pool.scale.set(.14, .14, .14 * .72);
    // The original green spring is the place's symbol. Keep its basin inside
    // the existing court; only the steam grows, so it cannot cover the lane.
    cyl(pool, .62, .66, .08, M(0x9a948a), 0, 0, 0, 18);
    const water = add(pool, new THREE.CircleGeometry(.55, 32), M(0x2fd6a8,
      { roughness: .15, emissive: 0x0a6b55, flatShading: false }), 0, .09, 0);
    water.rotation.x = -Math.PI / 2;
    const vapour = feature('spring-steam', p.x, y, p.z, .14, 2.4, p.rotation);
    steam(vapour, -.1, .2, 0); steam(vapour, .2, .2, -.05, 2);
    const seats = group(detail, p.x, y, p.z, p.rotation);
    for (const z of [-.066, .066]) box(seats, .119, .007, .013, timber, 0, .017, z);
    sign(small, p.x - .087, p.z + .052, p.rotation, true);
  }
  function marketStall(p) {
    court(detail, p, paving);
    const g = group(detail, p.x, ground(p.x, p.z) + .010, p.z, p.rotation);
    for (const x of [-.045, .045]) for (const z of [-.027, .027]) box(g, .004, .068, .004, timber, x, 0, z);
    house(g, { w: .108, d: .076, h: .005, rh: .028, y: .068, wall: timber, roof: snowRoof });
    box(g, .089, .007, .036, timber, 0, .031, .009);
    const goods = group(small, p.x, ground(p.x, p.z) + .010, p.z, p.rotation);
    for (const [x, color] of [[-.028, 0x72915c], [0, 0xb5a256], [.028, 0xb16a49]]) {
      box(goods, .023, .009, .028, warm, x, .038, .009);
      for (const z of [0, .012]) ball(goods, .006, M(color), x, .049, z, 6);
    }
  }
  function museum(b) {
    const y = buildingBase(b), g = group(identity, b.x, y, b.z, b.rotation), near = group(detail, b.x, y, b.z, b.rotation);
    box(g, b.w, b.h, b.d, cream);
    // Keep the low hall and its entrance. Its familiar copper vessel remains
    // a deliberately enlarged craft symbol on top of the highest roof.
    box(g, b.w + .008, .008, b.d + .009, snowRoof, 0, b.h, 0);
    for (const [x, w, rise, z, d] of [[-.140, .127, .035, -.023, .195], [.008, .145, .023, -.038, .167], [.143, .102, .014, -.045, .154]]) {
      box(g, w, rise, d, stone, x, b.h + .008, z);
      box(g, w + .004, .005, d + .004, snowRoof, x, b.h + .008 + rise, z);
    }
    const [cx, cz] = rotated(b.x, b.z, -.11, -.023, b.rotation);
    const cup = feature('copper-vessel', cx, y + b.h + .048, cz, .23, 2.2, b.rotation);
    const profile = [[0, 0], [.20, 0], [.28, .09], [.37, .64], [.33, .67], [.30, .14], [.17, .055], [0, .055]]
      .map(p => new THREE.Vector2(...p));
    const gold = M(0xe7b64d), vessel = M(0xc48750, { metalness: .45, roughness: .34 });
    add(cup, new THREE.LatheGeometry(profile, 32), vessel);
    const rim = add(cup, new THREE.TorusGeometry(.35, .025, 5, 32), gold, 0, .65, 0); rim.rotation.x = -Math.PI / 2;
    for (let row = 0; row < 5; row++) for (let j = 0; j < 14; j++) {
      const a = j / 14 * Math.PI * 2 + (row % 2) * .22, r = .28 + row * .017;
      ball(cup, .023, gold, Math.cos(a) * r, .15 + row * .095, Math.sin(a) * r, 5).scale.y = .55;
    }
    box(g, b.w - .012, b.h * .74, .003, glass, 0, .014, b.d / 2 + .002);
    box(g, .003, b.h * .74, b.d * .65, glass, -b.w / 2 - .001, .014, b.d * .17);
    box(g, .109, .011, .067, stone, .016, .103, b.d / 2 + .031);
    for (const x of [-.032, .064]) box(g, .006, .103, .006, cream, x, 0, b.d / 2 + .056);
    for (let i = 0; i <= 10; i++) box(near, .0025, b.h * .76, .004, cream, -.202 + i * .0404, .013, b.d / 2 + .0045);
    box(near, b.w - .010, .0025, .004, cream, 0, .061, b.d / 2 + .0045);
    for (const x of [-.004, .036]) box(near, .0025, .085, .005, cream, x, .006, b.d / 2 + .006);
    for (let i = 0; i < 3; i++) box(near, .096 + .008 * i, .0035, .014, stone, .016, .009 - .003 * i, b.d / 2 + .067 + .013 * i);
    const rail = group(small, b.x, y, b.z, b.rotation);
    for (const x of [-.18, -.12, -.06]) box(rail, .0025, .024, .0025, cream, x, .004, b.d / 2 + .031);
    box(rail, .123, .0025, .003, cream, -.12, .028, b.d / 2 + .031);
    box(near, .034, .035, .004, dark, -.068, .020, b.d / 2 + .006);
    box(near, .027, .004, .002, copper, -.068, .045, b.d / 2 + .009);
    sign(small, b.x - .135, b.z + b.d / 2 + .066, b.rotation);
  }

  for (const route of plan.roads) ribbon(stages[route.stage], route.points, route.width, roadMat);
  for (const route of plan.walks || []) ribbon(stages[route.stage], route.points, route.width, paving, .008);
  (plan.planting || []).forEach(([x, z, h], i) => shadeTree(x, z, h, i));
  if (plan.template === 'street') plan.buildings.forEach(streetBuilding);
  if (plan.template === 'grove') {
    plan.trees.forEach(beech);
    sign(detail, .065, .215, -.38, true);
    bench(detail, -.055, .205, -.1);
  }
  if (plan.template === 'court') plan.buildings.forEach(museum);
  for (const p of plan.pads) {
    if (p.kind === 'parking') parking(p);
    else if (p.kind === 'footbath') footbath(p);
    else if (p.kind === 'stall') marketStall(p);
    else if (p.kind === 'court') court(detail, p, paving);
  }
  if (plan.template === 'street') {
    for (const [x, z] of [[-.23, -.003], [.25, -.015]]) {
      const y = ground(x, z), p = group(small, x, y, z);
      cyl(p, .0022, .003, .078, timber, 0, 0, -.022, 5);
      ball(p, .009, cream, 0, .082, -.022, 7).scale.y = 1.3;
    }
  }
  const [fx, fz] = plan.focus, [wx, wz] = placePoint(s, fx, fz, P);
  const focus = new THREE.Vector3(wx, SURF + ground(fx, fz) + (plan.template === 'grove' ? .20 : .10), wz);
  for (const layer of [landscape, identity, context]) layer.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(landscape).union(new THREE.Box3().setFromObject(identity)).union(new THREE.Box3().setFromObject(context));
  return { landscape, identity, context, features, viewLayers: [{ object: district, stage: 'district' }, ...identityDetails],
    focus, bounds, viewKind: plan.viewKind, span: plan.span, plan };
}
