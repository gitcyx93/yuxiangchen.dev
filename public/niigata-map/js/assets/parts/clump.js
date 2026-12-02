// Part: a clump of blades fountaining out of one root, the way the art reference grows its near grass (docs/art-baseline
// "草地"): many thin blades, most short and a few tall, the outer ones leaning further out, each blade its own tone,
// dark at the root and light at the tip. 1 unit tall: the instance that draws it scales it to the plant's height.
// Grass tufts, rice hills, stubble and levee grass are all this with other numbers. Not an asset: no params, no budget.
import { rng } from '../core/context.js';
import { Soft, V } from './soft.js';

const tone = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
// o: { blades, radius (m at the foot), len: [shortest, tallest], skew (>1: most short), width: [min, max] (m),
//      lean: [upright, outer], arch: [min, max] (radians bent over by the tip), root, tip (linear colours), segs, own,
//      extra(S, r): adds more (rice heads) into the same Soft }
export function clumpGeometry(seed, o) {
  const { blades, radius = .1, len = [.42, 1.04], skew = 1.7, width = [.011, .022], lean = [.1, .6], arch = [.35, 1.25], root, tip, segs = 3, own = .22, upright = 0 } = o;
  const r = rng(seed), S = new Soft({ indexed: true });
  for (let b = 0; b < blades; b++) {
    const a = r() * 6.283, out = Math.sqrt(r()), d = radius * out, foot = V(Math.cos(a) * d, 0, -Math.sin(a) * d);
    const l = len[0] + (len[1] - len[0]) * r() ** skew, turn = upright ? r() * 6.283 : a + r.jit(.7);
    S.root = 0;
    S.blade(foot, turn, l, width[0] + (width[1] - width[0]) * r(), { lean: lean[0] + (lean[1] - lean[0]) * out + .12 * r(), arch: arch[0] + (arch[1] - arch[0]) * r(), segs,
      root: tone(root, .8 + .4 * r()), tip: tone(tip, r.range(.84, 1.16)), own });
  }
  o.extra?.(S, r);
  return S.geometry();
}
