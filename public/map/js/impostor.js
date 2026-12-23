// Octahedral impostors: a 3D model baked from many directions into one texture, then drawn as a single quad that always
// faces the camera and shows the view of the model from where the camera is (the three nearest views blended).
// Ported and trimmed from @three.ez/octahedron-imposter by Andrea Gargaro (MIT License, Copyright (c) 2025 Andrea
// Gargaro, https://github.com/agargaro/octahedral-impostor): the hemi-octahedral layout, the baking loop and the
// vertex maths are theirs. Changes here: plain JS; the bake writes the model's own (object-space) normals, so the quad
// is lit by the scene's real sun; instances only move, scale and turn about the vertical, so no matrix inverse.
import * as THREE from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import { attribute, normalGeometry, outputStruct, vec4 } from 'three/tsl';

// a direction in the upper hemisphere <-> a point on the grid (both 0..1)
export function hemiGridToDir(gx, gy, target = new THREE.Vector3()) {
  target.set(gx - gy, 0, -1 + gx + gy);
  target.y = 1 - Math.abs(target.x) - Math.abs(target.z);
  return target.normalize();
}

// The bake: colour (rgb as the model's material gives it, a = coverage) and normal (object space, packed) per view.
const BAKE_VS = `
in vec3 position; in vec3 normal; in vec3 color;
uniform mat4 modelMatrix, viewMatrix, projectionMatrix;
out vec3 vN; out vec3 vC;
void main() { vN = normal; vC = color; gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4( position, 1. ); }`;
const BAKE_FS = `
precision highp float;
in vec3 vN; in vec3 vC;
layout( location = 0 ) out vec4 gColour;
layout( location = 1 ) out vec4 gNormal;
void main() { gColour = vec4( vC, 1. ); gNormal = vec4( normalize( vN ) * .5 + .5, 1. ); }`;

