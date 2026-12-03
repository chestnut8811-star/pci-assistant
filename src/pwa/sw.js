/* PCIアシスタント Service Worker（HTTPS / localhost でホスティングしたときだけ働く。file:// では登録しない）
 * 方針:
 *  - ネットワーク優先。通信できたら新しい応答を返してキャッシュを更新し、通信できないとき・サーバ障害（5xx）のときだけキャッシュを返す。
 *  - キャッシュ名に置き場所（スコープのパス）と版を入れる（ビルドが VERSION の印を「版-ビルドID」に置き換える）。
 *    activate で同じ置き場所の古い版だけを消す。同じオリジンの別の置き場所のキャッシュには触れない。
 *  - 入口ページは1つのエントリ（scope + index.html）にまとめる。`/`・`/index.html`（クエリは無視）はどちらも同じものを返す。
 *  - 入口ページは、ナビゲーションでも HTTP キャッシュに頼らず（no-cache）サーバに確かめる（古い版を出さないため）。
 *    転送（redirect）を経た応答はナビゲーションにそのまま返せないので、中身だけの応答に作り直して返す。
 *    入口ページ以外へのナビゲーションは扱わない。
 *  - 入口ページを保存できなかった版はインストールを失敗させ、前の版を残す。
 *  - 同じオリジンの GET だけを扱う。 */
'use strict';

var CACHE_PREFIX = 'pci-assistant-';
var VERSION = '__PCI_CACHE_VERSION__';
var ENTRY = 'index.html';
var PRECACHE = [
  'index.html',
  'manifest.webmanifest',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/apple-touch-icon.png',
  'icons/icon-maskable-512.png'
];

function scopeUrl() {
  if (self.registration && self.registration.scope) return self.registration.scope;
  return String(self.location.href).replace(/[^/]*$/, '');
}

function entryUrl() {
  return new URL(ENTRY, scopeUrl()).href;
}

// 置き場所ごとのキャッシュ名の頭（例 pci-assistant-%2Fpci%2F-）
function ownPrefix() {
  return CACHE_PREFIX + encodeURIComponent(new URL(scopeUrl()).pathname) + '-';
}

function cacheName() {
  return ownPrefix() + VERSION;
}

// 入口ページか（スコープそのもの・index.html。クエリとハッシュは見ない）
function isEntryUrl(url) {
  var bare = url.origin + url.pathname;
  return bare === scopeUrl() || bare === entryUrl();
}

function cacheable(response) {
  return !!response && response.ok && !response.redirected &&
    (response.type === 'basic' || response.type === 'default');
}

// 保存できる形にする。転送を経た応答は、ナビゲーションにそのまま返せないので中身だけの応答に作り直す
function storable(response) {
  if (!response || !response.ok) return Promise.resolve(null);
  if (!response.redirected) return Promise.resolve(cacheable(response) ? response : null);
  return response.blob().then(function (body) {
    return new Response(body, { status: response.status, statusText: response.statusText, headers: response.headers });
  });
}

function fromCache(key) {
  return caches.open(cacheName()).then(function (cache) { return cache.match(key); });
}

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(cacheName()).then(function (cache) {
      return Promise.all(PRECACHE.map(function (path) {
        var url = new URL(path, scopeUrl()).href;
        var required = path === ENTRY;
        return fetch(new Request(url, { cache: 'reload' })).then(storable).then(function (res) {
          if (res) return cache.put(url, res);
          if (required) throw new Error('entry page could not be stored');
          return undefined;
        }, function (err) {
          if (required) throw err;
          return undefined;
        });
      }));
    }).then(function () {
      return self.skipWaiting();
    })
  );
});

self.addEventListener('activate', function (event) {
  var keep = cacheName();
  var prefix = ownPrefix();
  event.waitUntil(
    caches.keys().then(function (names) {
      return Promise.all(names.filter(function (name) {
        return name.indexOf(prefix) === 0 && name !== keep;
      }).map(function (name) {
        return caches.delete(name);
      }));
    }).then(function () {
      return self.clients.claim();
    })
  );
});

self.addEventListener('fetch', function (event) {
  var request = event.request;
  if (request.method !== 'GET') return;
  var url;
  try { url = new URL(request.url); } catch (e) { return; }
  if (url.origin !== self.location.origin) return;
  if (url.href.indexOf(scopeUrl()) !== 0) return;

  var isNavigation = request.mode === 'navigate';
  var entry = isEntryUrl(url);
  // 入口ページ以外へのナビゲーション（同じ置き場所にある別のページなど）は扱わない
  if (isNavigation && !entry) return;

  var key = entry ? entryUrl() : url.origin + url.pathname;
  // 入口ページは（ナビゲーションでも）HTTP キャッシュに頼らずサーバに確かめる
  var networkRequest = entry ? new Request(key, { cache: 'no-cache', credentials: 'same-origin' }) : request;
  var save = function (copy) {
    var saving = caches.open(cacheName()).then(function (cache) { return cache.put(key, copy); }).catch(function () { return undefined; });
    try { event.waitUntil(saving); } catch (e) { /* 延命できなくても保存は続く */ }
  };

  event.respondWith(
    fetch(networkRequest).then(function (response) {
      if (response && response.status >= 500) {
        // サーバの障害中は、手元に版があればそれを返す
        return fromCache(key).then(function (hit) { return hit || response; });
      }
      if (entry && response && response.ok && response.redirected) {
        // 転送を経た入口ページ（例 /index.html → /）は、中身だけの応答に作り直して返し、保存もする
        return storable(response).then(function (clean) {
          if (!clean) return response;
          save(clean.clone());
          return clean;
        });
      }
      if (cacheable(response)) save(response.clone());
      return response;
    }).catch(function () {
      return fromCache(key).then(function (hit) {
        return hit || Response.error();
      });
    })
  );
});
