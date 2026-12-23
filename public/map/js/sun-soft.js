import { DataTexture, FloatType, LinearFilter, NearestFilter, RGBAFormat } from 'three';
import { StorageTexture } from 'three/webgpu';
import { texture } from 'three/tsl';

// The sun's depth map, averaged for the sky's share under things (ground-post-nodes.js skyCover). That term looks at a
// few fixed places round a point, each standing for a wide piece of the disk. Reading one depth cell there copied the
// outline of whatever tree or roof it crossed onto the point's surface, once per place looked at: faint cloud shapes
// over a plain wall. Each place now reads the mean depth of the piece it stands for, so an outline passes as a slope.
// One SIDE×SIDE picture (16 MB, and two more it is worked out in), a channel per ring of places, the ring's own width of averaging in each; built on the
// GPU when the depth map is drawn (map-sun-shadow.js), only round the part redrawn when only a part was. Drawing a frame
// reads it as often as it read the depth map before.
export const SIDE = 1024, WIDEST = 7;
// the rings' distances as shares of the reach
export const ringShare = (ring, rings) => ((ring + 1) / rings) ** 1.5;
// The reach as a share of the map's covered width, from that width alone (near-light.js gives the reach from the view's
// distance, scene.js the width): the averaging must come out the same however the view got there. It need not be exact.
export const reachShare = (span, reach = .08, far = 4) => reach * Math.min(far, Math.sqrt(Math.max(1, (span - 3) / 2.64))) / span;
// Half-widths of the averaging in this picture's cells: .4 of the ring's distance, half the way to its neighbours at
// eight directions; 1 is the cell itself.
export const softWidths = (span, rings) => [0, 1, 2, 3].map(i =>
  Math.min(WIDEST, Math.max(1, .4 * ringShare(Math.min(i, rings - 1), rings) * reachShare(span) * SIDE)));

const blank = new DataTexture(new Float32Array([1, 1, 1, 1]), 1, 1, RGBAFormat, FloatType);
blank.needsUpdate = true;
export const SUN_SOFT = { texture: null, built: false, rings: 4, // (rings: the shader's own count, ground-post-nodes.js sets it)
   node: texture(blank), blank, gpu: null, stats: { builds: 0, parts: 0, reads: 0 } };

const WGSL = /* wgsl */`
struct Part { origin: vec2u, count: vec2u, cell: u32, axis: u32, pad: vec2u, width: vec4f }
@group(0) @binding(0) var<uniform> part: Part;
@group(1) @binding(0) var depth: texture_depth_2d;
@group(1) @binding(1) var raw: texture_storage_2d<rgba32float, write>;
@compute @workgroup_size(8, 8) fn block(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= part.count.x || id.y >= part.count.y) { return; }
  let c = part.origin + id.xy;
  var sum = 0.0;
  for (var y = 0u; y < part.cell; y++) { for (var x = 0u; x < part.cell; x++) {
    sum += textureLoad(depth, vec2i(c * part.cell + vec2u(x, y)), 0);
  } }
  textureStore(raw, c, vec4f(sum / f32(part.cell * part.cell)));
}
@group(1) @binding(2) var src: texture_2d<f32>;
@group(1) @binding(3) var dst: texture_storage_2d<rgba32float, write>;
// a tent of each channel's width along one axis (x, then y)
@compute @workgroup_size(8, 8) fn soften(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= part.count.x || id.y >= part.count.y) { return; }
  let c = vec2i(part.origin + id.xy);
  let last = vec2i(textureDimensions(src)) - 1;
  let step = select(vec2i(0, 1), vec2i(1, 0), part.axis == 0u);
  var sum = vec4f(0.0);
  var weight = vec4f(0.0);
  for (var i = -${WIDEST - 1}; i <= ${WIDEST - 1}; i++) {
    let w = max(vec4f(0.0), 1.0 - abs(f32(i)) / part.width);
    sum += w * textureLoad(src, clamp(c + step * i, vec2i(0), last), 0);
    weight += w;
  }
  textureStore(dst, vec2u(c), sum / weight);
}`;

