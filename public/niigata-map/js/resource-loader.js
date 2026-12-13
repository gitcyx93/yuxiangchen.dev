// A missing optional layer must not turn a usable map into a startup error.
// Keep failures visible to agents; never pretend an unavailable source succeeded.
import { assetURL } from './asset-url.js';

const issues = new Map();
export function resourceFailure(resource, error) {
  const message = String(error?.message || error);
  issues.set(String(resource), { resource: String(resource), message, optional: true });
  console.warn(`Optional map resource unavailable: ${resource}: ${message}`);
}
export const resourceReport = () => ({ degraded: issues.size > 0, issues: [...issues.values()].map(issue => ({ ...issue })) });
export const resourceRecovered = resource => issues.delete(String(resource));

export async function withDeadline(task, { timeoutMs = 20000, signal } = {}) {
  if (signal?.aborted) throw signal.reason || new DOMException('Aborted', 'AbortError');
  const controller = new AbortController();
  let timer, stop;
  const timeout = new Promise((_, reject) => {
    stop = () => { const error = signal.reason || new DOMException('Aborted', 'AbortError'); controller.abort(error); reject(error); };
    signal?.addEventListener('abort', stop, { once: true });
    timer = setTimeout(() => {
      const error = new Error(`Timed out after ${timeoutMs} ms`);
      controller.abort(error); reject(error);
    }, timeoutMs);
  });
  try { return await Promise.race([Promise.resolve().then(() => task(controller.signal)), timeout]); }
  finally { clearTimeout(timer); signal?.removeEventListener('abort', stop); }
}

// The large optional caches, needed only well after the first picture, are asked for at low priority (main.js starts it
// all at once): on a connection that is the limit the browser serves the first picture's data first; on a fast one
// nothing waits (user 11-26: at 10 Mbit/s the 13 MB forest cache held the first picture's data back by seconds).
// Only optional ones: each has a fallback if it runs out of time behind the rest. (A required file at low priority, the
// roads' data, timed out behind the forest at 10 Mbit/s and stopped the map, 11-26.) Fetch priority is a hint: browsers
// without it load as before.
const BACKGROUND = /(^|\/)(data\/(forest-layout|fields-layout|woods-lite)\.json|data\/relief-lite\.(json|png)|assets\/forest-atlas\/)/;
export const resourcePriority = resource => BACKGROUND.test(String(resource)) ? 'low' : 'auto';
export async function fetchResource(resource, { type = 'json', optional = false, fallback = null,
  timeoutMs = 20000, signal, fetcher = globalThis.fetch } = {}) {
  try {
    const value = await withDeadline(async boundedSignal => {
      const response = await fetcher(assetURL(resource), { signal: boundedSignal, priority: resourcePriority(resource) });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      if (type === 'json') return response.json();
      if (type === 'buffer') return response.arrayBuffer();
      throw new TypeError(`Unknown resource type: ${type}`);
    }, { timeoutMs, signal });
    resourceRecovered(resource);
    return value;
  } catch (error) {
    if (!optional) throw new Error(`${resource}: ${error.message || error}`, { cause: error });
    resourceFailure(resource, error);
    return typeof fallback === 'function' ? fallback() : fallback;
  }
}
