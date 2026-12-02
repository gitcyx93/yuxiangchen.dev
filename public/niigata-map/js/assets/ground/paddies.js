// Asset: rice paddies (田んぼ) as Niigata farmland reads up close. Long flat plots, each held level a little below the
// levees (aze) round it; grass on the levee tops; a concrete irrigation channel along one side. The plots change with
// the season, the way the map's own fields do (js/fields.js), so the near view and the map agree:
//   spring  flooded mirrors with rows of young seedlings
//   summer  deep green rice standing in water, rows still readable
//   autumn  gold rice with drooping heads; some plots already cut to stubble (the scene hangs the sheaves on hasa)
//   winter  cut stubble under snow (ctx.snow), the levees soft ridges
// Every rice hill, stubble and levee tuft is one clump (parts/clump.js) drawn as an instance. In metres, the block
// centred on the origin, plots along x; the scene turns and places it.
import * as THREE from 'three';
import { rng } from '../core/context.js';
import { defineAsset } from '../core/registry.js';
import { assetMaterial, seasonColor, paddyWaterMaterial } from '../core/look.js';
import { clumpGeometry } from '../parts/clump.js';
import { attenuate } from '../parts/water-bed.js';
import { mirrorCaster } from '../core/mirror-window.js';
import { waterMesh } from '../core/water-optics.js';

const BUDGET = 4000000, ROW = .33, HILL = .2, LEVEE = .6, INSET = .35;
const tone = (c, k) => [c[0] * k, c[1] * k, c[2] * k], mixc = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

// What grows in a plot this season: the clump and how tall it stands (m).
function riceKinds(C, season, seed) {
  const head = (S, r) => { // rice heads: a few stems bent right over under their grain
    for (let i = 0; i < 5; i++) { const a = r() * 6.283; S.root = 0;
      S.blade({ x: Math.cos(a) * .02, y: 0, z: -Math.sin(a) * .02 }, a, r.range(.85, 1.02), .028, { lean: .15, arch: r.range(1.9, 2.6), segs: 5, root: tone(C.riceGold, .9), tip: tone(C.riceHead, r.range(.9, 1.1)), own: .3, taper: .7 }); }
  };
  const k = {
    seedling: { blades: 6, radius: .015, len: [.6, 1], skew: 1, width: [.012, .018], lean: [.05, .25], arch: [.2, .7], root: C.riceRoot, tip: C.riceYoung, upright: 1, h: .2 },
    green: { blades: 16, radius: .025, len: [.55, 1], skew: .8, width: [.012, .02], lean: [.04, .2], arch: [.15, .6], root: C.riceRoot, tip: C.riceSun, upright: 1, segs: 2, h: .78 },
    gold: { blades: 12, radius: .03, len: [.55, .85], skew: .8, width: [.012, .02], lean: [.06, .25], arch: [.2, .8], root: C.riceGoldRoot, tip: C.riceGold, upright: 1, segs: 2, h: .95, extra: head },
    stubble: { blades: 9, radius: .03, len: [.7, 1], skew: 1, width: [.008, .012], lean: [.02, .15], arch: [0, .1], root: tone(C.stubble, .6), tip: C.stubble, upright: 1, segs: 1, h: .14 },
  };
  const geo = kind => [0, 1].map(v => clumpGeometry(seed * 17 + v * 101 + kind.length, k[kind]));
  return { k, geo };
}

