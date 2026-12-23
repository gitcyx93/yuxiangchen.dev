import { Fn, If, abs, dot, fract, fwidth, max, min, mix, smoothstep, step, vec2, vec3 } from 'three/tsl';
import { PAPER } from './paper.js';

// Match the linear palette used by PAPER_GLSL, including its rounding.
export const paperColour = colour => vec3(...colour.map(v => Number((v ** 2.2).toFixed(4))));
const hash = p => fract(p.dot(vec2(127.1, 311.7)).sin().mul(43758.5453));
export const paperNoise = Fn(([p]) => {
  const i = p.floor(), f = p.fract(), w = f.mul(f).mul(f.mul(-2).add(3));
  return mix(mix(hash(i), hash(i.add(vec2(1, 0))), w.x), mix(hash(i.add(vec2(0, 1))), hash(i.add(1)), w.x), w.y);
});

// The two screen-space widths paperAtNode takes from `height`. Split out so a caller can take them in uniform flow
// and draw the paper itself only where it shows (paperAtWidths); paperAtNode is the two together.
export const paperWidths = height => {
  const x = max(0, height).div(PAPER.interval);
  return { blend: max(fwidth(x.div(PAPER.index)).mul(1.5), .02), width: max(fwidth(x), .0001) };
};
export const paperAtNode = Fn(([height, worldNormal, p, share]) => paperAt(height, worldNormal, p, share, paperWidths(height)));
export const paperAtWidths = (height, worldNormal, p, share, widths) => Fn(() => paperAt(height, worldNormal, p, share, widths))();
function paperAt(height, worldNormal, p, share, { blend, width }) {
  const h = max(0, height), x = h.div(PAPER.interval), band = x.div(PAPER.index);
  let tint = paperColour(PAPER.tints[0]);
  for (let i = 1; i < PAPER.tints.length; i++) {
    tint = mix(tint, paperColour(PAPER.tints[i]), smoothstep(blend.negate().add(i), i, band));
  }
  const light = vec3(-1, 1.6, -1).normalize();
  const shade = dot(worldNormal.normalize(), light).clamp().div(light.y).sub(1).mul(PAPER.shade).add(1);
  const phase = x.fract(), distance = min(phase, phase.oneMinus()).div(width);
  const index = step(.5, abs(x.add(.5).floor().mod(PAPER.index))).oneMinus();
  const stroke = mix(PAPER.line, PAPER.indexLine, index).mul(.5).sub(distance).add(.5).clamp();
  const line = stroke.mul(smoothstep(.18, .4, width).mul(index.mul(.6).oneMinus()).oneMinus()).mul(smoothstep(.05, .2, h));
  const ink = mix(tint.mul(shade), paperColour(PAPER.ink), line.mul(mix(...PAPER.inkStrength, index)));
  const mottling = paperNoise(p.mul(.21)).mul(.55).add(paperNoise(p.mul(.63).add(7.1)).mul(.3)).add(paperNoise(p.mul(2.3).add(3.7)).mul(.15));
  const q = vec2(dot(p, vec2(.94, -.34)), dot(p, vec2(.34, .94)));
  const fibre = paperNoise(q.mul(vec2(3, 38))).mul(.6).add(paperNoise(q.mul(vec2(7, 90)).add(5)).mul(.4));
  const grain = colour => colour.mul(smoothstep(.35, .8, mottling).mul(PAPER.mottle).oneMinus())
    .mul(fibre.sub(.5).mul(2 * PAPER.fibre).add(1)).mul(paperNoise(p.mul(61)).sub(.5).mul(.03).add(1));
  if (!share) return grain(ink);
  const printed = ink.toVar(); // Both contour widths need the whole pixel quad.
  If(share.greaterThan(0), () => { printed.assign(grain(printed)); });
  return printed;
}
