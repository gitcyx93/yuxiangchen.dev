// Terrain geometry/query contract shared by the renderer and agent tests.
const EPS = 1e-7;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
// Relief begins just under the flat land to avoid a coplanar edge at zero elevation.
export const TERRAIN_INSET = .02;

export function sampleElevation(data, width, height, u, v) {
  if (!data || width < 2 || height < 2 || !Number.isFinite(u + v)) return 0;
  u = clamp(u, 0, width - 1); v = clamp(v, 0, height - 1);
  const i = Math.min(width - 2, Math.floor(u)), j = Math.min(height - 2, Math.floor(v));
  const x = u - i, y = v - j, k = j * width + i;
  return (data[k] * (1 - x) + data[k + 1] * x) * (1 - y)
    + (data[k + width] * (1 - x) + data[k + width + 1] * x) * y;
}

// Sample the actual triangle diagonal used by the relief's draw indices.
// Null means no drawn surface, while zero is a legitimate flat surface.
export function sampleSurface(g, lon, lat, values = g.h, stride = 1, channel = 0, drawnOnly = false) {
  let u = (lon - g.west) / (g.east - g.west) * g.nx;
  let v = (lat - g.south) / (g.north - g.south) * g.ny;
  if (!Number.isFinite(u + v) || u < -EPS || v < -EPS || u > g.nx + EPS || v > g.ny + EPS) return null;
  if (Math.abs(u - Math.round(u)) < EPS) u = Math.round(u);
  if (Math.abs(v - Math.round(v)) < EPS) v = Math.round(v);
  u = clamp(u, 0, g.nx); v = clamp(v, 0, g.ny);
  const i0 = Math.min(g.nx - 1, Math.floor(u)), j0 = Math.min(g.ny - 1, Math.floor(v));
  const extraX = drawnOnly && i0 > 0 && u === i0 ? 1 : 0;
  const extraY = drawnOnly && j0 > 0 && v === j0 ? 1 : 0;
  for (let dy = 0; dy <= extraY; dy++) for (let dx = 0; dx <= extraX; dx++) {
    const i = i0 - dx, j = j0 - dy, x = u - i, y = v - j;
    const a = j * (g.nx + 1) + i, b = a + 1, c = a + g.nx + 1, d = c + 1;
    const mask = drawnOnly && g.coverage ? g.coverage[j * g.nx + i] : 3;
    if (x + y <= 1 + EPS && (mask & 1)) {
      const h = values[a * stride + channel];
      return h + (values[b * stride + channel] - h) * x + (values[c * stride + channel] - h) * y;
    }
    if (x + y >= 1 - EPS && (mask & 2)) {
      const h = values[d * stride + channel];
      return h + (values[c * stride + channel] - h) * (1 - x) + (values[b * stride + channel] - h) * (1 - y);
    }
  }
  return null;
}

// Height above the flat land, as objects/camera placement consumes it. The mesh's
// small inset is not elevation; where it falls below the slab, the slab is the ground.
export function sampleGroundHeight(grids, lon, lat) {
  for (const g of grids) {
    const h = sampleSurface(g, lon, lat, g.h, 1, 0, true);
    if (h !== null) return Math.max(0, h - TERRAIN_INSET);
  }
  return 0;
}

// Vertex indices on a rectangle aligned with this grid. Used for the fine
// patch perimeter and the main-grid border embedded in the outside grid.
export function boundaryVertices(g, bounds = g) {
  const ax = (bounds.west - g.west) / (g.east - g.west) * g.nx;
  const bx = (bounds.east - g.west) / (g.east - g.west) * g.nx;
  const ay = (bounds.south - g.south) / (g.north - g.south) * g.ny;
  const by = (bounds.north - g.south) / (g.north - g.south) * g.ny;
  if ([ax, bx, ay, by].some(v => Math.abs(v - Math.round(v)) > EPS))
    throw new Error('Terrain seam is not aligned to its parent lattice');
  const x0 = Math.max(0, Math.round(ax)), x1 = Math.min(g.nx, Math.round(bx));
  const y0 = Math.max(0, Math.round(ay)), y1 = Math.min(g.ny, Math.round(by));
  const out = [];
  for (let i = x0; i <= x1; i++) { out.push(y0 * (g.nx + 1) + i); if (y1 !== y0) out.push(y1 * (g.nx + 1) + i); }
  for (let j = y0 + 1; j < y1; j++) { out.push(j * (g.nx + 1) + x0); if (x1 !== x0) out.push(j * (g.nx + 1) + x1); }
  return out;
}

