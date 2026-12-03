/*
 * ビルド・外部参照ゼロの検査・アイコン・manifest・確認用サーバのテスト（設計書 10章 #6）。
 *   /usr/local/bin/node --test tests/build.test.js
 * 一時ファイルは os.tmpdir() に作り、作業フォルダには何も残さない。
 */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const zlib = require('node:zlib');
const { spawnSync } = require('node:child_process');
const { builtinModules } = require('node:module');

const ROOT = path.join(__dirname, '..');
const BUILD_JS = path.join(ROOT, 'scripts', 'build.js');
const { build, verifyHtml, verifyDist } = require('../scripts/build.js');
const icons = require('../scripts/make-icons.js');
const serve = require('../scripts/serve.js');

const MANIFEST_TEXT = fs.readFileSync(path.join(ROOT, 'src', 'pwa', 'manifest.webmanifest'), 'utf8');
const SVG_NS = 'http://www.w3.org/2000/svg';
const ICON_SIZES = { 'icon-192.png': 192, 'icon-512.png': 512, 'apple-touch-icon.png': 180, 'icon-maskable-512.png': 512 };

// ───────────────────────── 小さなテスト用 src ─────────────────────────

const tmpRoots = [];
test.after(() => {
  tmpRoots.forEach((dir) => fs.rmSync(dir, { recursive: true, force: true }));
});

function tmpDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pci-build-test-'));
  tmpRoots.push(dir);
  return dir;
}

// 設計書 6.1 の head を持つ最小の index.html。head・body に追加の HTML を差し込める
function indexHtml(extra) {
  const e = extra || {};
  return [
    '<!DOCTYPE html>',
    '<html lang="ja">',
    '<head>',
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">',
    '<meta name="color-scheme" content="light">',
    '<title>ステント先生</title>',
    '<link rel="manifest" href="manifest.webmanifest">',
    '<link rel="apple-touch-icon" href="icons/apple-touch-icon.png">',
    '<link rel="icon" href="icons/icon-192.png">',
    '<link rel="stylesheet" href="css/app.css">',
    e.head || '',
    '</head>',
    '<body>',
    '<!-- 画面の骨組み -->',
    '<nav><a href="#input">入力</a> <a href="#result">結果</a></nav>',
    '<input type="text" inputmode="decimal" autocomplete="off" data-field="lesionLength">',
    '<p>版 <span id="build">__PCI_BUILD_ID__</span></p>',
    e.body || '',
    '<script src="js/a.js"></script>',
    '<script src="js/b.js"></script>',
    '</body>',
    '</html>',
    ''
  ].join('\n');
}

const BASE_FILES = {
  'index.html': indexHtml(),
  'css/app.css': 'body { margin: 0; }\n.plaque { fill: url(#plaque); }\n',
  'js/a.js': "window.PCI = window.PCI || {};\nwindow.PCI.a = 'MARK_A';\n",
  'js/b.js': "window.PCI.b = 'MARK_B';\n",
  'pwa/manifest.webmanifest': MANIFEST_TEXT
};

function writeFiles(dir, files) {
  Object.keys(files).forEach((rel) => {
    if (files[rel] === null) return;
    const file = path.join(dir, rel);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, files[rel]);
  });
}

function project(overrides) {
  const root = tmpDir();
  const srcDir = path.join(root, 'src');
  const outDir = path.join(root, 'dist');
  writeFiles(srcDir, Object.assign({}, BASE_FILES, overrides || {}));
  return { root, srcDir, outDir };
}

function run(overrides) {
  const p = project(overrides);
  const logs = [];
  const result = build({ srcDir: p.srcDir, outDir: p.outDir, log: (m) => logs.push(m) });
  const indexFile = path.join(p.outDir, 'index.html');
  const html = fs.existsSync(indexFile) ? fs.readFileSync(indexFile, 'utf8') : null;
  return Object.assign(p, { result, logs, html });
}

function rulesOf(violations) {
  return violations.map((v) => v.rule);
}

function assertOk(result) {
  assert.deepEqual(result.violations, []);
  assert.equal(result.ok, true);
}

function assertViolates(result, rule) {
  assert.equal(result.ok, false);
  assert.ok(rulesOf(result.violations).includes(rule),
    rule + ' の違反が出るはず: ' + JSON.stringify(result.violations));
  result.violations.forEach((v) => {
    assert.equal(typeof v.rule, 'string');
    assert.equal(typeof v.detail, 'string');
  });
}

function count(text, needle) {
  return text.split(needle).length - 1;
}

// ───────────────────────── ビルド（2.2） ─────────────────────────

test('正常な src は1ファイルにまとまり、検査を通る', () => {
  const r = run();
  assertOk(r.result);
  assert.match(r.result.buildId, /^[0-9a-f]{8}$/);
  assert.ok(!/<script[^>]*\ssrc/i.test(r.html), '<script src が残っていない');
  assert.ok(!/<link[^>]*rel="stylesheet"/i.test(r.html), '<link rel="stylesheet" が残っていない');
  assert.ok(!r.html.includes('type="module"'));
  // CSS と JS が書かれた順のまま埋め込まれている
  assert.ok(r.html.includes('<style>\nbody { margin: 0; }'));
  const a = r.html.indexOf("window.PCI.a = 'MARK_A';");
  const b = r.html.indexOf("window.PCI.b = 'MARK_B';");
  assert.ok(a > 0 && b > a, 'a.js → b.js の順');
  assert.ok(r.html.indexOf('<style>') < a);
  assert.equal(count(r.html, '<script>'), 2);
  // ビルド ID の置き換え
  assert.ok(!r.html.includes('__PCI_BUILD_ID__'));
  assert.ok(r.html.includes('<span id="build">' + r.result.buildId + '</span>'));
  // 許可リストの3つの参照はそのまま残る
  assert.ok(r.html.includes('<link rel="manifest" href="manifest.webmanifest">'));
  assert.ok(r.html.includes('<link rel="apple-touch-icon" href="icons/apple-touch-icon.png">'));
  assert.ok(r.html.includes('<link rel="icon" href="icons/icon-192.png">'));
  // dist の中身
  assert.equal(fs.readFileSync(path.join(r.outDir, 'manifest.webmanifest'), 'utf8'), MANIFEST_TEXT);
  Object.keys(ICON_SIZES).forEach((name) => {
    assert.ok(fs.existsSync(path.join(r.outDir, 'icons', name)), name);
  });
});

