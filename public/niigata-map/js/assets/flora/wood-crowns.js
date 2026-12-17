// A wood seen from a hundred metres and more: each tree one crown on a short bare trunk, all of a wood's trees in two
// instanced meshes. For the slopes behind a scene and the inner wood that the leaf-by-leaf trees (flora/conifers.js
// sugi, flora/trees.js tree-round) do not reach: the same trees as those, read from afar — the sugi a dark spire of
// three drooping tiers, the broadleaf a soft lump of three dabs lit as one mass (as parts/soft.js lights a crown), so
// near and far read as one wood (docs/art-baseline: 远、中、近读起来要是同一样东西). Colours are the near trees' own
// (look.js sugiNeedle/sugiLight, broadleaf keyaki and momiji by season); in winter the broadleaves are bare, a thin
// grey-brown of twigs. Snow settles on the tiers by the material.
// inputs: stems [{ x, z, h, kind: 0 sugi · 1 keyaki · 2 maple, tone (0 … 1) }] in metres; without them the stage's
// sample: `count` trees in a round stand of `radius`.
import * as THREE from 'three';
import { defineAsset } from '../core/registry.js';
import { rng } from '../core/context.js';
import { assetMaterial } from '../core/look.js';
import { mixc, tone } from '../parts/pieces.js';

const TAU = Math.PI * 2;
// One crown, height 1, the foot at the origin: positions, mass-lit normals, a grey tone per corner (the instance colour
// is the species'), aSway (height above the foot, for the wind)
function proto(kind) {
  const pos = [], nor = [], col = [], sway = [], v = new THREE.Vector3(), n = new THREE.Vector3(), c = new THREE.Vector3();
  const put = (p, q, k) => { pos.push(p.x, p.y, p.z); nor.push(q.x, q.y, q.z); col.push(k, k, k); sway.push(Math.max(0, p.y)); };
  const tri = (a, b, d, na, nb, nd, ka, kb, kd) => { put(a, na, ka); put(b, nb, kb); put(d, nd, kd); };
  // the trunk: a five-sided post, dark (bark is about a third of the needles' tone in the near sugi)
  const trunk = (top, rad, k) => { for (let i = 0; i < 5; i++) { const a0 = i / 5 * TAU, a1 = (i + 1) / 5 * TAU, p = a => new THREE.Vector3(Math.cos(a) * rad, 0, Math.sin(a) * rad);
    const A = p(a0), B = p(a1), At = A.clone().setY(top), Bt = B.clone().setY(top), nA = A.clone().normalize(), nB = B.clone().normalize();
    At.x *= .6; At.z *= .6; Bt.x *= .6; Bt.z *= .6; tri(A, At, B, nA, nA, nB, k, k, k); tri(B, At, Bt, nB, nA, nB, k, k, k); } };
  if (kind === 0) {
    trunk(.35, .022, .3);
    // three tiers, each a cone of 9 sides whose skirt droops; normals between the cone's own and the crown's mass
    const centre = new THREE.Vector3(0, .58, 0), tiers = [[.16, .58, .2], [.4, .8, .15], [.62, 1, .1]];
    for (const [y0, y1, r0] of tiers) for (let i = 0; i < 9; i++) {
      const a0 = i / 9 * TAU, a1 = (i + 1) / 9 * TAU, rim = a => new THREE.Vector3(Math.cos(a) * r0, y0 - .02 * Math.sin(a * 3 + y0 * 9), Math.sin(a) * r0), top = new THREE.Vector3(0, y1, 0);
      const A = rim(a0), B = rim(a1), lit = p => n.copy(p).sub(centre).normalize().multiplyScalar(.6).add(v.set(p.x, r0 * .9, p.z).normalize().multiplyScalar(.4)).normalize().clone();
      tri(A, top, B, lit(A), lit(top), lit(B), .72, 1.18, .72);
      const inA = A.clone().multiplyScalar(.55).setY(y0 + .03), inB = B.clone().multiplyScalar(.55).setY(y0 + .03), down = new THREE.Vector3(0, -1, 0); // (the skirt's underside, dark)
      tri(A, B, inB, down, down, down, .38, .38, .3); tri(A, inB, inA, down, down, down, .38, .3, .3);
    }
  } else {
    trunk(.42, .03, .45);
    // three dabs, lit as one mass from the crown's centre
    const centre = new THREE.Vector3(0, .68, 0), ball = new THREE.IcosahedronGeometry(1, 1).attributes.position;
    for (const [x, y, z, s] of [[0, .72, 0, .3], [.15, .6, .08, .22], [-.13, .62, -.1, .23], [.02, .55, -.16, .2]]) {
      for (let i = 0; i < ball.count; i++) { v.fromBufferAttribute(ball, i); const p = new THREE.Vector3(x + v.x * s, y + v.y * s * .85, z + v.z * s);
        n.copy(p).sub(centre).normalize().multiplyScalar(.75).addScaledVector(v, .25).normalize(); put(p, n.clone(), .62 + .3 * Math.max(0, n.y) + .06 * v.x); }
    }
  }
  const g = new THREE.BufferGeometry(), f = (a, k) => new THREE.Float32BufferAttribute(a, k);
  g.setAttribute('position', f(pos, 3)); g.setAttribute('normal', f(nor, 3)); g.setAttribute('color', f(col, 3)); g.setAttribute('aSway', f(sway, 1));
  return g;
}

