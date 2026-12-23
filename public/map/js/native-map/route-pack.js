import { Frustum, Matrix4 } from 'three';
import { ROAD_KIND,ROAD_NEAR,ROAD_PAINT_RGB } from '../route-look.js';

export const ROUTE_VERTEX_BYTES=40, ROUTE_STYLE_BYTES=128;
// 国道加高速实测 110 万顶点、246 万索引、1343 段（约 51 MB）。旧上限 28 万／90 万，11 份里有 8 份进不来，
// 光高速路床一份就 90.7 万索引。上限只防失控，不省显存（主人 12-23）。
const MAX_VERTICES=4_000_000, MAX_INDICES=12_000_000, MAX_SPANS=8000;

// Whole stock sources are the unit of takeover. A capacity limit cannot hide
// part of an original page while drawing only part of its replacement.
export function packRouteAtlas(candidates){
  const sources=[],spans=[];let nv=0,ni=0,ns=0,rejected=0;
  for(const src of candidates){
    const {position,normal,count,pieces,bias}=src;
    if(position?.itemSize!==3||normal?.itemSize!==3||!Number.isInteger(count)||count<1||position.count<count||normal.count<count||
       !pieces.length||(bias!==-2&&bias!==-3))throw Error('路线原生顶点布局无效');
    if(src.surface&&(src.coord?.itemSize!==2||src.paint?.itemSize!==1||src.coord.count<count||src.paint.count<count))
      throw Error('原生路面缺少标线坐标');
    const countIndices=pieces.reduce((n,row)=>n+row.indices.length,0);
    if(nv+count>MAX_VERTICES||ni+countIndices>MAX_INDICES||ns+pieces.length>MAX_SPANS){rejected++;continue;}
    sources.push(src);nv+=count;ni+=countIndices;ns+=pieces.length;
  }
  const vertex=new Float32Array(nv*(ROUTE_VERTEX_BYTES/4)),tags=new Uint32Array(vertex.buffer),index=new Uint32Array(ni),draws=new Uint32Array(ns*5);
  let base=0,first=0;
  sources.forEach((src,slot)=>{
    const {position:p,normal:n,count,bias}=src;
    for(let i=0;i<count;i++){
      const at=(base+i)*(ROUTE_VERTEX_BYTES/4);
      vertex[at]=p.getX(i);vertex[at+1]=p.getY(i);vertex[at+2]=p.getZ(i);
      vertex[at+3]=n.getX(i);vertex[at+4]=n.getY(i);vertex[at+5]=n.getZ(i);tags[at+6]=slot;
      if(src.coord&&src.paint){vertex[at+7]=src.coord.getX(i);vertex[at+8]=src.coord.getY(i);vertex[at+9]=src.paint.getX(i);}
    }
    for(const piece of src.pieces){
      const {indices,bounds,visible}=piece;
      if(!indices.length||indices.length%3||!bounds?.isSphere)throw Error('路线原生剔除范围无效');
      const j=spans.length,start=first;draws.set([indices.length,0,first,0,0],j*5);
      for(let i=0;i<indices.length;i++){
        const v=indices[i];if(v>=count)throw Error('路线原生索引越界');index[first++]=base+v;
      }
      spans.push({bounds,visible,bias,rail:!!src.rail,source:slot,first:start,count:indices.length});
    }
    base+=count;
  });
  return {sources,spans,vertex,index,draws,rejected};
}