test('埋め込んだ JS の </script> と <!--、CSS の </style> がエスケープされる', () => {
  const r = run({
    'js/a.js': "var s1 = '</script>'; var s2 = '</SCRIPT >'; var s3 = '<!-- x -->';\n",
    'css/app.css': '.x::after { content: "</style>"; }\n.y::after { content: "</STYLE>"; }\n'
  });
  assertOk(r.result);
  assert.ok(r.html.includes("var s1 = '<\\/script>'; var s2 = '<\\/SCRIPT >'; var s3 = '<\\!-- x -->';"));
  assert.ok(r.html.includes('content: "<\\/style>"'));
  assert.ok(r.html.includes('content: "<\\/STYLE>"'));
  assert.equal(count(r.html.toLowerCase(), '</script'), 2, '終了タグは埋め込んだ2つ分だけ');
  assert.equal(count(r.html.toLowerCase(), '</style'), 1);
});

test('ビルド ID は埋め込んだ CSS と JS で決まり、2回ビルドして同じ内容になる', () => {
  const files = {
    'pwa/sw.js': "var CACHE = 'pci-assistant-__PCI_CACHE_VERSION__';\n"
  };
  const first = run(files);
  const second = run(files);
  assertOk(first.result);
  assertOk(second.result);
  assert.equal(first.result.buildId, second.result.buildId);
  const iconPaths = Object.keys(ICON_SIZES).map((name) => 'icons/' + name);
  ['index.html', 'manifest.webmanifest', 'sw.js', ...iconPaths].forEach((rel) => {
    assert.ok(fs.readFileSync(path.join(first.outDir, rel)).equals(fs.readFileSync(path.join(second.outDir, rel))), rel);
  });
  // 同じフォルダへもう一度ビルドしても変わらない
  const before = fs.readFileSync(path.join(first.outDir, 'index.html'));
  const again = build({ srcDir: first.srcDir, outDir: first.outDir, log: () => {} });
  assertOk(again);
  assert.ok(before.equals(fs.readFileSync(path.join(first.outDir, 'index.html'))));
  // ソースが変わればビルド ID も変わる
  const changed = run({ 'js/b.js': "window.PCI.b = 'MARK_B2';\n" });
  assert.notEqual(changed.result.buildId, first.result.buildId);
});

test('sw.js がなくても成功し、あれば版が置き換わる', () => {
  const without = run();
  assertOk(without.result);
  assert.ok(without.logs.includes('PWA: sw.js なし'));
  assert.ok(!fs.existsSync(path.join(without.outDir, 'sw.js')));

  const sw = "var CACHE = 'pci-assistant-__PCI_CACHE_VERSION__';\nvar V = '__PCI_CACHE_VERSION__';\n";
  const noData = run({ 'pwa/sw.js': sw });
  assertOk(noData.result);
  assert.ok(!noData.logs.includes('PWA: sw.js なし'));
  const v0 = '0.0.0-' + noData.result.buildId;
  assert.equal(fs.readFileSync(path.join(noData.outDir, 'sw.js'), 'utf8'),
    "var CACHE = 'pci-assistant-" + v0 + "';\nvar V = '" + v0 + "';\n");

  const withData = run({
    'pwa/sw.js': sw,
    'js/data.js': "module.exports = { APP_VERSION: '1.2.3', PRODUCTS: [], NC_SOURCE: { url: null } };\n"
  });
  assertOk(withData.result);
  assert.ok(fs.readFileSync(path.join(withData.outDir, 'sw.js'), 'utf8')
    .includes("'pci-assistant-1.2.3-" + withData.result.buildId + "'"));

  // sw.js を src から消してビルドし直すと、前の dist/sw.js は残らない
  fs.rmSync(path.join(noData.srcDir, 'pwa', 'sw.js'));
  assertOk(build({ srcDir: noData.srcDir, outDir: noData.outDir, log: () => {} }));
  assert.ok(!fs.existsSync(path.join(noData.outDir, 'sw.js')));
});

test('dist/sw.js の検査: importScripts・http(s) の URL は違反', () => {
  assertViolates(run({ 'pwa/sw.js': "importScripts('other.js');\n" }).result, 'DIST');
  assertViolates(run({ 'pwa/sw.js': "var u = 'https://example.com/';\n" }).result, 'DIST');
});

