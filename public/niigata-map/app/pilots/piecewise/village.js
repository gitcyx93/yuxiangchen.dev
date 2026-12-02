// Small things that say "a Japanese village": concrete utility poles along the lane with sagging
// wires and a service drop to the house, a white kei truck parked by the gate, tools leaning
// under the eave. Laid as pieces like everything else; the wires are one merged tube mesh.
import * as THREE from 'three';
import { rng, vary, pieceMaterial, roundGeometry, coneGeometry, bevelBoxGeometry } from './pieces.js';
import { LAYOUT } from './yard.js';

export function defineVillageKit(P) {
  const box = bevelBoxGeometry();
  P.define('concrete', coneGeometry(14, 0.36), pieceMaterial({ roughness: 0.9, mottle: 0.12, scale: 3, weather: 'stone' }));
  P.define('steel', box, pieceMaterial({ bevel: 0.004, roughness: 0.5, metalness: 0.4, mottle: 0.1, scale: 8 }));
  P.define('porcelain', roundGeometry(10), pieceMaterial({ roughness: 0.3, mottle: 0.02 }), { cast: false });
  P.define('drum', roundGeometry(16), pieceMaterial({ roughness: 0.55, metalness: 0.2, mottle: 0.05 }));
  P.define('paint', box, pieceMaterial({ bevel: 0.035, roughness: 0.32, mottle: 0.03, scale: 4 }));
  P.define('glass', box, pieceMaterial({ bevel: 0.01, roughness: 0.12, metalness: 0.15, mottle: 0 }));
  P.define('tyre', roundGeometry(18), pieceMaterial({ roughness: 0.9, mottle: 0.05 }));
  P.define('crate', box, pieceMaterial({ bevel: 0.015, roughness: 0.6, mottle: 0.04 }));
}

const V = (x, y, z) => new THREE.Vector3(x, y, z);
function catenary(a, b, sag, n = 24) { const pts = []; for (let i = 0; i <= n; i++) { const t = i / n; pts.push(a.clone().lerp(b, t).add(V(0, -sag * 4 * t * (1 - t), 0))); } return pts; }

