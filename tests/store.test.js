'use strict';
// PCI.store のテスト（設計書 3.4・4.5）。ファイルは作らず、localStorage と同じ形の偽物で確かめる。
// 実行: /usr/local/bin/node --test tests/store.test.js

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const STORE_PATH = path.join(ROOT, 'src', 'js', 'store.js');
const DATA_PATH = path.join(ROOT, 'src', 'js', 'data.js');
const store = require(STORE_PATH);
const data = require(DATA_PATH);

const SETTINGS_KEY = 'pciAssistant.v1.settings';
const DRAFT_KEY = 'pciAssistant.v1.draft';

// ---- 偽の保存先 --------------------------------------------------------

// localStorage と同じ形（値は文字列で持つ）。calls に呼び出しを記録する
function fakeStorage(initial) {
  const map = new Map(Object.entries(initial || {}));
  const calls = [];
  return {
    map,
    calls,
    getItem(key) { calls.push(['getItem', key]); return map.has(key) ? map.get(key) : null; },
    setItem(key, value) { calls.push(['setItem', key]); map.set(key, String(value)); },
    removeItem(key) { calls.push(['removeItem', key]); map.delete(key); }
  };
}

// 何を呼んでも例外を投げる保存先（プライベートブラウズなど）
function throwingStorage() {
  const fail = () => { throw new Error('SecurityError'); };
  return { getItem: fail, setItem: fail, removeItem: fail };
}

// 読めるが書けない保存先（容量超過）
function readOnlyStorage(initial) {
  const s = fakeStorage(initial);
  s.setItem = () => { throw new Error('QuotaExceededError'); };
  return s;
}

function sampleCustom() {
  const r = data.normalizeCustomProduct({ name: '院内採用品', diameters: '2.5 3.0 3.5', lengths: '12 18 23', limits: { '3.5': '5' } });
  assert.equal(r.ok, true);
  return r.product;
}

function sampleDraft() {
  const d = store.defaultDraft();
  d.vessel = 'LAD';
  d.segment = '7';
  d.sites.prox.eem.min = '4.00';
  d.sites.prox.eem.max = '4.20';
  d.sites.mla.lumen.area = '２．０';     // 全角のままでも保存する（解析は計算モジュール）
  d.sites.dist.eem.min = '3,1';
  d.sites.dist.eem.max = 'abc';          // 数値として正しいかは見ない
  d.lesionLength = '18.1';
  d.mlaPosition = '6';
  return d;
}

const EMPTY_DRAFT = {
  vessel: '', segment: '',
  sites: {
    prox: { lumen: { area: '', min: '', max: '' }, eem: { area: '', min: '', max: '' } },
    mla: { lumen: { area: '', min: '', max: '' }, eem: { area: '', min: '', max: '' } },
    dist: { lumen: { area: '', min: '', max: '' }, eem: { area: '', min: '', max: '' } }
  },
  lesionLength: '', mlaPosition: ''
};
const DEFAULT_SETTINGS = { productId: 'generic', sizingRule: 'eem', marginMm: 0, custom: null };

// ---- 公開する名前・既定値 ----------------------------------------------

test('設計書 4.5 の API がある。キーは pciAssistant.v1.settings / pciAssistant.v1.draft', () => {
  assert.deepEqual(Object.keys(store), ['KEYS', 'defaultSettings', 'defaultDraft', 'sanitizeSettings', 'sanitizeDraft', 'create']);
  assert.deepEqual(store.KEYS, { settings: SETTINGS_KEY, draft: DRAFT_KEY });
  const s = store.create(fakeStorage());
  assert.deepEqual(Object.keys(s), ['available', 'loadSettings', 'saveSettings', 'loadDraft', 'saveDraft', 'clearDraft']);
  assert.equal(s.available, true);
});

