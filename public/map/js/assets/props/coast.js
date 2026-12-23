import * as THREE from 'three';
import { assetMaterial } from '../core/look.js';
import { buildAsset } from '../core/registry.js';
import { makeContext } from '../core/context.js';
import { at, IDENTITY, Pieces, tone } from '../parts/pieces.js';
import { join, lid, repeat, v } from '../ground/coast.js';

function beam(P, a, b, h, w, c) {
  const m = new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(v(1, 0, 0), b.clone().sub(a).normalize()));
  P.box(m.setPosition(a.clone().lerp(b, .5)), a.distanceTo(b) + .03, h, w, c);
}
function row({ group, ctx }, matrices, draw) {
  const P = new Pieces(); draw(P);
  repeat(group, new THREE.Mesh(P.geometry(), assetMaterial(ctx, { albedo: true })), matrices);
}
const position = (x, y, z) => at(IDENTITY, x, y, z);

// Flat carriageway on a riprap bank. The gallery is open on the sea side.
export function coastRoad(s, tunnel) {
  const { rock: P, C, far } = s, H = tunnel ? 2.5 : 4, length = tunnel ? 32 : 49;
  const point = (t, cross, y) => tunnel ? v(cross, y, t) : v(t, y, 5 + cross);
  const run = (a, b, cross, y, h, d, c) => beam(P, point(a, cross, y), point(b, cross, y), h, d, c);
  const end = length / 2;
  run(-end, end, 0, H / 2 - .1, H, 8.8, C.concreteStain);
  for (const sign of [-1, 1]) {
    const start = end * sign, foot = start + (tunnel ? 9 : 11) * sign;
    beam(P, point(start, 0, H - .12), point(foot, 0, -.43), .24, 9.1, C.iron);
    beam(P, point(start - sign * .35, 0, H * .36 - .1), point(foot - sign * .35, 0, -H * .64 - .4), H * 1.23, 8.86, C.concreteStain);
    if (!far) for (const side of [-1, 1]) {
      beam(P, point(start, side * 3.48, H + .025), point(foot, side * 3.48, -.28), .05, .12, C.panel);
      beam(P, point(start, side * 4, H + .16), point(foot, side * 4, -.14), .32, .6, C.concreteOld);
    }
  }
  run(-end, end, 0, H - .11, .22, 9.1, C.iron);
  if (!tunnel) {
    run(-19, 19, -4.2, H + 3, 6.2, .68, C.concreteStain);
    run(-19.7, 19.7, 0, H + 6.4, .91, 10.2, C.concreteOld);
    run(-19.8, 19.8, 4.7, H + 5.92, .54, .64, C.concreteStain);
    const bays = Array.from({ length: 10 }, (_, i) => position(-18.45 + 4.1 * i, H, 9));
    if (far) for (const m of bays) P.box(m.clone().multiply(position(0, 3, 0)), .84, 6, .9, C.panel);
    else row(s, bays, p => {
      p.box(position(0, 3, 0), .79, 6, .86, C.concreteOld);
      p.box(position(0, .31, 0), 1.04, .62, 1.02, C.concreteStain);
      p.box(position(0, 5.67, -4), .91, .69, 9.45, C.concreteOld);
      p.box(at(IDENTITY, 0, 5.1, -.62, 0, -.68), .72, 1.84, .61, C.concreteOld);
      p.box(position(0, 6.88, -3.98), .094, .09, 10, C.concreteStain);
    });
  } else {
    for (const side of [-1, 1]) {
      run(-8.1, 4.1, side * 6.15, 3.1, 6.2, 3, C.concreteStain);
      if (!far) run(-8.2, 4.2, side * 4.65, 4, .32, .17, C.panel);
    }
  }
  if (far) return;
  for (let i = -end + .5; i < end - 1; i += 4) run(i, i + 1.55, 0, H + .026, .045, .14, C.straw);
  for (const side of [-1, 1]) {
    run(-end, end, side * 3.48, H + .024, .04, .12, C.panel);
    const posts = [];
    for (const [a, b] of tunnel ? [[-end, -8.3], [4.3, end]] : [[-end, -19], [19, end]]) {
      run(a, b, side * 4, H + .82, .28, .14, C.steel);
      run(a, b, side * 4, H + .15, .3, .63, C.concreteOld);
      const count = Math.ceil((b - a) / 2.2);
      for (let i = 0; i <= count; i++) posts.push(new THREE.Matrix4().setPosition(point(a + (b - a) * i / count, side * 4, H)));
    }
    row(s, posts, p => {
      p.box(position(0, .54, 0), .17, 1.08, .17, C.concreteStain);
      p.box(position(0, 1.1, 0), .2, .12, .2, C.jacketYellow);
    });
  }
}

