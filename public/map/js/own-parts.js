// Fetch one of the art lab's own part packs copied into assets/own-parts (read by js/assets/core/part-pack.js).
// pack.bin comes as raw bytes, or (the online preview, KIT_JSON, as js/kit.js) as base64 in pack.bin.json.
import { fetchResource } from './resource-loader.js';
import { readPartPack } from './assets/core/part-pack.js';

// dir: the pack's folder under the site root, e.g. 'assets/own-parts/street/utility-pole'
// options: readPartPack's
export async function loadPartPack(dir, options) {
  const doc = await fetchResource(dir + '/pack.json');
  const file = dir + '/' + doc.data.file;
  const bin = globalThis.KIT_JSON
    ? Uint8Array.from(atob((await fetchResource(file + '.json')).bin), c => c.charCodeAt(0)).buffer
    : await fetchResource(file, { type: 'buffer' });
  return readPartPack(doc, bin, options);
}