test('既定値: 設定は汎用・EEM 基準・マージン 0・カスタムなし。入力は 20 欄すべて空', () => {
  assert.deepEqual(store.defaultSettings(), DEFAULT_SETTINGS);
  assert.deepEqual(store.defaultDraft(), EMPTY_DRAFT);
  // 毎回新しいオブジェクト（書き換えても次に影響しない）
  const a = store.defaultDraft();
  a.sites.prox.lumen.area = '9';
  a.vessel = 'LMT';
  assert.deepEqual(store.defaultDraft(), EMPTY_DRAFT);
  const s = store.defaultSettings();
  s.marginMm = 5;
  assert.deepEqual(store.defaultSettings(), DEFAULT_SETTINGS);
  assert.notEqual(store.defaultDraft().sites, store.defaultDraft().sites);
  // 個人を特定できる欄を持たない
  assert.deepEqual(Object.keys(store.defaultDraft()), ['vessel', 'segment', 'sites', 'lesionLength', 'mlaPosition']);
});

// ---- 保存と読み込み ----------------------------------------------------

test('設定: 保存 → 読み込みで同じ値（別の store を作り直しても同じ）', () => {
  const storage = fakeStorage();
  const s = store.create(storage);
  const settings = { productId: 'custom', sizingRule: 'lumen', marginMm: 3, custom: sampleCustom() };
  assert.equal(s.saveSettings(settings), true);
  assert.deepEqual(s.loadSettings(), settings);
  assert.deepEqual(JSON.parse(storage.map.get(SETTINGS_KEY)), settings);
  assert.deepEqual(store.create(storage).loadSettings(), settings);
  data.PRODUCTS.forEach((p) => {
    const one = { productId: p.id, sizingRule: 'eem', marginMm: 10, custom: null };
    assert.equal(s.saveSettings(one), true);
    assert.deepEqual(s.loadSettings(), one);
  });
});

test('入力: 保存 → 読み込みで同じ値（入力された文字列のまま）', () => {
  const storage = fakeStorage();
  const s = store.create(storage);
  const draft = sampleDraft();
  assert.equal(s.saveDraft(draft), true);
  assert.deepEqual(s.loadDraft(), draft);
  assert.deepEqual(JSON.parse(storage.map.get(DRAFT_KEY)), draft);
  assert.deepEqual(store.create(storage).loadDraft(), draft);
  assert.equal(s.loadDraft().sites.mla.lumen.area, '２．０');
});

test('保存するキーは2つだけ（確認用のキーは残さない）', () => {
  const storage = fakeStorage();
  const s = store.create(storage);
  assert.deepEqual([...storage.map.keys()], []);
  s.saveSettings(DEFAULT_SETTINGS);
  s.saveDraft(sampleDraft());
  assert.deepEqual([...storage.map.keys()].sort(), [DRAFT_KEY, SETTINGS_KEY]);
  const touched = new Set(storage.calls.map((c) => c[1]));
  touched.forEach((key) => assert.ok(key.startsWith('pciAssistant.v1.'), key));
});

test('何も保存していなければ既定値を返す', () => {
  const s = store.create(fakeStorage());
  assert.deepEqual(s.loadSettings(), DEFAULT_SETTINGS);
  assert.deepEqual(s.loadDraft(), EMPTY_DRAFT);
});

test('clearDraft 後は既定の入力に戻り、設定は消えない', () => {
  const storage = fakeStorage();
  const s = store.create(storage);
  const settings = { productId: 'xience-skypoint', sizingRule: 'lumen', marginMm: 2, custom: null };
  s.saveSettings(settings);
  s.saveDraft(sampleDraft());
  assert.equal(s.clearDraft(), true);
  assert.deepEqual(s.loadDraft(), EMPTY_DRAFT);
  assert.equal(storage.map.has(DRAFT_KEY), false);       // キーごと削除
  assert.deepEqual(s.loadSettings(), settings);
  assert.equal(storage.map.has(SETTINGS_KEY), true);
  assert.equal(s.clearDraft(), true);                    // 2回消しても落ちない
  assert.deepEqual(store.create(storage).loadDraft(), EMPTY_DRAFT);
});

