'use strict';
// PCI.data のテスト。製品表・文言は docs/clinical-spec.md（臨床仕様）を読み、写し間違いがないことを確かめる。
// 実行: /usr/local/bin/node --test tests/data.test.js

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const DATA_PATH = path.join(ROOT, 'src', 'js', 'data.js');
const data = require(DATA_PATH);
const spec = fs.readFileSync(path.join(ROOT, 'docs', 'clinical-spec.md'), 'utf8');
const deviceDoc = fs.readFileSync(path.join(ROOT, 'docs', 'research', '02_デバイス情報.md'), 'utf8');
const source = fs.readFileSync(DATA_PATH, 'utf8');

// ---- 臨床仕様の読み取り ------------------------------------------------

// '7.2' → { heading: 見出しの本文, body: 次の見出しまでの本文 }
function specSection(num) {
  const re = new RegExp('^#{2,3} ' + num.replace(/\./g, '\\.') + '[. ]+(.*)$', 'm');
  const m = re.exec(spec);
  assert.ok(m, '臨床仕様に ' + num + ' の見出しがある');
  const rest = spec.slice(m.index + m[0].length);
  const next = rest.search(/^#{2,3} /m);
  return { heading: m[1].trim(), body: next < 0 ? rest : rest.slice(0, next) };
}

// 7章の製品の表 → [{ d, lengths, limit }]（「2.50 / 2.75 / 3.00」の行は径ごとに展開する）
function parseSizeTable(body) {
  const sizes = [];
  body.split('\n').forEach((line) => {
    if (!line.startsWith('|')) return;
    const cells = line.split('|').slice(1, -1).map((c) => c.trim());
    if (cells.length !== 3 || !/^[\d. /]+$/.test(cells[0])) return;
    const lengths = cells[1].split(',').map((t) => Number(t.trim()));
    const limit = /^[\d.]+$/.test(cells[2]) ? Number(cells[2]) : null;
    if (limit === null) assert.match(cells[2], /^不明/, '数値でない拡張限界は「不明」: ' + cells[2]);
    cells[0].split('/').forEach((t) => sizes.push({ d: Number(t.trim()), lengths: lengths.slice(), limit }));
  });
  return sizes;
}

// 「- 出典: A、B。確度: 確定（…）」の行 → { sources: 'A、B', confidence: '確定', confidenceNote: '…' | null }
function parseSourceLine(body) {
  const m = /^- 出典: (.+)。確度: ([^（\n]+)(?:（(.+)）)?$/m.exec(body);
  assert.ok(m, '出典と確度の行がある');
  return { sources: m[1], confidence: m[2].trim(), confidenceNote: m[3] === undefined ? null : m[3] };
}

function parseNote(body) {
  const m = /^- 注記: (.+)$/m.exec(body);
  return m ? m[1] : null;
}

const PRESETS = [
  { section: '7.2', id: 'xience-skypoint', name: 'XIENCE Skypoint', maker: 'アボット', count: 9 },
  { section: '7.3', id: 'synergy-xd', name: 'SYNERGY XD', maker: 'ボストン・サイエンティフィック', count: 6 },
  { section: '7.4', id: 'synergy-megatron', name: 'SYNERGY MEGATRON', maker: 'ボストン・サイエンティフィック', count: 4 },
  { section: '7.5', id: 'resolute-onyx', name: 'Resolute Onyx / Onyx Frontier', maker: '日本メドトロニック', count: 6 },
  { section: '7.6', id: 'ultimaster-nagomi', name: 'Ultimaster Nagomi', maker: 'テルモ', count: 6 },
  { section: '7.7', id: 'orsiro-mission', name: 'Orsiro Mission', maker: 'テレフレックスメディカルジャパン', count: 6 }
];

function product(id) {
  const p = data.PRODUCTS.find((x) => x.id === id);
  assert.ok(p, '製品 ' + id + ' がある');
  return p;
}
function size(id, d) {
  const s = product(id).sizes.find((x) => x.d === d);
  assert.ok(s, id + ' に径 ' + d + ' がある');
  return s;
}

// ---- 公開する名前 ------------------------------------------------------

test('設計書 4.1 の名前がすべてある', () => {
  const names = ['APP_VERSION', 'DISCLAIMER', 'DRAFT_NOTICE', 'SITE_LABELS', 'BOUNDARY_LABELS', 'ITEM_LABELS',
    'VESSELS', 'GENERIC_DIAMETERS', 'NC_DIAMETERS', 'NC_SOURCE', 'LIMITS', 'PRODUCTS', 'GENERIC_PRODUCT',
    'MESSAGES', 'RULES', 'NOTES', 'HELP', 'TARGETS', 'getProduct', 'listProducts', 'normalizeCustomProduct'];
  names.forEach((n) => assert.notEqual(data[n], undefined, n + ' がある'));
  ['getProduct', 'listProducts', 'normalizeCustomProduct'].forEach((n) => assert.equal(typeof data[n], 'function'));
});

test('基本の定数（版・免責・ラベル・血管とセグメント）', () => {
  assert.equal(data.APP_VERSION, '1.0.0');
  assert.equal(data.DISCLAIMER, '計算補助・教育用です。最終判断は術者が行ってください。');
  assert.equal(data.DRAFT_NOTICE, 'AI 下書き・臨床未監修');
  assert.ok(spec.includes(data.DISCLAIMER));
  assert.ok(spec.includes(data.DRAFT_NOTICE));
  assert.deepEqual(data.SITE_LABELS, { prox: '近位参照部', mla: 'MLA 部位', dist: '遠位参照部' });
  assert.deepEqual(data.BOUNDARY_LABELS, { lumen: '内腔', eem: 'EEM' });
  assert.deepEqual(data.ITEM_LABELS, { area: '面積', min: '最小径', max: '最大径' });
  assert.deepEqual(data.VESSELS, [
    { id: 'RCA', segments: ['1', '2', '3', '4'] },
    { id: 'LMT', segments: ['5'] },
    { id: 'LAD', segments: ['6', '7', '8', '9', '10'] },
    { id: 'LCx', segments: ['11', '12', '13', '14', '15'] }
  ]);
  assert.ok(spec.includes('RCA=#1〜#4、LMT=#5、LAD=#6〜#10、LCx=#11〜#15'));
});

test('汎用の径と NC バルーン径のリスト（7.1・4章）', () => {
  assert.deepEqual(data.GENERIC_DIAMETERS, [2.25, 2.5, 2.75, 3, 3.5, 4]);
  assert.ok(specSection('7.1').body.includes('径: 2.25 / 2.50 / 2.75 / 3.00 / 3.50 / 4.00 mm'));
  // 2.00〜4.00 を 0.25 刻み、続けて 4.50 / 5.00 / 5.50 / 6.00
  const expected = [];
  for (let h = 200; h <= 400; h += 25) expected.push(h / 100);
  expected.push(4.5, 5, 5.5, 6);
  assert.deepEqual(data.NC_DIAMETERS, expected);
  assert.equal(data.NC_DIAMETERS.length, 13);
  assert.ok(spec.includes('2.00〜4.00 mm を 0.25 mm 刻み、続けて 4.50 / 5.00 / 5.50 / 6.00 mm'));
  // 02_デバイス情報.md 5節の NC TREK NEO の径の列と一致（2026-12-04 に NC イマージから替えた。径の値は同じ）
  const row = deviceDoc.split('\n').find((l) => l.startsWith('| NC TREK NEO'));
  assert.ok(row, 'デバイス情報に NC TREK NEO の行がある');
  const listed = row.split('|')[2].replace(/（.*$/, '').split('/').map((t) => Number(t.trim()));
  assert.deepEqual(data.NC_DIAMETERS, listed);
});

test('汎用の製品は 6 径で長さ・拡張限界を持たない', () => {
  const g = data.GENERIC_PRODUCT;
  assert.equal(g.id, 'generic');
  assert.equal(g.kind, 'generic');
  assert.equal(g.name, '汎用（製品指定なし）');
  assert.ok(spec.includes('### 7.1 ' + g.name));
  assert.deepEqual(g.sizes.map((s) => s.d), data.GENERIC_DIAMETERS);
  g.sizes.forEach((s) => {
    assert.deepEqual(s.lengths, []);
    assert.equal(s.limit, null);
  });
});

// ---- 製品プリセット（臨床仕様 7.2〜7.7 の表との突き合わせ） ---------------

test('プリセットは 7.2〜7.7 の 6 製品がこの順に並ぶ', () => {
  assert.deepEqual(data.PRODUCTS.map((p) => p.id), PRESETS.map((p) => p.id));
  data.PRODUCTS.forEach((p) => assert.equal(p.kind, 'preset'));
});

PRESETS.forEach((preset) => {
  test('製品 ' + preset.section + ' ' + preset.name + ': 径・長さ・拡張限界が臨床仕様の表と一致', () => {
    const sec = specSection(preset.section);
    const p = product(preset.id);
    const expected = parseSizeTable(sec.body);
    assert.equal(expected.length, preset.count, '表から読んだ径の数');
    assert.deepEqual(p.sizes, expected);
    // 径は昇順、長さも昇順
    const ds = p.sizes.map((s) => s.d);
    assert.deepEqual(ds, ds.slice().sort((a, b) => a - b));
    p.sizes.forEach((s) => assert.deepEqual(s.lengths, s.lengths.slice().sort((a, b) => a - b)));
  });

  test('製品 ' + preset.section + ' ' + preset.name + ': 名前・メーカー・出典・確度・注記が臨床仕様と一致', () => {
    const sec = specSection(preset.section);
    const p = product(preset.id);
    assert.equal(p.name, preset.name);
    assert.equal(p.maker, preset.maker);
    assert.ok(sec.heading.startsWith(p.name), '見出しが製品名で始まる: ' + sec.heading);
    assert.ok(sec.heading.endsWith('— ' + p.maker), '見出しがメーカー名で終わる: ' + sec.heading);
    const src = parseSourceLine(sec.body);
    assert.equal(p.sources.map((s) => s.label).join('、'), src.sources);
    assert.equal(p.confidence, src.confidence);
    assert.equal(p.confidenceNote, src.confidenceNote);
    const note = parseNote(sec.body);
    assert.deepEqual(p.notes, note === null ? [] : [note]);
  });
});

test('製品表の要所（設計書 10章 #1 の確認項目）', () => {
  // XIENCE: 2.25 に 48 がなく 2.50 にある。4.50 は 15・23 だけ
  assert.ok(!size('xience-skypoint', 2.25).lengths.includes(48));
  assert.ok(size('xience-skypoint', 2.5).lengths.includes(48));
  assert.deepEqual(size('xience-skypoint', 4.5).lengths, [15, 23]);
  assert.deepEqual(size('xience-skypoint', 5).lengths, [15]);
  assert.equal(size('xience-skypoint', 3).limit, 3.75);
  assert.equal(size('xience-skypoint', 3.25).limit, 3.75);
  assert.equal(size('xience-skypoint', 3.5).limit, 5.75);
  assert.equal(Math.max(...size('xience-skypoint', 3).lengths), 48);
  // SYNERGY XD: 2.25 に 8 がなく 3.00 にある
  assert.ok(!size('synergy-xd', 2.25).lengths.includes(8));
  assert.ok(size('synergy-xd', 3).lengths.includes(8));
  assert.ok(!size('synergy-xd', 4).lengths.includes(8));
  assert.equal(size('synergy-xd', 2.75).limit, 3.5);
  assert.equal(size('synergy-xd', 3.5).limit, 4.25);
  assert.equal(size('synergy-xd', 4).limit, 5.75);
  // MEGATRON: 3.50〜5.00、拡張限界は全径 6.00
  assert.deepEqual(product('synergy-megatron').sizes.map((s) => s.d), [3.5, 4, 4.5, 5]);
  product('synergy-megatron').sizes.forEach((s) => assert.equal(s.limit, 6));
  assert.deepEqual(size('synergy-megatron', 5).lengths, [12, 16]);
  // Onyx: 拡張限界は添文の表4（2.25・2.50 → 3.50、2.75・3.00 → 4.00、3.50・4.00 → 5.00。2026-12-04 訂正。以前は全径 null）、長さは全径同じ
  assert.deepEqual(product('resolute-onyx').sizes.map((s) => [s.d, s.limit]),
    [[2.25, 3.5], [2.5, 3.5], [2.75, 4], [3, 4], [3.5, 5], [4, 5]]);
  product('resolute-onyx').sizes.forEach((s) => assert.deepEqual(s.lengths, [8, 12, 15, 18, 22, 26, 30, 34, 38]));
  // Nagomi: 2.75 は 4.30、2.25 に 44・50 がない
  assert.equal(size('ultimaster-nagomi', 2.75).limit, 4.3);
  assert.equal(size('ultimaster-nagomi', 2.5).limit, 3.5);
  assert.equal(size('ultimaster-nagomi', 4).limit, 6.25);
  assert.ok(!size('ultimaster-nagomi', 2.25).lengths.includes(44));
  assert.ok(size('ultimaster-nagomi', 3).lengths.includes(50));
  // Orsiro: 3.50 は 5.0、2.25 に 35・40 がない
  assert.equal(size('orsiro-mission', 3.5).limit, 5);
  assert.equal(size('orsiro-mission', 3).limit, 4);
  assert.ok(!size('orsiro-mission', 2.25).lengths.includes(35));
  assert.ok(size('orsiro-mission', 2.5).lengths.includes(40));
  // 径の数
  assert.deepEqual(data.PRODUCTS.map((p) => p.sizes.length), [9, 6, 4, 6, 6, 6]);
});

test('拡張限界はその径以上（転記ミスの検出）', () => {
  data.PRODUCTS.forEach((p) => p.sizes.forEach((s) => {
    if (s.limit !== null) assert.ok(s.limit >= s.d, p.id + ' ' + s.d);
    assert.ok(s.lengths.length > 0, p.id + ' ' + s.d + ' に長さがある');
  }));
});

test('PMDA の URL はすべて 02_デバイス情報.md 7節に載っている文字列で、出典の添文番号と一致', () => {
  const section7 = deviceDoc.slice(deviceDoc.indexOf('## 7. 出典'));
  const listed = section7.match(/https:\/\/[^\s）]+/g);
  const entries = [];
  data.PRODUCTS.forEach((p) => p.sources.forEach((s) => entries.push(s)));
  entries.push(data.NC_SOURCE);
  let withUrl = 0;
  entries.forEach((s) => {
    assert.equal(typeof s.label, 'string');
    if (s.url === null) {
      assert.ok(!/\d{6}_[0-9A-Z]+_/.test(s.label), '添文番号のある出典には URL がある: ' + s.label);
      return;
    }
    withUrl += 1;
    assert.ok(listed.includes(s.url), '7節に載っている URL: ' + s.url);
    if (!s.url.startsWith('https://www.pmda.go.jp/')) {
      // PMDA 以外はメーカーの国内製品ページだけ（2026-12-02 追加の SYNERGY XD と、2026-12-04 追加の NC TREK NEO）
      if (s === data.NC_SOURCE) {
        assert.equal(s.url, 'https://www.cardiovascular.abbott/jp/ja/hcp/products/coronary/nc-trek-neo-coronary-dilatation-catheter.html');
        return;
      }
      assert.equal(s.url, 'https://www.bostonscientific.com/jp-JP/products/stent/SynergyXD.html');
      assert.equal(s.label, '国内製品ページの表');
      return;
    }
    assert.ok(s.url.startsWith('https://www.pmda.go.jp/PmdaSearch/kikiDetail/ResultDataSetPDF/'));
    const id = s.url.split('/').pop();
    assert.ok(s.label.includes(id), '出典の表記に添文番号 ' + id + ' がある: ' + s.label);
  });
  assert.equal(withUrl, 9);   // XIENCE 2・SYNERGY XD 2（添文・製品ページ）・MEGATRON・Onyx・Nagomi・Orsiro・NC TREK NEO（製品ページ）
  // 各製品に PMDA の URL が少なくとも1つ
  data.PRODUCTS.forEach((p) => assert.ok(p.sources.some((s) => s.url !== null), p.id));
  // URL は連結せず完全な文字列リテラルで書かれている（ビルドの検査 V6 用）
  entries.filter((s) => s.url).forEach((s) => assert.ok(source.includes("'" + s.url + "'"), s.url));
});

test('NC バルーン径の出典は NC TREK NEO の国内製品ページと添文（デバイス情報 5節・7節。2026-12-04 に NC イマージから変更）', () => {
  // 径の列は国内製品ページのコンプライアンスチャート、ステント留置時の後拡張に使えることは添文の使用目的
  assert.equal(data.NC_SOURCE.url, 'https://www.cardiovascular.abbott/jp/ja/hcp/products/coronary/nc-trek-neo-coronary-dilatation-catheter.html');
  assert.ok(deviceDoc.includes('- Abbott NC TREK NEO 国内製品ページ（コンプライアンスチャート・カタログ番号の表。2026-12-03 確認） ' + data.NC_SOURCE.url));
  assert.ok(deviceDoc.includes('`381005_22300BZX00272000_B_01_02`、2022年9月 第1版'));
  assert.ok(deviceDoc.includes('- NC TREK NEO（販売名 NC TREK PTCAバルーンカテーテル） https://www.pmda.go.jp/PmdaSearch/kikiDetail/ResultDataSetPDF/381005_22300BZX00272000_B_01_02'));
  assert.ok(data.NC_SOURCE.label.startsWith('NC TREK NEO 国内製品ページのコンプライアンスチャート'));
  assert.ok(data.NC_SOURCE.label.includes('381005_22300BZX00272000_B_01_02（2022年9月 第1版）'));
  assert.ok(!data.NC_SOURCE.label.includes('NC イマージ'));
  // 臨床仕様 4章の出典の印も NC TREK NEO
  assert.ok(spec.includes('[D: NC TREK NEO の国内製品ページのコンプライアンスチャートの径の列]'));
  assert.ok(!spec.includes('[D: NC イマージ'));
});

// ---- 閾値・文言 --------------------------------------------------------

test('LIMITS は臨床仕様の閾値と一致', () => {
  const L = data.LIMITS;
  assert.equal(L.diameterMinMm, 1.0);
  assert.equal(L.diameterMaxMm, 7.0);
  assert.equal(L.areaMinMm2, 0.5);
  assert.equal(L.areaMaxMm2, 40);
  assert.equal(L.lesionLengthMaxMm, 150);
  assert.ok(spec.includes('径 < 1.0 または > 7.0 mm、面積 < 0.5 または > 40 mm²、L > 150 mm'));
  assert.equal(L.pbLandingPercent, 50);
  assert.ok(spec.includes('参照部の PB ≥ 50%'));
  assert.equal(L.roundUpMaxMm, 0.25);
  assert.ok(spec.includes('内腔基準の切り上げ幅 > 0.25 mm'));
  assert.equal(L.msaAbsoluteMm2, 5.5);
  assert.equal(L.msaRelativeRatio, 0.8);
  assert.ok(spec.includes('相対: MSA > 平均 RLA × 0.8'));
  assert.ok(spec.includes('絶対: MSA > 5.5 mm²'));
  assert.equal(L.ultimateRatio, 0.9);
  assert.equal(L.optivusLengthMm, 28);
  assert.equal(L.marginMaxMm, 10);
  assert.equal(L.customDiameterMinMm, 1.0);
  assert.equal(L.customDiameterMaxMm, 7.0);
  assert.equal(L.customLengthMinMm, 1);
  assert.equal(L.customLengthMaxMm, 150);
  assert.ok(spec.includes('径は 1.0〜7.0 mm、長さは 1〜150 mm'));
  assert.equal(L.customNameMaxChars, 30);
});

// 文言の置き場所の穴（{x} など）を除いた各断片が、臨床仕様に一字一句あること
function assertVerbatim(template, label) {
  template.split(/\{[a-z]+\}/).forEach((piece) => {
    const p = piece.trim();
    if (p === '') return;
    assert.ok(spec.includes(p), label + ' の文言が臨床仕様にある: 「' + p + '」');
  });
}

test('MESSAGES は E1〜E5・W1〜W12・I1〜I4 の 21 件で、文言が臨床仕様 6章のとおり', () => {
  const ids = ['E1', 'E2', 'E3', 'E4', 'E5', 'W1', 'W2', 'W3', 'W4', 'W5', 'W6', 'W7', 'W8', 'W9', 'W10', 'W11', 'W12', 'I1', 'I2', 'I3', 'I4'];
  assert.deepEqual(Object.keys(data.MESSAGES), ids);
  const allowed = ['site', 'boundary', 'item', 'x', 'y', 'd', 'product', 'min', 'max', 'side'];
  ids.forEach((id) => {
    const m = data.MESSAGES[id];
    const severity = id[0] === 'E' ? 'error' : id[0] === 'W' ? 'warning' : 'info';
    assert.equal(m.severity, severity, id);
    assert.equal(typeof m.template, 'string');
    assert.ok(Array.isArray(m.refs), id);
    m.refs.forEach((r) => assert.match(r, /^S\d+$/));
    (m.template.match(/\{[a-z]+\}/g) || []).forEach((ph) => assert.ok(allowed.includes(ph.slice(1, -1)), id + ' ' + ph));
    assertVerbatim(m.template, id);
  });
  assertVerbatim(data.MESSAGES.W8.templateCapped, 'W8（頭打ち）');
  // 穴のない文言は 6章の「」の中と完全に一致
  ['E4', 'E5', 'W2', 'W9', 'W10', 'I2', 'I3'].forEach((id) => {
    assert.ok(spec.includes('「' + data.MESSAGES[id].template + '」'), id);
  });
  // 穴のある文言は、臨床仕様の表記（{部位} など）に直すと 6章・5章の「」の中と一致
  const asSpec = (t) => t.replace('{site}', '{部位}').replace('{boundary}', '{境界}').replace('{item}', '{項目}')
    .replace('{side}', '{近位/遠位}').replace('{product}', '{製品}');
  ['E1', 'E2', 'E3', 'W1', 'W3', 'W4', 'W5', 'W6', 'W11', 'W12', 'I1', 'I4'].forEach((id) => {
    assert.ok(spec.includes('「' + asSpec(data.MESSAGES[id].template) + '」'), id + ': ' + asSpec(data.MESSAGES[id].template));
  });
  // 2026-12-02 追加の変形（6章の表と補足）
  assert.ok(spec.includes('「' + asSpec(data.MESSAGES.W12.templateSingle) + '」'), 'W12（1方向）');
  assert.ok(spec.includes('「' + asSpec(data.MESSAGES.W6.templateBasis) + '」'), 'W6（近位参照部の径で照合）');
  assert.ok(spec.includes('「' + asSpec(data.MESSAGES.I4.templateBasis) + '」'), 'I4（近位参照部の径で照合）');
  assert.ok(spec.includes(data.MESSAGES.W8.templateBelowMin + '」'), 'W8（最小径未満）');
  assert.equal(data.MESSAGES.W6.limitSourcePreset, '（添付文書）');
  assert.equal(data.MESSAGES.W6.limitSourceCustom, '（施設設定）');
  assert.deepEqual(data.MESSAGES.W11.refs, ['S1']);
  assert.deepEqual(data.MESSAGES.W12.refs, []);
  assert.deepEqual(data.MESSAGES.I4.refs, ['S4', 'S6']);
  assert.ok(spec.includes('「' + data.MESSAGES.W7.template.replace('{x}', 'X').replace('{y}', 'Y') + '」'), 'W7');
  assert.ok(spec.includes('「' + data.MESSAGES.W8.template.replace('{boundary}', '{EEM/内腔}') + '」'), 'W8');
  assert.ok(spec.includes('「' + data.MESSAGES.W8.templateCapped + '」'), 'W8 頭打ち');
  // 出典
  assert.deepEqual(data.MESSAGES.E1.refs, ['S1']);
  assert.deepEqual(data.MESSAGES.E2.refs, ['S1']);
  assert.deepEqual(data.MESSAGES.W3.refs, ['S4', 'S5', 'S10', 'S18']);
  assert.deepEqual(data.MESSAGES.W4.refs, ['S4']);
  assert.deepEqual(data.MESSAGES.W9.refs, ['S4', 'S5']);
  assert.deepEqual(data.MESSAGES.I2.refs, ['S1']);
});

test('RULES: 径（EEM・内腔）・NC・長さの表示名と出典・確度', () => {
  assert.deepEqual(Object.keys(data.RULES), ['diameterEem', 'diameterLumen', 'nc', 'length']);
  assert.equal(data.RULES.diameterEem.label, 'EEM 基準');
  assert.equal(data.RULES.diameterLumen.label, '内腔基準');
  ['diameterEem', 'diameterLumen'].forEach((k) => {
    assert.deepEqual(data.RULES[k].source.refs, ['S4', 'S6']);
    assert.equal(data.RULES[k].source.confidence, '高');
    assert.equal(data.RULES[k].source.label, 'EAPCI 2018 Box 3、ILUMIEN IV（OCT 試験）');
  });
  assert.equal(data.RULES.nc.source.label, '参考（OCT 試験 ILUMIEN IV の方法を準用）');
  assert.ok(spec.includes('「' + data.RULES.nc.source.label + '」'));
  assert.equal(data.RULES.nc.source.confidence, '中');
  assert.deepEqual(data.RULES.nc.source.refs, ['S6']);
  // 13.1 の Q11: ステント長の規則の確度は「中（OCT 試験の方法を準用）」
  assert.equal(data.RULES.length.source.confidence, '中');
  assert.equal(data.RULES.length.source.note, 'OCT 試験の方法を準用');
  assert.equal(data.RULES.length.source.label, 'ILUMIEN IV（OCT 試験）');
  assert.ok(spec.includes('中（OCT 試験の方法を準用）'));
  Object.keys(data.RULES).forEach((k) => {
    const s = data.RULES[k].source;
    assert.deepEqual(Object.keys(s), ['label', 'refs', 'confidence', 'note']);
  });
});

test('TEXTS・NOTES・HELP の文言は臨床仕様にある', () => {
  const T = data.TEXTS;
  assert.deepEqual(T.methodLabels, { minmax: '径（最小・最大の平均）', single: '径（1方向）', area: '面積から換算（要確認）' });
  Object.values(T.methodLabels).forEach((v) => assert.ok(spec.includes('「' + v + '」'), v));
  assert.deepEqual(T.refLabels, { mean: '平均 RLA', prox: '近位参照部の内腔面積', dist: '遠位参照部の内腔面積' });
  // 3.1 の表示例そのもの
  assert.equal(T.diameterEem.replace('{d}', '3.00').replace('{x}', '3.21'), '3.00 mm（遠位参照部の平均 EEM 径 3.21 mm を切り下げ）');
  assert.ok(spec.includes('「3.00 mm（遠位参照部の平均 EEM 径 3.21 mm を切り下げ）」'));
  assert.ok(spec.includes('遠位参照部の平均内腔径'));
  assert.ok(spec.includes('切り上げ'));
  assert.ok(spec.includes('（「' + T.reasonNoBasis + '」）'));
  assert.ok(spec.includes('（「' + T.reasonNoLumen + '」）'));
  assert.ok(spec.includes('「' + T.lengthRequired.replace('{x}', 'X') + '」'));
  assert.ok(spec.includes('「' + T.ncProxConsider.replace('{x}', 'X') + '」'));
  assert.ok(spec.includes('「' + T.ncProxWithin + '」'));
  assert.ok(spec.includes('「' + T.headlineFull.replace('{d}', '{径}').replace('{x}', '{長さ}') + '」'));
  assert.deepEqual(T.ncCheckLabels, { ok: '○', exceed: '超過', unknown: '不明', na: '—' });
  assert.ok(spec.includes('（○/超過/不明）'));

  assert.deepEqual(data.NOTES.map((n) => n.id), ['proximal-practice', 'lm-exception', 'length-measure', 'length-motion']);
  data.NOTES.forEach((n) => {
    assert.ok(spec.includes('「' + n.text), n.id + ' の文が臨床仕様にある');
    assert.ok(n.refs.length > 0);
  });
  assert.deepEqual(data.NOTES.map((n) => n.refs), [['S4'], ['S4'], ['S1'], ['S1']]);

  assert.equal(data.HELP.ivus.length, 3);
  assert.equal(data.HELP.length.length, 2);
  data.HELP.ivus.concat(data.HELP.length).forEach((h) => {
    assert.ok(spec.includes('「' + h.text + '」'), 'ヘルプ文が臨床仕様にある: ' + h.text);
    (h.text.match(/\[S\d+\]/g) || []).forEach((tag) => assert.ok(h.refs.includes(tag.slice(1, -1))));
  });
  data.PRODUCT_GENERAL_NOTES.forEach((t) => assert.ok(spec.includes('- ' + t), t));
});

test('TARGETS: 9.1・9.2・9.3 の基準名・内容・出典・確度が臨床仕様の表と一致', () => {
  const T = data.TARGETS;
  const s91 = specSection('9.1');
  assert.ok(s91.heading.endsWith(T.primary.title));
  assert.ok(s91.body.includes('相対: ' + T.primary.relative.criteria + ' → 「' + T.primary.relative.template.replace('{x}', '{値}') + '」 [S4][S22][S13]'));
  assert.ok(s91.body.includes('絶対: ' + T.primary.absolute.criteria + ' [S4][S22][S13]'));
  assert.equal(T.primary.targetTemplate, undefined);   // 大きい方の1行まとめは出さない（9.1、2026-12-02）
  assert.ok(s91.body.includes('「' + T.primary.absoluteCaveat + '」'), '絶対値の注記');
  assert.ok(s91.body.includes('「' + T.primary.aboveReferenceTemplate.replace('{x}', '{値}') + '」'), '上回る注記');
  assert.equal(T.primary.source.confidence, '高');
  assert.ok(s91.body.includes(T.primary.source.note), 'RENOVATE の食い違いの注記');
  assert.ok(s91.body.includes('「' + T.primary.relative.missing + '」'));
  assert.equal(T.primary.absolute.value, 5.5);
  assert.equal(T.primary.absolute.text, '> 5.5 mm²');
  assert.deepEqual(T.primary.source.refs, ['S4', 'S22', 'S13']);

  // 9.2 の表: | 基準 | 内容 | 計算して出す値 | 出典・確度 |
  const rows92 = specSection('9.2').body.split('\n').filter((l) => l.startsWith('|')).slice(2)
    .map((l) => l.split('|').slice(1, -1).map((c) => c.trim()));
  assert.equal(rows92.length, 4);
  assert.deepEqual(T.others.map((o) => o.id), ['ultimate', 'optivus', 'ivus-xpl', 'cvit-2025']);
  T.others.forEach((o, i) => {
    assert.equal(o.name, rows92[i][0]);
    assert.equal(o.criteria, rows92[i][1]);
    const refs = (rows92[i][3].match(/S\d+/g) || []);
    assert.deepEqual(o.source.refs, refs, o.id);
    assert.ok(rows92[i][3].endsWith(o.source.confidence), o.id + ' の確度');
  });
  assert.equal(T.others[0].valueLabel, rows92[0][2]);
  assert.equal(T.others[2].valueLabel, rows92[2][2]);
  assert.equal(rows92[3][2], '—');
  assert.equal(T.others[3].valueLabel, null);
  assert.ok(rows92[1][1].includes(T.others[1].conditionLong + ': MSA > ' + T.others[1].valueLabelLong));
  assert.ok(rows92[1][1].includes(T.others[1].conditionShort + ': MSA > ' + T.others[1].valueLabelShort));

  // 9.3 の表: | 基準 | 値 | 出典・確度 |
  const rows93 = specSection('9.3').body.split('\n').filter((l) => l.startsWith('|')).slice(2)
    .map((l) => l.split('|').slice(1, -1).map((c) => c.trim()));
  assert.equal(rows93.length, 4);
  assert.equal(T.lm.length, 4);
  T.lm.forEach((o, i) => {
    assert.equal(o.name, rows93[i][0]);
    assert.equal(o.valueText, rows93[i][1]);
    assert.deepEqual(o.source.refs, rows93[i][2].match(/S\d+/g), o.name);
    assert.equal(o.source.confidence, '高');
    assert.ok(rows93[i][2].includes('高'));
    if (o.note !== null) assert.ok(rows93[i][2].includes(o.note), o.name + ' の注記');
  });
  assert.equal(T.lm.filter((o) => o.note !== null).length, 1);
});

test('定数は凍結されていて書き換えられない', () => {
  assert.ok(Object.isFrozen(data));
  assert.ok(Object.isFrozen(data.PRODUCTS));
  assert.ok(Object.isFrozen(data.PRODUCTS[0].sizes[0].lengths));
  assert.ok(Object.isFrozen(data.MESSAGES.E1.refs));
  assert.throws(() => { data.PRODUCTS[0].sizes[0].limit = 9; }, TypeError);
});

// ---- 製品の取り出し ----------------------------------------------------

test('getProduct / listProducts', () => {
  assert.equal(data.getProduct('generic', null), data.GENERIC_PRODUCT);
  assert.equal(data.getProduct('xience-skypoint', null), data.PRODUCTS[0]);
  assert.equal(data.getProduct('orsiro-mission'), data.PRODUCTS[5]);
  assert.equal(data.getProduct('custom', null), null);
  assert.equal(data.getProduct('custom'), null);
  assert.equal(data.getProduct('nope', null), null);
  assert.equal(data.getProduct(undefined, null), null);
  assert.equal(data.getProduct('constructor', null), null);
  const custom = data.normalizeCustomProduct({ name: '院内', diameters: '3.0', lengths: '18', limits: {} }).product;
  assert.equal(data.getProduct('custom', custom), custom);
  assert.equal(data.listProducts(null).length, 6);
  assert.equal(data.listProducts().length, 6);
  const list = data.listProducts(custom);
  assert.equal(list.length, 7);
  assert.equal(list[6], custom);
  assert.deepEqual(list.slice(0, 6), data.PRODUCTS);
});

// ---- 数値の読み取り ----------------------------------------------------

test('parseDecimal: 0.01 単位の整数にする（全角・カンマ小数・空白・丸め）', () => {
  const p = data.parseDecimal;
  assert.deepEqual(p('3.2'), { status: 'ok', hundredths: 320 });
  assert.deepEqual(p('３．２'), { status: 'ok', hundredths: 320 });
  assert.deepEqual(p('3,2'), { status: 'ok', hundredths: 320 });
  assert.deepEqual(p(' 3 . 2 '), { status: 'ok', hundredths: 320 });
  assert.deepEqual(p('3.245'), { status: 'ok', hundredths: 325 });
  assert.deepEqual(p('1.005'), { status: 'ok', hundredths: 101 });
  assert.deepEqual(p(''), { status: 'empty', hundredths: null });
  assert.deepEqual(p(null), { status: 'empty', hundredths: null });
  assert.deepEqual(p('abc'), { status: 'invalid', hundredths: null });
  assert.deepEqual(p('-3'), { status: 'negative', hundredths: -300 });
  assert.deepEqual(p(3.2), { status: 'ok', hundredths: 320 });
});

// ---- カスタム製品（7.8） -----------------------------------------------

test('normalizeCustomProduct: 正しい入力は Product になる（重複除去・昇順・確度「施設設定」）', () => {
  const r = data.normalizeCustomProduct({
    name: '  院内採用品  ',
    diameters: '3.0, 2.5 2.25, 3.00、２．７５',
    lengths: [18, 12, '23', 12],
    limits: { '2.25': '3.5', '3': 4.25, '2.5': '' }
  });
  assert.equal(r.ok, true);
  assert.deepEqual(r.product, {
    id: 'custom',
    kind: 'custom',
    name: '院内採用品',
    maker: null,
    sizes: [
      { d: 2.25, lengths: [12, 18, 23], limit: 3.5 },
      { d: 2.5, lengths: [12, 18, 23], limit: null },
      { d: 2.75, lengths: [12, 18, 23], limit: null },
      { d: 3, lengths: [12, 18, 23], limit: 4.25 }
    ],
    confidence: '施設設定',
    confidenceNote: null,
    sources: [],
    notes: []
  });
  assert.ok(spec.includes('確度は「施設設定」と表示する'));
});

test('normalizeCustomProduct: 径・長さは範囲の端を含み、範囲外は拒否', () => {
  const base = { name: 'A', diameters: '3.0', lengths: '18', limits: {} };
  const fields = (raw) => {
    const r = data.normalizeCustomProduct(Object.assign({}, base, raw));
    return r.ok ? [] : r.errors.map((e) => e.field);
  };
  assert.deepEqual(fields({ diameters: '1.0 7.0' }), []);
  assert.deepEqual(fields({ diameters: '0.99' }), ['diameters']);
  assert.deepEqual(fields({ diameters: '7.01' }), ['diameters']);
  assert.deepEqual(fields({ diameters: '3.0, -2.5' }), ['diameters']);
  assert.deepEqual(fields({ diameters: '3.0, 0' }), ['diameters']);
  assert.deepEqual(fields({ diameters: '3.0, abc' }), ['diameters']);
  assert.deepEqual(fields({ diameters: '' }), ['diameters']);
  assert.deepEqual(fields({ diameters: [] }), ['diameters']);
  assert.deepEqual(fields({ diameters: undefined }), ['diameters']);
  assert.deepEqual(fields({ lengths: '1 150' }), []);
  assert.deepEqual(fields({ lengths: '0.99' }), ['lengths']);
  assert.deepEqual(fields({ lengths: '150.01' }), ['lengths']);
  assert.deepEqual(fields({ lengths: '18, x' }), ['lengths']);
  assert.deepEqual(fields({ lengths: '' }), ['lengths']);
  assert.deepEqual(fields({ lengths: null }), ['lengths']);
  assert.deepEqual(fields({ diameters: '9', lengths: '' }), ['diameters', 'lengths']);
});

test('normalizeCustomProduct: 拡張限界は入力したものだけ「その径以上」（未満は拒否）', () => {
  const make = (limits) => data.normalizeCustomProduct({ name: 'A', diameters: '2.5 3.0', lengths: '18', limits });
  assert.equal(make({ '3.0': '3.0' }).product.sizes[1].limit, 3);          // 径と等しい値は可
  assert.equal(make({ '3.00': '４．２５' }).product.sizes[1].limit, 4.25);
  assert.equal(make({ '3.0': '' }).product.sizes[1].limit, null);          // 未入力
  assert.equal(make({ '3.0': null }).product.sizes[1].limit, null);
  assert.equal(make(undefined).product.sizes[0].limit, null);
  assert.equal(make({ '9.9': '1.0' }).ok, true);                           // 径のリストにない欄は使わない
  const below = make({ '3.0': '2.99' });
  assert.equal(below.ok, false);
  assert.deepEqual(below.errors.map((e) => e.field), ['limits']);
  assert.ok(below.errors[0].text.includes('3.00'));
  assert.equal(make({ '2.5': 'abc' }).ok, false);
  assert.equal(make({ '2.5': '-4' }).ok, false);
  assert.equal(make({ '2.5': '0' }).ok, false);
  assert.equal(make({ '2.5': {} }).ok, false);
  assert.equal(make({ '2.5': '2.4', '3.0': '2.9' }).errors.length, 2);
});

test('normalizeCustomProduct: 名前は前後の空白を除いて 1〜30 文字', () => {
  const make = (name) => data.normalizeCustomProduct({ name, diameters: '3.0', lengths: '18', limits: {} });
  assert.equal(make('A').ok, true);
  assert.equal(make('あ'.repeat(30)).ok, true);
  assert.equal(make('　' + 'あ'.repeat(30) + '  ').product.name, 'あ'.repeat(30));
  assert.deepEqual(make('あ'.repeat(31)).errors.map((e) => e.field), ['name']);
  assert.deepEqual(make('').errors.map((e) => e.field), ['name']);
  assert.deepEqual(make('   ').errors.map((e) => e.field), ['name']);
  assert.deepEqual(make(undefined).errors.map((e) => e.field), ['name']);
  assert.deepEqual(make(123).errors.map((e) => e.field), ['name']);
  assert.equal(make('<b>院内</b>').product.name, '<b>院内</b>');   // エスケープは画面側で行う
  make('').errors.forEach((e) => assert.equal(typeof e.text, 'string'));
});

test('normalizeCustomProduct: 保存済みの Product を通すと同じ Product が返る（読み込み時の再検証）', () => {
  const first = data.normalizeCustomProduct({ name: '院内', diameters: '2.5 3.0 3.5', lengths: '12 18 23', limits: { '3.5': '5' } });
  assert.equal(first.ok, true);
  const again = data.normalizeCustomProduct(JSON.parse(JSON.stringify(first.product)));
  assert.equal(again.ok, true);
  assert.deepEqual(again.product, first.product);
  // 径ごとに長さが違う・拡張限界が径未満・径が範囲外の Product は通らない
  const broken1 = JSON.parse(JSON.stringify(first.product));
  broken1.sizes[1].lengths = [12];
  assert.equal(data.normalizeCustomProduct(broken1).ok, false);
  const broken2 = JSON.parse(JSON.stringify(first.product));
  broken2.sizes[0].limit = 2;
  assert.equal(data.normalizeCustomProduct(broken2).ok, false);
  const broken3 = JSON.parse(JSON.stringify(first.product));
  broken3.sizes[0].d = 0.5;
  assert.equal(data.normalizeCustomProduct(broken3).ok, false);
  assert.equal(data.normalizeCustomProduct({ name: 'x', sizes: [] }).ok, false);
});

test('normalizeCustomProduct: でたらめな入力でも例外を出さず ok: false を返す', () => {
  const throwing = {};
  Object.defineProperty(throwing, 'name', { get() { throw new Error('boom'); }, enumerable: true });
  [null, undefined, 0, 'x', [], {}, { sizes: [null, 5, 'x'] }, { sizes: 'x' }, { name: {}, diameters: {}, lengths: {}, limits: 'x' },
    { name: 'a', diameters: [[1]], lengths: [{}] }, throwing].forEach((raw) => {
    let r;
    assert.doesNotThrow(() => { r = data.normalizeCustomProduct(raw); });
    assert.equal(r.ok, false);
    assert.ok(Array.isArray(r.errors));
  });
});

// ---- モジュールの形 ----------------------------------------------------

function stripComments(text) {
  return text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '$1');
}

