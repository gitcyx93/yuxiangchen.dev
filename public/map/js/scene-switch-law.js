// The arithmetic of scene-switch.js, apart from the drawing (no scene or DOM state: the tests read it).
// (scene.js: one map unit is 111 km / 40)
export const M_PER_UNIT = 111000 / 40;
export function checkContent(c, def) {
  if (!c || typeof c.build !== 'function') throw new TypeError(`scene ${def.id}: build()`);
  if (!Array.isArray(c.anchor) || c.anchor.length !== 2 || !c.anchor.every(Number.isFinite)) throw new TypeError(`scene ${def.id}: anchor [lon, lat]`);
  const b = c.bounds; if (!b || !(b.radius > 0 || (b.x1 > b.x0 && b.z1 > b.z0))) throw new TypeError(`scene ${def.id}: bounds`);
  return c;
}
// the bounds as a box, and the point (x, z) brought inside them
export function clampToBounds(b, x, z) {
  if (b.radius > 0) { const d = Math.hypot(x, z); return d > b.radius ? [x * b.radius / d, z * b.radius / d] : [x, z]; }
  return [Math.max(b.x0, Math.min(b.x1, x)), Math.max(b.z0, Math.min(b.z1, z))];
}
// A scene's place among the map's units: where its origin stands for the point in view `t` (map x, z), the anchor `a`
// and the magnification, and what one metre is. The place under the point in view is the true place.
export function scenePlacement(t, a, magnify) {
  return { x: t[0] + (a[0] - t[0]) * magnify, z: t[1] + (a[1] - t[1]) * magnify, scale: magnify / M_PER_UNIT };
}


// The blocks of a scene that are built as the view needs them (scene-switch.js describes what the content gives).
// No drawing here: `host` adds and removes a block's group. step() is called every frame with the view.
//   a block is asked for when wanted() names it; one is built at a time (spec.atOnce), nearest first as wanted() lists them;
//   once built it fades in over spec.fade seconds; when wanted() has not named it for spec.keep seconds it fades out,
//   is removed and disposed. A key that failed to build is not asked for again.
export class Blocks {
  constructor(spec, host) {
    this.spec = spec; this.host = host; this.live = new Map(); this.loading = new Set(); this.failed = new Set();
    this.fade = spec.fade ?? .5; this.keep = spec.keep ?? 6; this.atOnce = spec.atOnce ?? 1;
    this.controller = new AbortController();
  }
  step(view, t, dt) {
    if (this.gone) return;
    const wanted = this.spec.wanted(view) || [], names = new Set(wanted);
    for (const [key, b] of this.live) {
      if (names.has(key)) b.seen = t;
      const to = t - b.seen > this.keep ? 0 : 1, was = b.k;
      b.k = Math.max(0, Math.min(1, b.k + (to ? dt : -dt) / Math.max(this.fade, 1e-3)));
      if (b.k !== was) this.show(key, b);
      if (!to && b.k <= 0) { this.live.delete(key); this.host.remove(b.block.group); b.block.dispose?.(); }
    }
    for (const key of wanted) {
      if (this.loading.size >= this.atOnce) break;
      if (this.live.has(key) || this.loading.has(key) || this.failed.has(key)) continue;
      this.loading.add(key);
      Promise.resolve().then(() => this.gone ? null : this.spec.load(key, { signal: this.controller.signal })).then(block => {
        this.loading.delete(key); if (!block) return; if (this.gone) { block.dispose?.(); return; }
        const b = { block, k: this.fade > 0 ? 0 : 1, seen: this.now ?? t }; this.live.set(key, b); this.host.add(block.group); this.show(key, b);
      }).catch(error => { this.loading.delete(key); if (this.gone || error?.name === 'AbortError') return; this.failed.add(key); this.host.error?.(key, error); });
    }
    this.now = t;
  }
  show(key, b) { b.block.setFade?.(b.k); this.spec.onFade?.(key, b.k); }
  update(t, env) { if (!this.gone) for (const b of this.live.values()) b.block.update?.(t, env); }
  // how many are shown, being built, and whether everything wanted() last named is fully in
  get state() { return { live: this.live.size, loading: this.loading.size, failed: this.failed.size, settled: this.loading.size === 0 && [...this.live.values()].every(b => b.k >= 1 || b.k <= 0) }; }
  dispose() {
    if (this.gone) return;
    this.gone = true; this.controller.abort();
    for (const [key, b] of this.live) { b.k = 0; this.show(key, b); this.host.remove(b.block.group); b.block.dispose?.(); }
    this.live.clear(); this.loading.clear();
  }
}
