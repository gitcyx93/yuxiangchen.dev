// The street picture already contains its tone curve and premultiplied coverage.
// These passes transfer its RGBA unchanged apart from the transition weight.
import { CustomBlending, DoubleSide, NoBlending, OneFactor, OneMinusSrcAlphaFactor, ZeroFactor } from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import { attribute, positionGeometry, positionWorld, smoothstep, texture, uniform, uv, vec4 } from 'three/tsl';

export function createStreetApronMaterial() {
  return new MeshBasicNodeMaterial({
    fragmentNode: vec4(0, 0, 0, smoothstep(0, 1, attribute('aTake', 'float'))),
    transparent: true, depthWrite: false, side: DoubleSide, fog: false, toneMapped: false,
    blending: CustomBlending, blendSrc: ZeroFactor, blendDst: OneMinusSrcAlphaFactor,
    blendSrcAlpha: ZeroFactor, blendDstAlpha: OneMinusSrcAlphaFactor
  });
}

export function createStreetPicturePass({ overlay = false } = {}) {
  // Geometry UVs start at the bottom. TSL render-target sampling takes a
  // top-left UV and handles the backend's render-target orientation itself.
  const picture = texture(null, uv().flipY());
  const weight = uniform(1);
  const material = new MeshBasicNodeMaterial({
    vertexNode: vec4(positionGeometry.xy, 0, 1),
    fragmentNode: overlay ? picture.mul(weight) : picture,
    fog: false, toneMapped: false, depthTest: false, depthWrite: false,
    blending: overlay ? CustomBlending : NoBlending, transparent: overlay,
    blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
    blendSrcAlpha: OneFactor, blendDstAlpha: OneMinusSrcAlphaFactor
  });
  return { material, picture, weight };
}

export function createStreetHeightMaterial() {
  return new MeshBasicNodeMaterial({ side: DoubleSide, fog: false, toneMapped: false,
    blending: NoBlending, fragmentNode: vec4(positionWorld.y, 0, 0, 1) });
}
