import { linearizeBoundary, sampleGroundHeight, stitchBoundary } from '../terrain-surface.js';
import { decodeBakedArray, sourceJSON } from './stream-codec.js';
import { modelFieldGeometry, MODEL_FIELD_LAYOUT } from './model-fields.js';

const X_PER_DEGREE = 40 * Math.cos(37.6 * Math.PI / 180);
const TILE = 12, PLOTS_PER_PAGE = 512, PLOT = 13;
// Keep the first renderer's UV/flags ABI as the default. The richer variant
// is a separate opt-in; both layouts are 48 bytes, so the stride is not a tag.
export const FIELD_VERTEX_FLOATS = 12;
export const FIELD_VERTEX_LAYOUT = Object.freeze({ stride:48, position:0, normal:12, uv:24, dry:32, fill:36, seed:40 });
export const FIELD_PADDY_VERTEX_LAYOUT = Object.freeze({ stride:48, position:0, normal:12, paddy:24, snowLift:40, fill:44 });
function fieldLayout(mode) {
  if (mode==='uv-flags') return FIELD_VERTEX_LAYOUT;
  if (mode==='paddy-snow') return FIELD_PADDY_VERTEX_LAYOUT;
  if (mode==='model-paddy') return MODEL_FIELD_LAYOUT;
  throw new TypeError('未知田块顶点布局');
}
const SNOW_THICKNESS = .016, SNOW_EDGE = .3;

async function loadTerrain(d) {
  if (d?.version !== 2 || !Array.isArray(d.grids) || !d.grids.length || d.grids.length > 64) throw new TypeError('田块地形缓存无效');
  const entries = await Promise.all(d.grids.map(async g => {
    if (typeof g.name !== 'string' || !Number.isInteger(g.nx) || !Number.isInteger(g.ny) || Math.min(g.nx, g.ny) < 1 || Math.max(g.nx, g.ny) > 2500 ||
        ![g.west,g.east,g.south,g.north].every(Number.isFinite) || g.west >= g.east || g.south >= g.north) throw new TypeError('地形网格无效');
    const [height, coverage] = await Promise.all([decodeBakedArray(g.height, Uint16Array, (g.nx + 1) * (g.ny + 1)), decodeBakedArray(g.coverage, Uint8Array, g.nx * g.ny)]);
    const { height: _, coverage: __, ...meta } = g;
    return { ...meta, h: Float32Array.from(height, v => v / 4096), coverage };
  }));
  // fine-surface stitches parent first, but query precedence is original fine-to-coarse order.
  const byName = new Map(entries.map(g => [g.name,g])), done = new Set(), waiting = new Set();
  if (byName.size !== entries.length) throw new TypeError('地形网格重名');
  const stitch = g => {
    if (done.has(g)) return;
    if (waiting.has(g)) throw new TypeError('地形网格父级循环');
    waiting.add(g);
    if (g.edgeStep) linearizeBoundary(g, ['h'], g.edgeStep);
    if (g.parentName) {
      const parent = byName.get(g.parentName);
      if (!parent) throw new TypeError('地形网格缺少父级');
      stitch(parent); stitchBoundary(g, parent, ['h'], g.seamBounds || g);
    }
    waiting.delete(g); done.add(g);
  };
  entries.forEach(stitch);
  return entries;
}

export async function openFieldTiles({ fieldsURL, terrainURL, surface = .06, layout = 'uv-flags', plots, sink = false, bury = false }, fetchSource = fetch) {
  fieldLayout(layout);
  if (!Number.isFinite(surface)) throw new TypeError('田块地面高度无效');
  const loadPlots = async () => {
    if (plots !== undefined) {
      if (!(plots instanceof Float64Array) || plots.length % PLOT || plots.length > 200000 * PLOT) throw new TypeError('田块实铺目录无效');
      return plots;
    }
    const d = await sourceJSON(fetchSource, fieldsURL);
    if (d?.version !== 2 || !Number.isInteger(d.count) || d.count < 0 || d.count > 200000) throw new TypeError('田块缓存无效');
    return decodeBakedArray(d.plots, Float64Array, d.count * PLOT);
  };
  const [rows, grids] = await Promise.all([loadPlots(), sourceJSON(fetchSource,terrainURL).then(loadTerrain)]);
  const byTile = new Map();
  for (let i = 0; i < rows.length; i += PLOT) {
    for (let j = 0; j < PLOT; j++) if (!Number.isFinite(rows[i+j])) throw new TypeError('田块坐标无效');
    if ((rows[i+11] !== 0 && rows[i+11] !== 1) || (rows[i+12] !== 0 && rows[i+12] !== 1)) throw new TypeError('田块标志无效');
    const x = Math.floor(rows[i] / TILE), z = Math.floor(rows[i+1] / TILE), id = `${x},${z}`;
    if (!byTile.has(id)) byTile.set(id,{ x,z,offsets:[] });
    byTile.get(id).offsets.push(i);
  }
  const pages = new Map(), catalog = [];
  for (const [id,{ x,z,offsets }] of byTile) {
    for (let i = 0; i < offsets.length; i += PLOTS_PER_PAGE) {
      const key = `${id}:${i / PLOTS_PER_PAGE}`, page = offsets.slice(i,i+PLOTS_PER_PAGE);
      pages.set(key,page);
      catalog.push({ key, count:page.length, x:(x+.5)*TILE, z:(z+.5)*TILE });
    }
  }
  const model=layout==='model-paddy';
  const ground = (x,z) => surface + (model?0:.003) + sampleGroundHeight(grids, 138.75 + x / X_PER_DEGREE, 37.62 - z / 40);
  return { catalog, read(key) {
    const offsets = pages.get(key);
    if (!offsets) throw new RangeError('未知田块瓦片');
    return { layer:'fields', key, ...(model?modelFieldGeometry(rows,offsets,ground,sink===true,bury===true):fieldGeometry(rows,offsets,ground,layout)) };
  } };
}

