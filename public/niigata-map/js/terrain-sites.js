// Site footprints stay in map space. Only the recognisable structures above
// these anchors grow in the county view; approach roads and land never do.
export const TERRAIN_SITES = {
  yahiko: {
    // the shrine faces south with the mountain behind it, so the usual view (from the south-west) meets the gate and
    // the hall three-quarters on; it was turned east, and the view looked at its back
    rotation: 0,
    pads: [
      { x: 0, z: -.08, rx: .43, rz: .415, feather: .14, elevationMode:'foothill', uphillFeather:.40, approachLength:.80 },
      { x: .57, z: .56, rx: .22, rz: .15, feather: .12, elevationMode:'foothill' },
      { x: -.37, z: .57, rx: .16, rz: .11, feather: .12, elevationMode:'foothill' }
    ],
    roads: [
      { points: [[-.75,.79],[-.3,.77],[.2,.76],[.65,.76],[.96,.85]], width: .10 },
      { points: [[0,.77],[0,.53],[0,.28]], width: .13 },
      { points: [[.58,.76],[.58,.57]], width: .10 }
    ]
  },
  gala: {
    rotation: 0,
    pads: [
      { x: 0, z: .175, rx: .635, rz: .39, feather: .14 },
      { x: .84, z: .23, rx: .16, rz: .13, feather: .12 }
    ],
    roads: [{ points: [[.5,.72],[.80,.54],[.84,.23],[.64,.18]], width: .10 }],
    uphill: [-.82,-.35]
  },
  naeba: {
    rotation: 0,
    pads: [
      { x: -.175, z: .085, rx: .49, rz: .285, feather: .16 },
      { x: .47, z: .15, rx: .16, rz: .18, feather: .12 }
    ],
    roads: [{ points: [[.46,.75],[.50,.4],[.47,.14],[.37,-.05]], width: .11 }],
    uphill: [-.93,-.16]
  },
  ishiuchi: {
    rotation: 0,
    pads: [
      { x: 0, z: 0, rx: .23, rz: .20, feather: .14 },
      { x: .29, z: .28, rx: .18, rz: .14, feather: .12 }
    ],
    roads: [{ points: [[.40,.67],[.32,.41],[.29,.28],[.09,.13]], width: .10 }],
    uphill: [-.77,.18]
  },
  myoko: {
    rotation: 0,
    pads: [{ x: 0, z: 0, rx: .27, rz: .23, feather: .14 }],
    roads: [{ points: [[.32,.59],[.23,.26],[0,.09],[-.19,-.15]], width: .08 }]
  }
};

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const smooth = (v, lo, hi) => { const t = clamp((v-lo)/(hi-lo), 0, 1); return t*t*(3-2*t); };

export { siteEmphasis } from './scale-law.js';

// The main feature has reached its native size by 14.5. Facilities begin
// appearing afterwards, from the distance to this site rather than the orbit target.
export { siteDetailShown as siteDetailFade } from './show-law.js';

export function sitePoint(s, x, z, project) {
  const [sx, sz] = project(...s.lonlat), a = TERRAIN_SITES[s.id]?.rotation || 0;
  return [sx + Math.cos(a)*x + Math.sin(a)*z, sz - Math.sin(a)*x + Math.cos(a)*z];
}

const nativePads = layout => layout.uphill
  ? [...layout.pads, { x:layout.uphill[0], z:layout.uphill[1], rx:.085, rz:.075, feather:.09 }]
  : layout.pads;

export function slopePath(layout) {
  if(!layout.uphill)return null;
  const [ux,uz]=layout.uphill;
  return { points:[[ux,uz],[ux*.73,uz*.85],[ux*.45,uz*.5],[-.25,0]], width:.105 };
}

export function arrivalPads(s, project) {
  const layout = TERRAIN_SITES[s.id];
  return layout ? nativePads(layout).map(p => {
    const [sx,sz] = sitePoint(s,p.x,p.z,project);
    return { ...p, sx, sz, rotation: layout.rotation + (p.rotation || 0) };
  }) : [];
}

function segmentDistance(x, z, a, b) {
  const dx=b[0]-a[0], dz=b[1]-a[1], l=dx*dx+dz*dz;
  const t=l ? clamp(((x-a[0])*dx+(z-a[1])*dz)/l,0,1) : 0;
  return Math.hypot(x-a[0]-dx*t,z-a[1]-dz*t);
}

const arrivalFootprints = new WeakMap();
function arrivalFootprint(layout) {
  if (arrivalFootprints.has(layout)) return arrivalFootprints.get(layout);
  const pads = nativePads(layout), uphill = slopePath(layout), paths = uphill ? [...layout.roads, uphill] : layout.roads;
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  const include = (x, z, rx, rz) => {
    minX = Math.min(minX, x - rx); maxX = Math.max(maxX, x + rx);
    minZ = Math.min(minZ, z - rz); maxZ = Math.max(maxZ, z + rz);
  };
  for (const p of pads) {
    const r = p.rotation || 0, ca = Math.abs(Math.cos(r)), sa = Math.abs(Math.sin(r));
    include(p.x, p.z, ca * p.rx + sa * p.rz + .035, sa * p.rx + ca * p.rz + .035);
  }
  for (const road of paths) for (const [x, z] of road.points) include(x, z, road.width / 2 + .025, road.width / 2 + .025);
  const footprint = { pads, paths, minX, maxX, minZ, maxZ };
  arrivalFootprints.set(layout, footprint); return footprint;
}

// Vegetation can meet the building court and road edge; no circular clearing
// around an entire mountain attraction or around its exaggerated overview model.
export function arrivalContains(s, x, z, margin, project) {
  const layout=TERRAIN_SITES[s.id]; if (!layout) return false;
  const [sx,sz]=project(...s.lonlat), a=layout.rotation, dx=x-sx, dz=z-sz;
  const lx=Math.cos(a)*dx-Math.sin(a)*dz, lz=Math.sin(a)*dx+Math.cos(a)*dz;
  const footprint = arrivalFootprint(layout), reach = Math.max(0, margin) + 1e-9;
  if (lx < footprint.minX - reach || lx > footprint.maxX + reach || lz < footprint.minZ - reach || lz > footprint.maxZ + reach) return false;
  for(const p of footprint.pads) {
    const r=p.rotation || 0, px=lx-p.x,pz=lz-p.z;
    const u=Math.cos(r)*px-Math.sin(r)*pz, v=Math.sin(r)*px+Math.cos(r)*pz;
    if(Math.hypot(Math.max(0,Math.abs(u)-p.rx),Math.max(0,Math.abs(v)-p.rz)) < margin+.035) return true;
  }
  return footprint.paths.some(r=>r.points.slice(1).some((b,i)=>segmentDistance(lx,lz,r.points[i],b)<r.width/2+margin+.025));
}