// A span is drawn only when some fragment of it could survive the shader's
// coverage discard (route-shaders.js): road parts fade with the distance from
// the eye, so a span wholly past its fade (or a source kept at 0) is left out
// here instead of being rasterised and discarded pixel by pixel.
const COVERAGE_FLOOR=0.012*0.999; // (the shader discards below 0.012; a hair lower keeps rounding on the drawn side)
const smooth=(a,b,x)=>{const t=Math.min(1,Math.max(0,(x-a)/(b-a)));return t*t*(3-2*t);};
export function routeCoverageCeiling(style,at,distance){
  if(!(style[at+7]>0.5))return 1;
  const near=style[at+4],far=style[at+5];
  if(!(far>near))return 1;
  let v=Math.max(1-smooth(near,far,distance),style[at+6])*style[at+3];
  if(style[at+10]>0.5){const a=style[at+8],b=style[at+9];if(!(b>a))return v;v*=1-smooth(a,b,distance);}
  return v;
}
export function makeRouteFrame({sources,spans,draws}){
  const vp=new Matrix4(),frustum=new Frustum(),enabled=new Uint8Array(sources.length),style=new Float32Array(sources.length*ROUTE_STYLE_BYTES/4);
  const active=new Uint8Array(spans.length),stride=ROUTE_STYLE_BYTES/4;
  return {style,active,update(camera){
    camera.updateWorldMatrix(true,false);vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    frustum.setFromProjectionMatrix(vp,camera.coordinateSystem,camera.reversedDepth);
    sources.forEach((src,i)=>{enabled[i]=+src.enabled();src.style(style,i*stride);});
    const eye=camera.position; // (the shader's eye: packFrame writes camera.position)
    let visible=0;
    spans.forEach(({source,bounds,visible:show},i)=>{
      let on=enabled[source]&&(!show||show())&&frustum.intersectsSphere(bounds);
      if(on){
        const near=Math.max(0,bounds.center.distanceTo(eye)-bounds.radius)*0.999;
        on=routeCoverageCeiling(style,source*stride,near)>=COVERAGE_FLOOR;
      }
      active[i]=+on;draws[i*5+1]=+on;visible+=+on;
    });
    return visible;
  }};
}

// Runs of drawn spans that share a pipeline and lie end to end in the index
// buffer become one draw: the same triangles in the same order.
export function routeDrawRuns(spans,active,bias,rail,out=[]){
  out.length=0;let start=-1,end=-1;
  for(let i=0;i<spans.length;i++){
    const row=spans[i];
    if(!active[i]||row.bias!==bias||row.rail!==rail)continue;
    if(row.first===end){end+=row.count;continue;}
    if(end>start)out.push(start,end-start);
    start=row.first;end=start+row.count;
  }
  if(end>start)out.push(start,end-start);
  return out;
}

// RGBA includes the existing dither visibility gain; rail is admitted only at
// alpha 1 and bypasses the distance fade. Colours are the live Three palette.
// (地面线 12-10) `bare`: the colour the part shows in winter where no snow lies (snow-cover.js), with how far into
// winter it is; the shader takes it there by the snow rule (look-wgsl/snow-cover.wgsl.js). Without one nothing changes.
export function writeRouteStyle(out,at,colour,{keep=1,near=0,far=1,boost=0,road=false,markNear=0,markFar=1,detail=false,bare=null,winter=0}={}){
  out[at]=colour.r;out[at+1]=colour.g;out[at+2]=colour.b;out[at+3]=keep;
  out[at+4]=near;out[at+5]=far;out[at+6]=boost;out[at+7]=+road;
  out[at+8]=markNear;out[at+9]=markFar;out[at+10]=+detail;
  const b=bare??colour;out[at+28]=b.r;out[at+29]=b.g;out[at+30]=b.b;out[at+31]=bare?winter:0;
}

export function writeRoutePaint(out,at,kind,part,snow){
  const {asphalt,dust,moss,concrete}=ROAD_PAINT_RGB,surface=part==='surface';
  out[at+11]=surface?2:1;
  out.set(asphalt[kind],at+12);out[at+15]=+surface;
  out.set(dust,at+16);out[at+19]=snow;
  out.set(moss,at+20);out[at+23]=ROAD_KIND[kind];
  out.set(concrete,at+24);out[at+27]=ROAD_NEAR.metre;
}

// The Three DataTexture stores mask coverage in red, x-fastest and unflipped.
export function packVillageMask(image,grid){
  const {data,width,height}=image,red=new Uint8Array(width*height);
  for(let i=0;i<red.length;i++)red[i]=data[i*4];
  return {red,width,height,grid:[grid.x,grid.y,grid.z,grid.w]};
}
