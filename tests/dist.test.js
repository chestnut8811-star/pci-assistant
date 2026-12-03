'use strict';
// 配布物（ビルド後の index.html）と画面の骨組みのテスト。
// 実行: /usr/local/bin/node --test tests/dist.test.js

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const SRC = path.join(ROOT, 'src');

function buildToTemp() {
  const build = require(path.join(ROOT, 'scripts', 'build.js'));
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'pci-dist-'));
  const result = build.build({ srcDir: SRC, outDir: out, log: () => {} });
  return { build, out, result };
}

test('本番ビルドが外部参照ゼロの検査を通り、1ファイルにまとまる', () => {
  const { build, out, result } = buildToTemp();
  try {
    assert.equal(result.ok, true, JSON.stringify(result.violations, null, 1));
    assert.match(result.buildId, /^[0-9a-f]{8}$/);
    const html = fs.readFileSync(path.join(out, 'index.html'), 'utf8');
    assert.equal((html.match(/<script\s+src/gi) || []).length, 0, '外部 script がない');
    assert.equal((html.match(/<link[^>]+rel="stylesheet"/gi) || []).length, 0, '外部 CSS がない');
    assert.ok(!html.includes('__PCI_BUILD_ID__'), 'ビルド ID が置き換わっている');
    assert.ok(html.includes('data-build="' + result.buildId + '"'));
    assert.deepEqual(build.verifyDist(out, { srcDir: SRC }), [], '配布フォルダ全体の検査');
    const files = ['manifest.webmanifest', 'sw.js', 'icons/icon-192.png', 'icons/icon-512.png',
      'icons/apple-touch-icon.png', 'icons/icon-maskable-512.png'];
    for (const f of files) {
      assert.ok(fs.existsSync(path.join(out, f)), f);
    }
  } finally {
    fs.rmSync(out, { recursive: true, force: true });
  }
});

test('免責文と「AI 下書き・臨床未監修」が画面に含まれる', () => {
  const html = fs.readFileSync(path.join(SRC, 'index.html'), 'utf8');
  const data = require(path.join(SRC, 'js', 'data.js'));
  assert.ok(html.includes(data.DISCLAIMER), 'ヘッダの免責文（静的にも入っている）');
  assert.ok((html.match(/AI 下書き・臨床未監修/g) || []).length >= 2, '知識画面と設定画面の冒頭');
  assert.equal(data.DRAFT_NOTICE, 'AI 下書き・臨床未監修');
});

test('数値欄は 20 個で、すべて inputmode="decimal"・type="text"・data-field が重複しない', () => {
  const html = fs.readFileSync(path.join(SRC, 'index.html'), 'utf8');
  const inputs = html.match(/<input[^>]*data-field="[^"]+"[^>]*>/g) || [];
  assert.equal(inputs.length, 20);
  const keys = inputs.map((t) => /data-field="([^"]+)"/.exec(t)[1]);
  assert.equal(new Set(keys).size, 20);
  const expected = [];
  for (const s of ['prox', 'mla', 'dist']) for (const b of ['lumen', 'eem']) for (const i of ['area', 'min', 'max']) expected.push(s + '.' + b + '.' + i);
  expected.push('lesionLength', 'mlaPosition');
  assert.deepEqual(keys.slice().sort(), expected.slice().sort());
  for (const t of inputs) {
    assert.match(t, /inputmode="decimal"/);
    assert.match(t, /type="text"/);
    assert.match(t, /aria-label="[^"]+"/);
  }
});