test('DOM・保存・時刻・乱数に触れず、import/export を使わない', () => {
  const code = stripComments(source);
  ['document', 'localStorage', 'sessionStorage', 'navigator', 'Date', 'Math.random', 'setTimeout', 'fetch('].forEach((word) => {
    assert.ok(!code.includes(word), word + ' を使わない');
  });
  assert.doesNotMatch(code, /^\s*(import|export)\s/m);
  // window は末尾の登録の1行と、IIFE の引数だけ
  const windowLines = code.split('\n').filter((l) => l.includes('window'));
  assert.equal(windowLines.length, 2);
  assert.ok(windowLines[0].includes('window.PCI.data = api'));
  assert.ok(windowLines[1].includes("typeof window !== 'undefined' ? window : this"));
});

test('ブラウザ（classic script）では window.PCI.data に登録される', () => {
  const sandbox = { window: {} };
  vm.runInNewContext(source, sandbox);
  assert.equal(sandbox.window.PCI.data.APP_VERSION, '1.0.0');
  assert.equal(sandbox.window.PCI.data.PRODUCTS.length, 6);
  // 既にある PCI を壊さない
  const sandbox2 = { window: { PCI: { other: 1 } } };
  vm.runInNewContext(source, sandbox2);
  assert.equal(sandbox2.window.PCI.other, 1);
  assert.equal(typeof sandbox2.window.PCI.data.getProduct, 'function');
});

// ---- 出典の番号 --------------------------------------------------------

test('refs と文中の [S番号] は、すべて出典一覧（設計書 4.2 の 21 件）にある番号', () => {
  const known = ['S1', 'S4', 'S5', 'S6', 'S8', 'S10', 'S11', 'S12', 'S13', 'S14', 'S15', 'S16', 'S17', 'S18', 'S22', 'S23', 'S25', 'S28', 'S29', 'S30', 'S33'];
  const refs = [];
  const tags = [];
  (function walk(value, key) {
    if (typeof value === 'string') {
      (value.match(/\[S\d+\]/g) || []).forEach((t) => tags.push(t.slice(1, -1)));
    } else if (Array.isArray(value)) {
      if (key === 'refs') value.forEach((r) => refs.push(r));
      value.forEach((v) => walk(v, null));
    } else if (value && typeof value === 'object') {
      Object.keys(value).forEach((k) => walk(value[k], k));
    }
  })(data, null);
  assert.ok(refs.length > 30, 'refs を拾えている');
  assert.ok(tags.length >= 5, '文中の印を拾えている');
  refs.concat(tags).forEach((id) => assert.ok(known.includes(id), id + ' は出典一覧にある'));
});