test('data.js・knowledge.js があれば、その URL だけが表示専用 URL として通る（2回目のビルドで古い内容を使わない）', () => {
  const urlA = 'https://www.pmda.go.jp/example/A_01_05';
  const urlB = 'https://doi.org/10.1000/example-b';
  const urlK = 'https://pubmed.ncbi.nlm.nih.gov/00000001/';
  const urlNc = 'https://www.pmda.go.jp/example/NC_01';
  const dataJs = (url) => [
    '(function () {',
    "  var api = { APP_VERSION: '1.0.0',",
    "    PRODUCTS: [{ id: 'p', sources: [{ label: 'x', url: '" + url + "' }, { label: 'y', url: null }] }],",
    "    NC_SOURCE: { label: 'nc', url: '" + urlNc + "' } };",
    "  if (typeof window !== 'undefined') { window.PCI = window.PCI || {}; window.PCI.data = api; }",
    "  if (typeof module !== 'undefined' && module.exports) module.exports = api;",
    '})();',
    ''
  ].join('\n');
  const knowledgeJs = [
    '(function () {',
    "  var api = { SOURCES: [{ id: 'S1', urls: ['" + urlK + "'] }, { id: 'S2', urls: [] }] };",
    "  if (typeof window !== 'undefined') { window.PCI = window.PCI || {}; window.PCI.knowledge = api; }",
    "  if (typeof module !== 'undefined' && module.exports) module.exports = api;",
    '})();',
    ''
  ].join('\n');
  const withScripts = indexHtml().replace('<script src="js/a.js">',
    '<script src="js/data.js"></script>\n<script src="js/knowledge.js"></script>\n<script src="js/a.js">');
  const p = project({
    'index.html': withScripts,
    'js/data.js': dataJs(urlA),
    'js/knowledge.js': knowledgeJs,
    'js/a.js': "var ns = '" + SVG_NS + "';\n"
  });
  const opts = { srcDir: p.srcDir, outDir: p.outDir, log: () => {} };
  assertOk(build(opts));

  // data.js の URL を A から B に書き換える → B が通る（古い require キャッシュなら B は一覧になく失敗する）
  fs.writeFileSync(path.join(p.srcDir, 'js', 'data.js'), dataJs(urlB));
  assertOk(build(opts));

  // 一覧から消えた A をほかのファイルが持っていれば違反（古いキャッシュなら通ってしまう）
  fs.writeFileSync(path.join(p.srcDir, 'js', 'a.js'), "var old = '" + urlA + "';\n");
  const stale = build(opts);
  assertViolates(stale, 'V6');
  assert.ok(stale.violations.some((v) => v.rule === 'V6' && v.detail.includes(urlA)));

  // 一覧の URL の一部や、続きを足した URL は別の URL として違反
  fs.writeFileSync(path.join(p.srcDir, 'js', 'a.js'), "var x = '" + urlB + "/extra';\n");
  assertViolates(build(opts), 'V6');

  // verifyDist は srcDir を渡すと同じ集合で検査する
  fs.writeFileSync(path.join(p.srcDir, 'js', 'a.js'), "var ok = '" + urlK + "';\n");
  assertOk(build(opts));
  assert.deepEqual(verifyDist(p.outDir, { srcDir: p.srcDir }), []);
  assert.ok(rulesOf(verifyDist(p.outDir)).includes('V6'), '集合を渡さなければ SVG の名前空間だけ');
});

test('data.js が読み込めない・index.html がない・埋め込むファイルがないときは失敗する', () => {
  assertViolates(run({ 'js/data.js': 'this is not javascript (\n' }).result, 'BUILD');
  assertViolates(run({ 'js/data.js': 'module.exports = {};\n' }).result, 'BUILD');
  assertViolates(run({ 'index.html': null }).result, 'BUILD');
  assertViolates(run({ 'js/b.js': null }).result, 'BUILD');
  assertViolates(run({ 'css/app.css': null }).result, 'BUILD');
  assertViolates(run({ 'pwa/manifest.webmanifest': null }).result, 'BUILD');
  const p = project();
  assertViolates(build({ srcDir: p.srcDir, outDir: p.srcDir, log: () => {} }), 'BUILD');
  assert.equal(fs.readFileSync(path.join(p.srcDir, 'index.html'), 'utf8'), BASE_FILES['index.html'], 'ソースを上書きしない');
});

// ───────────────────────── 検査（2.3）: ビルドを通した違反パターン ─────────────────────────

const VIOLATING_SOURCES = [
  { name: '外部の <script src="https://…">', rule: 'V2',
    files: { 'index.html': indexHtml({ body: '<script src="https://cdn.example.com/lib.js"></script>' }) } },
  { name: '<img src>', rule: 'V1',
    files: { 'index.html': indexHtml({ body: '<img src="photo.png" alt="">' }) } },
  { name: 'CSS の @import', rule: 'V5',
    files: { 'css/app.css': '@import "other.css";\nbody { margin: 0; }\n' } },
  { name: 'CSS の url(http…)', rule: 'V5',
    files: { 'css/app.css': 'body { background: url(http://example.com/bg.png); }\n' } },
  { name: 'JS の fetch(', rule: 'V3',
    files: { 'js/a.js': "fetch('data.json');\n" } },
  { name: '許可リスト外の href（相対パス）', rule: 'V1',
    files: { 'index.html': indexHtml({ body: '<a href="page2.html">次へ</a>' }) } },
  { name: '許可リスト外の href（外部サイト）', rule: 'V1',
    files: { 'index.html': indexHtml({ body: '<a href="https://example.com/">外部</a>' }) } },
  { name: '許可リスト外の <link href>', rule: 'V1',
    files: { 'index.html': indexHtml({ head: '<link rel="icon" href="icons/icon-512.png">' }) } },
  { name: '一覧にない URL 文字列（JS）', rule: 'V6',
    files: { 'js/a.js': "var u = 'https://example.com/unlisted';\n" } },
  { name: '一覧にない URL 文字列（本文）', rule: 'V6',
    files: { 'index.html': indexHtml({ body: '<p>参考: http://example.org/page</p>' }) } },
  { name: '<script type="module">', rule: 'V2',
    files: { 'index.html': indexHtml().replace('<script src="js/a.js">', '<script type="module" src="js/a.js">') } },
  { name: 'src の外を指す <script src>', rule: 'V2',
    files: { 'index.html': indexHtml({ body: '<script src="../outside.js"></script>' }) } }
];

VIOLATING_SOURCES.forEach((c) => {
  test('違反: ' + c.name + ' → ' + c.rule, () => {
    assertViolates(run(c.files).result, c.rule);
  });
});

test('外部の <script src> は V1・V2・V6 のすべてに当たる', () => {
  const r = run({ 'index.html': indexHtml({ body: '<script src="https://cdn.example.com/lib.js"></script>' }) });
  ['V1', 'V2', 'V6'].forEach((rule) => assertViolates(r.result, rule));
});