export function stitchBoundary(g, parent, keys = ['h', 'tint'], bounds = g) {
  for (const k of boundaryVertices(g, bounds)) {
    const i = k % (g.nx + 1), j = Math.floor(k / (g.nx + 1));
    const lon = g.west + (g.east - g.west) * i / g.nx;
    const lat = g.south + (g.north - g.south) * j / g.ny;
    for (const key of keys) {
      if (!g[key] || !parent[key]) continue;
      const stride = key === 'normal' ? 3 : key === 'macro' ? 4 : 1;
      for (let c = 0; c < stride; c++) {
        const value = sampleSurface(parent, lon, lat, parent[key], stride, c);
        if (value !== null) g[key][k * stride + c] = value;
      }
    }
  }
}

// A stitched perimeter fixes cracks, but a different first interior row can
// still make a rectangular ledge. Blend the local surface through a short rim;
// weights of one keep the arrival courts and the rest of its core untouched.
export function surfaceBorderWeights(g, project, width = .20) {
  const [x0, z1] = project(g.west, g.south), [x1, z0] = project(g.east, g.north);
  const weights = new Float32Array((g.nx + 1) * (g.ny + 1));
  for (let j = 0; j <= g.ny; j++) for (let i = 0; i <= g.nx; i++) {
    const x = x0 + (x1 - x0) * i / g.nx, z = z1 + (z0 - z1) * j / g.ny;
    const t = clamp(Math.min(x - x0, x1 - x, z - z0, z1 - z) / width, 0, 1);
    weights[j * (g.nx + 1) + i] = t * t * (3 - 2 * t);
  }
  return weights;
}

export function blendSurfaceBorder(g, parent, weights, keys = ['h', 'tint']) {
  for (let j = 0; j <= g.ny; j++) for (let i = 0; i <= g.nx; i++) {
    const k = j * (g.nx + 1) + i, w = weights[k];
    if (w >= 1) continue;
    const lon = g.west + (g.east - g.west) * i / g.nx;
    const lat = g.south + (g.north - g.south) * j / g.ny;
    for (const key of keys) {
      if (!g[key] || !parent[key]) continue;
      const stride = key === 'normal' ? 3 : 1;
      const values = Array.from({ length: stride }, (_, c) => sampleSurface(parent, lon, lat, parent[key], stride, c));
      if (values.some(v => v === null)) continue;
      // The parent has no drawn faces inside a fine patch. Its interpolated
      // rim normals can get shorter toward that hole; retain their direction.
      const length = stride === 3 ? Math.hypot(...values) : 1;
      if (length < 1e-8) continue;
      for (let c = 0; c < stride; c++) {
        const target = values[c] / length, at = k * stride + c;
        g[key][at] = target + (g[key][at] - target) * w;
      }
    }
  }
}

// A small place patch cannot contain the regional ridge neighbourhood. Use
// the parent's context plus this point's local height change. Overview normals
// also come from that full neighbourhood, not the clamped sides of a tiny grid.
export function inheritSurfaceContext(g, parent) {
  for (let j = 0; j <= g.ny; j++) for (let i = 0; i <= g.nx; i++) {
    const k = j * (g.nx + 1) + i;
    const lon = g.west + (g.east - g.west) * i / g.nx;
    const lat = g.south + (g.north - g.south) * j / g.ny;
    const parentHeight = sampleSurface(parent, lon, lat, parent.tint || parent.h);
    if (parentHeight === null) continue;
    const delta = (g.tint || g.h)[k] - parentHeight;
    if (g.cav && parent.cav) g.cav[k] = sampleSurface(parent, lon, lat, parent.cav) + delta;
    if (g.macro && parent.macro) {
      for (let c = 0; c < 3; c++) g.macro[k * 4 + c] = sampleSurface(parent, lon, lat, parent.macro, 4, c);
      g.macro[k * 4 + 3] = clamp(sampleSurface(parent, lon, lat, parent.macro, 4, 3) + delta * 32767 / 8, -32767, 32767);
    }
  }
}