export function sacredRope({ rock: P, C, far }) {
  const point = t => v(-9 + t * 20, 18.4 - 5.7 * t - 18 * t * (1 - t), 1.2 + .8 * t);
  const n = far ? 7 : 52;
  for (let i = 0; i < n; i++) {
    const a = point(i / n), b = point((i + 1) / n);
    beam(P, a, b, .49, .47, i % 2 ? C.village.rope : C.straw);
    if (!far) beam(P, a.add(v(0, .2, .16)), b.add(v(0, -.16, .19)), .1, .1, C.gGravel);
  }
  if (far) return;
  for (const t of [.27, .38, .49, .6, .71]) {
    const a = point(t);
    for (let i = 0; i < 4; i++) {
      const b = a.clone().add(v(i % 2 ? -.27 : .45, -.46, .12));
      beam(P, a, b, .38, .075, C.plasterWhite); a.copy(b);
    }
  }
}

export function bridgeAndBeacon({ group, ctx, far, rock: P, C }) {
  const deck = 3.2;
  if (far) {
    const y = x => deck + 2.4 * (1 - ((x + 14) / 12) ** 2);
    for (let x = -26; x < -2; x += 4) beam(P, v(x, y(x), 2), v(x + 4, y(x + 4), 2), 1, 3, C.red);
    P.box(position(6, 10.2, -1), 3.3, 4.4, 3, C.red);
    P.box(position(6, 12.8, -1), 4.3, 1, 4.1, C.slate);
  } else {
    const place = (name, params, x, y, z, turn = 0, scale = 1) => {
      const o = buildAsset(name, params, makeContext({ ...ctx, unit: 1 })).object;
      o.position.set(x, y, z); o.rotation.y = turn; o.scale.multiplyScalar(scale); group.add(o);
    };
    place('taiko-bridge', { length: 24, width: 3.1, rise: .1 }, -14, deck, 2);
    place('torii', { width: 3.1, height: 4.1 }, -.65, deck, 2, Math.PI / 2);
    place('hokora', {}, 6, 8, -1, Math.PI, 2.8);
    for (let i = 0; i < 16; i++) {
      const y = deck + (i + 1) * .3;
      P.box(position(.35 + i * .38, y / 2, 2.17), .41, y, 1.98, i % 2 ? C.stoneCool : C.stonePale);
    }
  }
  for (const x of [-26.7, -1.27]) P.box(position(x, deck / 2, 2), 2.1, deck, 4.25, C.stoneCool);
  P.box(position(6.3, 6.9, .3), 4.8, 2.2, 6.2, C.concreteOld);
  // Tapered white beacon on a stepped masonry plinth, glazed lantern under a red cap.
  const sides = far ? 6 : 14;
  const ring = (r, y) => Array.from({ length: sides }, (_, i) => {
    const a = Math.PI * 2 * i / sides; return v(14 + r * Math.cos(a), y, 1 + r * Math.sin(a));
  });
  let last = ring(2.2, 6);
  for (const [r, y, c] of [[2.1, 9.1, C.stoneCool], [1.43, 9.35, C.panel], [1, 15.4, C.plasterWhite], [1.44, 15.8, C.red], [1, 16, C.iron], [1, 17.2, C.curtain], [1.24, 17.4, C.red]]) {
    const next = ring(r, y); join(P, last, next, c); last = next;
  }
  lid(P, last, v(14, 18.05, 1), C.red);
  if (!far) for (const p of ring(.99, 16.58)) P.box(position(p.x, p.y, p.z), .085, 1.29, .085, C.plasterWhite);
}
