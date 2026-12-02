// Breaker envelopes use only the map clock, including pauses and review rewinds.
// Web Audio's context clock is reserved for scheduling the actual samples.
export function createBreakers(random = Math.random) {
  let next = 0, previous = null;
  const waves = [];
  return function sample(time) {
    if (!Number.isFinite(time) || time < 0) return { body: 0, foam: 0 };
    if (previous !== null && time < previous) { waves.length = 0; next = time; }
    previous = time;
    if (time >= next) {
      waves.push({ start: time, length: 6 + random() * 3, amplitude: .7 + random() * .5 });
      next = time + 5.5 + random() * 4.5;
    }
    let body = 0, foam = 0;
    for (let i = waves.length - 1; i >= 0; i--) {
      const wave = waves[i], u = (time - wave.start) / wave.length;
      if (u > 1 || u < 0) { waves.splice(i, 1); continue; }
      body += wave.amplitude * (u < .55 ? (u / .55) ** 2 : Math.exp(-(u - .55) * 5));
      foam += wave.amplitude * (u < .55 ? 0 : Math.exp(-(u - .55) * 7) * (1 - Math.exp(-(u - .55) * 40)));
    }
    return { body, foam };
  };
}