test('通る: 許可リストの3参照、serviceWorker.register(\'sw.js\')、# と data: の参照、refetch(', () => {
  const r = run({
    'index.html': indexHtml({
      body: '<svg viewBox="0 0 10 10" role="img"><title>図</title><defs><pattern id="pt"></pattern></defs>' +
        '<rect width="10" height="10" fill="url(#pt)"/><use href="#pt"/></svg>\n<form action="#"></form>'
    }),
    'css/app.css': '.a { fill: url(#plaque); }\n.b { background: url(data:image/png;base64,AAAA); }\n',
    'js/a.js': [
      "var NS = '" + SVG_NS + "';",
      'function refetch(x) { return x; }',
      'refetch(1);',
      "var link = '<a href=\"#result\">結果</a>' + '<a href=\\'#input\\'>入力</a>';",
      "var svg = '<svg xmlns=\"" + SVG_NS + "\"><rect fill=\"url(#p)\"/></svg>';",
      "var el = document.createElement('div');",
      "var g = document.createElementNS(NS, 'g');",
      'if (location.href === NS) { el.dataset.src = g; }',
      "if ('serviceWorker' in navigator && location.protocol === 'https:') {",
      "  navigator.serviceWorker.register('sw.js').catch(function () {});",
      '}',
      ''
    ].join('\n')
  });
  assertOk(r.result);
  assert.ok(r.html.includes("navigator.serviceWorker.register('sw.js')"));
});

// ───────────────────────── 検査（2.3）: verifyHtml を直接 ─────────────────────────

function page(extra) {
  const e = extra || {};
  return '<!DOCTYPE html>\n<html lang="ja">\n<head>\n<meta charset="utf-8">\n<title>t</title>\n' +
    '<style>\n' + (e.css || 'body{margin:0}') + '\n</style>\n' + (e.head || '') + '\n</head>\n<body>\n' +
    (e.body || '<p>本文</p>') + '\n<script>\n' + (e.js || 'var a = 1;') + '\n</script>\n</body>\n</html>\n';
}

function assertHtmlViolates(html, rule, options) {
  const violations = verifyHtml(html, options);
  assert.ok(rulesOf(violations).includes(rule),
    rule + ' の違反が出るはず: ' + JSON.stringify(violations) + '\n' + html);
}

test('verifyHtml: 違反のない HTML は空の配列を返す', () => {
  assert.deepEqual(verifyHtml(page()), []);
});

test('V1: 対象の属性は # で始まる値か許可リストの完全一致だけ', () => {
  const bad = [
    '<img src="icons/icon-512.png">',
    '<img src="./icons/icon-192.png">',
    '<img src=photo.png>',
    "<img src='//example.com/a.png'>",
    '<img srcset="a.png 2x">',
    '<img srcset="#a 1x, b.png 2x">',
    '<a href="">空</a>',
    '<a href=" #x">前に空白</a>',
    '<a href="javascript:void(0)">x</a>',
    '<a HREF="other.html">大文字の属性名</a>',
    '<a href="#x" ping="log">x</a>',
    '<form action="send"></form>',
    '<button formaction="send">x</button>',
    '<video poster="p.png"></video>',
    '<table background="bg.png"></table>',
    '<svg><use xlink:href="sprite.svg#a"/></svg>',
    '<html manifest="app.appcache">',
    '<div data="x.bin"></div>',
    '<link rel="manifest" href="manifest.webmanifest?v=1">'
  ];
  bad.forEach((body) => assertHtmlViolates(page({ body }), 'V1'));

  const good = [
    '<a href="#">先頭</a><a href="#result">結果</a>',
    '<img src="icons/icon-192.png" alt=""><img src="icons/apple-touch-icon.png" alt="">',
    '<input type="text" data-field="prox.lumen.area" data-src="x" data-href="y">',
    '<svg><use href="#a"/><use xlink:href="#b"/></svg>',
    '<form action="#"></form>'
  ];
  good.forEach((body) => assert.deepEqual(verifyHtml(page({ body })), [], body));
});

test('V2: 禁止要素と <script> の src / type="module"', () => {
  const bad = [
    '<iframe></iframe>',
    '<IFRAME srcdoc="x"></IFRAME>',
    '<object></object>',
    '<embed>',
    '<frame>',
    '<script src="js/a.js"></script>',
    '<script type="module">var x = 1;</script>',
    '<script type=" Module ">var x = 1;</script>'
  ];
  bad.forEach((body) => assertHtmlViolates(page({ body }), 'V2'));
  assertHtmlViolates(page({ head: '<base href="#">' }), 'V2');
  assertHtmlViolates(page({ head: '<base target="_blank">' }), 'V2');
  assertHtmlViolates(page({ head: '<meta http-equiv="refresh" content="0">' }), 'V2');
  assertHtmlViolates(page({ head: '<meta content="5" HTTP-EQUIV="Refresh">' }), 'V2');
});

test('V2: 検査の読み方がブラウザとずれうる形は違反（読み飛ばしで検査を抜けさせない）', () => {
  const bad = [
    '<noscript><img src="#x"></noscript>',
    '<svg><foreignObject></foreignObject></svg>',
    '<svg><script>var a = 1;</script></svg>',
    '<svg><style>.a{}</style></svg>',
    '<svg><title>図 <b>x</b></title></svg>',
    '<math></math>',
    '<textarea><p>x</p></textarea>',
    '<!-- 閉じていないコメント',
    '<div class="閉じていないタグ'
  ];
  bad.forEach((body) => assertHtmlViolates(page({ body }), 'V2'));
  // コメントや <textarea> の中に隠しても、その後ろのタグは検査される
  assertHtmlViolates(page({ body: '<!-- <script> --><img src="a.png">' }), 'V1');
  assertHtmlViolates(page({ body: '<textarea>x</textarea><img src="a.png">' }), 'V1');
  assertHtmlViolates('<title>t</title><img src="a.png">', 'V1');
  // コメントの中は検査の対象外（ただし URL・url(・@import はファイル全体で見る）
  assert.deepEqual(verifyHtml(page({ body: '<!-- <img src="a.png"> -->' })), []);
  assertHtmlViolates(page({ body: '<!-- https://example.com/ -->' }), 'V6');
});

