import { brickNodes } from '../town-material-nodes.js';
// Tiled wall bands from the original detailed builder. The solid backing and the tiled rim at
// corners, openings and parapets never change; only internal tiles can become a shaded rectangle.
import * as THREE from 'three';
import { lotRuns } from './town-lot-lod.js';
import { CITY_STUFF } from '../city-pieces.js';
import { PIECE_NOISE_GLSL } from '../piece-material.js';
import { BRICK_BEVEL_LIGHT, brickBevelLighting } from './town-brick-bevel-light.js';

const FTILE = CITY_STUFF.ftile;

export function brickCell(gridX, gridY, columns, rows) {
  const row=Math.floor(gridY), column=Math.floor(gridX + (row%2)*.5);
  return row>=0 && row<rows && column>=0 && column<columns ? row*columns+column : -1;
}

export function brickSurfaceOn(wall, eye, target, focal, wasSurface, thickness = .016) {
  if (!(focal>0)) return false;
  const [x,y,z]=eye, dx=target[0]-x, dy=target[1]-y, dz=target[2]-z, length=Math.hypot(dx,dy,dz);
  if (!(length>0)) return false;
  let nearest=Infinity;
  for(const corner of wall.corners) nearest=Math.min(nearest, (corner.x-x)*dx+(corner.y-y)*dy+(corner.z-z)*dz);
  if(nearest<length*Math.max(14,thickness*focal/(wasSurface?.96:.84))) return false;
  const c=wall.center, n=wall.normal, sx=x-c.x, sy=y-c.y, sz=z-c.z;
  // 16 mm is the full relief, not only the 2 mm bevel. Keep thickness at oblique angles too.
  return Math.abs(sx*n.x+sy*n.y+sz*n.z)>=(wasSurface?.075:.10)*Math.hypot(sx,sy,sz);
}

