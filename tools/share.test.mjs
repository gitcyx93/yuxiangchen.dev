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

for (const ok of [true, false]) {
  test('adding a frame invalidates a late clipboard ' + (ok ? 'success' : 'failure'), async () => {
    const { nodes, request, context } = page();
    context.history = { replaceState(_, title, path) { context.location.href = new URL(path, context.location).href; } };
    const source = readFileSync(new URL('../src/sea/film.js', import.meta.url), 'utf8')
      .replace(/^import .*$/m, '').replace('export function', 'function');
    runInNewContext(source + '\nmountFilm(() => ({ phase: 5, bits: Array(49).fill(false) }), () => {});', context);
    nodes['#shoot'].onclick();
    const pending = nodes['#share'].onclick();
    nodes['#shoot'].onclick();
    if (ok) request.resolve(); else request.reject();
    await pending;
    assert.equal(nodes['#share'].textContent, 'copy');
    assert.equal(nodes['#film input'].parentElement.hidden, true);
  });
}

test('a successful chime retry dismisses the manual link', async () => {
  const { nodes, request, context } = page();
  context.location.href = 'https://example.org/ja/chime/#note=A%26B';
  runInNewContext(readFileSync(new URL('../src/scripts/chime.js', import.meta.url), 'utf8'), context);
  const first = nodes['#copy'].click();
  request.reject();
  await first;
  assert.equal(nodes['#address'].hidden, false);
  context.navigator.clipboard.writeText = async url => { context.copied = url; };
  await nodes['#copy'].click();
  assert.equal(context.copied, context.location.href);
  assert.equal(nodes['#address'].hidden, true);
});

test('film retries show only the latest clipboard outcome', async () => {
  const { nodes, request, context } = page();
  context.location.href = 'https://example.org/en/sea/';
  context.history = { replaceState(_, title, path) { context.location.href = new URL(path, context.location).href; } };
  const source = readFileSync(new URL('../src/sea/film.js', import.meta.url), 'utf8')
    .replace(/^import .*$/m, '').replace('export function', 'function');
  runInNewContext(source + '\nmountFilm(() => ({ phase: 100, bits: Array(49).fill(true) }), () => {});', context);
  nodes['#shoot'].onclick();
  request.resolve();
  await nodes['#share'].onclick();
  assert.equal(nodes['#share'].textContent, 'done');
  context.navigator.clipboard.writeText = async () => { throw Error(); };
  await nodes['#share'].onclick();
  assert.equal(nodes['#film input'].value, 'https://example.org/en/sea/#100-' + '1'.repeat(49));
  assert.equal(nodes['#share'].textContent, 'copy');
  context.navigator.clipboard.writeText = async () => {};
  await nodes['#share'].onclick();
  assert.equal(nodes['#film input'].parentElement.hidden, true);
});
