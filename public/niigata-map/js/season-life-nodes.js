// season-life.js as nodes (numbers and reasons there).
import { Fn, If, cameraPosition, dot, float, floor, fract, mix, positionWorld, sin, smoothstep, vec2, vec3 } from 'three/tsl';
import { SEASON_LIFE as L } from './season-life.js';

// the limit on a paddy's own number under which it is reaped early, at p (the map's xz); season-life.js cutLimit
export function cutLimitNode(p, fallow, cut) { if (!L.on) return float(cut);
  const W = L.harvest.wave, S = L.harvest.share, s = sin(p.x.mul(W[0]).add(W[1])).mul(sin(p.y.mul(W[2]).add(W[3]))).mul(.5).add(.5);
  return s.mul(s).mul(s.mul(-2).add(3)).mul(S[1] - S[0]).add(fallow + S[0]); }
// the wind in the rice: a tone over a paddy's colour. gust: fieldWind (−1 … 1 by the wind's strength); standing: how
// much of the paddy is standing rice this season (0 … 1)
export function swellTone(gust, standing, world = positionWorld) { const S = L.swell;
  return mix(vec3(1), mix(vec3(...S.dark), vec3(...S.light), gust.mul(.5).add(.5).clamp()), standing.mul(smoothstep(...S.range, cameraPosition.distance(world)).oneMinus())); }
const hash = p => { const a = fract(vec3(p.x, p.y, p.x).mul(.1031)), b = a.add(dot(a, vec3(a.y, a.z, a.x).add(33.33))); return fract(b.x.add(b.y).mul(b.z)); };
const noise = p => { const i = floor(p), f = fract(p), u = f.mul(f).mul(vec2(3).sub(f.mul(2)));
  return mix(mix(hash(i), hash(i.add(vec2(1, 0))), u.x), mix(hash(i.add(vec2(0, 1))), hash(i.add(1)), u.x), u.y); };
// the big rivers' banks in spring and autumn: the ground's colour with the belt over it. sd: distance from the water's
// edge (cells); width: the river's width (cells); p: the map's xz; share: where the land is open ground
export function riverside(colour, { season, sd, width, p }, world = positionWorld, share = float(1)) { const R = L.riverside;
  const belt = smoothstep(0, .35, sd).mul(smoothstep(R.reach * .55, R.reach, sd).oneMinus()).mul(smoothstep(...R.trunk, width));
  return Fn(() => {
    // Keep upstream texture samples unconditional. Only compute the three
    // noise bands on a bank that can actually carry spring or autumn colour.
    const result = colour.toVar(), bank = belt.toVar(), open = share.toVar();
    const reach = smoothstep(...R.far, cameraPosition.distance(world)).oneMinus().toVar();
    If(season.x.notEqual(0).or(season.z.notEqual(0)).and(bank.notEqual(0)).and(open.notEqual(0)).and(reach.notEqual(0)), () => {
      const drift = smoothstep(...R.cover, noise(p.div(R.grain).add(31.7)).mul(.65).add(noise(p.div(R.grain * .31).add(9.2)).mul(.35)));
      const speck = noise(p.div(R.fine[0]).add(77)).sub(.5).mul(R.fine[1]).add(1);
      const k = bank.mul(drift).mul(open).mul(reach);
      const spring = mix(result, vec3(...R.spring.colour).mul(speck), k.mul(season.x).mul(R.spring.share));
      result.assign(mix(spring, vec3(...R.autumn.colour).mul(speck), k.mul(season.z).mul(R.autumn.share)));
    });
    return result;
  })();
}
// spring's snow shapes: how much of the slope's snow is left at a point (1 outside spring and well above the line).
// spring: the season's weight; h: height; line: spring's snow line; ridge: 0 gully … 1 ridge; south: the slope's
// normal toward the south (+z), −1 … 1; p: the map's xz
export function snowShape({ spring, h, line, ridge, south, p }) { const S = L.snowShape;
  const hold = float(ridge).oneMinus().mul(S.gully).add(float(south).negate().mul(.5).add(.5).clamp().mul(S.north)).add(noise(p.div(S.grain[0])).sub(.5).mul(S.grain[1]));
  const whole = smoothstep(float(line).add(S.reach * .35), float(line).add(S.reach), h); // the snow is whole well above the line
  return mix(1, mix(smoothstep(...S.at, hold), 1, whole), float(spring).clamp()); }
