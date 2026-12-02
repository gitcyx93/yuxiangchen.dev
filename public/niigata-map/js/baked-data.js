import { fetchResource, resourceFailure, withDeadline } from './resource-loader.js';
export async function unpackArray(encoded, Type, length) {
  if (typeof encoded !== 'string' || !Number.isSafeInteger(length) || length < 0 || length * Type.BYTES_PER_ELEMENT > 160e6) throw new Error('Invalid baked array');
  const binary = atob(encoded), zipped = new Uint8Array(binary.length);
  for (let i=0;i<binary.length;i++) zipped[i]=binary.charCodeAt(i);
  const data = await withDeadline(() => new Response(new Blob([zipped]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  if (data.byteLength !== length * Type.BYTES_PER_ELEMENT) throw new Error('Baked array length mismatch');
  return new Type(data);
}
export async function optionalBake(path, decode) {
  const data = await fetchResource(path, { optional: true, timeoutMs: 30000 });
  if (!data) return null;
  try { return await decode(data); }
  catch (e) { resourceFailure(path, e); return null; }
}
