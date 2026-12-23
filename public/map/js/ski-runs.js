// A ski hill's runs, read from the ground's own heights (relief.js detailHeightAt: real metres, about 250 m a cell).
// Before, the runs were a sketch: four straight runs fanned from the lift's top station whichever way that lay, and on
// GALA that was straight into Kiyotsu Gorge; Myoko had none ("no aspect data"). Now, for each hill:
//   1. the face: every heading round the base is tried; along it the ground is walked up until it stops climbing
//      (`length`). A heading counts if it climbs steadily enough for skiing (`slope`, mean over the run), if the
//      headings `face` degrees either side climb as well (one face of the hill, not one gully), and if little of the fan
//      it would take is ground the hill may not have (`blocked`: other places, the gorge, water — the caller's rule).
//      Of those, the one with the most vertical wins (a ski area is laid where the drop is).
//   2. the runs: their tops spread over `fan` degrees either side of that heading, at the run's length; from each top a
//      run goes down the fall line (the ground's own downhill, over cells `grain` km apart, so a gully's or a ridge's
//      lie shows), pulled `pull` of the way toward the base so they gather at the foot as runs do.
// Map units in and out (x east, z south); heights in metres, distances along the ground in km.
// What it cannot know: where the real runs are cut (no run data), how wide they are, the lifts. The heading and the fall
// line are the ground's; the number of runs and their spread are ours (编).
export const SKI_RUNS = Object.freeze({
  every: 5,          // degrees between the headings tried
  face: 20,          // degrees either side that must climb too, at least `faceShare` of the middle's climb
  faceShare: .5,
  walk: .25,         // km a step when walking up a heading (the data's cell)
  length: [1.2, 4.5],// km from the base to a run's top: shorter is no ski hill, longer is cut off (3.2 before: Myoko and
                     // Ishiuchi still climbing there, and the hill too small to read 14 out)
  slope: [7, 32],    // degrees, the run's mean: about a beginner's slope to a steep one
  fan: 34,           // degrees either side of the heading over which the runs' tops spread (26: the four runs, as wide as
                     // the map draws them, ran together into one white patch)
  runs: 4,
  blocked: .04,      // share of the fan's ground the caller refuses, at most (a few of the fan's rim samples; at .12
                     // GALA's face took 9% of Kiyotsu Gorge's carved ground and faced straight at it)
  grain: .25,        // km either side for the fall line's slope (one cell of the data)
  step: .08,         // km a step down a run
  pull: [.4, .9],    // share pulled toward the base, at the top and at the foot ([.25, .7]: the runs swung round the base in
                     // wide arcs; [.6, .9]: they met a third of the way down and the wood between them was gone)
  turn: 25,          // degrees a run may head off the straight way to the base, at most
  foot: .25          // km from the base where a run ends
});
const rad = d => d * Math.PI / 180;
// heading in degrees (0 north, 90 east) to a map direction (x east, z south)
const dirOf = b => [Math.sin(rad(b)), -Math.cos(rad(b))];