defineAsset({ name: 'wood-crowns', label: '远林（一棵一团的林冠）', params: {
    count: { label: '棵数（资产台样品）', min: 10, max: 400, step: 10, value: 120 }, radius: { label: '林地半径（米）', min: 10, max: 120, step: 5, value: 45 },
    sugi: { label: '杉的比例', min: 0, max: 1, step: .05, value: .6 } },
  inputs: ['stems'], budget: { triangles: 150000 }, build({ count, radius, sugi, stems }, ctx) {
    const r = rng(ctx.seed), u = ctx.unit, C = ctx.look.albedo, season = ctx.season || 'summer', winter = season === 'winter';
    const list = stems || Array.from({ length: Math.round(count) }, (_, i) => { const a = i * 2.39996 + r() * .3, d = radius * Math.sqrt((i + r()) / count);
      return { x: Math.cos(a) * d, z: Math.sin(a) * d, h: r.range(14, 28), kind: r() < sugi ? 0 : r() < .7 ? 1 : 2, tone: r() }; });
    const broad = (k, t) => { if (winter) return mixc(C.barkPale, C.bark, .35 + .3 * t); // (bare: twigs, grey-brown)
      const pair = (k === 2 ? C.broadleaf.momiji : C.broadleaf.keyaki)[season] || C.broadleaf.keyaki.summer; return mixc(pair[0], pair[1], t); };
    const group = new THREE.Group(), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), col = new THREE.Color(), Y = new THREE.Vector3(0, 1, 0);
    for (const kind of [0, 1]) {
      const mine = list.filter(t => (t.kind === 0) === (kind === 0)); if (!mine.length) continue;
      const mat = assetMaterial(ctx, { albedo: true, sway: 'bough', roughness: .95 }); mat.defines.JOINERY_INSTANCE_SNOW = 1;
      const mesh = new THREE.InstancedMesh(proto(kind), mat, mine.length); mesh.name = kind ? '远林：阔叶' : '远林：杉';
      // a crown's width to its height as the near trees have it (measured on the built assets: sugi 12 m about 4.6 m across,
      // .38; tree-round keyaki 11 m about 9 m, maple 4.4 m about 6 m, so .6–.8): the sugi prototype .4 across at height 1,
      // the broadleaf .75
      mine.forEach((t, i) => { const h = t.h, w = kind ? (winter ? .8 : 1) * (.72 + .2 * t.tone) * h : h * (.85 + .2 * t.tone);
        m4.compose(p.set(t.x, ctx.heightAt(t.x * u, t.z * u) / u - .15, t.z), q.setFromAxisAngle(Y, t.tone * 40), s.set(w, h, w));
        mesh.setMatrixAt(i, m4);
        const c = kind ? broad(t.kind, t.tone) : mixc(C.sugiNeedle, C.sugiLight, t.tone * .8); mesh.setColorAt(i, col.setRGB(...tone(c, .92 + .16 * ((t.tone * 7.3) % 1)))); });
      mesh.castShadow = mesh.receiveShadow = true; mesh.computeBoundingSphere(); group.add(mesh);
    }
    group.scale.setScalar(u); return group;
  } });
