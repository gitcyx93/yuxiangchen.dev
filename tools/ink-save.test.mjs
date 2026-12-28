import { seeded } from './seeded.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import test from 'node:test';
import vm from 'node:vm';

const drawingSource = stripTypeScriptTypes(readFileSync(new URL('../src/scripts/ink-draw.ts', import.meta.url), 'utf8'));
function drawing(save) {
  const events = {}, status = {};
  const element = () => ({
    classList: { add() {} }, dataset: {}, appendChild() {},
    querySelector: s => s === '.ink-status' ? status : {},
    querySelectorAll: () => [],
    addEventListener(name, fn) { events[name] = fn; },
    setPointerCapture() {},
  });
  const start = vm.runInNewContext(drawingSource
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

async function openDraft(get, set) {
  const page = readFileSync(new URL('../src/components/AboutPage.astro', import.meta.url), 'utf8');
  const body = page.split('then(async ({ startDrawing }) => {')[1].split('\n        });')[0];
  let writes = 0, downloads = 0;
  const db = { doc: () => ({
    get,
    async set(value) { writes++; await set?.(value); },
  }) };
  const saver = await vm.runInNewContext(stripTypeScriptTypes('(async () => {' + body + '})()'), {
    document: { fonts: {}, createElement: () => ({ click() { downloads++; } }) },
    window: { claude: { use: () => db } }, setTimeout() {}, Blob, URL: { createObjectURL: () => '' },
    data: { strokes: [] }, root: {}, svg: {}, lang: 'zh',
    startDrawing: ({ data, saver }) => { db.start = data; db.saver = saver; },
  }).then(() => db.saver);
  return { saver, data: db.start, counts: () => [db.start.strokes.length, writes, downloads] };
}

async function draft(get) {
  const page = await openDraft(get);
  await page.saver.save({ strokes: [] });
  return page.counts();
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

test('seed 1228: queued snapshots with slow, failed and lost replies', async () => {
  const pick = seeded(1228);
  for (let i = 0; i < 1000; i++) {
    const gate = Promise.withResolvers(), requests = [], outcomes = [], snapshots = [];
    let stored = 1, visible = 0, expected = 1, sent = 0;
    const page = drawing(async data => {
      const index = sent++;
      if (!index) await gate.promise;
      snapshots.push(data.strokes.length);
      if (outcomes[index] !== 1) stored = data.strokes.length;
      if (outcomes[index]) throw Error('offline');
      return 'saved';
    });
    const count = 2 + pick(4), undoAt = pick(count + 1), wanted = [];
    for (let n = 0; n < count; n++) {
      if (n === undoAt) { await page.click('undo'); visible = 1; }
      const outcome = pick(3); // acknowledged, refused, committed without acknowledgement
      outcomes.push(outcome);
      wanted.push(visible);
      if (outcome !== 1) expected = visible;
      requests.push(page.click('save'));
    }
    if (undoAt === count) { await page.click('undo'); visible = 1; }
    assert.equal(sent, 1);
    assert.equal(page.dirty(), true);
    gate.resolve();
    await Promise.all(requests);
    assert.deepEqual(snapshots, wanted);
    assert.equal(stored, expected);
    const saved = outcomes.at(-1) === 0 && undoAt !== count;
    assert.equal(page.status.textContent === 'saved', saved, 'status ' + i);
    assert.equal(page.dirty(), !saved);
    if (saved) assert.equal(stored, visible);
  }
});

test('another tab cannot replace a newly saved draft from an empty view', async () => {
  let json = JSON.stringify({ strokes: [] });
  const open = () => openDraft(async () => ({ exists: true, data: () => ({ json }) }),
    async value => { json = value.json; });
  const a = await open(), b = await open();
  const drawing = { strokes: [{ a: 'page', l: 'w', s: 4, c: 'ink', p: [[1, 2, 1], [2, 3, 1]] }] };
  await a.saver.save(drawing);
  await assert.rejects(b.saver.save(b.data));
  assert.equal(JSON.stringify((await open()).data), JSON.stringify(drawing));
});

test('seed 1228: two draft writers reload after conflicts and missing replies', async () => {
  const pick = seeded(1228);
  let json, fault, expected;
  const open = async () => {
    const page = await openDraft(async () => {
      if (fault === 1) throw Error('offline');
      const snapshot = json;
      return { exists: snapshot !== undefined, data: () => ({ json: snapshot }) };
    }, async value => {
      if (fault === 2) throw Error('offline');
      json = value.json;
      if (fault === 3) throw Error('offline');
    });
    assert.equal(JSON.stringify(page.data), expected ?? '{"strokes":[]}');
    return { ...page, seen: expected };
  };
  const tabs = [await open(), await open()];
  for (let i = 0; i < 500; i++) {
    const index = pick(2), t = tabs[index];
    if (!pick(4)) tabs[index] = await open();
    else {
      fault = Math.max(0, pick(8) - 4);
      const next = { strokes: [{ a: 'page', l: 'w', s: 4, c: 'ink', p: [[i, 0, 1], [i, 1, 1]] }] };
      const stale = t.seen !== expected;
      const save = t.saver.save(next);
      if (stale || fault) await assert.rejects(save, 'write ' + i);
      else await save;
      if (!stale && (!fault || fault === 3)) expected = t.seen = JSON.stringify(next);
      fault = 0;
    }
    assert.equal(json, expected, 'remote ' + i);
  }
});

test('a missing reply keeps the queued edit dirty', async () => {
  const page = drawing(() => new Promise(() => {}));
  page.click('save');
  await page.click('undo');
  page.click('save');
  assert.equal(page.dirty(), true);
  assert.equal(page.status.textContent, '保存中…');
});
