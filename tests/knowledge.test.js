'use strict';
// PCI.knowledge の検査。文面は docs/clinical-spec.md 12章、出典は docs/research/01_IVUSサイジング基準.md と突き合わせる。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const SRC_PATH = path.join(ROOT, 'src', 'js', 'knowledge.js');
const knowledge = require(SRC_PATH);
const srcText = fs.readFileSync(SRC_PATH, 'utf8');

const EXPECTED_IDS = ['S1', 'S4', 'S5', 'S6', 'S8', 'S10', 'S11', 'S12', 'S13', 'S14', 'S15', 'S16', 'S17', 'S18', 'S22', 'S23', 'S25', 'S28', 'S29', 'S30', 'S33'];   // S33 は 2026-12-04 追加
const EXPECTED_SHORT = {
  S1: 'CVIT 2025 IVUS コンセンサス', S4: 'EAPCI 2018', S5: 'EAPCI・EBC LM コンセンサス 2026', S6: 'ILUMIEN IV（デザイン論文）',
  S8: 'EBC 第16回コンセンサス', S10: 'ULTIMATE', S11: 'IVUS-ACS', S12: 'OPTIVUS-Complex PCI', S13: 'RENOVATE-COMPLEX-PCI',
  S14: 'Kim 2024（JACC Asia）', S15: 'Lee 2022（JAHA）', S16: 'Kang 2011', S17: 'Kang 2013', S18: 'Morino 2010', S22: 'CVIT ACS 2026',
  S23: 'JCS/JSCVS 2018', S25: 'ESC 2024 CCS', S28: 'IVUS-CHIP', S29: 'OPTIMAL', S30: 'DKCRUSH VIII', S33: 'ILUMIEN IV（試験計画書）'
};
const URL_RE = /https?:\/\/[^\s"'<>\\)]+/g; // 設計書 2.3 V6 と同じ拾い方

// 臨床仕様 12章を読む: [{ id, title, bullets: [先頭の「- 」と「**」を除いた文] }]
function readSpecChapter12() {
  const lines = fs.readFileSync(path.join(ROOT, 'docs', 'clinical-spec.md'), 'utf8').split(/\r?\n/);
  const out = [];
  let inside = false;
  for (const line of lines) {
    if (/^## 12\. /.test(line)) { inside = true; continue; }
    if (inside && /^## /.test(line)) break;
    if (!inside) continue;
    const h = line.match(/^### (12\.\d+) (.+)$/);
    if (h) { out.push({ id: h[1], title: h[2], bullets: [] }); continue; }
    if (line.startsWith('- ')) out[out.length - 1].bullets.push(line.slice(2).split('**').join(''));
  }
  return out;
}

// 調査資料の出典一覧を読む: { S1: '[S1] の後ろの1行', … }
function readResearch() {
  const dir = path.join(ROOT, 'docs', 'research');
  const name = fs.readdirSync(dir).find((f) => f.normalize('NFC').startsWith('01_') && f.endsWith('.md'));
  assert.ok(name, 'docs/research/01_*.md が見つからない');
  const text = fs.readFileSync(path.join(dir, name), 'utf8');
  const listText = text.slice(text.lastIndexOf('## 出典一覧'));
  const entries = {};
  for (const line of listText.split(/\r?\n/)) {
    const m = line.match(/^- \[(S\d+)\] (.+)$/);
    if (m) entries[m[1]] = m[2];
  }
  return { text, entries };
}

const restore = (item) => (item.lead ? item.lead + ': ' + item.text : item.text);
const spec = readSpecChapter12();
const research = readResearch();

test('公開する名前は SECTIONS と SOURCES', () => {
  assert.deepEqual(Object.keys(knowledge).sort(), ['SECTIONS', 'SOURCES']);
  assert.ok(Array.isArray(knowledge.SECTIONS));
  assert.ok(Array.isArray(knowledge.SOURCES));
});

test('SECTIONS は 12.1〜12.9 の9節で、見出しが臨床仕様と一致する', () => {
  assert.equal(spec.length, 9, '臨床仕様 12章の節の数');
  assert.deepEqual(knowledge.SECTIONS.map((s) => s.id), ['12.1', '12.2', '12.3', '12.4', '12.5', '12.6', '12.7', '12.8', '12.9']);
  assert.deepEqual(knowledge.SECTIONS.map((s) => [s.id, s.title]), spec.map((s) => [s.id, s.title]));
});

test('各項目は { lead, text } の形', () => {
  for (const s of knowledge.SECTIONS) {
    assert.ok(s.items.length > 0, s.id + ' に項目がある');
    for (const it of s.items) {
      assert.deepEqual(Object.keys(it).sort(), ['lead', 'text']);
      assert.ok(it.lead === null || (typeof it.lead === 'string' && it.lead.length > 0));
      assert.ok(typeof it.text === 'string' && it.text.length > 0);
      assert.ok(!restore(it).includes('**'), '太字の記号を残さない');
    }
  }
});

test('臨床仕様 12章の箇条書きがすべて、同じ節に同じ順で一字一句含まれる', () => {
  const total = spec.reduce((n, s) => n + s.bullets.length, 0);
  assert.ok(total >= 40, '12章の箇条書きを読めている（' + total + ' 件）');
  for (let i = 0; i < spec.length; i++) {
    assert.deepEqual(knowledge.SECTIONS[i].items.map(restore), spec[i].bullets, spec[i].id + ' の本文');
  }
});

test('太字の見出し語は lead に入る（12.4 の2項目）', () => {
  const leads = [];
  for (const s of knowledge.SECTIONS) for (const it of s.items) if (it.lead !== null) leads.push(s.id + ' ' + it.lead);
  assert.deepEqual(leads, ['12.4 EEM 基準（本アプリの既定）', '12.4 内腔基準']);
});

test('SOURCES は 21 件で、ID と short が設計書 4.2 の一覧どおり', () => {
  assert.equal(knowledge.SOURCES.length, 21);
  assert.deepEqual(knowledge.SOURCES.map((s) => s.id), EXPECTED_IDS);
  for (const s of knowledge.SOURCES) {
    assert.deepEqual(Object.keys(s).sort(), ['checked', 'citation', 'id', 'note', 'short', 'urls']);
    assert.equal(s.short, EXPECTED_SHORT[s.id], s.id + ' の short');
  }
});

test('citation・urls・note は調査資料の出典一覧の写し', () => {
  for (const s of knowledge.SOURCES) {
    const entry = research.entries[s.id];
    assert.ok(entry, s.id + ' が調査資料の出典一覧にある');
    // URL: その出典の行に載っているものすべて、同じ順
    assert.ok(Array.isArray(s.urls) && s.urls.length >= 1, s.id + ' の urls');
    assert.deepEqual(s.urls, entry.match(URL_RE), s.id + ' の urls');
    for (const u of s.urls) assert.ok(research.text.includes(u), u + ' が調査資料にある');
    // citation: 「／」で区切った各部分が、その出典の行にそのまま載っている。URL は含めない
    assert.ok(typeof s.citation === 'string' && s.citation.length > 0);
    assert.ok(!/https?:\/\//.test(s.citation), s.id + ' の citation に URL を入れない');
    const parts = s.citation.split(' ／ ');
    assert.equal(parts.length, entry.split('／').length, s.id + ' の citation の区切りの数');
    let pos = 0;
    for (const p of parts) {
      const at = entry.indexOf(p, pos);
      assert.ok(at >= 0, s.id + ' の citation「' + p + '」が調査資料の行にある');
      pos = at + p.length;
    }
    assert.ok(entry.startsWith(parts[0]), s.id + ' の citation は行の先頭から始まる');
    // note: 行に（…）で書かれた注記と一致。なければ null
    const noteInEntry = entry.match(/（([^（）]*(?:入手できず|抄録のみ)[^（）]*)）/);
    assert.equal(s.note, noteInEntry ? noteInEntry[1] : null, s.id + ' の note');
  }
  assert.equal(knowledge.SOURCES.find((s) => s.id === 'S25').note, '原文は入手できず');
});

test('URL は完全な文字列リテラルで書かれ、ファイル中の URL はすべて SOURCES のもの', () => {
  const all = new Set();
  for (const s of knowledge.SOURCES) for (const u of s.urls) all.add(u);
  for (const u of all) assert.ok(srcText.includes("'" + u + "'"), u + ' が1つの文字列リテラル');
  for (const u of srcText.match(URL_RE) || []) assert.ok(all.has(u), 'SOURCES にない URL: ' + u);
});

test('本文と見出しの [S数字] はすべて SOURCES にあり、[D] は SOURCES に入れない', () => {
  const ids = new Set(knowledge.SOURCES.map((s) => s.id));
  const used = new Set();
  let hasD = false;
  for (const s of knowledge.SECTIONS) {
    const texts = [s.title].concat(s.items.map(restore));
    for (const t of texts) {
      for (const m of t.matchAll(/\[(S\d+)\]/g)) used.add(m[1]);
      if (t.includes('[D]')) hasD = true;
    }
  }
  assert.ok(used.size > 0);
  for (const id of used) assert.ok(ids.has(id), '[' + id + '] が SOURCES にある');
  assert.ok(hasD, '[D] の印が本文に残っている');
  assert.ok(!ids.has('D'));
});

test('classic script ＋ module.exports の形で、DOM・時刻・乱数に触れない', () => {
  const code = srcText.split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n');
  // 文字列リテラルの中身（文献名の "document" など）は対象外にして、コードの部分だけを見る
  const bare = code.replace(/'[^'\n]*'/g, "''");
  assert.ok(!/^\s*(import|export)\s/m.test(code), 'import / export を使わない');
  assert.ok(!/\brequire\s*\(/.test(bare), 'ほかのモジュールに依存しない');
  for (const word of ['document', 'localStorage', 'navigator', 'Date', 'Math.random', 'setTimeout', 'fetch']) {
    assert.ok(!new RegExp('\\b' + word.replace('.', '\\.') + '\\b').test(bare), word + ' に触れない');
  }
  const windowLines = code.split('\n').filter((l) => /\bwindow\b/.test(l));
  assert.deepEqual(windowLines.map((l) => l.trim()), [
    "if (typeof window !== 'undefined') { window.PCI = window.PCI || {}; window.PCI.knowledge = api; }",
    "})(typeof window !== 'undefined' ? window : this);"
  ]);
});

test('ブラウザと同じ読み込み方で window.PCI.knowledge に登録され、同じ内容になる', () => {
  const vm = require('node:vm');
  const sandbox = { window: { PCI: { data: {} } } };
  vm.runInNewContext(srcText, sandbox);
  assert.ok(sandbox.window.PCI.data, 'ほかのモジュールの登録を消さない');
  assert.equal(JSON.stringify(sandbox.window.PCI.knowledge), JSON.stringify(knowledge));
});

test('出典ごとの確認の範囲（checked）が臨床仕様 13.0 の表と一致する（2026-12-02 追加）', () => {
  const fsx = require('node:fs');
  const pathx = require('node:path');
  const specText = fsx.readFileSync(pathx.join(__dirname, '..', 'docs', 'clinical-spec.md'), 'utf8');
  const start = specText.indexOf('### 13.0');
  assert.ok(start >= 0, '13.0 がある');
  const block = specText.slice(start, specText.indexOf('## 13.1'));
  const rows = block.split('\n').filter((l) => /^\| S\d+ \|/.test(l)).map((l) => l.split('|').slice(1, -1).map((c) => c.trim()));
  const k = require(pathx.join(__dirname, '..', 'src', 'js', 'knowledge.js'));
  assert.equal(rows.length, k.SOURCES.length);
  rows.forEach(([id, checked]) => {
    const src = k.SOURCES.find((x) => x.id === id);
    assert.ok(src, id);
    assert.equal(src.checked, checked, id);
  });
});
