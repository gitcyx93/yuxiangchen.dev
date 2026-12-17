// Reserved ground for a place model, independent of the older house/road layout discs. Built once after the
// place's final anchor and orientation are decided. Query the actual prop/crown reach, not just its stem.
export const SPOT_PROP_MARGIN = .025; // one narrow verge in map units, beyond the close-sized model's footprint
const CELL = 2;
let areas = [], grid = new Map(), rejected = new Map();
const key = (i, j) => `${i},${j}`;
const cell = x => Math.floor(x / CELL);
export function setSpotPropFootprints(footprints) {
  areas = footprints; grid = new Map(); rejected = new Map();
  for (const b of footprints) for (let i = cell(b.x0); i <= cell(b.x1); i++) for (let j = cell(b.z0); j <= cell(b.z1); j++) {
    const k = key(i, j); (grid.get(k) || grid.set(k, []).get(k)).push(b);
  }
}
function hit(x0,z0,x1,z1,test,kind) {
  for (let i=cell(x0);i<=cell(x1);i++) for (let j=cell(z0);j<=cell(z1);j++) for (const b of grid.get(key(i,j)) || []) {
    if (!test(b)) continue;
    if (kind) { const counts=rejected.get(b.id) || rejected.set(b.id,{}).get(b.id); counts[kind]=(counts[kind]||0)+1; }
    return true;
  }
  return false;
}
export function spotPropBlocked(x,z,r=0,kind) {
  return hit(x-r,z-r,x+r,z+r,b=>Math.hypot(Math.max(b.x0-x,0,x-b.x1),Math.max(b.z0-z,0,z-b.z1))<=r,kind);
}
export function spotSpanBlocked(ax,az,bx,bz,kind) {
  return hit(Math.min(ax,bx),Math.min(az,bz),Math.max(ax,bx),Math.max(az,bz),b=>{
    let from=0,to=1;
    for (const [a,d,lo,hi] of [[ax,bx-ax,b.x0,b.x1],[az,bz-az,b.z0,b.z1]]) {
      if (!d) { if (a<lo||a>hi) return false; continue; }
      const p=(lo-a)/d,q=(hi-a)/d;
      from=Math.max(from,Math.min(p,q));to=Math.min(to,Math.max(p,q));
      if (from>to) return false;
    }
    return true;
  },kind);
}
export const spotPropClearanceReport = () => ({ footprints: areas, rejected: Object.fromEntries(rejected) });
