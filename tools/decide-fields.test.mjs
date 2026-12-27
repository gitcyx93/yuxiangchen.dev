import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const html = readFileSync(new URL('../public/decide/index.html', import.meta.url), 'utf8');
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
function tab(storage, search = '') {
  const self = { navigator: { language: 'zh' }, localStorage: storage, location: { search, href: 'https://example.org/' + search } };
  const document = { createElement: () => ({
    setAttribute() {}, addEventListener(k, f) { this[k] = f; },
  }) };
  for (const name of ['JA', 'Lang', 'Money', 'Field']) {
    runInNewContext(scripts.find(s => s.includes('root.' + name + ' =')), { self, document, URLSearchParams, URL });
  }
  return self;
}

test('switching currency in an older tab preserves updated exchange rates', () => {
  const disk = new Map();
  const storage = { getItem: k => disk.get(k) ?? null, setItem: (k,v) => disk.set(k,v) };
  const a = tab(storage), b = tab(storage);
  a.Money.setRate('USD', a.Field.make(123));
  b.Money.go('CNY');
  assert.equal(tab(storage).Money.rates.USD.v, 123);
  b.Money.setRate('CNY', b.Field.make(20));
  assert.equal(tab(storage, '?cur=JPY').Money.rates.USD.v, 123);
  assert.equal(tab(storage).Money.rates.CNY.v, 20);
});

test('overflow in a pasted amount cannot turn a saved number into null', () => {
  const { Field } = tab(new Map());
  const host = { classList: { add() {} }, replaceChildren(_, tag, box) { this.box = box; } };
  const changes = [];
  const field = Field.mount(host, { unit: '日元', onChange: n => changes.push(n.v) });
  field.set(Field.make(42));
  for (const value of ['9'.repeat(310), '$' + '9'.repeat(307)]) {
    host.box.value = value;
    host.box.input();
    host.box.blur();
    assert.equal(host.box.value, '42');
  }
  assert.deepEqual(changes, []);
});