test('V3: スクリプトの禁止語（単語の境界つき）', () => {
  const bad = [
    "fetch('x.json');",
    'window.fetch ("x.json");',
    'var f = window.fetch;',
    'var x = new XMLHttpRequest();',
    "var ws = new WebSocket('x');",
    "var es = new EventSource('x');",
    "navigator.sendBeacon('x', 'y');",
    "importScripts('x.js');",
    "import('./x.js');",
    "import ('./x.js');"
  ];
  bad.forEach((js) => assertHtmlViolates(page({ js }), 'V3'));
  const good = [
    'function refetch(x) { return x; } refetch(1);',
    'var prefetched = 1; var fetchedAt = 2; var important = 3;',
    'var o = { reimport: function () {} }; o.reimport();'
  ];
  good.forEach((js) => assert.deepEqual(verifyHtml(page({ js })), [], js));
  // on… 属性の中身もスクリプトとして検査する
  assertHtmlViolates(page({ body: '<button onclick="fetch(\'x\')">x</button>' }), 'V3');
});

test('V3: createElement の引数', () => {
  const bad = [
    "document.createElement('script');",
    'document.createElement("img");',
    "document.createElement( 'IFRAME' );",
    "document.createElement('link');",
    "document.createElement('object');",
    "document.createElement('embed');",
    "document.createElement('audio');",
    "document.createElement('video');",
    "document.createElement('source');",
    'document.createElement(tagName);',
    "document.createElement('scr' + 'ipt');",
    'var make = document.createElement;',
    "document.createElementNS(NS, 'image');",
    "document.createElementNS('" + SVG_NS + "', 'script');",
    'document.createElementNS(NS, name);'
  ];
  bad.forEach((js) => assertHtmlViolates(page({ js }), 'V3'));
  const good = [
    "document.createElement('div'); document.createElement(\"span\");",
    "document.createElementNS(NS, 'g'); document.createElementNS('" + SVG_NS + "', 'rect');"
  ];
  good.forEach((js) => assert.deepEqual(verifyHtml(page({ js })), [], js));
});

test('V3: 属性の形の src / srcset / href', () => {
  const bad = [
    "var h = '<img src=\"a.png\">';",
    'var h = "<img src=\'a.png\'>";',
    'var h = "<img src=\\"a.png\\">";',
    "var h = '<img srcset=\"a.png 2x\">';",
    'var h = "<img srcset=\'a.png 2x\'>";',
    "img.src = 'a.png';",
    "var h = '<a href=\"page.html\">x</a>';",
    'var h = "<a href=\'page.html\'>x</a>";',
    "var h = '<a href=' + u + '>x</a>';",
    'location.href = next;',
    "var c = '<!-- x -->';"
  ];
  bad.forEach((js) => assertHtmlViolates(page({ js }), 'V3'));
  const good = [
    "var h = '<a href=\"#input\">x</a>' + \"<a href='#result'>y</a>\" + \"<a href=\\\"#k\\\">z</a>\";",
    "var u = '<use xlink:href=\"#p\"/>';",
    'if (location.href === a || b.href == c) { d(); }',
    'var srcList = [1]; var n = srcList.length; if (o.src === n) { d(); }'
  ];
  good.forEach((js) => assert.deepEqual(verifyHtml(page({ js })), [], js));
});

test('V4: Service Worker の登録は serviceWorker.register(\'sw.js\') だけ', () => {
  const good = [
    "navigator.serviceWorker.register('sw.js');",
    'navigator.serviceWorker.register("sw.js").catch(function () {});',
    "if ('serviceWorker' in navigator) { navigator.serviceWorker.register( 'sw.js' ); }"
  ];
  good.forEach((js) => assert.deepEqual(verifyHtml(page({ js })), [], js));
  const bad = [
    "navigator.serviceWorker.register('other.js');",
    "navigator.serviceWorker.register('./sw.js');",
    "navigator.serviceWorker.register('/sw.js');",
    'navigator.serviceWorker.register(swUrl);',
    "navigator.serviceWorker.register('sw.js', { scope: '/' });",
    "navigator.serviceWorker.register('sw' + '.js');",
    "var c = navigator.serviceWorker; c.register('sw.js');"
  ];
  bad.forEach((js) => assertHtmlViolates(page({ js }), 'V4'));
});

test('V5: url( の直後は # か data: だけ、@import なし（ファイル全体）', () => {
  const badCss = [
    'body { background: url(bg.png); }',
    'body { background: url("bg.png"); }',
    "body { background: url( 'bg.png' ); }",
    'body { background: URL(//example.com/bg.png); }',
    'body { background: url("#a"); }',
    '@font-face { font-family: x; src: url(font.woff2); }',
    '@import url(#x);',
    '@IMPORT "a.css";'
  ];
  badCss.forEach((css) => assertHtmlViolates(page({ css }), 'V5'));
  assertHtmlViolates(page({ body: '<p style="background:url(bg.png)">x</p>' }), 'V5');
  assertHtmlViolates(page({ js: "el.style.background = 'url(' + name + ')';" }), 'V5');
  assertHtmlViolates(page({ js: "var css = '@import \"a.css\"';" }), 'V5');
  const good = [
    '.a { fill: url(#plaque); } .b { background: url(data:image/png;base64,AAAA); } .c { mask: URL(#m); }'
  ];
  good.forEach((css) => assert.deepEqual(verifyHtml(page({ css })), [], css));
  assert.deepEqual(verifyHtml(page({ js: 'function formatUrl(u) { return u; } formatUrl(1);' })), []);
});