test('保存のときも検証する（不正な値は既定値にして保存する）', () => {
  const storage = fakeStorage();
  const s = store.create(storage);
  assert.equal(s.saveSettings({ productId: 'nope', sizingRule: 'x', marginMm: 99, custom: 'x', extra: 1 }), true);
  assert.deepEqual(JSON.parse(storage.map.get(SETTINGS_KEY)), DEFAULT_SETTINGS);
  const draft = sampleDraft();
  draft.patientName = '氏名';
  draft.sites.prox.lumen.area = 'x'.repeat(17);
  assert.equal(s.saveDraft(draft), true);
  const saved = JSON.parse(storage.map.get(DRAFT_KEY));
  assert.equal('patientName' in saved, false);
  assert.equal(saved.sites.prox.lumen.area, '');
  assert.equal(s.saveSettings(undefined), true);
  assert.equal(s.saveDraft(null), true);
  assert.deepEqual(s.loadDraft(), EMPTY_DRAFT);
});

// ---- 壊れた値を読む ----------------------------------------------------

test('壊れた JSON・型違いの値を読んでも例外を出さず既定値に戻る', () => {
  ['', '{', 'not json', 'null', '123', '"text"', '[]', 'true', '{"sites":5}', '[1,2,3]', '{"productId":{"a":1}}'].forEach((text) => {
    const s = store.create(fakeStorage({ [SETTINGS_KEY]: text, [DRAFT_KEY]: text }));
    let settings, draft;
    assert.doesNotThrow(() => { settings = s.loadSettings(); draft = s.loadDraft(); }, text);
    assert.deepEqual(settings, DEFAULT_SETTINGS, text);
    assert.deepEqual(draft, EMPTY_DRAFT, text);
  });
  // getItem が文字列以外を返す保存先でも落ちない
  const odd = fakeStorage();
  odd.getItem = () => ({ not: 'a string' });
  const s = store.create(odd);
  assert.deepEqual(s.loadSettings(), DEFAULT_SETTINGS);
  assert.deepEqual(s.loadDraft(), EMPTY_DRAFT);
});

test('sanitizeSettings: 項目ごとに不正な値だけ既定値に戻す', () => {
  const custom = sampleCustom();
  const ok = { productId: 'synergy-xd', sizingRule: 'lumen', marginMm: 7, custom };
  assert.deepEqual(store.sanitizeSettings(ok), ok);
  const z = (over) => store.sanitizeSettings(Object.assign({}, ok, over));
  // productId
  ['nope', '', 5, null, undefined, {}, 'constructor', '__proto__', 'XIENCE-SKYPOINT'].forEach((v) => assert.equal(z({ productId: v }).productId, 'generic'));
  ['generic', 'xience-skypoint', 'synergy-xd', 'synergy-megatron', 'resolute-onyx', 'ultimaster-nagomi', 'orsiro-mission', 'custom'].forEach((v) => {
    assert.equal(z({ productId: v }).productId, v);
  });
  // sizingRule
  ['x', '', 5, null, undefined, 'EEM', ['eem']].forEach((v) => assert.equal(z({ sizingRule: v }).sizingRule, 'eem'));
  assert.equal(z({ sizingRule: 'eem' }).sizingRule, 'eem');
  // marginMm: 0〜10 の整数だけ
  [-1, 11, 2.5, '3', null, undefined, NaN, Infinity, [], {}].forEach((v) => assert.equal(z({ marginMm: v }).marginMm, 0));
  [0, 1, 10].forEach((v) => assert.equal(z({ marginMm: v }).marginMm, v));
  // ほかの項目は残る
  assert.deepEqual(z({ marginMm: 99 }), Object.assign({}, ok, { marginMm: 0 }));
  // 未知のキーは落とす
  assert.deepEqual(Object.keys(z({ extra: 1, patientName: 'x' })), ['productId', 'sizingRule', 'marginMm', 'custom']);
  // オブジェクトでなければ既定値
  [undefined, null, 5, 'x', true, [], () => 1].forEach((v) => assert.deepEqual(store.sanitizeSettings(v), DEFAULT_SETTINGS));
  // 入力を書き換えない・毎回新しいオブジェクト
  const frozen = Object.freeze({ productId: 'custom', sizingRule: 'lumen', marginMm: 7, custom: Object.freeze(JSON.parse(JSON.stringify(custom))) });
  const out = store.sanitizeSettings(frozen);
  assert.deepEqual(out, { productId: 'custom', sizingRule: 'lumen', marginMm: 7, custom });
  assert.notEqual(out.custom, frozen.custom);
});

