import { seeded } from './seeded.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const html = readFileSync(new URL('../public/decide/index.html', import.meta.url), 'utf8');
function calculator(lang = 'zh') {
  const page = vm.createContext({ URLSearchParams, location: { search: '?lang=' + lang } });
  page.self = page;
  for (const [, code] of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) {
    if (/root\.(JA|Lang|Examples|Store) =/.test(code)) vm.runInContext(code, page);
  }
  const d = page.Sample.decision;
  return { store: page.Store, book: { v: 1, current: d.id, list: [d] } };
}

test('a failed initial read cannot cause startup to overwrite an existing book', () => {
  const { store, book } = calculator();
  const original = JSON.stringify(store.rename(book, book.current, 'saved'));
  let raw = original, blocked = true;
  const disk = {
    getItem() { if (blocked) throw Error(); return raw; },
    setItem(key, value) { raw = value; },
  };
  assert.equal(store.load(disk), null);
  blocked = false;
  assert.equal(store.save(book, disk).ok, false);
  assert.equal(raw, original);
  assert.equal(store.get(store.load(disk)).name, 'saved');
});

test('Japanese reload preserves names that match inherited dictionary keys', () => {
  const { store, book } = calculator('ja');
  for (const name of ['constructor', 'toString', '__proto__']) {
    let raw = JSON.stringify(store.rename(book, book.current, name));
    const disk = { getItem: () => raw, setItem: (_, value) => { raw = value; } };
    assert.equal(store.save(store.load(disk), disk).ok, true);
    assert.equal(JSON.parse(raw).list[0].name, name);
  }
});

test('edits after clock rollback remain marked unexported across reload', () => {
  const { store, book } = calculator();
  const exportedAt = '2026-12-28T12:00:00.000Z';
  let raw = JSON.stringify({ ...book, savedAt: exportedAt, exportedAt });
  const disk = { getItem: () => raw, setItem: (_, value) => { raw = value; } };
  const edited = store.rename(store.load(disk), book.current, 'changed');
  store.save(edited, disk, new Date('2026-12-28T11:00:00Z'));
  assert.equal(store.unexported(store.load(disk)), true);
  const exported = { ...store.load(disk), exportedAt: "2026-12-28T10:00:00.000Z", changedSinceExport: false };
  store.save(exported, disk);
  assert.equal(store.unexported(store.load(disk)), false);
});

test('seed 1228: stale decision edits, failed reads, quota and clock changes', () => {
  const pick = seeded(1228);
  const { book } = calculator();
  const d = book.list[0];
  d.name = 'draft';
  d.options = [{ ...d.options.find(o => o.base), items: [], keeps: [], by: {}, saves: {} }];
  d.tasks = d.owned = d.projects = [];
  let time = Date.UTC(2026, 11, 28), fault = 0;
  book.exportedAt = book.savedAt = new Date(time).toISOString();
  let raw = JSON.stringify(book), expected = [d.name, d.shared.w.v, false];
  const disk = {
    getItem() { if (fault === 1) throw Error(); return raw; },
    setItem(key, text) { if (fault === 2) throw Error(); raw = text; },
  };
  const readers = ['zh', 'ja'].map(lang => calculator(lang).store);
  const open = () => {
    const { store } = calculator(pick(2) ? 'zh' : 'ja');
    return { store, book: store.load(disk) ?? book, seen: fault === 1 ? undefined : raw };
  };
  const tabs = [open(), open()];
  for (let i = 0; i < 1000; i++) {
    const index = pick(2);
    fault = Math.max(0, pick(10) - 7);
    time += pick(2) ? 1000 : -2000;
    if (!pick(4)) tabs[index] = open();
    else {
      const t = tabs[index], s = t.store;
      const name = 'edit-' + i, amount = pick(100000);
      const next = s.rename(t.book, t.book.current, name);
      const current = s.get(next);
      current.shared = { ...current.shared, w: { ...current.shared.w, v: amount } };
      const ok = !fault && t.seen === raw, before = raw;
      const result = s.save(next, disk, new Date(time));
      assert.equal(result.ok, ok, 'save ' + i);
      t.book = result.book;
      if (ok) {
        t.seen = raw;
        expected = [name, amount, true];
      } else assert.equal(raw, before);
    }
    fault = 0;
    const reader = readers[pick(2)], loaded = reader.load(disk);
    const decision = reader.get(loaded);
    assert.deepEqual([decision.name, decision.shared.w.v, reader.unexported(loaded)], expected, 'reload ' + i);
  }
});
