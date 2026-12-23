// Compatibility of recorded caster commands, NOT the policy for deciding when to draw a shadow map.
// ShadowNode.renderShadow already called shadow.updateMatrices(light). Use that view and the actual
// light-space snapped target. Never quantize the viewer or advance MapSunShadow's shadow update here.
import { PCFShadowMap } from 'three';
import { MapSunShadow } from './map-sun-shadow.js';
import { mapSunPCF } from './map-sun-pcf.js';

export function paritySunScope(sun,renderer){
  let last=null,serial=0;
  function compatible(c){const s=sun.shadow,n=s.shadowNode;
    return renderer.shadowMap.type===PCFShadowMap&&s.filterNode===mapSunPCF&&n?.constructor===MapSunShadow&&n.light===sun&&n.shadow===s&&
      c.camera===s.camera&&c.renderTarget===s.map&&c.depthTexture!=null&&c.depthTexture===s.map?.depthTexture&&!!renderer.backend.get(c.depthTexture).texture;
  }
  function matches(v,c){if(!v||v!==last||!compatible(c))return false;
    const s=sun.shadow,cam=s.camera;
    return v.map===s.map&&v.node===s.shadowNode&&v.depth===c.depthTexture&&v.depthVersion===c.depthTexture.version&&v.gpu===renderer.backend.get(c.depthTexture).texture&&
      v.size.equals(s.mapSize)&&v.width===c.width&&v.height===c.height&&v.mask===cam.layers.mask&&v.system===cam.coordinateSystem&&
      v.anchor.equals(sun.target.position)&&v.light.equals(sun.position)&&v.view.equals(cam.matrixWorldInverse)&&v.projection.equals(cam.projectionMatrix)&&v.shadow.equals(s.matrix);
  }
  return {matches,reset(){last=null;},enter(c){
    if(!compatible(c)){last=null;return null;}if(matches(last,c))return last;
    const s=sun.shadow,cam=s.camera;
    return last={serial:++serial,map:s.map,node:s.shadowNode,depth:c.depthTexture,depthVersion:c.depthTexture.version,gpu:renderer.backend.get(c.depthTexture).texture,
      size:s.mapSize.clone(),width:c.width,height:c.height,mask:cam.layers.mask,system:cam.coordinateSystem,anchor:sun.target.position.clone(),light:sun.position.clone(),
      view:cam.matrixWorldInverse.clone(),projection:cam.projectionMatrix.clone(),shadow:s.matrix.clone()};
  }};
}