test('sanitizeSettings: 不正なカスタム製品は null にし、productId が custom なら汎用に戻す', () => {
  const custom = sampleCustom();
  const clone = () => JSON.parse(JSON.stringify(custom));
  const broken = [];
  let c = clone(); c.sizes[0].d = 0.5; broken.push(c);                 // 径が範囲外
  c = clone(); c.sizes[2].limit = 3.0; broken.push(c);                 // 拡張限界 < 径
  c = clone(); c.sizes[1].lengths = [12, 18]; broken.push(c);          // 径ごとに長さが違う
  c = clone(); c.sizes[0].lengths = [200]; c.sizes[1].lengths = [200]; c.sizes[2].lengths = [200]; broken.push(c);   // 長さが範囲外
  c = clone(); c.name = ''; broken.push(c);
  c = clone(); c.name = 'x'.repeat(31); broken.push(c);
  c = clone(); c.sizes = []; broken.push(c);
  broken.push('x', 5, [], {}, { name: 'a' }, { sizes: 'x' }, true);
  broken.forEach((bad) => {
    let out;
    assert.doesNotThrow(() => { out = store.sanitizeSettings({ productId: 'custom', sizingRule: 'lumen', marginMm: 4, custom: bad }); });
    assert.deepEqual(out, { productId: 'generic', sizingRule: 'lumen', marginMm: 4, custom: null }, JSON.stringify(bad));
    // ほかの製品を選んでいれば productId は残る
    assert.deepEqual(store.sanitizeSettings({ productId: 'orsiro-mission', sizingRule: 'eem', marginMm: 0, custom: bad }),
      { productId: 'orsiro-mission', sizingRule: 'eem', marginMm: 0, custom: null });
  });
  // custom が null で productId が custom → 汎用
  assert.equal(store.sanitizeSettings({ productId: 'custom', custom: null }).productId, 'generic');
  assert.equal(store.sanitizeSettings({ productId: 'custom' }).productId, 'generic');
  // 正しいカスタム製品は正規の形で残る（余計なキー・手で書き換えた id は直る）
  const tampered = clone();
  tampered.id = 'evil';
  tampered.kind = 'preset';
  tampered.confidence = '確定';
  tampered.extra = '<script>';
  const out = store.sanitizeSettings({ productId: 'custom', custom: tampered });
  assert.deepEqual(out.custom, custom);
  assert.equal(out.productId, 'custom');
  // 読み込みでも同じ
  const s = store.create(fakeStorage({ [SETTINGS_KEY]: JSON.stringify({ productId: 'custom', sizingRule: 'eem', marginMm: 1, custom: broken[1] }) }));
  assert.deepEqual(s.loadSettings(), { productId: 'generic', sizingRule: 'eem', marginMm: 1, custom: null });
});