// base: [x, z] map units; heightAt(x, z): metres or null; blocked(x, z): true where the hill may not reach;
// unitKm: km a map unit; heading: a face given by hand (degrees), only walked up, not searched for or judged.
// Returns null without heights; runs [] when the ground gives no ski face (the caller keeps its own sketch).
export function planSkiRuns({ base, heightAt, blocked = () => false, unitKm, heading = null, rule = SKI_RUNS }) {
  const R = rule, U = 1 / unitKm, [bx, bz] = base, h0 = heightAt(bx, bz);
  if (h0 == null) return null;
  const at = (b, km) => { const [dx, dz] = dirOf(b); return [bx + dx * km * U, bz + dz * km * U]; };
  // walk up a heading: how far it keeps climbing, and the climb there
  const walk = b => {
    let best = { km: 0, rise: 0 };
    for (let km = R.walk; km <= R.length[1] + 1e-9; km += R.walk) {
      const h = heightAt(...at(b, km)); if (h == null) break;
      if (h - h0 > best.rise + 5) best = { km, rise: h - h0 }; else if (km - best.km > 2 * R.walk) break; // stops climbing
    }
    return best;
  };
  const fanBlocked = (b, km) => { let n = 0, no = 0;
    for (let d = -R.fan; d <= R.fan; d += R.every) for (let k = R.walk; k <= km; k += R.walk) { n++; if (blocked(...at(b + d, k))) no++; }
    return n ? no / n : 1; };
  const tried = [];
  // a face given by hand is walked up as it is (not judged); a run of it that would start on ground the hill may not have
  // starts lower instead (trace), so a run never ends on another place
  if (heading != null) { const t = { b: heading, ...walk(heading), why: 'given' }; tried.push(t);
    if (t.km < R.length[0]) return { runs: [], heading: null, tried };
    return trace({ ...t, slope: Math.atan(t.rise / (t.km * 1000)) * 180 / Math.PI, blockedShare: fanBlocked(heading, t.km) }); }
  for (let b = 0; b < 360; b += R.every) tried.push({ b, ...walk(b) });
  const of = b => tried[((Math.round(b / R.every) % tried.length) + tried.length) % tried.length];
  const ok = [];
  for (const t of tried) { // (`why`: what a heading failed on, kept for the report)
    if (t.km < R.length[0]) { t.why = 'short'; continue; }
    const slope = Math.atan(t.rise / (t.km * 1000)) * 180 / Math.PI;
    if (slope < R.slope[0] || slope > R.slope[1]) { t.why = 'slope'; continue; }
    const side = [of(t.b - R.face), of(t.b + R.face)].map(o => o.rise);
    if (Math.min(...side) < t.rise * R.faceShare) { t.why = 'face'; continue; }
    t.blocked = fanBlocked(t.b, t.km); if (t.blocked > R.blocked) { t.why = 'blocked'; continue; }
    ok.push({ ...t, slope, blockedShare: t.blocked });
  }
  if (!ok.length) return { runs: [], heading: null, tried };
  return trace(ok.reduce((a, c) => c.rise > a.rise ? c : a));
  // the runs: down the fall line from each top
  function trace(face) {
    const g = R.grain * U, fall = (x, z) => {
      const ex = heightAt(x + g, z), wx = heightAt(x - g, z), sz = heightAt(x, z + g), nz = heightAt(x, z - g);
      if ([ex, wx, sz, nz].some(v => v == null)) return [0, 0];
      const gx = ex - wx, gz = sz - nz, l = Math.hypot(gx, gz) || 1; return [-gx / l, -gz / l];
    };
    const runs = [];
    for (let i = 0; i < R.runs; i++) {
      const b = face.b - R.fan + 2 * R.fan * (R.runs > 1 ? i / (R.runs - 1) : .5);
      let [x, z] = at(b, face.km * (.85 + .15 * Math.cos(rad(b - face.b) * 3))); // the side runs start a little lower
      const run = [[x, z]], start = Math.hypot(x - bx, z - bz), endAt = R.foot * U;
      for (let n = 0; n < 400; n++) {
        const left = Math.hypot(bx - x, bz - z); if (left < endAt) break;
        const k = 1 - Math.min(1, left / start), pull = R.pull[0] + (R.pull[1] - R.pull[0]) * k;
        const [fx, fz] = fall(x, z), tx = (bx - x) / left, tz = (bz - z) / left;
        let dx = fx * (1 - pull) + tx * pull, dz = fz * (1 - pull) + tz * pull; const l = Math.hypot(dx, dz) || 1;
        dx /= l; dz /= l;
        const on = dx * tx + dz * tz; // never more than `turn` off the way to the base, so a run cannot wander into the next valley
        if (on < Math.cos(rad(R.turn))) { const sx = dx - on * tx, sz = dz - on * tz, sl = Math.hypot(sx, sz) || 1, c = Math.cos(rad(R.turn)), s = Math.sin(rad(R.turn));
          dx = tx * c + sx / sl * s; dz = tz * c + sz / sl * s; }
        x += dx * R.step * U; z += dz * R.step * U; run.push([x, z]);
      }
      while (run.length > 2 && blocked(...run[0])) run.shift(); // (its top on another place's ground: it starts below it)
      if (run.length > 2) runs.push(run);
    }
    return { runs, heading: face.b, km: face.km, rise: face.rise, slope: face.slope, blockedShare: face.blockedShare, tried };
  }
}
