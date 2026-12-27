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