test('sanitizeDraft: 既知のキーだけを取り出し、文字列で 16 文字以内の欄だけ採用する', () => {
  const draft = sampleDraft();
  assert.deepEqual(store.sanitizeDraft(draft), draft);
  const dirty = JSON.parse(JSON.stringify(draft));
  dirty.patientName = '氏名';
  dirty.sites.extra = { lumen: {} };
  dirty.sites.prox.note = 'x';
  dirty.sites.prox.lumen.other = '1';
  assert.deepEqual(store.sanitizeDraft(dirty), draft);
  // 長すぎる文字列・文字列以外は ''
  const z = (value) => {
    const d = JSON.parse(JSON.stringify(draft));
    d.sites.dist.eem.min = value;
    d.lesionLength = value;
    d.mlaPosition = value;
    const out = store.sanitizeDraft(d);
    return [out.sites.dist.eem.min, out.lesionLength, out.mlaPosition];
  };
  assert.deepEqual(z('1'.repeat(16)), ['1'.repeat(16), '1'.repeat(16), '1'.repeat(16)]);
  [' '.repeat(17), '1'.repeat(17), 'x'.repeat(5000), 3.1, 0, null, undefined, true, {}, [], ['3.1']].forEach((v) => {
    assert.deepEqual(z(v), ['', '', '']);
  });
  // ほかの欄は残る
  const d = JSON.parse(JSON.stringify(draft));
  d.sites.prox.eem.min = 'x'.repeat(17);
  const out = store.sanitizeDraft(d);
  assert.equal(out.sites.prox.eem.min, '');
  assert.equal(out.sites.prox.eem.max, '4.20');
  assert.equal(out.lesionLength, '18.1');
  // 欠けたキー・型違いは空欄
  assert.deepEqual(store.sanitizeDraft({ sites: { prox: null, mla: 'x', dist: { lumen: 5, eem: { min: '3.1' } } } }),
    Object.assign(JSON.parse(JSON.stringify(EMPTY_DRAFT)), {
      sites: Object.assign(JSON.parse(JSON.stringify(EMPTY_DRAFT.sites)), {
        dist: { lumen: { area: '', min: '', max: '' }, eem: { area: '', min: '3.1', max: '' } }
      })
    }));
  [undefined, null, 5, 'x', true, [], { sites: [] }, { sites: 5 }].forEach((v) => assert.deepEqual(store.sanitizeDraft(v), EMPTY_DRAFT));
  // 入力を書き換えない・毎回新しいオブジェクト
  const frozen = JSON.parse(JSON.stringify(draft));
  Object.freeze(frozen.sites.prox.eem);
  Object.freeze(frozen.sites);
  Object.freeze(frozen);
  const copy = store.sanitizeDraft(frozen);
  assert.deepEqual(copy, draft);
  assert.notEqual(copy.sites, frozen.sites);
});

test('sanitizeDraft: 対象血管とセグメントは決まった値だけ。組み合わせが合わなければセグメントを空にする', () => {
  const z = (vessel, segment) => {
    const out = store.sanitizeDraft({ vessel, segment });
    return [out.vessel, out.segment];
  };
  assert.deepEqual(z('RCA', '1'), ['RCA', '1']);
  assert.deepEqual(z('RCA', '4'), ['RCA', '4']);
  assert.deepEqual(z('RCA', '5'), ['RCA', '']);
  assert.deepEqual(z('LMT', '5'), ['LMT', '5']);
  assert.deepEqual(z('LMT', '6'), ['LMT', '']);
  assert.deepEqual(z('LAD', '6'), ['LAD', '6']);
  assert.deepEqual(z('LAD', '10'), ['LAD', '10']);
  assert.deepEqual(z('LAD', '11'), ['LAD', '']);
  assert.deepEqual(z('LCx', '11'), ['LCx', '11']);
  assert.deepEqual(z('LCx', '15'), ['LCx', '15']);
  assert.deepEqual(z('LCx', '16'), ['LCx', '']);
  assert.deepEqual(z('LAD', ''), ['LAD', '']);
  assert.deepEqual(z('', '7'), ['', '']);              // 血管が未選択ならセグメントも空
  assert.deepEqual(z('LAD', 7), ['LAD', '']);          // 数値は採用しない
  assert.deepEqual(z('LAD', '07'), ['LAD', '']);
  ['lad', 'LCX', 'XXX', 5, null, undefined, {}, ['LAD']].forEach((v) => assert.deepEqual(z(v, '7'), ['', '']));
  // 全セグメント
  data.VESSELS.forEach((v) => v.segments.forEach((seg) => assert.deepEqual(z(v.id, seg), [v.id, seg])));
});