export function linearizeBoundary(g, keys, step = 2) {
  if (step !== 2) {
    const line = indices => { for(let a=0;a<indices.length-1;a+=step){const b=Math.min(indices.length-1,a+step);for(let i=a+1;i<b;i++)for(const key of keys){if(!g[key])continue;const stride=key==='normal'?3:key==='macro'?4:1;for(let c=0;c<stride;c++)g[key][indices[i]*stride+c]=g[key][indices[a]*stride+c]+(g[key][indices[b]*stride+c]-g[key][indices[a]*stride+c])*(i-a)/(b-a);}} };
    for(const j of [0,g.ny])line(Array.from({length:g.nx+1},(_,i)=>j*(g.nx+1)+i));
    for(const i of [0,g.nx])line(Array.from({length:g.ny+1},(_,j)=>j*(g.nx+1)+i));
    return;
  }
  function midpoint(k, a, b) {
    for (const key of keys) {
      if (!g[key]) continue;
      const stride = key === 'normal' ? 3 : key === 'macro' ? 4 : 1;
      for (let c = 0; c < stride; c++) g[key][k * stride + c] =
        (g[key][a * stride + c] + g[key][b * stride + c]) / 2;
    }
  }
  for (const j of [0, g.ny]) for (let i = 1; i < g.nx; i += 2) {
    const k = j * (g.nx + 1) + i; midpoint(k, k - 1, k + 1);
  }
  for (const i of [0, g.nx]) for (let j = 1; j < g.ny; j += 2) {
    const k = j * (g.nx + 1) + i; midpoint(k, k - g.nx - 1, k + g.nx + 1);
  }
}

// Shadows can use fewer faces without changing the canonical drawn/query surface.
// Partial/coastal blocks retain their original triangles; never bridge a hole.
export function shadowIndices(g, x0, y0, x1, y1) {
  const out=[],W=g.nx+1;
  for(let j=y0;j<y1;j+=2)for(let i=x0;i<x1;i+=2){
    const ex=Math.min(x1,i+2),ey=Math.min(y1,j+2);let full=true;
    for(let y=j;y<ey;y++)for(let x=i;x<ex;x++)if(g.coverage[y*g.nx+x]!==3)full=false;
    if(full){const a=j*W+i,b=j*W+ex,c=ey*W+i,d=ey*W+ex;out.push(a,b,c,b,d,c);}
    else for(let y=j;y<ey;y++)for(let x=i;x<ex;x++){const a=y*W+x,b=a+1,c=a+W,d=c+1,mask=g.coverage[y*g.nx+x];if(mask&1)out.push(a,b,c);if(mask&2)out.push(b,d,c);}
  }
  return out;
}

export function auditBoundary(g, parent, bounds = g) {
  const errors = { height: 0, tint: 0, ridge: 0, normal: 0 };
  const names = { h: 'height', tint: 'tint', cav: 'ridge', normal: 'normal' };
  const indices = boundaryVertices(g, bounds);
  for (const k of indices) {
    const i = k % (g.nx + 1), j = Math.floor(k / (g.nx + 1));
    const lon = g.west + (g.east - g.west) * i / g.nx, lat = g.south + (g.north - g.south) * j / g.ny;
    for (const [key, name] of Object.entries(names)) {
      if (!g[key] || !parent[key]) continue;
      const stride = key === 'normal' ? 3 : 1;
      for (let c = 0; c < stride; c++) {
        const value = sampleSurface(parent, lon, lat, parent[key], stride, c);
        if (value !== null) errors[name] = Math.max(errors[name], Math.abs(g[key][k * stride + c] - value));
      }
    }
  }
  return { vertices: indices.length, maxError: errors,
    ok: Object.values(errors).every(v => Number.isFinite(v) && v < 1e-5) };
}