test('ES Modules と外部へのリンクを使わない', () => {
  const html = fs.readFileSync(path.join(SRC, 'index.html'), 'utf8');
  assert.ok(!/type="module"/i.test(html));
  assert.ok(!/<a\s[^>]*href="(https?:)?\/\//i.test(html));
  for (const f of fs.readdirSync(path.join(SRC, 'js'))) {
    const code = fs.readFileSync(path.join(SRC, 'js', f), 'utf8');
    assert.ok(!/^\s*(import|export)\s/m.test(code), f + ' に import/export がない');
  }
});

test('data.js と knowledge.js の出典の印（refs）がすべて出典一覧にある', () => {
  const data = require(path.join(SRC, 'js', 'data.js'));
  const knowledge = require(path.join(SRC, 'js', 'knowledge.js'));
  const ids = new Set(knowledge.SOURCES.map((s) => s.id));
  const refs = [];
  (function walk(v) {
    if (Array.isArray(v)) { v.forEach(walk); return; }
    if (v && typeof v === 'object') {
      for (const k of Object.keys(v)) {
        if (k === 'refs' && Array.isArray(v[k])) refs.push(...v[k]);
        else walk(v[k]);
      }
    }
  })([data.MESSAGES, data.RULES, data.NOTES, data.HELP, data.TARGETS]);
  assert.ok(refs.length > 0);
  for (const r of refs) assert.ok(ids.has(r), r + ' が出典一覧にない');
});

test('画面の4タブと、各画面の入れ物がある', () => {
  const html = fs.readFileSync(path.join(SRC, 'index.html'), 'utf8');
  for (const v of ['input', 'result', 'knowledge', 'settings']) {
    assert.match(html, new RegExp('id="view-' + v + '"'));
    assert.match(html, new RegExp('href="#' + v + '"'));
  }
  for (const id of ['result-body', 'knowledge-body', 'proposal-bar', 'settings-product-detail', 'custom-save']) {
    assert.match(html, new RegExp('id="' + id + '"'));
  }
});

test('ui.js は外部通信の API・危険な書き方を使わない', () => {
  const ui = fs.readFileSync(path.join(SRC, 'js', 'ui.js'), 'utf8');
  for (const word of ['XMLHttpRequest', 'WebSocket', 'sendBeacon', 'eval(', 'new Function', 'document.write']) {
    assert.ok(!ui.includes(word), word);
  }
  assert.ok(!/\bfetch\b/.test(ui));
  assert.ok(!/\.href\s*=[^=]/.test(ui));
});

test('入力画面の図の枠・見取り図の番号ボタン（部位と対応）・Enter の最後の欄だけ done', () => {
  const html = fs.readFileSync(path.join(SRC, 'index.html'), 'utf8');
  for (const s of ['prox', 'mla', 'dist']) {
    for (const attr of ['data-fig', 'data-note-for', 'data-focus-for', 'data-derived']) {
      assert.equal((html.match(new RegExp(attr + '="' + s + '"', 'g')) || []).length, 1, attr + ' ' + s);
    }
    assert.ok(html.includes('<fieldset class="site" data-site="' + s + '">'), s);
  }
  assert.equal((html.match(/id="site-map"/g) || []).length, 1);
  assert.equal((html.match(/id="guide-fig"/g) || []).length, 1);
  const gotos = Array.from(html.matchAll(/class="map-btn" data-goto="([a-z]+)"/g), (m) => m[1]);
  assert.deepEqual(gotos, ['prox', 'mla', 'dist']);
  const inputs = html.match(/<input[^>]*data-field="[^"]+"[^>]*>/g) || [];
  const hints = inputs.map((t) => (/enterkeyhint="([a-z]+)"/.exec(t) || [])[1]);
  assert.deepEqual(hints.slice(0, -1).filter((h) => h !== 'next'), [], '最後以外は next');
  assert.equal(hints[hints.length - 1], 'done');
  assert.match(inputs[inputs.length - 1], /data-field="dist\.eem\.max"/);
  // 「病変の位置と長さ」（見取り図と病変長）は IVUS 計測値より前
  assert.ok(html.indexOf('id="site-map"') < html.indexOf('data-field="lesionLength"'));
  assert.ok(html.indexOf('data-field="lesionLength"') < html.indexOf('data-site="prox"'));
});
