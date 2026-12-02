#!/usr/bin/env node
/*
 * dist を http://localhost:8765/ で配信する確認用サーバ（Node 標準の http だけ）。
 * PWA（ホーム画面への追加・Service Worker）の確認に使う。本番の公開には使わない。
 *
 *   /usr/local/bin/node scripts/serve.js            ポート 8765
 *   PORT=9000 /usr/local/bin/node scripts/serve.js   ポートを変える
 *
 * この Mac の中からだけ開ける（127.0.0.1 と ::1 で待ち受け、院内 LAN には公開しない）。
 */
'use strict';

const fs = require('fs');
const http = require('http');
const path = require('path');

const DEFAULT_PORT = 8765;
const DEFAULT_ROOT = path.join(__dirname, '..', 'dist');

const CONTENT_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8'
};

function contentTypeFor(file) {
  return CONTENT_TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream';
}

function resolvePort(env) {
  const port = Number((env || {}).PORT);
  return Number.isInteger(port) && port > 0 && port < 65536 ? port : DEFAULT_PORT;
}

// 要求された URL を rootDir の中のファイルに対応させる。rootDir の外を指す・ファイルがないときは null
function resolveFile(rootDir, requestUrl) {
  const rawPath = String(requestUrl).split(/[?#]/)[0];
  let decoded;
  try {
    decoded = decodeURIComponent(rawPath);
  } catch (e) {
    return null;
  }
  if (decoded.charAt(0) !== '/' || decoded.indexOf('\0') >= 0 || decoded.indexOf('\\') >= 0) return null;
  const segments = decoded === '/' ? ['index.html'] : decoded.slice(1).split('/');
  if (segments.some(function (s) { return s === '' || s === '.' || s === '..'; })) return null;
  try {
    // シンボリックリンクをたどった先も rootDir の中であること
    const root = fs.realpathSync(rootDir);
    const file = fs.realpathSync(path.join(root, segments.join(path.sep)));
    if (file.indexOf(root + path.sep) !== 0 || !fs.statSync(file).isFile()) return null;
    return file;
  } catch (e) {
    return null;
  }
}

function send(res, status, headers, body, headOnly) {
  res.writeHead(status, Object.assign({
    'Content-Length': body.length,
    'Cache-Control': 'no-cache',
    'X-Content-Type-Options': 'nosniff'
  }, headers));
  res.end(headOnly ? undefined : body);
}

function createHandler(rootDir) {
  return function (req, res) {
    const headOnly = req.method === 'HEAD';
    if (req.method !== 'GET' && !headOnly) {
      send(res, 405, { 'Content-Type': 'text/plain; charset=utf-8', Allow: 'GET, HEAD' }, Buffer.from('405 Method Not Allowed\n'));
      return;
    }
    const file = resolveFile(rootDir, req.url);
    let body = null;
    if (file) {
      try { body = fs.readFileSync(file); } catch (e) { body = null; }
    }
    if (body === null) {
      send(res, 404, { 'Content-Type': 'text/plain; charset=utf-8' }, Buffer.from('404 Not Found\n'), headOnly);
      return;
    }
    send(res, 200, { 'Content-Type': contentTypeFor(file) }, body, headOnly);
  };
}

function createServer(rootDir) {
  return http.createServer(createHandler(rootDir || DEFAULT_ROOT));
}

function main() {
  const port = resolvePort(process.env);
  if (!fs.existsSync(path.join(DEFAULT_ROOT, 'index.html'))) {
    console.error('dist/index.html がありません。先に /usr/local/bin/node scripts/build.js を実行してください。');
    process.exitCode = 1;
    return;
  }
  const server = createServer(DEFAULT_ROOT);
  server.on('error', function (e) {
    console.error('サーバを起動できません（ポート ' + port + '）: ' + e.message);
    process.exitCode = 1;
  });
  server.listen(port, '127.0.0.1', function () {
    console.log('http://localhost:' + port + '/ で dist を配信しています（Ctrl+C で終了）');
  });
  // localhost が IPv6（::1）に解決されるブラウザ向け。使えない環境では何もしない
  const server6 = createServer(DEFAULT_ROOT);
  server6.on('error', function () {});
  server6.listen(port, '::1');
}

if (require.main === module) main();

module.exports = {
  DEFAULT_PORT: DEFAULT_PORT,
  contentTypeFor: contentTypeFor,
  resolvePort: resolvePort,
  resolveFile: resolveFile,
  createHandler: createHandler,
  createServer: createServer
};
