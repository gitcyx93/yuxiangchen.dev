import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { runInNewContext } from 'node:vm';

const source = ['ribbon', 'sketch'].map(name =>
  stripTypeScriptTypes(readFileSync(new URL('../src/scripts/' + name + '.ts', import.meta.url), 'utf8'))
    .replace(/^import .*$/m, '').replace('export function', 'function')
).join('\n');

function tab(storage) {
  const layer = {
    children: [],
    get childElementCount() { return this.children.length; },
    get lastElementChild() { return this.children.at(-1); },
    append(p) { this.children.push(p); },
    replaceChildren() { this.children = []; },
  };
  const nodes = { g: layer };
  const querySelector = key => nodes[key] ??= { querySelector, setAttribute() {} };
  const document = {
    createElementNS: () => ({
      setAttribute(k,v) { this[k] = v; }, getAttribute(k) { return this[k]; },
      remove() { layer.children.splice(layer.children.indexOf(this), 1); },
    }),
  };
  const events = {};
  runInNewContext(source + '\nstart(margin)', {
    crypto, document, localStorage: storage, window: { addEventListener(k, f) { events[k] = f; } },
    margin: { querySelector, querySelectorAll: () => [{ dataset: { color: '#23262a' } }], scrollIntoView() {} },
  });
  const key = key => nodes.svg.onkeydown({ key, preventDefault() {} });
  return { nodes, key, events, dot() { key(' '); key(' '); } };
}

function disk() {
  return { getItem() { return this.raw ?? null; }, setItem(_, raw) { this.raw = raw; } };
}

test('a failed undo write followed by a new stroke keeps the replacement', () => {
  const storage = disk(), a = tab(storage);
  a.dot();
  const original = storage.raw;
  const write = storage.setItem;
  storage.setItem = () => { throw new Error('storage unavailable'); };
  a.nodes['#backstroke'].onclick();
  storage.setItem = write;
  a.key('ArrowRight');
  a.dot();
  assert.notEqual(storage.raw, original);
  assert.equal(tab(storage).nodes.g.childElementCount, 1);
});

test('two open tabs keep both strokes, and stale undo only removes its own stroke', () => {
  const storage = disk(), a = tab(storage), b = tab(storage);
  a.dot();
  b.key('ArrowRight');
  b.dot();
  const both = JSON.parse(storage.raw);
  assert.equal(both.length, 2);
  a.nodes['#backstroke'].onclick();
  assert.deepEqual(JSON.parse(storage.raw), both.slice(1));
  assert.equal(tab(storage).nodes.g.childElementCount, 1);
});

test('leaving with the keyboard pen down persists the unfinished stroke once', () => {
  const storage = disk(), a = tab(storage);
  a.key(' ');
  a.key('ArrowRight');
  a.events.pagehide?.();
  assert.equal(tab(storage).nodes.g.childElementCount, 1);
  a.nodes.svg.onblur();
  assert.equal(JSON.parse(storage.raw).length, 1);
});

test('undo still removes the intended stroke after another tab removed an earlier one', () => {
  const storage = disk(), a = tab(storage), b = tab(storage);
  a.dot();
  b.key('ArrowRight');
  b.dot();
  a.nodes['#backstroke'].onclick();
  b.nodes['#backstroke'].onclick();
  assert.equal(tab(storage).nodes.g.childElementCount, 0);
});

test('a stale undo cannot erase an identical replacement from another tab', () => {
  const storage = disk(), a = tab(storage);
  a.dot();
  const b = tab(storage);
  b.nodes['#erase'].onclick();
  b.dot();
  a.nodes['#backstroke'].onclick();
  assert.equal(tab(storage).nodes.g.childElementCount, 1);
});

test('old two-field strokes survive the first save from two tabs', () => {
  const storage = disk();
  storage.raw = JSON.stringify([['M1 2L3 4Z', '#23262a']]);
  const a = tab(storage), b = tab(storage);
  a.dot();
  b.dot();
  assert.equal(tab(storage).nodes.g.childElementCount, 3);
  a.nodes['#erase'].onclick();
  assert.equal(tab(storage).nodes.g.childElementCount, 1);
});
