'use strict';
// Service Worker（src/pwa/sw.js）のテスト。vm で読み込み、偽の self・caches・fetch で動きを確かめる。
// 実行: /usr/local/bin/node --test tests/sw.test.js

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const SW_SRC = path.join(ROOT, 'src', 'pwa', 'sw.js');
const SCOPE = 'https://example.test/app/';
const VERSION = '1.0.0-test0001';
const CNAME = 'pci-assistant-' + encodeURIComponent('/app/') + '-' + VERSION;   // 置き場所ごとのキャッシュ名

// ---- 偽の CacheStorage ----
function makeCaches() {
  const stores = new Map();   // name -> Map(key -> Response)
  function keyOf(req) { return typeof req === 'string' ? req : req.url; }
  function cacheFor(name) {
    if (!stores.has(name)) stores.set(name, new Map());
    const m = stores.get(name);
    return {
      put: async (req, res) => { m.set(keyOf(req), res); },
      match: async (req) => { const r = m.get(keyOf(req)); return r ? r.clone() : undefined; }
    };
  }
  return {
    stores,
    api: {
      open: async (name) => cacheFor(name),
      keys: async () => Array.from(stores.keys()),
      delete: async (name) => stores.delete(name)
    }
  };
}

// 転送（redirect）を経た応答の代わり。Node の Response は redirected を立てられないので形だけ持つ
function redirectedResponse(body) {
  return {
    ok: true, status: 200, statusText: 'OK', type: 'basic', redirected: true, headers: new Headers(),
    blob: async () => new Blob([body]), clone() { return redirectedResponse(body); }
  };
}

// opts.handler(url, req) で応答を決められる（既定は 200 の 'net:' + url）
function loadSw(opts) {
  const o = opts || {};
  const code = fs.readFileSync(SW_SRC, 'utf8').split('__PCI_CACHE_VERSION__').join(VERSION);
  const handlers = {};
  const caches = makeCaches();
  const calls = { fetch: [], skipWaiting: 0, claim: 0 };
  const self = {
    location: { href: SCOPE + 'sw.js', origin: new URL(SCOPE).origin },
    registration: { scope: SCOPE },
    addEventListener: (type, fn) => { handlers[type] = fn; },
    skipWaiting: async () => { calls.skipWaiting += 1; },
    clients: { claim: async () => { calls.claim += 1; } }
  };
  const fakeFetch = async (req) => {
    const url = typeof req === 'string' ? req : req.url;
    calls.fetch.push({ url, cache: typeof req === 'string' ? undefined : req.cache, mode: typeof req === 'string' ? undefined : req.mode });
    if (o.offline) throw new TypeError('network down');
    if (o.handler) return o.handler(url, req);
    return new Response('net:' + url, { status: 200 });
  };
  const context = vm.createContext({ self, caches: caches.api, fetch: fakeFetch, Request, Response, URL, Headers, Blob, Promise, console });
  vm.runInContext(code, context, { filename: 'sw.js' });
  return { handlers, caches, calls };
}

function dispatchFetch(sw, request) {
  let responded = null;
  const pending = [];
  sw.handlers.fetch({ request, respondWith: (p) => { responded = p; }, waitUntil: (p) => { pending.push(p); } });
  return { responded, settle: async () => { const r = responded ? await responded : null; await Promise.all(pending); return r; } };
}

async function runLifecycle(sw, type) {
  const pending = [];
  sw.handlers[type]({ waitUntil: (p) => pending.push(p) });
  return Promise.all(pending);
}

// Node の Request は mode: 'navigate' を作れないので、必要な属性だけを持つ形で渡す
function navRequest(url) { return { url, method: 'GET', mode: 'navigate' }; }