export function buildVillage(P, field, seed) {
  const r = rng(seed), H = (x, z) => (Math.abs(x) < 20 && Math.abs(z) < 20 ? field.height(x, z) : -0.1);
  const count = {}, mark = (name, fn) => { const a = P.count(); fn(); count[name] = P.count() - a; };
  const wires = [];
  // ---- 電柱: concrete poles along the south side of the lane, 30 m apart ----
  const zP = LAYOUT.road.z1 + 0.75, poles = [-82.4, -52.4, -22.4, 7.6, 37.6, 67.6, 97.6];
  const grey = () => vary('#a3a29b', r, 0.04, 0.03);
  mark('电线杆', () => {
    for (const x of poles) {
      const y0 = H(x, zP), g = new THREE.Matrix4().setPosition(x, y0, zP);
      P.put('concrete', g, [0, 5.0, 0], [0.33, 10.6, 0.33], grey(), [r.jit(0.006), 0, r.jit(0.006)]);
      P.put('steel', g, [0, 9.55, 0], [0.07, 0.07, 1.7], vary('#6a6c6c', r, 0.05));                         // 腕金 for the three high-voltage lines
      for (const s of [-0.7, 0, 0.7]) { P.put('porcelain', g, [0, 9.68, s], [0.09, 0.16, 0.09], '#e8e6df'); P.put('porcelain', g, [0, 9.78, s], [0.13, 0.03, 0.13], '#e8e6df'); }
      P.put('steel', g, [0, 8.25, 0], [0.06, 0.06, 0.9], vary('#6a6c6c', r, 0.05));                         // low-voltage arm
      for (const s of [-0.35, 0.35]) P.put('porcelain', g, [0, 8.36, s], [0.07, 0.12, 0.07], '#e8e6df');
      for (let k = 0; k < 7; k++) P.put('steel', g, [0, 2.2 + k * 0.45, 0], [0.34, 0.025, 0.025], '#5c5f60', [0, k * 1.5708, 0]);   // 足場ボルト
      P.put('crate', g, [0, 1.8, -0.17], [0.18, 0.32, 0.012], '#2f6fae');                                     // address plate
      P.put('crate', g, [0, 1.62, -0.172], [0.16, 0.06, 0.012], '#f2f1ea');
      if (x === 7.6) { P.put('drum', g, [0, 7.1, 0.38], [0.5, 0.8, 0.5], '#8d918f'); P.put('drum', g, [0, 7.53, 0.38], [0.44, 0.06, 0.44], '#7c807e');   // 柱上変圧器
        P.put('steel', g, [0, 7.1, 0.16], [0.1, 0.5, 0.08], '#5c5f60'); }
    }
    for (let i = 0; i < poles.length - 1; i++) {
      const xa = poles[i], xb = poles[i + 1], ya = H(xa, zP), yb = H(xb, zP);
      for (const s of [-0.7, 0, 0.7]) wires.push({ pts: catenary(V(xa, ya + 9.8, zP + s), V(xb, yb + 9.8, zP + s), 0.45), r: 0.008 });
      for (const s of [-0.35, 0.35]) wires.push({ pts: catenary(V(xa, ya + 8.4, zP + s), V(xb, yb + 8.4, zP + s), 0.55), r: 0.009 });
      wires.push({ pts: catenary(V(xa, ya + 6.0, zP + 0.2), V(xb, yb + 6.0, zP + 0.2), 0.7), r: 0.018 });        // telephone cable
    }
    // service drop: from the transformer pole over the yard to the east gable of the house
    const xa = 7.6, ya = H(xa, zP);
    wires.push({ pts: catenary(V(xa, ya + 8.3, zP - 0.1), V(2.08, 3.2, -1.6), 0.9, 40), r: 0.011 });
  });

  // ---- 軽トラ: a white kei truck on the lane, nose toward the gate ----
  mark('轻卡', () => {
    const x = 10.6, z = (LAYOUT.road.z0 + LAYOUT.road.z1) / 2 - 0.35, yaw = Math.PI + 0.04;
    const g = new THREE.Matrix4().makeRotationY(yaw).setPosition(x, H(x, z) + 0.0, z), W = '#e8e7e1', D = '#26282a', w = () => vary(W, r, 0.008, 0.01);
    for (const [fx, fz] of [[1.02, 1], [1.02, -1], [-0.92, 1], [-0.92, -1]]) { P.put('tyre', g, [fx, 0.27, fz * 0.58], [0.54, 0.17, 0.54], '#1d1e1f', [Math.PI / 2, 0, 0]);
      P.put('drum', g, [fx, 0.27, fz * 0.667], [0.3, 0.012, 0.3], '#b7b8b4', [Math.PI / 2, 0, 0]); }
    P.put('steel', g, [0.0, 0.42, 0], [3.1, 0.14, 1.02], D);
    P.put('paint', g, [1.06, 0.78, 0], [1.24, 0.58, 1.47], w());                       // cab, lower
    P.put('paint', g, [0.97, 1.38, 0], [1.02, 0.66, 1.43], w());                       // cab, upper
    P.put('glass', g, [1.43, 1.37, 0], [0.04, 0.5, 1.3], '#2c3438', [0, 0, 0.2]);       // windscreen
    P.put('glass', g, [0.99, 1.42, 0], [0.74, 0.4, 1.445], '#2c3438');                  // side windows
    P.put('glass', g, [0.455, 1.43, 0], [0.02, 0.32, 1.05], '#2c3438');                 // rear window
    P.put('paint', g, [1.0, 1.71, 0], [0.96, 0.04, 1.38], w());
    P.put('steel', g, [1.69, 0.55, 0], [0.12, 0.16, 1.5], '#3a3c3e');                   // bumper
    P.put('steel', g, [1.69, 0.86, 0], [0.03, 0.14, 0.62], '#2a2c2e');                  // grille
    for (const s of [-1, 1]) { P.put('glass', g, [1.68, 0.98, s * 0.55], [0.03, 0.12, 0.2], '#d9dcd6');
      P.put('steel', g, [1.38, 1.3, s * 0.82], [0.1, 0.13, 0.05], D);
      P.put('crate', g, [-1.56, 0.66, s * 0.6], [0.03, 0.14, 0.12], '#a6281e');
      P.put('steel', g, [0.62, 0.75, s * 0.745], [0.006, 0.5, 0.012], '#9a9a94'); }      // door seam
    P.put('paint', g, [-0.55, 0.69, 0], [1.98, 0.06, 1.44], w());                       // bed floor
    for (const s of [-1, 1]) P.put('paint', g, [-0.55, 0.88, s * 0.7], [1.98, 0.34, 0.04], w());
    P.put('paint', g, [-1.53, 0.88, 0], [0.04, 0.34, 1.44], w());
    for (const s of [-1, 1]) P.put('steel', g, [0.43, 1.2, s * 0.68], [0.04, 0.95, 0.04], '#cfcfca');   // 鳥居 guard
    P.put('steel', g, [0.43, 1.66, 0], [0.04, 0.04, 1.4], '#cfcfca');
    for (let k = 0; k < 6; k++) P.put('steel', g, [0.43, 1.0 + k * 0.11, 0], [0.012, 0.012, 1.36], '#cfcfca');
    P.put('crate', g, [-0.2, 0.9, 0.3], [0.52, 0.32, 0.37], '#d98a2a', [0, 0.05, 0]); P.put('crate', g, [-0.2, 0.9, -0.15], [0.52, 0.32, 0.37], '#d9b12a', [0, -0.03, 0]);
    P.put('crate', g, [-0.25, 1.22, 0.08], [0.52, 0.3, 0.37], '#d98a2a', [0, 0.12, 0]);
    P.put('drum', g, [-1.0, 0.86, -0.25], [0.32, 1.0, 0.32], '#3d6fa8', [Math.PI / 2, 0.4, 0]);   // rolled tarp
  });

  // ---- tools leaning under the eave at the south-east corner ----
  mark('农具', () => {
    const f = new THREE.Matrix4().makeRotationY(-0.1).setPosition(2.22, 0.46, -0.2), wood = () => vary('#9a7a52', r, 0.05);
    P.put('round', f, [0.0, 0.66, 0], [0.035, 1.42, 0.035], wood(), [0, 0, -0.32]); P.put('steel', f, [0.24, 0.02, 0], [0.04, 0.2, 0.16], '#55504a', [0, 0, 0.2]);   // 鍬
    const g = new THREE.Matrix4().makeRotationY(-0.25).setPosition(2.25, 0.46, -0.85);
    P.put('round', g, [0.0, 0.7, 0], [0.03, 1.6, 0.03], vary('#c2a86a', r, 0.04), [0, 0, -0.26]);                                                                  // 竹熊手
    for (let k = 0; k < 9; k++) P.put('lath', g, [0.27 + Math.sin((k - 4) * 0.12) * 0.02, -0.12, (k - 4) * 0.035], [0.012, 0.42, 0.012], vary('#c7ad70', r, 0.05), [(k - 4) * 0.09, 0, -0.32]);
    const b = new THREE.Matrix4().setPosition(2.55, 0.0 + field.height(2.55, 0.5), 0.5);
    P.put('drum', b, [0, 0.16, 0], [0.34, 0.32, 0.34], vary('#8a7148', r, 0.04)); P.put('drum', b, [0, 0.33, 0], [0.37, 0.03, 0.37], vary('#76603c', r, 0.04));          // 籠
  });

  // the wires: one merged mesh of thin tubes
  const geos = wires.map(w => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(w.pts), w.pts.length * 2, w.r, 5, false));
  const pos = [], nor = [];
  for (const gg of geos) { const n = gg.toNonIndexed(); pos.push(...n.attributes.position.array); nor.push(...n.attributes.normal.array); }
  const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); wg.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  const wm = new THREE.Mesh(wg, new THREE.MeshStandardMaterial({ color: '#2e3032', roughness: 0.6 })); wm.castShadow = true; wm.name = 'wires';
  return { count, wires: wm };
}
