// Both browser visibility and native app state must allow drawing. Kept separate
// from Three so foreground/background transitions can be checked without a GPU.
// While nothing is touched and the view holds still, the map is drawn at a lower rate: the wind, water and traffic keep
// moving, the machine does about half the work. note() marks activity (stamped at the next frame, so callers need no
// clock); due(now) says whether this display refresh should draw. Slots stay aligned to the display (60 or 120 Hz).
export function createIdlePace({ idleAfter = 5000, idleFps = 30, enabled = true, limitActive = false, clock = () => performance.now() } = {}) {
  const interval = 1000 / idleFps;
  let last = 0, slot = null, pending = true, fence = null, restUntil = 0;
  let inFlight = 0, started, submitMs;
  const completed = () => { inFlight--; };
  const pace = {
    idle: false,
    note() { pending = true; },
    submitted(queue) {
      if (!queue?.onSubmittedWorkDone) return;
      if (!pace.idle) {
        if (!limitActive) return;
        const ms = clock() - started;
        submitMs = submitMs === undefined ? ms : submitMs + (ms - submitMs) / 8;
        inFlight++;
        queue.onSubmittedWorkDone().then(completed, completed);
        return;
      }
      // Idle frames also leave breathing room proportional to the GPU tail.
      const start = clock(), work = queue.onSubmittedWorkDone();
      fence = work;
      work.then(() => {
        if (fence !== work) return; // input or a tab resume cancelled the rest
        fence = null;
        const done = clock();
        restUntil = done + Math.min(100, (done - start) * .75);
      }, () => { if (fence === work) fence = null; });
    },
    due(now) {
      if (pending) { last = now; pending = false; }
      pace.idle = enabled && now - last >= idleAfter;
      if (!pace.idle) {
        slot = fence = null; restUntil = 0;
        if (limitActive) {
          // Skip this refresh, never enqueue its camera pose. On CPU-heavy
          // views (12+ ms to submit), one extra slot avoids starving the GPU.
          if (inFlight >= (submitMs >= 12 ? 4 : 3)) return false;
          started = clock();
        }
        return true;
      }
      if (fence || (restUntil && clock() < restUntil)) return false;
      if (slot !== null && now - slot < interval - .5) return false; // (half a millisecond absorbs timestamp rounding)
      slot = slot === null ? now : slot + Math.floor((now - slot + .5) / interval) * interval;
      return true;
    }
  };
  return pace;
}

export function bindRenderLifecycle({ renderer, renderFrame, document, window, beforeResume = () => {} }) {
  let nativeActive = window.__NIIGATA_APP_ACTIVE__ !== false;
  let captureActive = window.__NIIGATA_CAPTURE_ACTIVE__ !== false;
  let rendering = false;
  function update() {
    const active = !document.hidden && nativeActive && captureActive;
    if (active === rendering) return;
    rendering = active;
    if (active) beforeResume();
    renderer.setAnimationLoop(active ? renderFrame : null);
  }
  function nativeState(event) {
    nativeActive = event.detail?.isActive !== false;
    update();
  }
  // A suspended capture is not an app background event: it should not pause
  // camera playback, change sound preferences or override native visibility.
  function captureState() {
    captureActive = window.__NIIGATA_CAPTURE_ACTIVE__ !== false;
    update();
  }
  window.addEventListener('niigata:capture-active', captureState);
  document.addEventListener('visibilitychange', update);
  window.addEventListener('niigata:app-active', nativeState);
  update();
  function stop() {
    document.removeEventListener('visibilitychange', update);
    window.removeEventListener('niigata:app-active', nativeState);
    window.removeEventListener('niigata:capture-active', captureState);
    renderer.setAnimationLoop(null);
  }
  renderer.backend?.device?.lost.then(stop);
  return stop;
}
