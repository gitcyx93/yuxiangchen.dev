import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

function page() {
  const nodes = {};
  const request = Promise.withResolvers();
  const document = {
    querySelector: id => nodes[id] ??= {
      style: {}, dataset: { copied: 'copied', copy: 'copy', done: 'done' }, parentElement: {},
      getComputedTextLength: () => 0, addEventListener(k, f) { this[k] = f; },
      getAttribute: () => 'fallback', select() {},
    },
    querySelectorAll: () => [],
    createElement: () => ({ getContext: () => ({}) }),
  };
  const window = { addEventListener() {} };
  const context = {
    document, window, matchMedia: () => window, URL, URLSearchParams,
    location: new URL('https://example.org/'), navigator: { clipboard: { writeText: () => request.promise } },
  };
  return { nodes, request, context };
}

for (const ok of [true, false]) {
  test('editing the note invalidates a late clipboard ' + (ok ? 'success' : 'failure'), async () => {
    const { nodes, request, context } = page();
    runInNewContext(readFileSync(new URL('../src/scripts/chime.js', import.meta.url), 'utf8'), context);
    nodes['#message'].value = 'first';
    nodes['#message'].input();
    const pending = nodes['#copy'].click();
    nodes['#message'].value = 'second';
    nodes['#message'].input();
    if (ok) request.resolve(); else request.reject();
    await pending;
    assert.equal(nodes.output.textContent, '');
    assert.equal(nodes['#address'].hidden, true);
  });
}
