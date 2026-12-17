// Dynamic resolution: while frames come slower than the wanted rate the picture is drawn with fewer pixels, a step at a
// time, and stretched to the window; after a calm stretch a step is given back.
// What the frame gaps can and cannot tell:
//   · slower than wanted shows at once, so stepping down follows the measured pace;
//   · under vsync a fast frame and a barely-fast-enough one look the same, so stepping up is a trial: if the pace breaks
//     again soon after, the step is taken back and the next trial waits twice as long;
//   · fewer pixels do not help a frame that is slow for another reason (too many draws, a build in progress). A step
//     down that leaves the pace as it was is taken back, and the next one waits (longer each time it happens again).
// sample(now, fps, paused): fps is the wanted rate (0: off); paused frames (idle pacing, a hidden page) are not pace.
// Returns true when .scale changed. No clock and no renderer in here, so it can be checked without a GPU.
export function makeDynamicResolution({ min = .5, step = .1, window = 1500, settle = 1200, firstRetry = 8000, maxRetry = 120000, trial = 6000, blocked = 60000, maxBlocked = 600000 } = {}) {
  let scale = 1, last = null, gaps = [], crawl = [], ms = 0, quietUntil = -Infinity, calm = 0, retry = firstRetry, trialAt = null, drop = null, blockedUntil = -Infinity, blockedFor = blocked;
  let movingUntil = -Infinity, motionLimit = 1;
  const clear = () => { last = null; gaps = []; crawl = []; ms = 0; };
  const change = (next, now) => {
    next = Math.round(Math.max(min, Math.min(1, next)) * 100) / 100;
    if (next === scale) return false;
    scale = next; quietUntil = now + settle; clear(); return true; // (the frames right after a resize are not the new pace yet)
  };
  return {
    get scale() { return Math.min(scale, motionLimit); },
    // A wheel gesture can span several refreshes without another input. Hold
    // one size across the gaps, without replacing the settled quality estimate.
    motion(now, moved, limit) {
      if (limit >= 1) movingUntil = -Infinity;
      else if (moved) movingUntil = now + 420;
      const previous = this.scale;
      motionLimit = now < movingUntil ? limit : 1;
      return previous !== this.scale;
    },
    sample(now, fps, paused = false) {
      if (!(fps > 0)) {
        const released = this.motion(now, false, 1);
        calm = 0; retry = firstRetry; trialAt = drop = null;
        return change(1, now ?? 0) || released;
      }
      if (paused || motionLimit < 1 || !Number.isFinite(now) || now < quietUntil) { clear(); return false; }
      const gap = last === null ? 0 : now - last; last = now;
      let pace;
      if (gap > 250 && gap <= 5000) { // one long gap is a stall (a build, a tab switch); four in a row are the pace itself
        gaps = []; ms = 0; crawl.push(gap); if (crawl.length < 4) return false;
        pace = crawl.sort((a, b) => a - b)[1]; crawl = [];
      } else {
        if (gap > 0) crawl = [];
        if (!(gap > 0 && gap <= 250)) { gaps = []; ms = 0; return false; }
        ms += gap; gaps.push(gap);
        if (ms < window || gaps.length < 8) return false;
        gaps.sort((a, b) => a - b); pace = gaps[Math.floor(gaps.length * .65)]; gaps = []; ms = 0;
      }
      const budget = 1000 / fps;
      if (pace > budget * 1.18) {
        calm = 0;
        if (trialAt !== null && now - trialAt < trial) retry = Math.min(maxRetry, retry * 2); // the step up was too much
        trialAt = null;
        if (drop && pace > drop.pace * .93) { // the last step down bought nothing: pixels are not what is slow here
          const back = drop.from; drop = null; blockedUntil = now + blockedFor; blockedFor = Math.min(maxBlocked, blockedFor * 2); return change(back, now);
        }
        if (now < blockedUntil || scale <= min) { drop = null; return false; }
        if (drop) blockedFor = blocked; // (the step before this one helped)
        drop = { pace, from: scale };
        return change(scale - step * (pace > budget * 1.6 ? 2 : 1), now);
      }
      drop = null; calm += window;
      if (trialAt !== null && now - trialAt >= trial) { trialAt = null; retry = firstRetry; } // the step up held
      if (scale < 1 && calm >= retry) { calm = 0; trialAt = now; return change(scale + step, now); }
      return false;
    }
  };
}