// ---- 保存できない端末 --------------------------------------------------

test('storage が null・undefined・形の違うオブジェクトでも動く（available === false、メモリ上だけで保持）', () => {
  [null, undefined, {}, { getItem() { return null; } }, 5, 'x'].forEach((storage) => {
    let s;
    assert.doesNotThrow(() => { s = store.create(storage); });
    assert.equal(s.available, false);
    assert.deepEqual(s.loadSettings(), DEFAULT_SETTINGS);
    assert.deepEqual(s.loadDraft(), EMPTY_DRAFT);
    const settings = { productId: 'orsiro-mission', sizingRule: 'lumen', marginMm: 4, custom: null };
    const draft = sampleDraft();
    assert.equal(s.saveSettings(settings), false);   // 保存はできていない
    assert.equal(s.saveDraft(draft), false);
    assert.deepEqual(s.loadSettings(), settings);    // 同じ画面の間はメモリから返す
    assert.deepEqual(s.loadDraft(), draft);
    assert.equal(s.clearDraft(), false);
    assert.deepEqual(s.loadDraft(), EMPTY_DRAFT);
    assert.deepEqual(s.loadSettings(), settings);    // 設定は消えない
    assert.equal(s.available, false);
  });
});

test('例外を投げる storage でも例外を外に出さない（available === false）', () => {
  let s;
  assert.doesNotThrow(() => { s = store.create(throwingStorage()); });
  assert.equal(s.available, false);
  assert.doesNotThrow(() => {
    assert.deepEqual(s.loadSettings(), DEFAULT_SETTINGS);
    assert.deepEqual(s.loadDraft(), EMPTY_DRAFT);
    assert.equal(s.saveSettings({ productId: 'resolute-onyx', sizingRule: 'eem', marginMm: 1, custom: null }), false);
    assert.equal(s.saveDraft(sampleDraft()), false);
    assert.equal(s.clearDraft(), false);
  });
  assert.deepEqual(s.loadSettings(), { productId: 'resolute-onyx', sizingRule: 'eem', marginMm: 1, custom: null });
  assert.deepEqual(s.loadDraft(), EMPTY_DRAFT);
  // プロパティを読むだけで例外を投げる storage
  const hostile = new Proxy({}, { get() { throw new Error('boom'); } });
  assert.doesNotThrow(() => { s = store.create(hostile); });
  assert.equal(s.available, false);
  assert.doesNotThrow(() => { s.loadSettings(); s.loadDraft(); s.saveDraft(sampleDraft()); s.clearDraft(); });
});

test('読めるが書けない storage（容量超過）: 前回の保存は読め、新しい値はメモリで保持する', () => {
  const before = { productId: 'synergy-xd', sizingRule: 'lumen', marginMm: 2, custom: null };
  const storage = readOnlyStorage({ [SETTINGS_KEY]: JSON.stringify(before), [DRAFT_KEY]: JSON.stringify(sampleDraft()) });
  const s = store.create(storage);
  assert.equal(s.available, false);
  assert.deepEqual(s.loadSettings(), before);
  assert.deepEqual(s.loadDraft(), sampleDraft());
  const next = { productId: 'generic', sizingRule: 'eem', marginMm: 0, custom: null };
  assert.equal(s.saveSettings(next), false);
  assert.deepEqual(s.loadSettings(), next);
  assert.equal(s.clearDraft(), false);
  assert.deepEqual(s.loadDraft(), EMPTY_DRAFT);                             // 消したことはこの画面の間は覚えている
  assert.deepEqual(JSON.parse(storage.map.get(SETTINGS_KEY)), before);      // 保存先は書き換わっていない
});