function steps(dx,dz) { return Math.max(1,Math.min(4,Math.ceil(Math.hypot(dx,dz)/.15))); }
export function fieldGeometry(rows, offsets, ground, layout = 'uv-flags') {
  const vertexLayout=fieldLayout(layout), paddy=layout==='paddy-snow';
  const sizes = new Uint8Array(offsets.length * 2);
  let count=0, indicesCount=0;
  for (let n=0;n<offsets.length;n++) {
    const i=offsets[n], a=rows[i+3], b=rows[i+4];
    const nu=sizes[n*2]=steps(rows[i+5]-a,rows[i+6]-b), nv=sizes[n*2+1]=steps(rows[i+9]-a,rows[i+10]-b);
    count+=(nu+1)*(nv+1); indicesCount+=nu*nv*6;
  }
  const vertices=new Float32Array(count*FIELD_VERTEX_FLOATS), indices=new Uint32Array(indicesCount);
  const bounds=[Infinity,Infinity,Infinity,-Infinity,-Infinity,-Infinity];
  let at=0, cursor=0;
  for (let n=0;n<offsets.length;n++) {
    const i=offsets[n], nu=sizes[n*2], nv=sizes[n*2+1], stride=nu+1, start=at;
    const [x0,z0,x1,z1,x2,z2,x3,z3]=rows.subarray(i+3,i+11);
    const flip=((z3-z0)*(x1-x0)-(x3-x0)*(z1-z0)) < 0;
    const width=paddy?Math.min(.499,Math.hypot(x1-x0,z1-z0)):0;
    const height=paddy?Math.min(.499,Math.hypot(x3-x0,z3-z0))+.5*rows[i+11]:0;
    const seed=(Math.imul(i+1,0x9e3779b1)>>>0)/2**32;
    for (let j=0;j<=nv;j++) {
      const v=j/nv;
      for (let k=0;k<=nu;k++) {
        const u=k/nu, x=(x0+(x1-x0)*u)*(1-v)+(x3+(x2-x3)*u)*v, z=(z0+(z1-z0)*u)*(1-v)+(z3+(z2-z3)*u)*v, y=ground(x,z);
        const o=at++*FIELD_VERTEX_FLOATS;
        vertices[o]=x; vertices[o+1]=y; vertices[o+2]=z;
        vertices[o+6]=u; vertices[o+7]=v;
        let top=vertices[o+1];
        if(paddy){
          vertices[o+8]=width; vertices[o+9]=height;
          vertices[o+10]=SNOW_THICKNESS*(SNOW_EDGE+(1-SNOW_EDGE)*Math.sin(Math.PI*u)*Math.sin(Math.PI*v));
          vertices[o+11]=rows[i+12]; top+=vertices[o+10];
        } else {
          vertices[o+8]=rows[i+11]; vertices[o+9]=rows[i+12]; vertices[o+10]=seed;
        }
        bounds[0]=Math.min(bounds[0],vertices[o]); bounds[3]=Math.max(bounds[3],vertices[o]);
        bounds[1]=Math.min(bounds[1],vertices[o+1]); bounds[4]=Math.max(bounds[4],top);
        bounds[2]=Math.min(bounds[2],vertices[o+2]); bounds[5]=Math.max(bounds[5],vertices[o+2]);
      }
    }
    for(let j=0;j<=nv;j++)for(let k=0;k<=nu;k++){
      const a=(start+j*stride+Math.max(0,k-1))*FIELD_VERTEX_FLOATS, b=(start+j*stride+Math.min(nu,k+1))*FIELD_VERTEX_FLOATS;
      const c=(start+Math.max(0,j-1)*stride+k)*FIELD_VERTEX_FLOATS, d=(start+Math.min(nv,j+1)*stride+k)*FIELD_VERTEX_FLOATS;
      const ux=vertices[b]-vertices[a], uy=vertices[b+1]-vertices[a+1], uz=vertices[b+2]-vertices[a+2];
      const vx=vertices[d]-vertices[c], vy=vertices[d+1]-vertices[c+1], vz=vertices[d+2]-vertices[c+2];
      const x=vy*uz-vz*uy, y=vz*ux-vx*uz, z=vx*uy-vy*ux, len=Math.hypot(x,y,z), o=(start+j*stride+k)*FIELD_VERTEX_FLOATS;
      const sign=flip?-1:1;
      vertices[o+3]=len?sign*x/len:0; vertices[o+4]=len?sign*y/len:1; vertices[o+5]=len?sign*z/len:0;
    }
    for(let j=0;j<nv;j++)for(let k=0;k<nu;k++){
      const a=start+j*stride+k,b=a+1,c=a+stride,d=c+1;
      indices[cursor++]=a; indices[cursor++]=flip?b:c; indices[cursor++]=flip?c:b;
      indices[cursor++]=b; indices[cursor++]=flip?d:c; indices[cursor++]=flip?c:d;
    }
  }
  return { vertices, indices, bounds, vertexStride:FIELD_VERTEX_FLOATS, vertexLayout, layout };
}