function material(atlas, snow, baked) {
  const mat=new THREE.MeshStandardMaterial({roughness:FTILE.rough,metalness:0});
  mat.userData.nearLit='house'; mat.userData.kind='house';
  mat.onBeforeCompile=s=>{
    brickNodes(s,atlas,baked);
    s.uniforms.townBrickAtlas={value:atlas}; s.uniforms.townBrickSnow=snow;
    const facets=baked?.bevel;
    if(facets) s.uniforms.townBrickBevel={value:facets};
    if(baked) {
      s.uniforms.townBrickBakeColor={value:baked.color}; s.uniforms.townBrickBakeNormal={value:baked.normal};
      s.uniforms.townBrickMortar={value:new THREE.Color('#6f6a62')};
      s.uniforms.townBrickRadiance={value:baked.radiance};
    }
    s.vertexShader=`attribute vec4 aBrickAtlas, aBrickSpan;
      flat out ivec4 vBrickAtlas; flat out vec4 vBrickSpan;
      varying vec2 vBrickGrid; varying vec3 vBrickPosition;\n`+s.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
      vBrickSpan=aBrickSpan; vBrickAtlas=ivec4(round(aBrickAtlas)); vBrickGrid=uv; vBrickPosition=position;`);
    s.fragmentShader=`uniform sampler2D townBrickAtlas; uniform float townBrickSnow;
      flat in ivec4 vBrickAtlas; flat in vec4 vBrickSpan;
      varying vec2 vBrickGrid; varying vec3 vBrickPosition;
      ${baked ? 'uniform sampler2D townBrickBakeColor, townBrickBakeNormal; uniform vec3 townBrickMortar, townBrickRadiance;' : ''}
      ${facets ? 'uniform sampler2D townBrickBevel;' : ''}
      ${PIECE_NOISE_GLSL}
      vec4 brickSample(vec2 grid, out vec2 local, out vec2 edge) {
        float stagger=.5*mod(floor(grid.y),2.);
        ivec2 cell=ivec2(floor(grid+vec2(stagger,0.)));
        float left=max(0.,float(cell.x)-stagger), right=min(vBrickSpan.z,float(cell.x+1)-stagger);
        local=vec2(grid.x-mix(left,right,.5),fract(grid.y)-.5)*vBrickSpan.xy;
        edge=vec2(.5*(right-left)*vBrickSpan.x,.5*vBrickSpan.y)-abs(local);
        if (any(lessThan(cell,ivec2(0))) || any(greaterThanEqual(cell,vBrickAtlas.yz))) return vec4(0.);
        int w=textureSize(townBrickAtlas,0).x, i=vBrickAtlas.x+cell.x+cell.y*vBrickAtlas.y;
        return texelFetch(townBrickAtlas,ivec2(i%w,i/w),0);
      }
`+s.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
      // Derivatives on the continuous wall before any fragments are discarded.
      vec3 brickPX=dFdx(-vViewPosition), brickPY=dFdy(-vViewPosition);
      vec2 brickUX=dFdx(vBrickGrid), brickUY=dFdy(vBrickGrid);
      vec3 localDX=dFdx(vBrickPosition), localDY=dFdy(vBrickPosition);
      float brickDet=brickUX.x*brickUY.y-brickUY.x*brickUX.y;
      vec3 tangent=vec3(0.), bitangent=vec3(0.);
      if(abs(brickDet)>1e-12) {
        tangent=normalize(brickPX*brickUY.y-brickPY*brickUX.y)*sign(brickDet);
        bitangent=normalize(brickPY*brickUX.x-brickPX*brickUY.x)*sign(brickDet);
      }
      vec2 brickLocal, brickEdge, slide=vec2(0.);
      vec4 brickTint=brickSample(vBrickGrid,brickLocal,brickEdge);
      float brickGap=vBrickAtlas.w==0?min(brickEdge.x,brickEdge.y):vBrickAtlas.w==1?brickEdge.y:brickEdge.x;
      float sideDepth=0.; vec2 sideNormal=vec2(0.);
      ${baked ? `bool useBake=vBrickAtlas.w==0 && abs(vBrickSpan.x-.30)<.0001 && abs(vBrickSpan.w-.014)<.0001;
      vec4 relief=textureGrad(townBrickBakeColor,vBrickGrid*.5,brickUX*.5,brickUY*.5);
      vec3 bakedNormal=textureGrad(townBrickBakeNormal,vBrickGrid*.5,brickUX*.5,brickUY*.5).rgb*2.-1.;` : 'bool useBake=false;'}
      // The real grout is recessed: a front miss can hit a neighboring tile's side before reaching
      // the backing. Use that tile's original color, not a constant brightening of the mortar.
      ${facets ? `vec4 brickFacet=textureGrad(townBrickBevel,vBrickGrid*.5,brickUX*.5,brickUY*.5);
      useBake=useBake && abs(brickDet)>1e-12;` : ''}
      if(!useBake && vBrickAtlas.w==0 && abs(brickDet)>1e-12 && (brickGap<.004 || brickTint.a<.5)) {
        vec3 eye=normalize(vViewPosition), face=normalize(cross(tangent,bitangent));
        slide=-vec2(dot(eye,tangent),dot(eye,bitangent))*(vBrickSpan.w/max(.10,dot(eye,face)))/vBrickSpan.xy;
        for (int k=1; k<=3; ++k) {
          float depth=float(k)*.3333333; vec2 local, edge;
          vec4 hit=brickSample(vBrickGrid+slide*depth,local,edge);
          if(hit.a>.5 && min(edge.x,edge.y)>=.004) {
            brickTint=hit; brickLocal=local; brickEdge=edge; brickGap=min(edge.x,edge.y); sideDepth=depth;
            sideNormal=edge.x < edge.y ? vec2(sign(local.x),0.) : vec2(0.,sign(local.y));
            break;
          }
        }
      }
      if (brickTint.a<.5 || (!useBake && brickGap<.004)) discard;
      vec3 tileP=vec3(brickLocal,.008-sideDepth*vBrickSpan.w);
      if(vBrickAtlas.w==0 && abs(brickDet)>1e-12) {
        vec3 tx=(localDX*brickUY.y-localDY*brickUX.y)/brickDet;
        vec3 ty=(localDY*brickUX.x-localDX*brickUY.x)/brickDet;
        vec2 offset=slide*sideDepth-brickLocal/vBrickSpan.xy;
        vec3 center=vBrickPosition+tx*offset.x+ty*offset.y-normalize(cross(tx,ty))*.008;
        tileP+=fract(center*7.13)*40.;
      }
      // The material noise uses the same per-tile local coordinates, seed and constants as the detailed pieces.
      float baseNoise=(pwNoise(tileP*${FTILE.scale.toFixed(2)})-.5)+(pwNoise(tileP*${(FTILE.scale*4.3).toFixed(2)})-.5)*.5;
      vec3 tileColor=brickTint.rgb*(1.+baseNoise*${FTILE.mottle.toFixed(2)});
      diffuseColor.rgb*=${baked ? 'useBake ? tileColor*relief.rgb+townBrickMortar*(1.-relief.a) : tileColor' : 'tileColor'};
    `).replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
      if(vBrickAtlas.w==0 && abs(brickDet)>1e-12) {
        // Axis weights correspond to the original two-millimetre bevel, not a broad dark grout stroke.
        vec2 aa=max(vec2(.0001), .35*(abs(brickUX)+abs(brickUY))*vBrickSpan.xy);
        vec2 bevel=vec2(1.)-smoothstep(vec2(${(.004+FTILE.bevel).toFixed(4)})-aa,vec2(${(.004+FTILE.bevel).toFixed(4)})+aa,brickEdge);
        ${baked ? 'if(useBake) normal=normalize(normal*bakedNormal.z+tangent*bakedNormal.x+bitangent*bakedNormal.y); else' : ''}
        normal=sideDepth>0. ? normalize(normal*.32+tangent*sideNormal.x+bitangent*sideNormal.y)
          : normalize(normal+tangent*sign(brickLocal.x)*bevel.x+bitangent*sign(brickLocal.y)*bevel.y);
      }
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.93,.95,.97),.9*min(1.,townBrickSnow*1.35)*smoothstep(.55,.85,inverseTransformDirection(normal,viewMatrix).y));
    `).replace('#include <opaque_fragment>',`${baked ? 'if(useBake) outgoingLight *= townBrickRadiance;\n' : ''}#include <opaque_fragment>`);
    if(facets) s.fragmentShader=s.fragmentShader
      .replace('#include <lights_physical_pars_fragment>',`#include <lights_physical_pars_fragment>\n${BRICK_BEVEL_LIGHT}`)
      .replace('#include <lights_fragment_begin>',brickBevelLighting());
  };
  mat.customProgramCacheKey=()=> baked?.bevel ? 'town-brick-baked-bevel' : baked ? 'town-brick-baked-relief' : 'town-brick-surface';
  return mat;
}

