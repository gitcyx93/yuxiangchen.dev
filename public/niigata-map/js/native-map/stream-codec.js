// Worker-only baked sources: preserve the existing JSON + gzip schema, but
// neither parse JSON nor inflate its typed payload on the render thread.
export async function decodeBakedArray(encoded, Type, count) {
  const bytes = count * Type.BYTES_PER_ELEMENT;
  if (typeof encoded !== 'string' || !Number.isSafeInteger(count) || count < 0 || bytes > 64 * 1024 * 1024) throw new TypeError('地图缓存数组长度无效');
  const compressed = typeof Uint8Array.fromBase64 === 'function' ? Uint8Array.fromBase64(encoded) : Uint8Array.from(atob(encoded), c => c.charCodeAt(0));
  const out = new Uint8Array(bytes);
  const reader = new Blob([compressed]).stream().pipeThrough(new DecompressionStream('gzip')).getReader();
  let offset = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (offset + value.length > out.length) throw new RangeError('地图缓存解压长度超限');
      out.set(value, offset);
      offset += value.length;
    }
  } catch (error) {
    await reader.cancel().catch(() => {});
    throw error;
  } finally { reader.releaseLock(); }
  if (offset !== bytes) throw new RangeError('地图缓存解压长度不符');
  return new Type(out.buffer);
}

export async function sourceJSON(fetchSource, url) {
  const response = await fetchSource(url);
  if (!response.ok) throw new Error(`地图缓存读取失败（${response.status}）`);
  return response.json();
}
