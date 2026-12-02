// A filtered normal is fine for the wall's broad lighting, but evaluating the sun
// against that mean loses the small specular glints of the two-millimetre chamfer.
// Relight the mip-filtered distribution as four separate 45-degree bevels.
import { ShaderChunk } from 'three';

const DIRECT = 'RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );';
const DIRECTIONAL = /(#if \( NUM_(?:SUN|DIR)_LIGHTS > 0 \) && defined\( RE_Direct \)[\s\S]*?#pragma unroll_loop_end)/g;
export function brickBevelLighting(source = ShaderChunk.lights_fragment_begin) {
  return source.replace(DIRECTIONAL, block => block.replace(DIRECT, `
    if (useBake && dot(brickFacet, vec4(1.)) > .001) {
      townBrickBevelLight(directLight, geometryPosition, geometryViewDir,
        geometryClearcoatNormal, material, reflectedLight, brickFacet, tangent, bitangent);
    } else {
      ${DIRECT}
    }
  `));
}

export const BRICK_BEVEL_LIGHT = /* glsl */`
void townBrickBevelLight(IncidentLight light, vec3 p, vec3 v, vec3 clearN,
    PhysicalMaterial material, inout ReflectedLight reflected, vec4 coverage, vec3 t, vec3 b) {
  vec3 faceN=normalize(cross(t,b));
  // Convert the orthographic projected coverage to the current viewing direction.
  vec4 facing=max(vec4(0.),vec4(dot(v,faceN))+vec4(dot(v,t),-dot(v,t),dot(v,b),-dot(v,b)));
  vec4 weights=coverage*facing/max(.1,dot(v,faceN));
  float weight=dot(weights,vec4(1.));
  weights/=max(1.,weight);
  ReflectedLight base=ReflectedLight(vec3(0.),vec3(0.),vec3(0.),vec3(0.));
  RE_Direct_Physical(light,p,faceN,v,clearN,material,base);
  reflected.directDiffuse+=base.directDiffuse*(1.-min(1.,weight));
  reflected.directSpecular+=base.directSpecular*(1.-min(1.,weight));
  for (int facet=0;facet<4;facet++) {
    if(weights[facet] > 0.) {
      vec3 side=facet==0?t:facet==1?-t:facet==2?b:-b;
      vec3 n=normalize(faceN+side);
      ReflectedLight r=ReflectedLight(vec3(0.),vec3(0.),vec3(0.),vec3(0.));
      RE_Direct_Physical(light,p,n,v,clearN,material,r);
      reflected.directDiffuse+=r.directDiffuse*weights[facet];
      reflected.directSpecular+=r.directSpecular*weights[facet];
    }
  }
}
`;
