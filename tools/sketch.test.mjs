import { seeded } from './seeded.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { runInNewContext } from 'node:vm';

const source = ['ribbon', 'sketch'].map(name =>
  stripTypeScriptTypes(readFileSync(new URL('../src/scripts/' + name + '.ts', import.meta.url), 'utf8'))
    .replace(/^import .*$/m, '').replace('export function', 'function')
).join('\n');

function tab(storage, random = crypto) {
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
    crypto: random, document, localStorage: storage, window: { addEventListener(k, f) { events[k] = f; } },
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

test('seed 1228: two sketch tabs with intermittent storage failures', () => {
  const pick = seeded(1228);
  let serial = 0, blocked = 0, saved = [];
  const random = { getRandomValues(a) { a[0] = ++serial; return a; } };
  const storage = {
    getItem() { if (blocked === 1) throw Error(); return this.raw ?? null; },
    setItem(_, raw) { if (blocked === 2) throw Error(); this.raw = raw; },
  };
  const open = () => ({
    page: tab(storage, random), visible: blocked === 1 ? [] : saved.slice(),
    added: new Set(), removed: new Set(), mine: [],
  });
  const tabs = [open(), open()];
  for (let i = 0; i < 1200; i++) {
    const index = pick(2), t = tabs[index], op = pick(8);
    blocked = Math.max(0, pick(12) - 9);
    const remove = id => {
      t.visible = t.visible.filter(x => x !== id);
      if (!t.added.delete(id)) t.removed.add(id);
    };
    let write = false;
    if (op === 0) tabs[index] = open();
    else if (op <= 4) {
      const id = (serial + 1) + '-0-0-0';
      t.page.dot();
      t.mine.push(id);
      t.visible.push(id);
      t.added.add(id);
      write = true;
    } else if (op === 5 && t.visible.length) {
      t.page.nodes['#erase'].onclick();
      t.visible.forEach(remove);
      t.mine = [];
      write = true;
    } else if (op >= 6 && t.mine.length) {
      t.page.nodes['#backstroke'].onclick();
      remove(t.mine.pop());
      write = true;
    }
    if (write && !blocked) {
      saved = saved.filter(id => !t.removed.has(id)).concat([...t.added]);
      t.visible = saved.slice();
      t.mine = t.mine.filter(id => saved.includes(id));
      t.added.clear();
      t.removed.clear();
    }
    blocked = 0;
    const ids = page => page.nodes.g.children.map(p => p['data-id']);
    assert.deepEqual(ids(t.page), t.visible, 'view at ' + i);
    assert.deepEqual(ids(tab(storage, random)), saved, 'reload at ' + i);
  }
});

test('a second undo skips the stroke merged from another tab', () => {
  const storage = disk(), a = tab(storage), b = tab(storage);
  a.dot();
  b.dot();
  const other = b.nodes.g.lastElementChild['data-id'];
  a.dot();
  a.nodes['#backstroke'].onclick();
  a.nodes['#backstroke'].onclick();
  assert.deepEqual(JSON.parse(storage.raw).map(row => row[2]), [other]);
});