test('V6: URL の文字列は表示専用 URL の集合に完全一致するものだけ', () => {
  const listed = 'https://www.pmda.go.jp/example/1';
  const js = "var u = '" + listed + "'; var ns = '" + SVG_NS + "';";
  assert.deepEqual(verifyHtml(page({ js }), { allowedUrls: [listed] }), []);
  assert.deepEqual(verifyHtml(page({ js }), { allowedUrls: new Set([listed]) }), []);
  assertHtmlViolates(page({ js }), 'V6'); // 集合を渡さなければ SVG の名前空間だけ
  assertHtmlViolates(page({ js: "var u = '" + listed + "/2';" }), 'V6', { allowedUrls: [listed] });
  assertHtmlViolates(page({ js: "var u = 'HTTPS://www.pmda.go.jp/example/1';" }), 'V6', { allowedUrls: [listed] });
  assertHtmlViolates(page({ body: '<p>http://example.com/</p>' }), 'V6', { allowedUrls: [listed] });
  assertHtmlViolates(page({ css: '/* https://example.com/x.css */' }), 'V6');
  assertHtmlViolates(page({ head: '<meta property="og:image" content="https://example.com/a.png">' }), 'V6');
  assert.deepEqual(verifyHtml(page({ body: '<svg xmlns="' + SVG_NS + '"></svg>' })), []);
});

test('V7: __PCI_BUILD_ID__ が残っていれば違反', () => {
  assertHtmlViolates(page({ body: '<p>__PCI_BUILD_ID__</p>' }), 'V7');
  assertHtmlViolates(page({ js: "var id = '__PCI_BUILD_ID__';" }), 'V7');
});

// ───────────────────────── verifyDist ─────────────────────────

test('verifyDist: manifest・アイコン・sw.js の検査', () => {
  const r = run({ 'pwa/sw.js': "var CACHE = 'pci-assistant-__PCI_CACHE_VERSION__';\n" });
  assertOk(r.result);
  assert.deepEqual(verifyDist(r.outDir), []);

  const manifestFile = path.join(r.outDir, 'manifest.webmanifest');
  const good = fs.readFileSync(manifestFile, 'utf8');
  const withManifest = (change) => {
    const m = JSON.parse(good);
    change(m);
    fs.writeFileSync(manifestFile, JSON.stringify(m));
    const violations = verifyDist(r.outDir);
    fs.writeFileSync(manifestFile, good);
    return violations;
  };
  assert.ok(withManifest((m) => { m.start_url = '/'; }).length > 0);
  assert.ok(withManifest((m) => { m.scope = '/app/'; }).length > 0);
  assert.ok(withManifest((m) => { delete m.start_url; }).length > 0);
  assert.ok(withManifest((m) => { m.icons[0].src = 'https://example.com/icon.png'; }).length > 0);
  fs.writeFileSync(manifestFile, '{ これは JSON ではない');
  assert.ok(verifyDist(r.outDir).length > 0);
  fs.writeFileSync(manifestFile, good);
  assert.deepEqual(verifyDist(r.outDir), []);

  const swFile = path.join(r.outDir, 'sw.js');
  const sw = fs.readFileSync(swFile, 'utf8');
  fs.writeFileSync(swFile, "var CACHE = '__PCI_CACHE_VERSION__';\n");
  assert.ok(verifyDist(r.outDir).some((v) => v.detail.includes('__PCI_CACHE_VERSION__')));
  fs.writeFileSync(swFile, sw);

  Object.keys(ICON_SIZES).forEach((name) => {
    const file = path.join(r.outDir, 'icons', name);
    const bytes = fs.readFileSync(file);
    fs.rmSync(file);
    assert.ok(verifyDist(r.outDir).some((v) => v.detail.includes(name)), name + ' がないと違反');
    fs.writeFileSync(file, bytes);
  });
  assert.deepEqual(verifyDist(r.outDir), []);

  fs.rmSync(path.join(r.outDir, 'index.html'));
  assert.ok(verifyDist(r.outDir).length > 0);
});

// ───────────────────────── コマンドライン ─────────────────────────

test('CLI: 成功は終了コード 0、違反があれば一覧を出して終了コード 1', () => {
  const okProject = project();
  const ok = spawnSync(process.execPath, [BUILD_JS, '--src', okProject.srcDir, '--out', okProject.outDir], { encoding: 'utf8' });
  assert.equal(ok.status, 0, ok.stderr);
  assert.match(ok.stdout, /PWA: sw\.js なし/);
  assert.match(ok.stdout, /ビルド成功/);
  assert.ok(fs.existsSync(path.join(okProject.outDir, 'index.html')));

  const ngProject = project({ 'js/a.js': "fetch('x.json');\nvar u = 'https://example.com/a';\n" });
  const ng = spawnSync(process.execPath, [BUILD_JS, '--src', ngProject.srcDir, '--out', ngProject.outDir], { encoding: 'utf8' });
  assert.equal(ng.status, 1);
  assert.match(ng.stderr, /ビルド失敗/);
  assert.match(ng.stderr, /\[V3\]/);
  assert.match(ng.stderr, /\[V6\]/);
});

test('CLI の既定は srcDir = src、outDir = dist（作業フォルダ直下）', () => {
  const source = fs.readFileSync(BUILD_JS, 'utf8');
  assert.match(source, /DEFAULT_SRC = path\.join\(__dirname, '\.\.', 'src'\)/);
  assert.match(source, /DEFAULT_OUT = path\.join\(__dirname, '\.\.', 'dist'\)/);
});