export function brickSurfaces(bands, sphere, snow, baked=null) {
  if(!bands.length) return null;
  const p=[],norm=[],uv=[],u=[],span=[],indices=[],runs=[], colors=[], frames=[];
  const transform=new THREE.Matrix4(), m3=new THREE.Matrix3(), v=new THREE.Vector3(), n=new THREE.Vector3();
  for(const {id,lot,matrix,data} of bands) {
    const {f,x0,x1,y0,y1,z,tw,e,columns,rows,start,size,rim}=data;
    transform.multiplyMatrices(matrix,f); m3.getNormalMatrix(transform); n.set(0,0,1).applyNormalMatrix(m3);
    const corners=[], address=colors.length/4, startIndex=indices.length, front=z+.008, back=z-.008;
    const rectangle=(points,nx,ny,nz,edge=0)=>{
      const at=p.length/3, normal=new THREE.Vector3(nx,ny,nz).applyNormalMatrix(m3);
      for (const [x,y,depth,sx=x,sy=y] of points) {
        v.set(x,y,depth).applyMatrix4(transform); corners.push(v.clone()); p.push(v.x,v.y,v.z);
        norm.push(normal.x,normal.y,normal.z); uv.push((sx-x0)/tw,(sy-y0)/e); u.push(address,columns,rows,edge); span.push(tw,e,(x1-x0)/tw,Math.min(.016,z+.008));
      }
      indices.push(at,at+1,at+2,at,at+2,at+3);
    };
    const l=x0+.004,r=x1-.004,b=y0+.004,t=y1-.004;
    rectangle([[l,b,front],[r,b,front],[r,t,front],[l,t,front]],0,0,1);
    // Lift the exact end-tile colors onto continuous shallow returns. Preserve all grout breaks.
    if (rim === true) {
      rectangle([[l,b,back,l+.001],[l,b,front,l+.001],[l,t,front,l+.001],[l,t,back,l+.001]],-1,0,0,1);
      rectangle([[r,b,front,r-.001],[r,b,back,r-.001],[r,t,back,r-.001],[r,t,front,r-.001]],1,0,0,1);
    }
    if (rim) {
      rectangle([[l,b,back,l,b+.001],[r,b,back,r,b+.001],[r,b,front,r,b+.001],[l,b,front,l,b+.001]],0,-1,0,2);
      rectangle([[l,t,front,l,t-.001],[r,t,front,r,t-.001],[r,t,back,r,t-.001],[l,t,back,l,t-.001]],0,1,0,2);
    }
    const center=corners[0].clone().add(corners[2]).multiplyScalar(.5);
    frames.push({id,lot,corners,center,normal:n.clone(),start,size});
    runs.push({lot:id,start:startIndex,size:indices.length-startIndex});
    for(const c of data.colors) colors.push(c);
  }
  const width=512, height=Math.ceil(colors.length/(4*width)), data=new Float32Array(width*height*4);
  data.set(colors);
  const texture=new THREE.DataTexture(data,width,height,THREE.RGBAFormat,THREE.FloatType); texture.needsUpdate=true;
  const g=new THREE.BufferGeometry(); g.boundingSphere=sphere;
  for(const [name,a,s] of [['position',p,3],['normal',norm,3],['uv',uv,2],['aBrickAtlas',u,4],['aBrickSpan',span,4]]) g.setAttribute(name,new THREE.Float32BufferAttribute(a,s));
  const index=new THREE.Uint32BufferAttribute(indices,1).setUsage(THREE.DynamicDrawUsage);
  g.setIndex(index);
  const mesh=new THREE.Mesh(g,material(texture,snow,baked)); mesh.receiveShadow=true; mesh.userData.kind='house';
  const set=lotRuns(runs,[index]);
  return {mesh,texture,frames,select(show) {const n=set(show); if(n!==null){mesh.visible=n>0; g.setDrawRange(0,n);} }};
}