// geometry: a BufferGeometry with position, normal and color (any meaning: the colour channels are passed through).
// Returns { colour, normal, sprites, centre, radius }: centre and radius of the bounding sphere the views were taken in.
export function bakeImpostor(renderer, geometry, { size = 1024, sprites = 12 } = {}) {
  geometry.computeBoundingSphere();
  const sphere = geometry.boundingSphere, r = sphere.radius;
  const native = renderer.isWebGPURenderer === true;
  const mat = native ? new MeshBasicNodeMaterial({ side: THREE.DoubleSide, fog: false, toneMapped: false,
    fragmentNode: outputStruct(vec4(attribute('color','vec3'),1),vec4(normalGeometry.normalize().mul(.5).add(.5),1)) }) : new THREE.RawShaderMaterial({ vertexShader: BAKE_VS, fragmentShader: BAKE_FS, glslVersion: THREE.GLSL3, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(geometry, mat), scene = new THREE.Scene(); scene.add(mesh);
  const cam = new THREE.OrthographicCamera(-r, r, r, -r, .001, r * 2 + .001);
  const Target = native ? THREE.RenderTarget : THREE.WebGLRenderTarget;
  const rt = new Target(size, size, { count: 2, generateMipmaps: native, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
  rt.textures.forEach(t => { t.colorSpace = THREE.NoColorSpace; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = native; });
  const oldVp = new THREE.Vector4(), oldSc = new THREE.Vector4(); renderer.getViewport(oldVp); renderer.getScissor(oldSc);
  const oldTest = renderer.getScissorTest(), oldAlpha = renderer.getClearAlpha(), oldRatio = renderer.getPixelRatio(), oldColour = renderer.getClearColor(new THREE.Color());
  const oldTarget = renderer.getRenderTarget(), oldAuto = renderer.autoClear;
  const oldFace = renderer.getActiveCubeFace(), oldMip = renderer.getActiveMipmapLevel();
  try {
    renderer.setPixelRatio(1); renderer.setRenderTarget(rt); renderer.setClearColor(0x000000, 0); renderer.autoClear = false; renderer.clear();
    renderer.setScissorTest(true);
    const cell = size / sprites, dir = new THREE.Vector3();
    for (let row = 0; row < sprites; row++) for (let col = 0; col < sprites; col++) {
      hemiGridToDir(col / (sprites - 1), row / (sprites - 1), dir);
      cam.position.copy(dir).multiplyScalar(r).add(sphere.center);
      // The same up as the shader's plane basis keeps the baked view aligned with its quad.
      cam.up.set(0, 1, 0); if (dir.y > .999) cam.up.set(-1, 0, 0);
      cam.lookAt(sphere.center); cam.updateMatrixWorld();
      if (native) {
        rt.viewport.set(col * cell, (sprites-1-row) * cell, cell, cell);
        rt.scissor.copy(rt.viewport); rt.scissorTest=true;
      } else {
        renderer.setViewport(col * cell, row * cell, cell, cell); renderer.setScissor(col * cell, row * cell, cell, cell);
      }
      // All previous cells are still being filled. Build each complete atlas's mip chain only once.
      if (row === sprites - 1 && col === sprites - 1) rt.textures.forEach(t => { t.generateMipmaps = true; });
      renderer.render(scene, cam);
    }
  } catch (error) {
    rt.dispose(); throw error;
  } finally {
    renderer.setPixelRatio(oldRatio); renderer.setRenderTarget(oldTarget, oldFace, oldMip);
    renderer.setViewport(oldVp); renderer.setScissor(oldSc); renderer.setScissorTest(oldTest);
    renderer.setClearColor(oldColour, oldAlpha); renderer.autoClear = oldAuto;
    mat.dispose();
  }
  return { colour: rt.textures[0], normal: rt.textures[1], sprites, centre: sphere.center.clone(), radius: r, target: rt };
}

// Vertex-shader maths for drawing one impostor (GLSL). Inputs: camLocal (camera in the model's frame, in units of the
// bounding sphere's diameter, centred on it), the quad's corner (-.5..+.5). Outputs the corner on the view plane and
// the three views to blend (sprite cells, weights, and uvs in each).
export const IMPOSTOR_VS = `
uniform float uSprites;
flat varying vec4 vSpritesWeight; flat varying vec2 vSprite1, vSprite2, vSprite3;
varying vec2 vSpriteUV1, vSpriteUV2, vSpriteUV3;
vec2 encodeHemi( vec3 d ) { vec3 o = d / dot( d, sign( d ) ); return vec2( 1. + o.x + o.z, 1. + o.z - o.x ) * .5; }
vec3 decodeHemi( vec2 cell, vec2 n1 ) { vec2 g = cell / n1; vec3 p = vec3( g.x - g.y, 0., -1. + g.x + g.y ); p.y = 1. - abs( p.x ) - abs( p.z ); return normalize( p ); }
void planeBasis( vec3 n, out vec3 t, out vec3 b ) { vec3 up = n.y > .999 ? vec3( -1., 0., 0. ) : vec3( 0., 1., 0. ); t = normalize( cross( up, n ) ); b = cross( n, t ); }
vec2 planeUV( vec3 n, vec3 t, vec3 b, vec3 cam, vec3 dir ) { float k = -dot( cam, n ) / dot( dir, n ); vec3 hit = cam + dir * k; return vec2( dot( t, hit ), dot( b, hit ) ) + .5; }
// returns the corner on the plane facing the camera (model frame, sphere-diameter units)
vec3 impostorCorner( vec3 camLocal, vec2 corner ) {
  vec3 camDir = normalize( camLocal ); camDir.y = max( camDir.y, .0 ); camDir = normalize( camDir );
  vec3 px, py; planeBasis( camDir, px, py );
  vec3 projected = px * corner.x + py * corner.y;
  vec3 viewDir = normalize( projected - camLocal );
  vec2 n1 = vec2( uSprites - 1. ), grid = encodeHemi( camDir ) * n1, cell = min( floor( grid ), n1 ), f = fract( grid );
  vSpritesWeight = vec4( min( 1. - f.x, 1. - f.y ), abs( f.x - f.y ), min( f.x, f.y ), ceil( f.x - f.y ) );
  vSprite1 = cell; vSprite2 = min( cell + mix( vec2( 0., 1. ), vec2( 1., 0. ), vSpritesWeight.w ), n1 ); vSprite3 = min( cell + 1., n1 );
  vec3 n, t, b;
  n = decodeHemi( vSprite1, n1 ); planeBasis( n, t, b ); vSpriteUV1 = planeUV( n, t, b, camLocal, viewDir );
  n = decodeHemi( vSprite2, n1 ); planeBasis( n, t, b ); vSpriteUV2 = planeUV( n, t, b, camLocal, viewDir );
  n = decodeHemi( vSprite3, n1 ); planeBasis( n, t, b ); vSpriteUV3 = planeUV( n, t, b, camLocal, viewDir );
  return projected;
}`;
// Fragment side: sample the three views, blend by weight. Sets impColour (rgb, a = coverage) and impNormal (model frame).
export const IMPOSTOR_FS = `
uniform float uSprites; uniform sampler2D uImpColour, uImpNormal;
flat varying vec4 vSpritesWeight; flat varying vec2 vSprite1, vSprite2, vSprite3;
varying vec2 vSpriteUV1, vSpriteUV2, vSpriteUV3;
vec2 cellUV( vec2 uv, vec2 cell ) { return ( cell + clamp( uv, 0., 1. ) ) / uSprites; }
void impostorSample( out vec4 impColour, out vec3 impNormal ) {
  vec2 a = cellUV( vSpriteUV1, vSprite1 ), b = cellUV( vSpriteUV2, vSprite2 ), c = cellUV( vSpriteUV3, vSprite3 );
  vec3 w = vSpritesWeight.xyz;
  impColour = texture2D( uImpColour, a ) * w.x + texture2D( uImpColour, b ) * w.y + texture2D( uImpColour, c ) * w.z;
  vec4 na = texture2D( uImpNormal, a ), nb = texture2D( uImpNormal, b ), nc = texture2D( uImpNormal, c );
  impNormal = normalize( ( na.xyz * 2. - 1. ) * na.a * w.x + ( nb.xyz * 2. - 1. ) * nb.a * w.y + ( nc.xyz * 2. - 1. ) * nc.a * w.z + vec3( 0., 1e-4, 0. ) );
  if ( impColour.a > .001 ) impColour.rgb /= impColour.a; // the views' colours without the edge's fade
}`;