test('npm の依存なし: scripts は Node 標準モジュールと scripts 内のファイルだけを読み込む', () => {
  ['build.js', 'make-icons.js', 'serve.js'].forEach((name) => {
    const source = fs.readFileSync(path.join(ROOT, 'scripts', name), 'utf8');
    const required = Array.from(source.matchAll(/require\(\s*'([^']+)'\s*\)/g), (m) => m[1]);
    assert.ok(required.length > 0, name);
    required.forEach((id) => {
      const ok = builtinModules.includes(id.replace(/^node:/, '')) || id === './make-icons.js';
      assert.ok(ok, name + ' が ' + id + ' を読み込んでいる');
    });
  });
  assert.ok(!fs.existsSync(path.join(ROOT, 'package.json')), 'package.json を作らない');
  assert.ok(!fs.existsSync(path.join(ROOT, 'node_modules')), 'node_modules を作らない');
});

// ───────────────────────── アイコン ─────────────────────────

function readPng(buffer) {
  assert.ok(buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])), 'PNG のシグネチャ');
  const chunks = [];
  let p = 8;
  while (p < buffer.length) {
    const length = buffer.readUInt32BE(p);
    const type = buffer.toString('ascii', p + 4, p + 8);
    const data = buffer.subarray(p + 8, p + 8 + length);
    assert.equal(buffer.readUInt32BE(p + 8 + length), zlib.crc32(buffer.subarray(p + 4, p + 8 + length)), type + ' の CRC');
    chunks.push({ type, data });
    p += 12 + length;
  }
  assert.equal(p, buffer.length);
  assert.equal(chunks[0].type, 'IHDR');
  assert.equal(chunks[chunks.length - 1].type, 'IEND');
  const ihdr = chunks[0].data;
  const width = ihdr.readUInt32BE(0);
  const height = ihdr.readUInt32BE(4);
  const raw = zlib.inflateSync(Buffer.concat(chunks.filter((c) => c.type === 'IDAT').map((c) => c.data)));
  // 行ごとのフィルタ（0〜4）を解いて RGB の画素にする（PNG の仕様どおり）
  const stride = width * 3;
  const rgb = Buffer.alloc(stride * height);
  const paeth = (a, b, c) => {
    const q = a + b - c;
    const pa = Math.abs(q - a);
    const pb = Math.abs(q - b);
    const pc = Math.abs(q - c);
    return (pa <= pb && pa <= pc) ? a : (pb <= pc ? b : c);
  };
  if (ihdr[9] === 2 && raw.length === height * (stride + 1)) {
    for (let y = 0; y < height; y++) {
      const filter = raw[y * (stride + 1)];
      assert.ok(filter <= 4, '行のフィルタは 0〜4');
      for (let i = 0; i < stride; i++) {
        const a = i >= 3 ? rgb[y * stride + i - 3] : 0;
        const b = y > 0 ? rgb[(y - 1) * stride + i] : 0;
        const c = (i >= 3 && y > 0) ? rgb[(y - 1) * stride + i - 3] : 0;
        let v = raw[y * (stride + 1) + 1 + i];
        if (filter === 1) v += a;
        else if (filter === 2) v += b;
        else if (filter === 3) v += (a + b) >> 1;
        else if (filter === 4) v += paeth(a, b, c);
        rgb[y * stride + i] = v & 255;
      }
    }
  }
  return { width, height, bitDepth: ihdr[8], colorType: ihdr[9], raw, rgb };
}

test('アイコン4つ: 元画像（assets/icon-source.png）から作り、黒い縁を消し、maskable は安全領域に収める', () => {
  const r = run();
  assertOk(r.result);
  assert.deepEqual(icons.ICONS.map((i) => [i.file, i.size]), Object.entries(ICON_SIZES));
  // 元画像は 8 ビット RGB の正方形の PNG（色の情報・メタデータの付属チャンクなし）
  const source = readPng(fs.readFileSync(icons.SOURCE));
  assert.equal(source.colorType, 2);
  assert.equal(source.width, source.height);
  const luminance = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  // 絵と文字の画素（暗いか、彩度が高い）。背景の水色と文字のまわりの白いぼかしは含まない
  const isContent = (c) => luminance(c) < 170 || (Math.max(...c) - Math.min(...c) > 90 && luminance(c) < 215);
  for (const [name, size] of Object.entries(ICON_SIZES)) {
    const maskable = name === 'icon-maskable-512.png';
    const buffer = fs.readFileSync(path.join(r.outDir, 'icons', name));
    const png = readPng(buffer);
    assert.equal(png.width, size, name);
    assert.equal(png.height, size, name);
    assert.equal(png.bitDepth, 8);
    assert.equal(png.colorType, 2, '透過なしの RGB（iOS のホーム画面で黒く抜けない）');
    assert.equal(png.raw.length, size * (size * 3 + 1));
    const pixel = (x, y) => Array.from(png.rgb.subarray((y * size + x) * 3, (y * size + x) * 3 + 3));
    // 黒い縁と角が残っていない: 外周2画素はどこも明るい水色（青 ≥ 赤）
    for (let i = 0; i < size; i++) {
      for (const [x, y] of [[i, 0], [i, 1], [i, size - 1], [i, size - 2], [0, i], [1, i], [size - 1, i], [size - 2, i]]) {
        const c = pixel(x, y);
        if (!(luminance(c) > 200 && c[2] >= c[0])) assert.fail(name + ' の外周に背景でない色: ' + x + ', ' + y + ' ' + c);
      }
    }
    // 絵と文字がある（暗い画素がそれなりにある）
    let dark = 0;
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (luminance(pixel(x, y)) < 100) dark++;
    assert.ok(dark > size * size * (maskable ? 0.02 : 0.04), name + ' に絵と文字がある');
    // maskable: 絵と文字は中心から半径 40% の安全領域の内側
    if (maskable) {
      const limit = size * 0.4;
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          if (!isContent(pixel(x, y))) continue;
          const d = Math.hypot(x + 0.5 - size / 2, y + 0.5 - size / 2);
          if (d > limit) assert.fail(name + ' の安全領域の外に絵か文字がある: ' + x + ', ' + y);
        }
      }
    }
    // 何度作っても同じ
    const rendered = maskable ? icons.renderIcon(size, { maskable: true }) : icons.renderIcon(size);
    assert.ok(buffer.equals(rendered), name + ' は毎回同じ内容');
  }
});

