import { seeded } from './seeded.mjs';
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
  const context = { self, document, URLSearchParams, URL };
  for (const name of ['JA', 'Lang', 'Money', 'Field']) {
    runInNewContext(scripts.find(s => s.includes('root.' + name + ' =')), context);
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

function enter(page, yen, text) {
  const host = { classList: { add() {} }, replaceChildren(_, tag, box) { this.box = box; } };
  const field = page.Field.mount(host, {
    unit: page.Lang.tr('日元'), digits: 0, onChange: n => { yen = n.v; },
  });
  field.set(page.Field.make(yen));
  host.box.value = text;
  host.box.input();
  host.box.blur();
  return yen;
}

test('seed 1228: explicit yen amounts survive currency and language changes', () => {
  const pick = seeded(1228), disk = new Map();
  const storage = { getItem: k => disk.get(k) ?? null, setItem: (k,v) => disk.set(k,v) };
  let yen = 1000000;
  for (let i = 0; i < 1000; i++) {
    const cur = ['USD', 'CNY', 'JPY'][pick(3)], lang = pick(2) ? 'zh' : 'ja';
    const page = tab(storage, '?lang=' + lang + '&cur=' + cur);
    const next = yen + pick(51) - 25;
    yen = enter(page, yen, next + 'JPY');
    assert.equal(yen, next, [i, cur, lang].join(' '));
  }
});

test('explicit yen overrides an identical rounded dollar display', () => {
  const page = tab({ getItem: () => null, setItem() {} }, '?cur=USD');
  assert.equal(enter(page, 1000007, '1000023JPY'), 1000023);
});

test('seed 1228: currency navigation and rate edits in two tabs', () => {
  const pick = seeded(1228), disk = new Map();
  const storage = { getItem: k => disk.get(k) ?? null, setItem: (k,v) => disk.set(k,v) };
  const tabs = [tab(storage), tab(storage)];
  const rates = { USD: 161.68, CNY: 24.11 };
  let cur = 'JPY';
  for (let i = 0; i < 300; i++) {
    const index = pick(2), page = tabs[index];
    if (pick(2)) {
      const c = pick(2) ? 'USD' : 'CNY';
      rates[c] = 1 + pick(200);
      page.Money.setRate(c, page.Field.make(rates[c]));
    } else {
      cur = ['JPY', 'USD', 'CNY'].filter(c => c !== page.Money.cur)[pick(2)];
      page.Money.go(cur);
      tabs[index] = tab(storage, new URL(page.location.href).search);
    }
    const { Money } = tab(storage);
    assert.equal(Money.cur, cur);
    const amount = 1 + pick(10000);
    for (const c of ['USD', 'CNY']) {
      assert.equal(Money.parse(amount + c), amount * rates[c], 'conversion ' + i);
    }
    assert.equal(Money.k(), 1 / (rates[cur] ?? 1));
  }
});
