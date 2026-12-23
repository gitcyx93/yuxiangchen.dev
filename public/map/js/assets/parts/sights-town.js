import { rng } from '../core/context.js';
import { Joinery, F } from './joinery.js';
import { at, tone } from './pieces.js';

// Front to back: z, walking height, level half-width, toe half-width, shift of the centre.
// Both forms read the same cross sections and the same stair landings.
export const slopes = {
  koryu: [[15, 0, 2, 5, 0], [10, 2.16, 2.25, 8, 0], [6, 4.32, 2.5, 10, 0], [2, 6.48, 3, 11, 0],
    [-2, 8.64, 5.7, 13, 0], [-10.8, 8.64, 5.8, 12, 0], [-15, 0, 3, 7, -.8]],
  kasuga: [[19, 0, 3, 7, 0], [15, 0, 7, 11, 0], [12, 2, 10, 14, 2], [10, 2, 10, 15, 2],
    [7, 4.2, 11, 17, -1], [5, 4.2, 11, 17, -1], [2, 6.4, 10, 16, 1], [0, 6.4, 10, 16, 1],
    [-3, 8, 7, 15, 0], [-12, 8, 7, 15, -1], [-17, 0, 4, 10, -1]],
  village: [[11, 0, 7, 12, 2], [8, 1.15, 13.5, 16, 1], [-3, 1.15, 14, 17, 0],
    [-5, 2.45, 13.5, 16.5, -1], [-14, 2.45, 13.5, 17, -1], [-18, 0, 10, 14, -1]],
};
export const ascent = {
  koryu: [0, 0, 0, 0, 0],
  kasuga: [0, 0, 7.4, 7.4, -8, -8, 5.8, 5.8, 0],
};

// All joinery (including repeated battens, railings and paving stones) is instanced in metres.
export function townAsset(name, label, triangles, draw, params = {}, inputs = []) {
  return { name, label, params, inputs, budget: { triangles }, build(p, ctx) {
    const J = new Joinery(ctx);
    draw(J, rng(ctx.seed), p);
    const g = J.finish();
    g.scale.setScalar(ctx.unit);
    return g;
  } };
}

// Sliding lights set back behind the sill, head and jambs. Facades face +z.
export function screen(J, M, w, h, pane, bars) {
  const C = J.C;
  J.box(M, w, h, .07, C.dark);
  J.box(at(M, 0, 0, .045), w - .13, h - .12, .04, pane);
  for (const s of [-1, 1]) {
    J.box(at(M, 0, s * h / 2, .1), w + .24, .11, .27, C.wood);
    J.box(at(M, s * w / 2, 0, .08), .12, h, .17, C.templeWood);
  }
  for (let i = 1; i < bars; i++) J.box(at(M, w * (i / bars - .5), 0, .1), .048, h, .07, C.wood);
  J.box(at(M, 0, .13 * h, .09), w, .045, .06, C.wood);
}

// Short tiled awning, rising at the wall. Origin on its back edge.
export function awning(J, M, w, d, r) {
  const C = J.C, roof = at(M, 0, 0, 0, 0, .23);
  J.box(at(roof, 0, 0, d / 2), w, .16, d, C.wood);
  const n = Math.ceil(w / .24);
  for (let i = 0; i < n; i++) {
    const x = w * ((i + .5) / n - .5);
    J.box(at(roof, x, .107, d / 2), w / n, .075, d + .07, tone(C.tile, r.range(.86, 1.25)));
    J.box(at(roof, x, .153, d / 2), .065, .056, d + .1, tone(C.tile, 1.4));
  }
  J.box(at(roof, 0, -.09, d), w, .12, .1, C.dark);
}

export function paving(J, r, path, width) {
  for (let i = 1; i < path.length; i++) {
    const [x, z] = path[i - 1], dx = path[i][0] - x, dz = path[i][1] - z;
    const length = Math.hypot(dx, dz), n = Math.ceil(length / .82);
    for (let j = 0; j < n; j++) {
      const t = (j + .5) / n;
      J.box(at(F, x + t * dx, -.13 + r.jit(.01), z + t * dz, Math.atan2(dx, dz) + r.jit(.015)),
        width * r.range(.94, 1.05), .36, length / n - .016, tone(J.C.stonePale, r.range(.76, 1.04)));
    }
  }
}
