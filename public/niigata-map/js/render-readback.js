// Return tightly packed RGBA rows in the map's existing bottom-up convention.
// r186 WebGPU returns top-down rows padded to a 256-byte copy stride.
export function readMapPixels(renderer, target, width, height, ArrayType, { async = true, attachment = 0 } = {}) {
  if (renderer.isWebGPURenderer) {
    return renderer.readRenderTargetPixelsAsync(target, 0, 0, width, height, attachment).then(source => {
      const elements = width * 4;
      const native = renderer.backend.isWebGPUBackend;
      if (!native) return source;
      const stride = Math.ceil(elements * ArrayType.BYTES_PER_ELEMENT / 256) * 256 / ArrayType.BYTES_PER_ELEMENT;
      const out = new ArrayType(elements * height);
      for (let y = 0; y < height; y++) {
        const row = (height - 1 - y) * stride;
        out.set(source.subarray(row, row + elements), y * elements);
      }
      return out;
    });
  }
  const out = new ArrayType(width * height * 4);
  if (async && renderer.readRenderTargetPixelsAsync) {
    return renderer.readRenderTargetPixelsAsync(target, 0, 0, width, height, out, undefined, attachment).then(() => out);
  }
  renderer.readRenderTargetPixels(target, 0, 0, width, height, out, undefined, attachment);
  return out;
}
