// Both browser visibility and native app state must allow drawing. Kept separate
// from Three so foreground/background transitions can be checked without a GPU.
// While nothing is touched and the view holds still, the map is drawn at a lower rate: the wind, water and traffic keep
// moving, the machine does about half the work. note() marks activity (stamped at the next frame, so callers need no
// clock); due(now) says whether this display refresh should draw. Slots stay aligned to the display (60 or 120 Hz).
export function createIdlePace({ idleAfter = 5000, idleFps = 30, enabled = true } = {}) {
  const interval = 1000 / idleFps;
  let last = 0, slot = null, pending = true;
  const pace = {
    idle: false,
    note() { pending = true; },
    due(now) {
      if (pending) { last = now; pending = false; }
      pace.idle = enabled && now - last >= idleAfter;
      if (!pace.idle) { slot = null; return true; }
      if (slot !== null && now - slot < interval - .5) return false; // (half a millisecond absorbs timestamp rounding)
      slot = slot === null ? now : slot + Math.floor((now - slot + .5) / interval) * interval;
      return true;
    }
  };
  return pace;
}

export function bindRenderLifecycle({ renderer, renderFrame, document, window, beforeResume = () => {} }) {
  let nativeActive = window.__NIIGATA_APP_ACTIVE__ !== false;
  let rendering = false;
  function update() {
    const active = !document.hidden && nativeActive;
    if (active === rendering) return;
    rendering = active;
    if (active) beforeResume();
    renderer.setAnimationLoop(active ? renderFrame : null);
  }
  function nativeState(event) {
    nativeActive = event.detail?.isActive !== false;
    update();
  }
  document.addEventListener('visibilitychange', update);
  window.addEventListener('niigata:app-active', nativeState);
  update();
  return () => {
    document.removeEventListener('visibilitychange', update);
    window.removeEventListener('niigata:app-active', nativeState);
    renderer.setAnimationLoop(null);
  };
}