test('ソースに版の印があり、外部 URL・importScripts を含まない', () => {
  const code = fs.readFileSync(SW_SRC, 'utf8');
  assert.ok(code.includes("CACHE_PREFIX = 'pci-assistant-'"));
  assert.ok(code.includes("VERSION = '__PCI_CACHE_VERSION__'"));
  assert.ok(!/importScripts/.test(code));
  assert.ok(!/https?:\/\//.test(code));
});

test('install: 入口・manifest・アイコンを取り込み、skipWaiting する（HTTP キャッシュを使わず取り直す）', async () => {
  const sw = loadSw();
  await runLifecycle(sw, 'install');
  const store = sw.caches.stores.get(CNAME);
  assert.ok(store, 'キャッシュ名は pci-assistant-<置き場所>-<版>');
  const precache = ['index.html', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png',
    'icons/apple-touch-icon.png', 'icons/icon-maskable-512.png'];
  for (const p of precache) {
    assert.ok(store.has(SCOPE + p), p);
  }
  assert.equal(sw.calls.skipWaiting, 1);
  assert.ok(sw.calls.fetch.every((c) => c.cache === 'reload'));
});

test('install: 入口ページが転送されて返っても、中身を作り直して保存する', async () => {
  const sw = loadSw({ handler: (url) => (url === SCOPE + 'index.html' ? redirectedResponse('moved:' + url) : new Response('net:' + url)) });
  await runLifecycle(sw, 'install');
  const hit = sw.caches.stores.get(CNAME).get(SCOPE + 'index.html');
  assert.ok(hit);
  assert.equal(hit.redirected, false);
  assert.equal(await hit.text(), 'moved:' + SCOPE + 'index.html');
});

test('install: 入口ページを保存できなければインストールを失敗させ、前の版を残す', async () => {
  const sw = loadSw({ handler: (url) => (url === SCOPE + 'index.html' ? new Response('down', { status: 503 }) : new Response('net:' + url)) });
  await assert.rejects(runLifecycle(sw, 'install'));
  assert.equal(sw.calls.skipWaiting, 0);
});

test('install: maskable アイコンを取得できなくても入口ページを保存する', async () => {
  const icon = SCOPE + 'icons/icon-maskable-512.png';
  const sw = loadSw({ handler: (url) => (url === icon ? new Response('missing', { status: 404 }) : new Response('net:' + url)) });
  await runLifecycle(sw, 'install');
  const store = sw.caches.stores.get(CNAME);
  assert.ok(store.has(SCOPE + 'index.html'));
  assert.ok(!store.has(icon));
  assert.equal(sw.calls.skipWaiting, 1);
});

test('activate: 同じ置き場所の古い版だけを消し、別の置き場所・ほかのアプリのキャッシュは残す', async () => {
  const sw = loadSw();
  const oldSame = 'pci-assistant-' + encodeURIComponent('/app/') + '-0.9.0-old00000';
  const otherPlace = 'pci-assistant-' + encodeURIComponent('/app-test/') + '-1.0.0-other000';
  for (const n of [oldSame, CNAME, otherPlace, 'other-app']) await sw.caches.api.open(n);
  await runLifecycle(sw, 'activate');
  assert.deepEqual((await sw.caches.api.keys()).sort(), [CNAME, otherPlace, 'other-app'].sort());
  assert.equal(sw.calls.claim, 1);
});

test('通信できるとき: ネットワークの新しい応答を返し、キャッシュを更新する', async () => {
  const sw = loadSw();
  const res = await dispatchFetch(sw, new Request(SCOPE + 'icons/icon-192.png')).settle();
  assert.equal(await res.text(), 'net:' + SCOPE + 'icons/icon-192.png');
  assert.ok(sw.caches.stores.get(CNAME).has(SCOPE + 'icons/icon-192.png'));
});

test('入口ページはナビゲーションでも HTTP キャッシュに頼らず（no-cache）index.html を取り直す', async () => {
  const sw = loadSw();
  await dispatchFetch(sw, navRequest(SCOPE)).settle();
  const last = sw.calls.fetch[sw.calls.fetch.length - 1];
  assert.equal(last.url, SCOPE + 'index.html');
  assert.equal(last.cache, 'no-cache', '古い版を出さないため');
  assert.ok(sw.caches.stores.get(CNAME).has(SCOPE + 'index.html'), '入口ページは index.html のキーで保存');
});

test('転送を経た入口ページ（/index.html → /）は、中身だけの応答に作り直して返し、保存する', async () => {
  const sw = loadSw({ handler: (url) => (url === SCOPE + 'index.html' ? redirectedResponse('page-from-root') : new Response('net:' + url)) });
  const res = await dispatchFetch(sw, navRequest(SCOPE + 'index.html')).settle();
  assert.equal(res.redirected, false, 'ナビゲーションに返せる形');
  assert.equal(await res.text(), 'page-from-root');
  const saved = sw.caches.stores.get(CNAME).get(SCOPE + 'index.html');
  assert.ok(saved);
  assert.equal(await saved.text(), 'page-from-root');
});

test('ナビゲーション以外で入口ページを取りに来たときは cache: no-cache で確かめる', async () => {
  const sw = loadSw();
  await dispatchFetch(sw, new Request(SCOPE + 'index.html')).settle();
  const last = sw.calls.fetch[sw.calls.fetch.length - 1];
  assert.equal(last.url, SCOPE + 'index.html');
  assert.equal(last.cache, 'no-cache');
});

test('通信できないとき: キャッシュを返す。`/` で保存したものが `/index.html`・クエリ付きでも返る', async () => {
  const online = loadSw();
  await dispatchFetch(online, navRequest(SCOPE)).settle();
  const store = online.caches.stores.get(CNAME);
  assert.equal(store.size, 1, '入口ページは1つのエントリだけ');

  const offline = loadSw({ offline: true });
  offline.caches.stores.set(CNAME, store);
  for (const req of [navRequest(SCOPE), navRequest(SCOPE + 'index.html'), navRequest(SCOPE + '?x=1'), new Request(SCOPE + 'index.html')]) {
    const res = await dispatchFetch(offline, req).settle();
    assert.equal(res.status, 200, req.url);
    assert.equal(await res.text(), 'net:' + SCOPE + 'index.html', req.url);
  }
});

test('サーバ障害（5xx）のときは、手元に版があればそれを返す。なければサーバの応答', async () => {
  const sw = loadSw({ handler: () => new Response('maintenance', { status: 503 }) });
  const empty = await dispatchFetch(sw, new Request(SCOPE + 'icons/icon-512.png')).settle();
  assert.equal(empty.status, 503);
  const store = new Map([[SCOPE + 'icons/icon-512.png', new Response('cached-icon')]]);
  sw.caches.stores.set(CNAME, store);
  const hit = await dispatchFetch(sw, new Request(SCOPE + 'icons/icon-512.png')).settle();
  assert.equal(await hit.text(), 'cached-icon');
});

test('通信できず、キャッシュもないときはエラー応答', async () => {
  const sw = loadSw({ offline: true });
  const res = await dispatchFetch(sw, new Request(SCOPE + 'icons/icon-512.png')).settle();
  assert.equal(res.type, 'error');
});

test('扱わないもの: ほかのオリジン、GET 以外、置き場所の外、入口ページ以外へのナビゲーション', () => {
  const sw = loadSw();
  assert.equal(dispatchFetch(sw, new Request('https://other.test/x.js')).responded, null);
  assert.equal(dispatchFetch(sw, new Request(SCOPE + 'index.html', { method: 'POST', body: 'x' })).responded, null);
  assert.equal(dispatchFetch(sw, new Request('https://example.test/other/tool.js')).responded, null);
  assert.equal(dispatchFetch(sw, navRequest(SCOPE + 'other/page.html')).responded, null);
});

test('ビルド後の dist/sw.js は版が置き換わり、印が残らない', () => {
  const build = require(path.join(ROOT, 'scripts', 'build.js'));
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'pci-sw-'));
  try {
    const r = build.build({ srcDir: path.join(ROOT, 'src'), outDir: out, log: () => {} });
    assert.equal(r.ok, true, JSON.stringify(r.violations));
    const code = fs.readFileSync(path.join(out, 'sw.js'), 'utf8');
    assert.ok(!code.includes('__PCI_CACHE_VERSION__'));
    assert.match(code, /VERSION = '\d+\.\d+\.\d+-[0-9a-f]{8}'/);
  } finally {
    fs.rmSync(out, { recursive: true, force: true });
  }
});

test('画面側は file:// では登録しない（https か localhost のときだけ register を呼ぶ）', () => {
  const ui = fs.readFileSync(path.join(ROOT, 'src', 'js', 'ui.js'), 'utf8');
  assert.match(ui, /proto === 'https:' \|\| host === 'localhost' \|\| host === '127\.0\.0\.1'/);
  assert.equal((ui.match(/serviceWorker\.register\(/g) || []).length, 1);
  assert.match(ui, /serviceWorker\.register\('sw\.js'\)/);
});