test('アイコン: PNG の読み書きは往復で同じ画素になり、PNG でないものは読まない', () => {
  // encodePng ↔ decodePng の往復（行ごとのフィルタを選んでも画素は変わらない）
  const w = 37;
  const h = 23;
  const rgb = Buffer.alloc(w * h * 3);
  for (let i = 0; i < rgb.length; i++) rgb[i] = (i * 37 + (i >> 5) * 11) & 255;
  const decoded = icons.decodePng(icons.encodePng(w, h, rgb));
  assert.equal(decoded.width, w);
  assert.equal(decoded.height, h);
  assert.ok(Buffer.from(decoded.rgb).equals(rgb));
  assert.throws(() => icons.decodePng(Buffer.from('not a png')), /PNG/);
});

// ───────────────────────── manifest ─────────────────────────

test('manifest: 名前・start_url・scope・display・lang・アイコン', () => {
  const m = JSON.parse(MANIFEST_TEXT);
  assert.equal(m.name, 'ステント先生');
  assert.equal(m.short_name, 'ステント先生');
  assert.equal(m.start_url, './');
  assert.equal(m.scope, './');
  assert.equal(m.display, 'standalone');
  assert.equal(m.lang, 'ja');
  assert.deepEqual(m.icons, [
    { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
    { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
    { src: 'icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
  ]);
  assert.ok(!/https?:\/\//.test(MANIFEST_TEXT), '外部の URL を含まない');
});

// ───────────────────────── 確認用サーバ ─────────────────────────

function request(port, requestPath, method) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path: requestPath, method: method || 'GET' }, (res) => {
      const parts = [];
      res.on('data', (d) => parts.push(d));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(parts) }));
    });
    req.on('error', reject);
    req.end();
  });
}

test('serve.js: dist を配信し、dist の外は 404', async () => {
  const r = run({ 'pwa/sw.js': "var CACHE = 'pci-assistant-__PCI_CACHE_VERSION__';\n" });
  assertOk(r.result);
  // dist の外（1つ上と、さらに上）に置いたファイルは返してはいけない
  fs.writeFileSync(path.join(r.root, 'secret.txt'), 'SECRET');
  fs.writeFileSync(path.join(r.srcDir, 'secret.txt'), 'SECRET');

  const server = serve.createServer(r.outDir);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  try {
    const indexBytes = fs.readFileSync(path.join(r.outDir, 'index.html'));
    const root = await request(port, '/');
    const index = await request(port, '/index.html');
    assert.equal(root.status, 200);
    assert.equal(index.status, 200);
    assert.ok(root.body.equals(indexBytes));
    assert.ok(index.body.equals(indexBytes), '/ と /index.html は同じ内容');
    assert.equal(root.headers['content-type'], 'text/html; charset=utf-8');
    assert.equal(index.headers['content-type'], 'text/html; charset=utf-8');
    assert.ok((await request(port, '/?source=pwa')).body.equals(indexBytes), 'クエリつきでも同じ');

    const manifest = await request(port, '/manifest.webmanifest');
    assert.equal(manifest.status, 200);
    assert.equal(manifest.headers['content-type'], 'application/manifest+json');
    assert.equal(manifest.body.toString('utf8'), MANIFEST_TEXT);

    const sw = await request(port, '/sw.js');
    assert.equal(sw.status, 200);
    assert.equal(sw.headers['content-type'], 'text/javascript');

    const icon = await request(port, '/icons/icon-192.png');
    assert.equal(icon.status, 200);
    assert.equal(icon.headers['content-type'], 'image/png');
    assert.ok(icon.body.equals(fs.readFileSync(path.join(r.outDir, 'icons', 'icon-192.png'))));

    const head = await request(port, '/index.html', 'HEAD');
    assert.equal(head.status, 200);
    assert.equal(head.body.length, 0);
    assert.equal(Number(head.headers['content-length']), indexBytes.length);

    const outside = [
      '/../secret.txt',
      '/../src/secret.txt',
      '/%2e%2e/secret.txt',
      '/%2E%2E/secret.txt',
      '/..%2fsecret.txt',
      '/..%2Fsrc%2Fsecret.txt',
      '/icons/../../secret.txt',
      '/icons/%2e%2e/%2e%2e/secret.txt',
      '/icons/..%5c..%5csecret.txt',
      '/%252e%252e/secret.txt',
      '//secret.txt',
      '/.%2e/secret.txt',
      '/icons/../index.html',
      '/%00',
      '/%zz'
    ];
    for (const p of outside) {
      const res = await request(port, p);
      assert.equal(res.status, 404, p);
      assert.ok(!res.body.includes('SECRET'), p);
    }
    for (const p of ['/nothing.html', '/icons', '/icons/', '/index.html/']) {
      assert.equal((await request(port, p)).status, 404, p);
    }
    assert.equal((await request(port, '/index.html', 'POST')).status, 405);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('serve.js: 既定のポートは 8765、環境変数 PORT で変えられる', () => {
  assert.equal(serve.DEFAULT_PORT, 8765);
  assert.equal(serve.resolvePort({}), 8765);
  assert.equal(serve.resolvePort({ PORT: '9000' }), 9000);
  assert.equal(serve.resolvePort({ PORT: 'abc' }), 8765);
  assert.equal(serve.resolvePort({ PORT: '0' }), 8765);
  assert.equal(serve.contentTypeFor('a/b/manifest.webmanifest'), 'application/manifest+json');
  assert.equal(serve.contentTypeFor('sw.js'), 'text/javascript');
  assert.equal(serve.contentTypeFor('icon.PNG'), 'image/png');
  assert.equal(serve.contentTypeFor('index.html'), 'text/html; charset=utf-8');
});
