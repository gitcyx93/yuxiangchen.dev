import { Scene, OrthographicCamera, PCFShadowMap } from 'three';

// A single depth lattice, not two independently filtered shadow maps. Save
// the static depth before drawing clouds, then restore it wholesale on hits.
// No stale silhouettes, depth conversion, new PCF samples or tile borders.
export function cloudDepth(renderer, shadow) {
  const backend = renderer.backend, target = shadow.map;
  if (!backend?.isWebGPUBackend || renderer.shadowMap.type !== PCFShadowMap || renderer.shadowMap.transmitted ||
      !target?.depthTexture || target.samples > 1 || target.stencilBuffer || !shadow.camera.isOrthographicCamera) return null;
  const t = backend.get(target.depthTexture).texture;
  return t && t.sampleCount === 1 && t.depthOrArrayLayers === 1 && (t.usage & 3) === 3 &&
    t.width === shadow.mapSize.x && t.height === shadow.mapSize.y &&
    ['depth32float','depth24plus','depth16unorm'].includes(t.format) ? t : null;
}

const RESTORE_PART = `
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  return vec4f(p * 2.0 - 1.0, 0.0, 1.0);
}
@group(0) @binding(0) var saved: texture_depth_2d;
@fragment fn fs(@builtin(position) at: vec4f) -> @builtin(frag_depth) f32 {
  return textureLoad(saved, vec2i(at.xy), 0);
}`;
export class CloudShadowCache {
  constructor() {
    this.scene = new Scene();
    this.scene.matrixWorldAutoUpdate = false;
    // A separate identity keeps the native terrain/house pass hooks off this
    // list. Copy the real light projection; never fit a second light camera.
    this.camera = new OrthographicCamera();
    this.release = () => {
      this.target?.removeEventListener('dispose', this.release);
      this.backup?.destroy();
      this.target = this.backup = this.depth = this.part = null;
    };
  }
  copy(device, shadow, depth, restore) {
    const { width, height, format } = depth;
    if (this.depth !== depth || this.target !== shadow.map) {
      if (restore) return false;
      this.release();
      // (also read by restoreRect's draw where the device has the flag; a test double may not)
      this.backup = device.createTexture({label:'map-sun/static-depth', format, size:[width,height],
        usage:GPUTextureUsage.COPY_SRC | GPUTextureUsage.COPY_DST | (GPUTextureUsage.TEXTURE_BINDING ?? 0)});
      this.depth = depth;
      this.target = shadow.map;
      this.target.addEventListener('dispose', this.release);
    }
    const encoder = device.createCommandEncoder({label:restore?'map-sun/restore':'map-sun/save'});
    encoder.copyTextureToTexture({texture:restore?this.backup:depth}, {texture:restore?depth:this.backup}, [width,height]);
    device.queue.submit([encoder.finish()]);
    return true;
  }
  // Put back only the texels [x0, y0, x1, y1) (rows from the top) of the saved static depth, around what moved: a depth
  // texture cannot be copied in part, so a scissored draw writes the saved depth there. False when there is no saved
  // copy for this map (the caller then draws the static map again).
  restoreRect(device, shadow, depth, [x0, y0, x1, y1]) {
    if (this.depth !== depth || this.target !== shadow.map || !this.backup || !GPUTextureUsage.TEXTURE_BINDING) return false;
    const { width, height, format } = depth;
    const x = Math.max(0, Math.floor(x0)), y = Math.max(0, Math.floor(y0));
    const w = Math.min(width, Math.ceil(x1)) - x, h = Math.min(height, Math.ceil(y1)) - y;
    if (w <= 0 || h <= 0) return true;
    if (!this.part || this.part.device !== device || this.part.format !== format) {
      const module = device.createShaderModule({ label: 'map-sun/restore-part', code: RESTORE_PART });
      const pipeline = device.createRenderPipeline({ label: 'map-sun/restore-part', layout: 'auto',
        vertex: { module, entryPoint: 'vs' }, fragment: { module, entryPoint: 'fs', targets: [] },
        primitive: { topology: 'triangle-list' }, depthStencil: { format, depthWriteEnabled: true, depthCompare: 'always' } });
      this.part = { device, format, pipeline };
    }
    const part = this.part;
    if (part.backup !== this.backup) {
      part.backup = this.backup;
      part.group = device.createBindGroup({ layout: part.pipeline.getBindGroupLayout(0), entries: [{ binding: 0, resource: this.backup.createView() }] });
      part.view = depth.createView();
    }
    const encoder = device.createCommandEncoder({ label: 'map-sun/restore-part' });
    const pass = encoder.beginRenderPass({ label: 'map-sun/restore-part', colorAttachments: [],
      depthStencilAttachment: { view: part.view, depthLoadOp: 'load', depthStoreOp: 'store' } });
    pass.setPipeline(part.pipeline); pass.setBindGroup(0, part.group); pass.setScissorRect(x, y, w, h); pass.draw(3); pass.end();
    device.queue.submit([encoder.finish()]);
    return true;
  }
  draw({renderer,scene}, shadow, clouds) {
    const pass = this.scene, clear = renderer.autoClear;
    this.camera.copy(shadow.camera, false);
    pass.overrideMaterial = scene.overrideMaterial;
    // Only direct children with current world matrices. Borrow the list for
    // projection without reparenting or cloning their live instance buffers.
    pass.children.push(...clouds);
    renderer.autoClear = false;
    try { renderer.render(pass, this.camera); }
    finally { renderer.autoClear = clear; pass.children.length = 0; pass.overrideMaterial = null; }
  }
}