defineAsset({ name: 'paddies', label: '稻田', params: {
    plotsX: { label: '长向块数', min: 1, max: 6, step: 1, value: 3 }, plotsZ: { label: '宽向块数', min: 1, max: 6, step: 1, value: 2 },
    plotLength: { label: '田块长（米）', min: 8, max: 40, step: 1, value: 22 }, plotWidth: { label: '田块宽（米）', min: 5, max: 20, step: 1, value: 11 },
    cut: { label: '秋天已割的比例', min: 0, max: 1, step: .1, value: .3 }, channel: { label: '水渠', min: 0, max: 1, step: 1, value: 1 },
    detail: { label: '一株株的稻（0 远景简画）', min: 0, max: 1, step: 1, value: 1 } },
  inputs: ['strip', 'plantingStock'], budget: { triangles: BUDGET },
  build({ plotsX, plotsZ, plotLength, plotWidth, cut, channel, detail, strip, plantingStock }, ctx) {
    // A surveyed terrace is one field, not a row of tiny rectangular plots. Its two edges
    // contain matching west→east stations. Keep the existing rectangular generator elsewhere.
    if (strip) {
      plotsX = plotsZ = 1; channel = 0;
      const mid = Math.floor(strip.front.length / 2), first = strip.front[0], last = strip.front.at(-1);
      plotLength = Math.min(60, Math.max(2, Math.hypot(last[0]-first[0], last[1]-first[1])-2*LEVEE));
      plotWidth = Math.min(20, Math.max(2, Math.hypot(strip.back[mid][0]-strip.front[mid][0], strip.back[mid][1]-strip.front[mid][1])-2*LEVEE));
    }
    const r = rng(ctx.seed), C = ctx.look.albedo, u = ctx.unit, season = ctx.season, h = (x, z) => ctx.heightAt(x * u, z * u) / u;
    const grassBase = new THREE.Color(seasonColor(ctx.look.colors.grass, season)).toArray();
    const { k, geo } = riceKinds(C, season, ctx.seed);
    // Leave the host's water, curved floor and bunds untouched; hand it only one seasonal hill.
    if (plantingStock) {
      const kind = { spring:'seedling', summer:'green', autumn:'gold', winter:'stubble' }[season];
      const geometry = clumpGeometry(ctx.seed * 17 + kind.length, k[kind]);
      const m = new THREE.Mesh(geometry, assetMaterial(ctx, { albedo:true, grass:true, sway:true, side:THREE.DoubleSide }));
      m.scale.y = k[kind].h;
      return m;
    }
    const W = plotsX * (plotLength + LEVEE) + LEVEE, D = plotsZ * (plotWidth + LEVEE) + LEVEE;
    const pos = [], nor = [], col = [], water = [], mud = [];
    const tri = (a, b, c, cl) => { const n = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a)).normalize();
      for (const p of [a, b, c]) { pos.push(p.x, p.y, p.z); nor.push(n.x, n.y, n.z); col.push(...cl); } };
    const quad = (a, b, c, d, ca, cb = ca) => { tri(a, b, c, ca); tri(a, c, d, cb); };
    const P = (x, y, z) => {
      if (!strip) return new THREE.Vector3(x,y,z);
      const n=strip.front.length-1, u=Math.max(0,Math.min(n,(x/W+.5)*n)), i=Math.min(n-1,Math.floor(u)), f=u-i, v=z/D+.5;
      const at = axis => { const a=strip.front[i][axis]+f*(strip.front[i+1][axis]-strip.front[i][axis]);
        const b=strip.back[i][axis]+f*(strip.back[i+1][axis]-strip.back[i][axis]); return a+(b-a)*v; };
      return new THREE.Vector3(at(0),y,at(1));
    };
    // Don't span a bend with one large floor triangle: split the water, mud and distant rice as well.
    const floorQuads = (x0,z0,x1,z1,y,emit) => {
      const n=strip?Math.ceil(x1-x0):1;
      for(let i=0;i<n;i++){const a=x0+(x1-x0)*i/n,b=x0+(x1-x0)*(i+1)/n;
        emit(P(a,y,z0),P(a,y,z1),P(b,y,z1),P(b,y,z0));}
    };

    // Plots: each level, at the lowest ground under it, so the block steps down a slope as terraces do.
    const plots = [];
    for (let j = 0; j < plotsZ; j++) for (let i = 0; i < plotsX; i++) {
      const x0 = -W / 2 + LEVEE + i * (plotLength + LEVEE), z0 = -D / 2 + LEVEE + j * (plotWidth + LEVEE), x1 = x0 + plotLength, z1 = z0 + plotWidth;
      const floor = strip ? strip.height + .025 : Math.min(h(x0, z0), h(x1, z0), h(x0, z1), h(x1, z1), h((x0 + x1) / 2, (z0 + z1) / 2)) + .025; // mud must clear an uncut stage/terrain tile
      const kind = season === 'spring' ? 'seedling' : season === 'summer' ? 'green' : season === 'winter' || r() < cut ? 'stubble' : 'gold';
      plots.push({ x0, z0, x1, z1, floor, kind, shade: r.range(.82, 1.14) }); // planted on different days: each plot its own shade
    }
    // Levees: a low trapezoid round every plot, grassed on top, earth on its flanks, wobbling a little as dug by hand.
    const top = mixc(tone(grassBase, .7), C.soilWorn, .25), flank = mixc(C.soilWorn, C.soilPacked, .5), tufts = [];
    const levee = (ax, az, bx, bz, y) => {
      const len = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(len)), dx = (bx - ax) / len, dz = (bz - az) / len, sx = -dz, sz = dx;
      let prev = null;
      for (let i = 0; i <= n; i++) { const t = i / n, cx = ax + (bx - ax) * t, cz = az + (bz - az) * t, w = 1 + .12 * Math.sin(cx * 1.3 + cz * .7) + r.jit(.05), lift = .26 + .025 * Math.sin(cx * .9 - cz * 1.1);
        const ring = [[-.55 * w, -.25], [-.28 * w, lift], [.28 * w, lift], [.55 * w, -.25]].map(([o, dy]) => P(cx + sx * o, y + dy, cz + sz * o));
        if (prev) { quad(prev[0], ring[0], ring[1], prev[1], flank); quad(prev[1], ring[1], ring[2], prev[2], top); quad(prev[2], ring[2], ring[3], prev[3], flank); }
        if (i < n) for (const o of [-.17, 0, .17]) if (r() < .8) tufts.push([cx + sx * o * w + r.jit(.08), y + lift, cz + sz * o * w + r.jit(.08)]);
        prev = ring; }
    };
    for (const p of plots) {
      const y = p.floor, e = LEVEE / 2;
      levee(p.x0 - e, p.z0 - e, p.x1 + e, p.z0 - e, y); levee(p.x0 - e, p.z1 + e, p.x1 + e, p.z1 + e, y);
      levee(p.x0 - e, p.z0 - e, p.x0 - e, p.z1 + e, y); levee(p.x1 + e, p.z0 - e, p.x1 + e, p.z1 + e, y);
      // the floor: water in spring and summer, bare mud (or snow) after the harvest
      const wet = season === 'spring' || season === 'summer', d = wet ? .095 : 0, c = attenuate(ctx,tone(C.paddyMud,r.range(.9,1.1)),d);
      floorQuads(p.x0,p.z0,p.x1,p.z1,y,(a,b,q,e)=>mud.push([a,b,q,e,c])); // follows a curved terrace strip
      if (wet) floorQuads(p.x0,p.z0,p.x1,p.z1,y+d,(a,b,q,e)=>water.push({quad:[a,b,q,e],kind:'paddy',d}));
    }
    if (channel) { // a concrete U-channel along the long side, a hand's depth of water running in it
      const z = -D / 2 - .55, y = Math.min(...plots.map(p => p.floor)) + .25, c = tone(C.concrete, 1);
      for (const [za, zb] of [[z - .38, z - .3], [z + .3, z + .38]]) { // two walls, top and both faces
        quad(P(-W / 2, y, za), P(-W / 2, y, zb), P(W / 2, y, zb), P(W / 2, y, za), c);
        quad(P(-W / 2, y - .6, za), P(-W / 2, y, za), P(W / 2, y, za), P(W / 2, y - .6, za), tone(c, .8));
        quad(P(W / 2, y - .6, zb), P(W / 2, y, zb), P(-W / 2, y, zb), P(-W / 2, y - .6, zb), tone(c, .8)); }
      const invert=dy=>[P(-W/2,y-.25+dy,z-.3),P(-W/2,y-.25+dy,z+.3),P(W/2,y-.25+dy,z+.3),P(W/2,y-.25+dy,z-.3)];
      quad(...invert(0),attenuate(ctx,C.water.silt,.13));
      if (season !== 'winter') water.push({quad:invert(.13),kind:'channel',d:.13});
    }
    for (const [a, b, c, d, cl] of mud) quad(a, b, c, d, cl);
    if (!detail) for (const p of plots) { // seen from afar: the rice is one surface at its height, the plot's own shade
      if (p.kind === 'stubble') continue; const kind = k[p.kind], y = p.floor + kind.h * (p.kind === 'seedling' ? .3 : .82), c = tone(mixc(kind.root, kind.tip, .62), p.shade);
      if (p.kind === 'seedling') continue; // young rice: from afar the water is what shows
      floorQuads(p.x0+.1,p.z0+.1,p.x1-.1,p.z1-.1,y,(a,b,d,e)=>quad(a,b,d,e,c)); }

    const group = new THREE.Group(), f = (a, n) => new THREE.Float32BufferAttribute(a, n);
    const ground = new THREE.BufferGeometry(); ground.setAttribute('position', f(pos, 3)); ground.setAttribute('normal', f(nor, 3)); ground.setAttribute('color', f(col, 3));
    const earth = new THREE.Mesh(ground, assetMaterial(ctx, { albedo: true })); earth.receiveShadow = earth.castShadow = true; earth.name = '田埂与田面'; group.add(earth);
    mirrorCaster(earth.material);
    // A stepped block must not reflect its trees about the height of a different plot.
    const levels=new Map(); for(const w of water){const key=w.kind+':'+w.quad[0].y;
      if(!levels.has(key))levels.set(key,[]);levels.get(key).push(w);}
    for(const layer of levels.values()){
      const {kind,quad:[origin]}=layer[0],p=[],uv=[],flow=[],dep=[],g=new THREE.BufferGeometry();
      for(const {quad:[a,b,c,e],d} of layer)for(const v of [a,b,c,a,c,e]){p.push(...v.toArray());uv.push(v.x,v.z);flow.push(1,0);dep.push(d);}
      for(const [name,arr,n] of [['position',p,3],['waterUV',uv,2],['flowDir',flow,2],['column',dep,1]])g.setAttribute(name,f(arr,n));
      group.add(waterMesh(g,paddyWaterMaterial(ctx,kind),kind==='paddy'?'田水':'渠水',origin.y,kind==='paddy' && season==='spring'));
    }

    // Rice: rows across each plot, a hill every HILL metres. Thin the rows if the whole block would pass the budget.
    // Far plots never use a hill prototype. Detailed plots share their two variants
    // between budget calculation and planting, without changing either RNG stream.
    const geos = {}, variants = kind => geos[kind] ??= geo(kind);
    const triOf = kind => variants(kind)[0].index.count / 3, levTri = 0;
    let hills = 0; for (const p of plots) hills += Math.floor((p.z1 - p.z0 - 2 * INSET) / ROW) * Math.floor((p.x1 - p.x0 - 2 * INSET) / HILL);
    const most = detail ? Math.max(...plots.map(p => triOf(p.kind))) : 0, room = BUDGET - pos.length / 9 - 2 * levTri - tufts.length * 60;
    const thin = Math.max(1, Math.sqrt(hills * most / Math.max(1, room)));
    const sets = new Map(), M = new THREE.Matrix4(), q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0);
    const add = (key, makeGeo, x, y, z, w, hh, shade = 1) => { if (!sets.has(key)) sets.set(key, { geo: makeGeo(), m: [], tone: [] }); const s = sets.get(key);
      M.compose(P(x, y, z), q.setFromAxisAngle(UP, r() * 6.283), new THREE.Vector3(w, hh, w)); s.m.push(...M.elements); const t = r.range(.88, 1.12) * shade; s.tone.push(t, t, t); };
    if (detail) for (const p of plots) {
      const kind = k[p.kind], rows = Math.floor((p.z1 - p.z0 - 2 * INSET) / (ROW * thin)), per = Math.floor((p.x1 - p.x0 - 2 * INSET) / (HILL * thin));
      for (let a = 0; a < rows; a++) for (let b = 0; b < per; b++) {
        const v = (a + b) & 1, x = p.x0 + INSET + (b + .5) * HILL * thin + r.jit(.025), z = p.z0 + INSET + (a + .5) * ROW * thin + r.jit(.02);
        add(p.kind + v, () => geos[p.kind][v], x, p.floor + (p.kind === 'seedling' || p.kind === 'green' ? .02 : 0), z, r.range(.9, 1.1), kind.h * r.range(.88, 1.08), p.shade);
      }
    }
    // Levee grass: short, the season's colour, kept to the top of the bank.
    const dry = season === 'winter' ? .8 : season === 'autumn' ? .45 : 0, lb = mixc(grassBase, C.plume, dry);
    const leveeGeo = () => clumpGeometry(ctx.seed * 7 + 3, { blades: 10, radius: .08, len: [.5, 1], root: tone(C.grassRoot, .45), tip: tone(lb, 1.4), segs: 2 });
    for (const [x, y, z] of tufts) add('levee', leveeGeo, x, y - .01, z, r.range(.8, 1.3), r.range(.16, .32));

    for (const [key, s] of sets) {
      const n = s.m.length / 16, g = s.geo.clone(); g.setAttribute('aGroundSlope', new THREE.InstancedBufferAttribute(new Float32Array(2 * n), 2));
      const mesh = new THREE.InstancedMesh(g, assetMaterial(ctx, { albedo: true, sway: true, side: THREE.DoubleSide, grass: true }), n);
      mesh.instanceMatrix.array.set(s.m); mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(s.tone), 3);
      mesh.receiveShadow = true; mesh.castShadow = key !== 'levee'; mesh.userData.omitWaterReflection = true; mesh.name = key === 'levee' ? '田埂草' : '稻'; mesh.computeBoundingSphere(); group.add(mesh);
    }
    group.scale.setScalar(u); return group;
  } });
