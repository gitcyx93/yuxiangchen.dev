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