test('途中から保存できなくなったら false を返し、available も false になる', () => {
  const storage = fakeStorage();
  const s = store.create(storage);
  assert.equal(s.available, true);
  assert.equal(s.saveDraft(sampleDraft()), true);
  const original = storage.setItem;
  storage.setItem = () => { throw new Error('QuotaExceededError'); };
  const changed = sampleDraft();
  changed.lesionLength = '30';
  let result;
  assert.doesNotThrow(() => { result = s.saveDraft(changed); });
  assert.equal(result, false);
  assert.equal(s.available, false);
  assert.deepEqual(s.loadDraft(), changed);                                 // メモリの新しい値を返す
  storage.setItem = original;
  assert.equal(s.saveDraft(changed), true);                                 // 戻れば保存できる
  assert.equal(s.available, true);
  assert.deepEqual(JSON.parse(storage.map.get(DRAFT_KEY)), changed);
  assert.deepEqual(store.create(storage).loadDraft(), changed);
});

test('別々に作った store は互いに影響しない（メモリを共有しない）', () => {
  const a = store.create(null);
  const b = store.create(null);
  a.saveDraft(sampleDraft());
  assert.deepEqual(b.loadDraft(), EMPTY_DRAFT);
  assert.deepEqual(a.loadDraft(), sampleDraft());
});

// ---- 計算モジュールとのつながり ------------------------------------------

test('読み込んだ入力と設定はそのまま PCI.calc.compute に渡せる', () => {
  const calc = require(path.join(ROOT, 'src', 'js', 'calc.js'));
  const s = store.create(fakeStorage());
  s.saveSettings({ productId: 'xience-skypoint', sizingRule: 'eem', marginMm: 0, custom: null });
  const draft = store.defaultDraft();
  draft.sites.dist.eem.min = '3.10';
  draft.sites.dist.eem.max = '3.30';
  draft.lesionLength = '18.1';
  s.saveDraft(draft);
  const r = calc.compute(s.loadDraft(), s.loadSettings());
  assert.equal(r.proposal.headline, '3.00 × 23 mm');
  // 既定値でも計算できる
  assert.doesNotThrow(() => calc.compute(store.defaultDraft(), store.defaultSettings()));
});

// ---- モジュールの形 ----------------------------------------------------

function stripComments(text) {
  return text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '$1');
}

test('受け取った storage だけを使う（localStorage・document・時刻・乱数に直接触れない）', () => {
  const code = stripComments(fs.readFileSync(STORE_PATH, 'utf8'));
  ['localStorage', 'sessionStorage', 'document', 'navigator', 'Date', 'Math.random', 'setTimeout', 'fetch(', 'indexedDB', 'cookie'].forEach((word) => {
    assert.ok(!code.includes(word), word + ' を使わない');
  });
  assert.doesNotMatch(code, /^\s*(import|export)\s/m);
  const windowLines = code.split('\n').filter((l) => l.includes('window'));
  assert.equal(windowLines.length, 2);
  assert.ok(windowLines[0].includes('window.PCI.store = api'));
  assert.ok(windowLines[1].includes("typeof window !== 'undefined' ? window : this"));
});

test('ブラウザ（classic script）では data.js のあとに読み込むと window.PCI.store に登録される', () => {
  const sandbox = { window: {} };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(DATA_PATH, 'utf8'), sandbox);
  vm.runInContext(fs.readFileSync(STORE_PATH, 'utf8'), sandbox);
  const browserStore = sandbox.window.PCI.store;
  assert.equal(browserStore.KEYS.settings, SETTINGS_KEY);
  const storage = fakeStorage();
  const s = browserStore.create(storage);
  assert.equal(s.available, true);
  assert.equal(s.saveDraft(sampleDraft()), true);
  assert.equal(JSON.stringify(s.loadDraft()), JSON.stringify(sampleDraft()));
  // window.localStorage がなくても読み込める（create に渡したものだけを使う）
  assert.equal(sandbox.window.localStorage, undefined);
});
