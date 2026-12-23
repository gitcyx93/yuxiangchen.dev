// What the paddies' water mirrors of the things beside it (field-detail-nodes.js `mirrored`): after the map's scene is
// drawn into the picture pass's target, keep a copy of it for the next frame — its colour, and in alpha how far each
// pixel lies from the camera (0: the sky) — with the camera it was drawn from. One full-screen copy; the scene is not
// drawn a second time. Native WebGPU only, only while a painted paddy holds water (fields.js sets `wanted`), and only
// while one of them in view could take enough of it to show (field-mirror-visibility.js paddyMirrorBound).
import { max, perspectiveDepthToViewZ, texture, uniform, uv, vec4 } from 'three/tsl';
import { MapColourPass } from './map-post-nodes.js';
import { FIELD_MIRROR } from './field-detail-nodes.js';
import { LOOK_COST,fractionSize } from './look-cost.js';
import { MIRROR_READ, paddyMirrorBound, paddyMirrorInView } from './field-mirror-visibility.js';
import { FIELD_NEAR } from './field-display.js';
import { seasonUniforms } from './season-blend.js';
import { liveMirrorScale } from './quality.js';
import { resizePostTarget } from './post-target-size.js';

let pass = null, depth = null, needed = -Infinity;
// (field-mirror-visibility.js paddyMirrorBound) start copying once the most any paddy could take of the mirror comes
// within a quarter of what the shader reads, and keep copying for a second after it last did: the copy is always there
// a frame before the first read, and a camera turning back and forth does not switch it on and off.
const NEED = MIRROR_READ / 4, HOLD = 1000;
const near = uniform(.1), far = uniform(100);
export function captureFieldMirror(renderer, source, camera) {
  const scale=liveMirrorScale();
  if(!scale){FIELD_MIRROR.taken=-Infinity;return;}
  if (!FIELD_MIRROR.wanted || !renderer.backend?.isWebGPUBackend || !source.depthTexture) return;
  const now = performance.now();
  if (paddyMirrorBound(camera, FIELD_NEAR.value.z, seasonUniforms.uSeasonWeights.value, seasonUniforms.uSeasonActive.value > .5) > NEED) needed = now;
  if (!(now - needed <= HOLD)) {
    // No painted paddy can read it (nor could in the last second): no copy, and nothing stale to read.
    FIELD_MIRROR.taken = -Infinity;
    return;
  }
  if (LOOK_COST.mirrorVisible && !paddyMirrorInView(camera, FIELD_MIRROR.bounds, source.width, source.height)) {
    // This frame could not supply a hit on re-entry. Do not let the shader
    // fall back to a still-fresh image from two or more frames ago.
    FIELD_MIRROR.taken = -Infinity;
    return;
  }
  if (!pass) {
    depth = texture(source.depthTexture, uv().flipY());
    pass = new MapColourPass(({ tDiffuse }) => {
      const d = depth.r;
      return vec4(tDiffuse.rgb.div(max(tDiffuse.a, .0001)), d.greaterThanEqual(1).select(0, perspectiveDepthToViewZ(d, near, far).negate()));
    }, {});
  }
  depth.value = source.depthTexture; near.value = camera.near; far.value = camera.far;
  const target = FIELD_MIRROR.target, before = renderer.getRenderTarget();
  const divisor=1/Math.min(scale,LOOK_COST.mirrorHalf ? .5 : 1);
  resizePostTarget(target,fractionSize(source.width,divisor),fractionSize(source.height,divisor));
  pass.renderToScreen = false;
  try { pass.render(renderer, target, source); } finally { renderer.setRenderTarget(before); }

  FIELD_MIRROR.vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  FIELD_MIRROR.eye.setFromMatrixPosition(camera.matrixWorld);
  FIELD_MIRROR.taken = now;
}
