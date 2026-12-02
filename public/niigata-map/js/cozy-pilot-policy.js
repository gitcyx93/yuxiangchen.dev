// Experimental, query-gated village. Neither assets nor reservations affect a normal map visit.
export const COZY_ENABLED = new URLSearchParams(globalThis.location?.search || '').get('review') === 'cozy';
// ?village=wafu is a whole town on its own empty hillside; the two farm patches stay at the Tokamachi site.
const WAFU = new URLSearchParams(globalThis.location?.search || '').get('village') === 'wafu';
// lod: near→mid and mid→far camera distances; floor: how far from the site the closer zoom limit reaches
export const COZY_SITE = Object.freeze(WAFU
  ? { lon: 138.70, lat: 37.29, scale: .035, halfSize: 2.05, closest: .8, lod: [5.5, 8.5, 13, 19], floor: [2.4, 3.6] }
  : { lon: 138.60, lat: 37.13, scale: .035, halfSize: .70, closest: .65, lod: [1.8, 3.0, 5.0, 7.8], floor: [.9, 1.6] });
export const COZY_X = (COZY_SITE.lon - 138.75) * 40 * Math.cos(37.6 * Math.PI / 180);
export const COZY_Z = -(COZY_SITE.lat - 37.62) * 40;
export function cozyReserved(x, z, pad = 0, enabled = COZY_ENABLED) {
  return enabled && Math.abs(x-COZY_X) < COZY_SITE.halfSize + pad && Math.abs(z-COZY_Z) < COZY_SITE.halfSize + pad;
}
const smooth = (x,a,b) => {const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t);};
export function cozyWeights(distance) {
  const L=COZY_SITE.lod,near=1-smooth(distance,L[0],L[1]),far=smooth(distance,L[2],L[3]);
  return {near,mid:1-near-far,far};
}
export function cozyZoomFloor(x,z,baseline,enabled=COZY_ENABLED){
  if(!enabled)return baseline;
  const d=Math.hypot(x-COZY_X,z-COZY_Z),k=smooth(d,COZY_SITE.floor[0],COZY_SITE.floor[1]);
  return Math.min(baseline,COZY_SITE.closest+(baseline-COZY_SITE.closest)*k);
}
