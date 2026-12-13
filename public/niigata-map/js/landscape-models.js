import { TERRAIN_INSET } from './terrain-surface.js';
import { scenicPlan, scenicSmooth, pathPoint, rectangleDistance } from './scenic-terrain.js';

// Surface features of the shared relief, with a fixed map-space origin. Only
// the visual child of an identification feature may grow; its anchor stays put.
export function buildScenicLandscape(s, { THREE, M, add, box, cyl, house, part,
  P, SURF, heightAtXZ, mtnMat, padMats, modelRiverMat, snowRoof }) {
  const plan = scenicPlan(s.id); if (!plan) return null;
  const [ox, oz] = P(...s.lonlat), ground = (x, z) => heightAtXZ(ox + x, oz + z);
  const makeLayer = name => {
    const g = new THREE.Group(); g.name = `${s.id}:${name}`; g.userData.part = name;
    g.position.set(ox, SURF, oz); return g;
  };
  const landscape = makeLayer('landscape'), identity = makeLayer('identity'), context = makeLayer('context');
  const stages = Object.fromEntries(['road', 'facilities', 'small'].map(stage => {
    const g = part(context, stage); g.userData.detailStage = stage; return [stage, g];
  }));
  const features = [];
  const stone = M(0xa39a88), rock = [M(0x9c9586), M(0x918d80), M(0xa89f8e)];
  const roadMat = M(0x98978a), pathMat = M(0xc5bba5), wood = M(0x8a5a3b), dark = M(0x4c4e49);
  const pale = M(0xe5e2d6), glass = M(0x65838a, { roughness: .3 });
  const geometry = (positions, indices) => {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    g.setIndex(indices); g.computeVertexNormals(); return g;
  };
  const group = (parent, x = 0, y = 0, z = 0, ry = 0) => {
    const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = ry; parent.add(g); return g;
  };
  const surface = (x, z, lift = .006) => [x, ground(x, z) + lift, z];
  function cap(parent, points, y, material) {
    const shape = new THREE.Shape();
    points.forEach(([x, z], i) => i ? shape.lineTo(x, -z) : shape.moveTo(x, -z)); shape.closePath();
    const g = new THREE.ShapeGeometry(shape); g.rotateX(-Math.PI / 2);
    return add(parent, g, material, 0, y, 0);
  }
  function beam(parent, a, b, radius, material, sides = 5) {
    const from = new THREE.Vector3(...a), to = new THREE.Vector3(...b), d = to.clone().sub(from);
    const m = add(parent, new THREE.CylinderGeometry(radius, radius * 1.1, d.length(), sides), material);
    m.position.copy(from).lerp(to, .5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()); return m;
  }
  function ribbon(parent, route, width, material, lift = .006) {
    const v = [], ix = []; let previousWidth = 0;
    for (let i = 0; i < route.line.length; i++) {
      const t = route.lengths[i] / route.length, w = typeof width === 'function' ? width(t) : width;
      const a = pathPoint(route, t, -w / 2), b = pathPoint(route, t, w / 2);
      v.push(...surface(a.x, a.z, lift), ...surface(b.x, b.z, lift));
      if (i) { const k = i * 2;
        if (previousWidth > 1e-7) ix.push(k - 2, k - 1, k);
        if (w > 1e-7) ix.push(k - 1, k + 1, k);
      }
      previousWidth = w;
    }
    return add(parent, geometry(v, ix), material);
  }
  function feature(name, x, z, ry, farScale) {
    const anchor = part(identity, name, x, z); anchor.position.y = ground(x, z) + .008; anchor.rotation.y = ry;
    const visual = part(anchor, name + '-visual'); features.push({ anchor, visual, nearScale: 1, farScale }); return visual;
  }
  function railing(parent, points, height = .06) {
    for (let i = 0; i < points.length; i++) {
      const [x, y, z] = points[i]; cyl(parent, .004, .0055, height, wood, x, y, z, 5);
      if (i) beam(parent, [points[i - 1][0], points[i - 1][1] + height * .8, points[i - 1][2]],
        [x, y + height * .8, z], .003, dark);
    }
  }
  function sign(parent, x, y, z, ry = 0) {
    const g = group(parent, x, y, z, ry);
    for (const dx of [-.027, .027]) cyl(g, .0035, .0045, .061, wood, dx, 0, 0, 5);
    box(g, .078, .039, .007, dark, 0, .040, 0); box(g, .065, .028, .008, pale, 0, .046, .001);
  }
  function car(parent, x, y, z, ry = 0, color = 0xe5e2d6) {
    const g = group(parent, x, y, z, ry);
    box(g, .035, .014, .072, M(color), 0, .009, 0);
    box(g, .031, .018, .038, glass, 0, .022, -.004);
    box(g, .034, .004, .041, M(color), 0, .040, -.004);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const w = cyl(g, .008, .008, .006, dark, sx * .017, .004, sz * .024, 6); w.rotation.z = Math.PI / 2;
    }
  }
  function parking(pad) {
    const y = ground(pad.x, pad.z) + .008;
    const p = group(stages.facilities, pad.x, y, pad.z, pad.rotation), detail = group(stages.small, pad.x, y, pad.z, pad.rotation);
    cap(p, [[-pad.rx, -pad.rz], [pad.rx, -pad.rz], [pad.rx, pad.rz], [-pad.rx, pad.rz]], 0, roadMat);
    const bays = 5, spacing = pad.rx * 1.65 / bays;
    for (let i = 0; i <= bays; i++) box(detail, .0025, .002, pad.rz * 1.02, pale,
      -pad.rx * .825 + i * spacing, .001, -pad.rz * .30);
    car(detail, -spacing * 1.5, .003, -pad.rz * .22, 0, 0xd7dcd6);
    car(detail, spacing * .5, .003, -pad.rz * .22, 0, 0x7b939c);
    sign(stages.small, pad.x - pad.rx * .7, y, pad.z + pad.rz * .85, pad.rotation);
  }
  function portal(parent, radius, depth = .070) {
    const outer = new THREE.Shape(), inner = radius * .83;
    outer.moveTo(-radius, 0);
    for (let i = 1; i <= 24; i++) { const a = Math.PI - i / 24 * Math.PI; outer.lineTo(Math.cos(a) * radius, Math.sin(a) * radius); }
    outer.lineTo(inner, 0);
    for (let i = 1; i <= 24; i++) { const a = i / 24 * Math.PI; outer.lineTo(Math.cos(a) * inner, Math.sin(a) * inner); }
    outer.closePath();
    const arch = new THREE.ExtrudeGeometry(outer, { depth, bevelEnabled: false }); arch.translate(0, 0, -depth);
    add(parent, arch, pale);
    add(parent, new THREE.CircleGeometry(inner, 24, 0, Math.PI), M(0x27383d, { side: THREE.DoubleSide }), 0, 0, .001);
    box(parent, radius * 1.95, .010, depth + .035, stone, 0, -.010, -.025);
    box(parent, radius * 1.55, .003, depth * .85, M(0xc7dcdf, { roughness: .14, metalness: .28 }), 0, .001, -.022);
  }

  for (const r of plan.roads) {
    ribbon(stages.road, r, r.width * 1.32, pathMat, .004);
    ribbon(stages.road, r, r.width, r.width < .035 ? pathMat : roadMat, .007);
  }
  parking(plan.pads.find(p => p.id === 'parking'));

  if (s.id === 'hoshi') {
    plan.fields.forEach((f, index) => {
      const y = f.y - TERRAIN_INSET + .010;
      const inner = f.points.map(([x, z]) => [f.x + (x - f.x) * .85, f.z + (z - f.z) * .95]);
      const v = [], ix = [];
      for (let i = 0; i < f.points.length; i++) {
        const [x, z] = f.points[i], [u, w] = inner[i];
        v.push(x, Math.max(y, ground(x, z) + .006), z, u, y + .004, w);
        const k = i * 2, n = ((i + 1) % f.points.length) * 2;
        ix.push(k, n, k + 1, k + 1, n, n + 1);
      }
      add(landscape, geometry(v, ix), mtnMat[1]);
      cap(landscape, inner, y, padMats[index % padMats.length]);
    });
    const view = plan.pads.find(p => p.id === 'viewpoint');
    const vy = ground(view.x, view.z) + .007;
    const deck = group(stages.facilities, view.x, vy, view.z, view.rotation);
    cap(deck, [[-.105, -.058], [.105, -.058], [.10, .055], [-.10, .055]], 0, pathMat);
    const lookout = feature('viewpoint', view.x, view.z, view.rotation, 1.8);
    railing(lookout, [[-.095, 0, -.052], [0, 0, -.052], [.095, 0, -.052]], .047);
    sign(lookout, -.064, 0, .033, .12);
    for (const [i, p] of plan.pads.filter(p => p.id.startsWith('farm')).entries()) {
      const g = house(stages.facilities, { x: p.x, z: p.z, y: ground(p.x, p.z) + .006, ry: p.rotation,
        w: p.rx * 1.7, d: p.rz * 1.65, h: .09 + (i % 2) * .016, rh: .065, wall: 0xe8dfcc, roof: snowRoof });
      box(g, p.rx, .036, .005, dark, 0, .024, p.rz * .85);
      box(g, .028, .052, .006, wood, -.033, 0, p.rz * .85);
    }
  } else {
    const river = plan.river;
    // Rock is a thin coating on the actual carved face, with irregular edges.
    for (const side of [-1, 1]) {
      const v = [], ix = [], rows = 76, across = 7;
      for (let i = 0; i <= rows; i++) {
        const t = .12 + i / rows * .69;
        const lo = .098 + .009 * Math.sin(i * .71 + side);
        const hi = .285 + .025 * Math.sin(i * .39 + side) + .014 * Math.cos(i * .93);
        for (let j = 0; j <= across; j++) {
          const p = pathPoint(river, t, side * (lo + (hi - lo) * j / across));
          v.push(...surface(p.x, p.z, .007));
        }
      }
      for (let i = 0; i < rows; i++) for (let j = 0; j < across; j++) {
        const a = i * (across + 1) + j, b = a + across + 1;
        const x = (v[a * 3] + v[(b + 1) * 3]) / 2, z = (v[a * 3 + 2] + v[(b + 1) * 3 + 2]) / 2;
        if (side < 0 && rectangleDistance(plan.pads[0], x, z) < .015) continue;
        if (side > 0) ix.push(a, a + 1, b, a + 1, b + 1, b);
        else ix.push(a, b, a + 1, a + 1, b, b + 1);
      }
      add(landscape, geometry(v, ix), rock[side > 0 ? 0 : 1]);
      // Inclined joints sit in the face, not in a free-standing column wall.
      for (let cluster = 0; cluster < 7; cluster++) for (let j = 0; j < 5; j++) {
        const t = .17 + cluster * .085 + j * .006;
        if (side < 0 && Math.abs(t - .36) < .065) continue;
        const points = [];
        for (let k = 0; k <= 3; k++) {
          const p = pathPoint(river, t + k * .006 * side, side * (.112 + k * .039 + .004 * Math.sin(j + cluster)));
          points.push(surface(p.x, p.z, .010));
        }
        for (let k = 1; k < points.length; k++) beam(landscape, points[k - 1], points[k], .0058 + (j % 2) * .0013, rock[(j + cluster) % 3], 5);
      }
    }
    const bankWidth = t => scenicSmooth(0, .045, t) * (1 - scenicSmooth(.94, 1, t));
    // Water is visible only along the continuously descending, fully incised
    // bed. The patch's uphill transition back into the DEM stays dry.
    const endWidth = t => scenicSmooth(.085, .14, t) * (1 - scenicSmooth(.81, .89, t));
    ribbon(landscape, river, t => .17 * bankWidth(t), stone, .004);
    const waterMat = modelRiverMat.clone();
    waterMat.onBeforeCompile = (shader, renderer) => {
      modelRiverMat.onBeforeCompile.call(waterMat, shader, renderer);
      shader.vertexShader = 'attribute vec2 aStream, aFlowDirection;\n' + shader.vertexShader.replace(
        'vModelFlow=transformed.zx; vModelDir=(modelMatrix*vec4(0.,0.,1.,0.)).xz;',
        'vModelFlow=aStream; vModelDir=(modelMatrix*vec4(aFlowDirection.x,0.,aFlowDirection.y,0.)).xz;');
    };
    waterMat.customProgramCacheKey = () => 'scenic-river-flow-v1';
    const v = [], ix = [], flow = [], direction = []; let previousWidth = 0;
    for (let i = 0; i <= 88; i++) {
      const t = .085 + i / 88 * (.89 - .085), width = river.width * endWidth(t), p = pathPoint(river, t);
      const a = pathPoint(river, t, -width / 2), b = pathPoint(river, t, width / 2);
      const y = Math.max(ground(p.x, p.z), ground(a.x, a.z), ground(b.x, b.z)) + .012;
      v.push(a.x, y, a.z, b.x, y, b.z);
      flow.push(t * river.length, -width / 2, t * river.length, width / 2);
      direction.push(p.nz, -p.nx, p.nz, -p.nx);
      if (i) { const k = i * 2;
        if (previousWidth > 1e-7) ix.push(k - 2, k - 1, k);
        if (width > 1e-7) ix.push(k - 1, k + 1, k);
      }
      previousWidth = width;
    }
    const waterGeo = geometry(v, ix);
    waterGeo.setAttribute('aStream', new THREE.Float32BufferAttribute(flow, 2));
    waterGeo.setAttribute('aFlowDirection', new THREE.Float32BufferAttribute(direction, 2));
    const water = add(landscape, waterGeo, waterMat); water.userData.anim = true;
    for (let i = 0; i < 14; i++) {
      const p = pathPoint(river, .1 + i / 15 * .8, (i % 2 ? 1 : -1) * (.080 + .008 * Math.sin(i * 1.8)));
      const r = .020 + .008 * (i % 3), m = add(landscape, new THREE.DodecahedronGeometry(r, 0), rock[i % 3],
        p.x, ground(p.x, p.z) + r * .30, p.z); m.scale.set(1, .62, .8);
    }
    const opening = plan.opening;
    portal(feature('tunnel-view', opening.x, opening.z, opening.rotation, 2.45), .082);
    const entrance = plan.pads.find(p => p.id === 'entrance');
    const entry = group(stages.facilities, entrance.x, ground(entrance.x, entrance.z) + .006, entrance.z, Math.PI - .1);
    portal(entry, .063, .075);
    const cafePad = plan.pads.find(p => p.id === 'cafe');
    const cafe = house(stages.facilities, { x: cafePad.x, z: cafePad.z, y: ground(cafePad.x, cafePad.z) + .006,
      w: .17, d: .14, h: .12, rh: .13, wall: 0x555851, roof: snowRoof, ry: cafePad.rotation });
    box(cafe, .13, .045, .007, glass, 0, .025, .073);
    add(cafe, new THREE.CircleGeometry(.027, 16), dark, 0, .162, .074);
    const terrace = group(stages.small, cafePad.x, ground(cafePad.x, cafePad.z) + .008, cafePad.z, cafePad.rotation);
    for (const dx of [-.055, .055]) {
      cyl(terrace, .003, .003, .09, wood, dx, 0, .105, 5);
      add(terrace, new THREE.ConeGeometry(.041, .025, 8), pale, dx, .095, .105);
    }
    for (const [i, p] of plan.pads.filter(p => p.id.startsWith('inn')).entries()) {
      const inn = house(stages.facilities, { x: p.x, z: p.z, y: ground(p.x, p.z) + .006, ry: p.rotation,
        w: p.rx * 1.72, d: p.rz * 1.7, h: .105 + i * .012, rh: .063, wall: 0xe5dac3, roof: snowRoof });
      for (const dx of [-.043, .043]) for (const y of [.025, .072]) box(inn, .026, .023, .005, dark, dx, y, p.rz * .87);
    }
    const rail = Array.from({ length: 9 }, (_, i) => {
      const p = pathPoint(plan.roads[0], .54 + i / 8 * .41, -.052); return surface(p.x, p.z, .009);
    });
    railing(stages.small, rail, .053);
    sign(stages.small, -.105, ground(-.105, -.22) + .008, -.22, -.15);
  }

  for (const layer of [landscape, identity, context]) layer.updateMatrixWorld(true);
  const bounds = new THREE.Box3(); for (const layer of [landscape, identity, context]) bounds.expandByObject(layer);
  const [fx, fz] = plan.focus;
  const focus = new THREE.Vector3(ox + fx, SURF + ground(fx, fz) + (s.id === 'kiyotsu' ? .16 : .14), oz + fz);
  return { landscape, identity, context, features, focus, bounds,
    exclusions: { origin: [ox, oz], fields: plan.fields, roads: plan.roads, pads: plan.pads, river: plan.river } };
}
