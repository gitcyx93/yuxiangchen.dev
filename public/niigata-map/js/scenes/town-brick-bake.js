import { MeshBasicNodeMaterial } from 'three/webgpu';
import { normalView, abs, max, vec2, vec4 } from 'three/tsl';
// A repeatable two-course section of the original facade tile. Bake linear color/coverage
// and view-space normals separately: mipmaps can average each before the wall is lit.
import * as THREE from 'three';
import { CITY_STUFF } from '../city-pieces.js';
import { bevelBoxGeometry } from '../piece-kit.js';

const WIDTH = .30, ROW = .10, DEPTH = .016, GAP = .008;
export function brickBakeGeometry() {
  const geometry=bevelBoxGeometry(), pos=geometry.getAttribute('position'), bevel=geometry.getAttribute('bev');
  const sx=WIDTH-GAP, sy=ROW-GAP, s=CITY_STUFF.ftile.bevel;
  for(let i=0;i<pos.count;i++) {
    const x=pos.getX(i), y=pos.getY(i), z=pos.getZ(i);
    pos.setXYZ(i,x*sx-Math.sign(x)*bevel.getX(i)*s,y*sy-Math.sign(y)*bevel.getY(i)*s,z*DEPTH-Math.sign(z)*bevel.getZ(i)*s);
  }
  return geometry;
}

// Separate four facing directions rather than averaging opposite bevel normals to the
// flat face. RGB and alpha are independent *coverage* channels, not premultiplied color.
function bevelCoverageMaterial() {
  const n=normalView, v=abs(n.xy);
  const a=n.z.greaterThan(.1).and(n.z.lessThan(.99)).select(v.div(max(.001,v.x.add(v.y))),vec2(0));
  return new MeshBasicNodeMaterial({ blending:THREE.NoBlending, toneMapped:false, fog:false,
    fragmentNode:vec4(n.x.greaterThan(0).select(a.x,0),n.x.lessThan(0).select(a.x,0),
      n.y.greaterThan(0).select(a.y,0),n.y.lessThan(0).select(a.y,0)) });
}

export function bakeTownBrickRelief(renderer, radiance = new THREE.Vector3(1,1,1), facets = false) {
  const scene=new THREE.Scene(), geometry=brickBakeGeometry();
  const color=new THREE.MeshBasicMaterial({color:0xffffff,toneMapped:false});
  const normals=new THREE.MeshNormalMaterial({toneMapped:false,blending:THREE.NoBlending});
  // The extra half tile in odd rows crosses the repeat boundary. Draw its matching copy at the other side.
  for(let j=0;j<2;j++) for(let i=-1;i<=2;i++) {
    const mesh=new THREE.Mesh(geometry,color);
    mesh.position.set((i+.5-(j%2)*.5)*WIDTH,(j+.5)*ROW,0);
    scene.add(mesh);
  }
  const camera=new THREE.OrthographicCamera(0,2*WIDTH,2*ROW,0,.05,2);
  camera.position.set(0,0,1);
  const target=(w=384,h=128,samples=0)=>{
    const rt=new THREE.WebGLRenderTarget(w,h,{samples,depthBuffer:true,minFilter:THREE.LinearMipmapLinearFilter,magFilter:THREE.LinearFilter});
    Object.assign(rt.texture,{generateMipmaps:true,wrapS:THREE.RepeatWrapping,wrapT:THREE.RepeatWrapping,anisotropy:Math.min(8,(renderer.getMaxAnisotropy?.() ?? renderer.capabilities.getMaxAnisotropy()))});
    return rt;
  };
  // Resolve the narrow sloped facets before generating the mip chain. A 2 mm
  // face spans about 2.6 texels here, so pixel-center-only baking biases its area.
  const albedo=target(), normal=target(), bevel=facets ? target(768,256,facets==='msaa' ? 4 : 0) : null;
  const coverage=facets ? bevelCoverageMaterial() : null;
  const old=renderer.getRenderTarget(), activeCube=renderer.getActiveCubeFace(), activeMip=renderer.getActiveMipmapLevel();
  const oldClear=renderer.getClearColor(new THREE.Color()), oldAlpha=renderer.getClearAlpha();
  const viewport=renderer.getViewport(new THREE.Vector4()), scissor=renderer.getScissor(new THREE.Vector4()), test=renderer.getScissorTest();
  const auto=renderer.autoClear, update=renderer.shadowMap.autoUpdate, needs=renderer.shadowMap.needsUpdate;
  try {
    renderer.autoClear=false; renderer.shadowMap.autoUpdate=false; renderer.shadowMap.needsUpdate=false;
    renderer.setRenderTarget(albedo); renderer.setClearColor(0,0); renderer.clear(true,true,false); renderer.render(scene,camera);
    renderer.setRenderTarget(normal); scene.overrideMaterial=normals;
    renderer.setClearColor(new THREE.Color(.5,.5,1),1); renderer.clear(true,true,false); renderer.render(scene,camera);
    if(bevel) {
      renderer.setRenderTarget(bevel); scene.overrideMaterial=coverage;
      renderer.setClearColor(0,0); renderer.clear(true,true,false); renderer.render(scene,camera);
    }
  } catch(error) { albedo.dispose(); normal.dispose(); bevel?.dispose(); throw error; }
  finally {
    renderer.setViewport(viewport); renderer.setScissor(scissor); renderer.setScissorTest(test);
    renderer.setRenderTarget(old,activeCube,activeMip); renderer.setClearColor(oldClear,oldAlpha);
    renderer.autoClear=auto; renderer.shadowMap.autoUpdate=update; renderer.shadowMap.needsUpdate=needs;
    geometry.dispose(); color.dispose(); normals.dispose(); coverage?.dispose();
  }
  return {color:albedo.texture,normal:normal.texture,bevel:bevel?.texture,radiance,
    dispose(){albedo.dispose();normal.dispose();bevel?.dispose();}};
}
