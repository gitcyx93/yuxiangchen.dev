import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import test from 'node:test';
import vm from 'node:vm';

function drawing(save) {
  const events = {}, status = {};
  const element = () => ({
    classList: { add() {} }, dataset: {}, appendChild() {},
    querySelector: s => s === '.ink-status' ? status : {},
    querySelectorAll: () => [],
    addEventListener(name, fn) { events[name] = fn; },
    setPointerCapture() {},
  });
  const source = readFileSync(new URL('../src/scripts/ink-draw.ts', import.meta.url), 'utf8');
  const start = vm.runInNewContext(stripTypeScriptTypes(source)
    .replace(/^import .*$/m, '').replace('export function', 'function') + '\nstartDrawing', {
    document: { documentElement: element(), body: element(), createElement: element, createElementNS: element },
    addEventListener: element().addEventListener, renderInk() {}, layoutNow: () => 'w',
    anchorOffset: () => [0, 0], widthOf: () => 2,
  });
  start({ root: { getBoundingClientRect: () => ({ left: 0, top: 0 }) },
    data: { strokes: [{ l: 'w', p: [[0, 0, 1]] }] }, saver: { save } });
  const click = dataset => events.click({ target: { closest: () => ({ dataset }) } });
  click({ tool: 'eraser' });
  events.pointerdown({ pointerId: 1, clientX: 0, clientY: 0, preventDefault() {} });
  events.pointerup({ pointerId: 1 });
  return {
    status, click: act => click({ act }),
    dirty() {
      let warned = false;
      events.beforeunload({ preventDefault() { warned = true; } });
      return warned;
    },
  };
}

test('undo while saving keeps the unload warning and unsaved status', async () => {
  const request = Promise.withResolvers();
  const page = drawing(() => request.promise);
  const pending = page.click('save');
  await page.click('undo');
  const unsaved = page.status.textContent;
  request.resolve('saved');
  await pending;
  assert.equal(page.dirty(), true);
  assert.equal(page.status.textContent, unsaved);
});

test('two saves finish in click order even when the first write is slow', async () => {
  const gate = Promise.withResolvers();
  const writes = [];
  const page = drawing(async data => {
    if (!data.strokes.length) await gate.promise;
    writes.push(data.strokes.length);
    return 'saved';
  });
  const first = page.click('save');
  await page.click('undo');
  const second = page.click('save');
  gate.resolve();
  await Promise.all([first, second]);
  assert.deepEqual(writes, [0, 1]);
  assert.equal(page.dirty(), false);
});

test('a failed write does not block the queued save', async () => {
  const gate = Promise.withResolvers();
  const page = drawing(async data => data.strokes.length ? 'saved' : gate.promise);
  const first = page.click('save');
  await page.click('undo');
  const second = page.click('save');
  gate.reject(Error());
  await Promise.all([first, second]);
  assert.equal(page.status.textContent, 'saved');
  assert.equal(page.dirty(), false);
});

async function draft(get) {
  const page = readFileSync(new URL('../src/components/AboutPage.astro', import.meta.url), 'utf8');
  const body = page.split('then(async ({ startDrawing }) => {')[1].split('\n        });')[0];
  let writes = 0, downloads = 0;
  const db = { doc: () => ({
    get,
    async set() { writes++; },
  }) };
  const saver = await vm.runInNewContext(stripTypeScriptTypes('(async () => {' + body + '})()'), {
    document: { fonts: {}, createElement: () => ({ click() { downloads++; } }) },
    window: { claude: { use: () => db } }, setTimeout() {}, Blob, URL: { createObjectURL: () => '' },
    data: { strokes: [] }, root: {}, svg: {}, lang: 'zh',
    startDrawing: ({ data, saver }) => { db.start = data; db.saver = saver; },
  }).then(() => db.saver);
  await saver.save({ strokes: [] });
  return [db.start.strokes.length, writes, downloads];
}

test('failed draft read falls back to download without replacing the remote drawing', async () => {
  assert.deepEqual(await draft(async () => { throw Error('offline'); }), [0, 0, 1]);
});

test('unreadable draft shapes cannot enable writes or break drawing startup', async () => {
  for (const json of ['null', '{}', '{"strokes":[null]}', '{"strokes":[{"l":"w","p":null}]}']) {
    assert.deepEqual(await draft(async () => ({ exists: true, data: () => ({ json }) })), [0, 0, 1]);
  }
});

test('new and readable drafts still allow saving', async () => {
  assert.deepEqual(await draft(async () => ({ exists: false })), [0, 1, 0]);
  const json = JSON.stringify({ strokes: [{ a: 'page', l: 'w', s: 4, c: 'ink', p: [[1, 2, 0]] }] });
  assert.deepEqual(await draft(async () => ({ exists: true, data: () => ({ json }) })), [1, 1, 0]);
});