// rect: the depth texels [x0, y0, x1, y1) that changed, or null for all; span: the width the map covers, map units.
export function buildSoftSun(renderer, depthTexture, rect, span, rings = SUN_SOFT.rings) {
  const backend = renderer.backend, device = backend?.device, depth = depthTexture && backend.get(depthTexture)?.texture;
  if (typeof device?.createComputePipeline !== 'function' || typeof renderer.initTexture !== 'function' || !depth ||
      depth.width < SIDE || depth.width % SIDE) return SUN_SOFT.built = false;
  if (!SUN_SOFT.texture) {
    const t = SUN_SOFT.texture = new StorageTexture(SIDE, SIDE);
    t.type = FloatType; t.format = RGBAFormat; t.generateMipmaps = t.mipmapsAutoUpdate = false;
    t.magFilter = t.minFilter = renderer.hasFeature('float32-filterable') ? LinearFilter : NearestFilter;
    t.name = 'map-sun/soft';
  }
  if (!backend.get(SUN_SOFT.texture)?.texture) renderer.initTexture(SUN_SOFT.texture);
  const soft = backend.get(SUN_SOFT.texture)?.texture;
  if (!soft) return SUN_SOFT.built = false;
  let g = SUN_SOFT.gpu;
  if (!g || g.device !== device || g.soft !== soft || g.depth !== depth) {
    g?.raw.destroy(); g?.wide.destroy(); g?.parts.forEach(b => b.destroy());
    const module = device.createShaderModule({ label: 'map-sun/soft', code: WGSL });
    const pipe = entryPoint => device.createComputePipeline({ label: 'map-sun/soft-' + entryPoint, layout: 'auto', compute: { module, entryPoint } });
    const picture = label => device.createTexture({ label, format: 'rgba32float', size: [SIDE, SIDE], usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING });
    const raw = picture('map-sun/soft-blocks'), wide = picture('map-sun/soft-x'), block = pipe('block'), soften = pipe('soften');
    const parts = [0, 1, 2].map(i => device.createBuffer({ label: 'map-sun/soft-part' + i, size: 48, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }));
    const groups = (pipeline, i, from, a, to, b) => [device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: parts[i] } }] }),
      device.createBindGroup({ layout: pipeline.getBindGroupLayout(1), entries: [{ binding: a, resource: from }, { binding: b, resource: to }] })];
    g = SUN_SOFT.gpu = { device, soft, depth, raw, wide, parts, block, soften, widths: '',
      blockGroups: groups(block, 0, depth.createView({ aspect: 'depth-only' }), 0, raw.createView(), 1),
      xGroups: groups(soften, 1, raw.createView(), 2, wide.createView(), 3),
      yGroups: groups(soften, 2, wide.createView(), 2, soft.createView(), 3) };
  }
  // (new textures hold nothing yet; other widths change every cell)
  const cell = depth.width / SIDE, widths = softWidths(span, rings), whole = !rect || g.widths !== widths.join();
  g.widths = widths.join();
  let [x0, y0, x1, y1] = whole ? [0, 0, depth.width, depth.width] : rect;
  x0 = Math.max(0, Math.floor(x0 / cell)); y0 = Math.max(0, Math.floor(y0 / cell));
  x1 = Math.min(SIDE, Math.ceil(x1 / cell)); y1 = Math.min(SIDE, Math.ceil(y1 / cell));
  if (x1 <= x0 || y1 <= y0) return SUN_SOFT.built = true;
  const pad = WIDEST - 1, wx0 = Math.max(0, x0 - pad), wx1 = Math.min(SIDE, x1 + pad), wy0 = Math.max(0, y0 - pad), wy1 = Math.min(SIDE, y1 + pad);
  const encoder = device.createCommandEncoder({ label: 'map-sun/soft' }), pass = encoder.beginComputePass({ label: 'map-sun/soft' });
  const run = (i, pipeline, [a, b], ax, ay, bx, by, axis) => {
    const data = new ArrayBuffer(48);
    new Uint32Array(data, 0, 6).set([ax, ay, bx - ax, by - ay, cell, axis]); new Float32Array(data, 32, 4).set(widths);
    device.queue.writeBuffer(g.parts[i], 0, data);
    pass.setPipeline(pipeline); pass.setBindGroup(0, a); pass.setBindGroup(1, b);
    pass.dispatchWorkgroups(Math.ceil((bx - ax) / 8), Math.ceil((by - ay) / 8));
  };
  run(0, g.block, g.blockGroups, x0, y0, x1, y1, 0);
  run(1, g.soften, g.xGroups, wx0, y0, wx1, y1, 0);
  run(2, g.soften, g.yGroups, wx0, wy0, wx1, wy1, 1);
  pass.end(); device.queue.submit([encoder.finish()]);
  if (SUN_SOFT.node.value !== SUN_SOFT.texture) SUN_SOFT.node.value = SUN_SOFT.texture;
  const st = SUN_SOFT.stats; st.builds++; if (!whole) st.parts++;
  st.reads += (x1 - x0) * (y1 - y0) * cell * cell + (2 * pad + 1) * ((wx1 - wx0) * (y1 - y0) + (wx1 - wx0) * (wy1 - wy0));
  return SUN_SOFT.built = true;
}
