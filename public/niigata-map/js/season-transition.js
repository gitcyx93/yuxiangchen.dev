// A change of season, shared by the ground and plants and by everything else that wears the season. The land holds, at
// each of four anchors, a convex mixture of spring/summer/autumn/winter; the other parts (PARTS) each hold one mixture
// and change in their own stretch of the arrival (motion-law.js SEASON_ARRIVAL). Retargeting keeps every mixture.
// The next season arrives by its own script; the season before is the present one's script run backwards; the season
// opposite is the two scripts on the way, one after the other and faster.
import { SEASON_ARRIVAL, SEASON_SKIP_SPEED } from './motion-law.js';
export const SEASON_KEYS = ['spring', 'summer', 'autumn', 'winter'];
export const PARTS = ['all', 'air', 'roofs', 'roads', 'blossom', 'beach'];

const clamp01 = x => Math.max(0, Math.min(1, x));
const ease = t => t * t * (3 - 2 * t);

export class SeasonTransition {
  weights = new Float32Array(16);
  parts = Object.fromEntries(PARTS.map(name => [name, new Float32Array(4)]));
  melt = 0; // 0 … 1 … 0: the meltwater's rush while spring arrives
  target;
  active = false;
  #from = new Float32Array(16);
  #partsFrom = Object.fromEntries(PARTS.map(name => [name, new Float32Array(4)]));
  #elapsed = 0;
  #targetIndex = 0;
  #script = SEASON_ARRIVAL.autumn;
  #backwards = false; #speed = 1; #steps = []; #done = 0; #whole = 1;

  constructor(season = 'autumn') {
    this.setTarget(season, { immediate: true });
  }

  get progress() { return this.active ? Math.min(1, (this.#done + this.#elapsed / this.#speed) / this.#whole) : 1; }

  setTarget(season, { immediate = false } = {}) {
    const index = SEASON_KEYS.indexOf(season);
    if (index < 0) throw new RangeError(`Unknown season: ${season}`);
    if (!immediate && season === this.target) return;

    // from the season the picture is in, or on its way to
    const here = SEASON_KEYS.indexOf(this.target), ahead = here < 0 ? 1 : (index - here + 4) % 4;
    const forward = k => ({ season: SEASON_KEYS[k], script: SEASON_ARRIVAL[SEASON_KEYS[k]], backwards: false });
    this.#steps = immediate || ahead === 1 || ahead === 0 ? [{ ...forward(index), speed: 1 }]
      : ahead === 3 ? [{ season, script: SEASON_ARRIVAL[SEASON_KEYS[here]], backwards: true, speed: 1 }]
        : [(here + 1) % 4, index].map(k => ({ ...forward(k), speed: SEASON_SKIP_SPEED }));
    this.target = season;
    this.#done = 0; this.#whole = this.#steps.reduce((sum, step) => sum + step.script.seconds / step.speed, 0);
    this.#begin(this.#steps.shift());
    if (immediate) {
      this.weights.fill(0);
      for (let anchor = 0; anchor < 4; anchor++) this.weights[anchor * 4 + index] = 1;
      for (const name of PARTS) { this.parts[name].fill(0); this.parts[name][index] = 1; }
      this.melt = 0;
    }
    this.#snapshot();
    // A different pick can still equal the picture, e.g. two clicks before a frame.
    const settled = w => !w.some((v, i) => v !== +(i % 4 === index));
    this.active = !immediate && !(settled(this.weights) && PARTS.every(name => settled(this.parts[name])));
  }

  #begin(step) {
    this.#targetIndex = SEASON_KEYS.indexOf(step.season); this.#script = step.script;
    this.#backwards = step.backwards; this.#speed = step.speed; this.#elapsed = 0;
  }
  #snapshot() {
    this.#from.set(this.weights);
    for (const name of PARTS) this.#partsFrom[name].set(this.parts[name]);
  }

  update(dt) {
    if (!this.active || !Number.isFinite(dt) || dt <= 0) return false;
    const script = this.#script, land = script.land;
    this.#elapsed = Math.min(script.seconds, this.#elapsed + dt * this.#speed);
    const done = this.#elapsed >= script.seconds, at = this.#elapsed, back = this.#backwards;
    // how far a part is toward the season it is going to: by its stretch of the script, or, run backwards, by what
    // that stretch had still to do at the mirrored moment
    const share = (start, length) => done ? 1 : back ? 1 - ease(clamp01((script.seconds - at - start) / length)) : ease(clamp01((at - start) / length));
    let changed = false;
    const move = (weights, from, offset, k) => {
      for (let season = 0; season < 4; season++) {
        const i = offset + season, to = +(season === this.#targetIndex);
        const value = Math.fround(from[i] + (to - from[i]) * k);
        changed ||= weights[i] !== value;
        weights[i] = value;
      }
    };
    for (let anchor = 0; anchor < 4; anchor++)
      move(this.weights, this.#from, anchor * 4, share(land.delays[anchor], land.mix));
    for (const name of PARTS) {
      const [start, length] = script[name];
      move(this.parts[name], this.#partsFrom[name], 0, share(start, length));
    }
    const melt = script.melt && !done && !back ? Math.sin(Math.PI * clamp01((this.#elapsed - script.melt[0]) / script.melt[1])) ** 2 : 0;
    changed ||= melt !== this.melt; this.melt = melt;
    if (done) {
      this.#done += script.seconds / this.#speed;
      if (this.#steps.length) { this.#begin(this.#steps.shift()); this.#snapshot(); } else this.active = false;
    }
    return changed;
  }

  // along: SW -> NE; height: low -> high. The shader uses the same fixed basis.
  sample(along, height, out = new Float32Array(4)) {
    const g = clamp01(along), h = clamp01(height), w = this.weights;
    for (let season = 0; season < 4; season++) {
      const low = w[season] + (w[4 + season] - w[season]) * g;
      const high = w[8 + season] + (w[12 + season] - w[8 + season]) * g;
      out[season] = low + (high - low) * h;
    }
    return out;
  }
}
