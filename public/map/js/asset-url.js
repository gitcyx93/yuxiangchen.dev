// Content-addressed URLs for large, fixed resources. The agent's local preview
// server and preview packer insert a manifest into the document. Without one the
// map simply uses its existing URLs (normal production and plain static hosts).
export function assetURL(path, manifest = globalThis.NIIGATA_ASSET_VERSIONS) {
  const baseURI = globalThis.document?.baseURI;
  if (!baseURI) return path; // Node/agent tests can use the original URL unchanged.
  const base = new URL('.', baseURI);
  const url = new URL(path, baseURI);
  if (url.origin !== base.origin || !manifest) return url.href;
  const relative = url.pathname.startsWith(base.pathname)
    ? url.pathname.slice(base.pathname.length) : null;
  const hash = relative && manifest[relative];
  if (typeof hash === 'string' && /^[a-f0-9]{16,64}$/.test(hash))
    url.searchParams.set('v', hash);
  return url.href;
}
