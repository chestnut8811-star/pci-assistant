#!/usr/bin/env node
/*
 * PCIアシスタントのビルド（設計書 2.2）と、外部参照ゼロの検査（設計書 2.3）。
 *
 *   /usr/local/bin/node scripts/build.js                 src → dist
 *   /usr/local/bin/node scripts/build.js --src A --out B  フォルダを指定（テスト用）
 *
 * Node 標準モジュールだけで動く（npm の依存なし）。
 * 検査は「外部への通信の可能性を機械的にゼロにする」ためのもの。迷う形は違反として扱う。
 */
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const icons = require('./make-icons.js');

const DEFAULT_SRC = path.join(__dirname, '..', 'src');
const DEFAULT_OUT = path.join(__dirname, '..', 'dist');

const SVG_NS = 'http://www.w3.org/2000/svg';
const BUILD_ID_TOKEN = '__PCI_BUILD_ID__';
const CACHE_VERSION_TOKEN = '__PCI_CACHE_VERSION__';

// V1: 静的な HTML から参照してよいファイル（これ以外は # で始まる値だけ）
const ALLOWED_REFS = ['manifest.webmanifest', 'icons/apple-touch-icon.png', 'icons/icon-192.png'];
// V1: 検査する属性（属性名の完全一致。data-field のような data-… は別の属性なので対象外）
const URL_ATTRS = new Set(['src', 'href', 'srcset', 'action', 'formaction', 'poster', 'data',
  'xlink:href', 'ping', 'background', 'manifest']);
// V2: 禁止要素（設計書の一覧）
const FORBIDDEN_ELEMENTS = new Set(['iframe', 'object', 'embed', 'base', 'frame']);
// V2: この検査の HTML の読み方がブラウザとずれうる要素（中身の扱いが特殊）。ずれると検査をすり抜けるので禁止する
const AMBIGUOUS_ELEMENTS = new Set(['frameset', 'noscript', 'noembed', 'noframes', 'xmp', 'plaintext',
  'math', 'foreignobject']);
// V3: createElement で作ってはいけない要素（設計書の一覧）
const FORBIDDEN_CREATE = new Set(['script', 'img', 'iframe', 'link', 'object', 'embed', 'audio', 'video', 'source']);
// V3: createElementNS では SVG の <image> も画像を読み込むので同じ扱いにする
const FORBIDDEN_CREATE_NS = new Set([...FORBIDDEN_CREATE, 'image']);
// V3: スクリプトの中身の禁止語（単語の境界つき。refetch( などは当たらない）
const FORBIDDEN_WORDS = [
  { label: 'fetch', re: /\bfetch\b/g },
  { label: 'XMLHttpRequest', re: /\bXMLHttpRequest\b/g },
  { label: 'WebSocket', re: /\bWebSocket\b/g },
  { label: 'EventSource', re: /\bEventSource\b/g },
  { label: 'sendBeacon', re: /\bsendBeacon\b/g },
  { label: 'importScripts', re: /\bimportScripts\b/g },
  { label: 'import(', re: /\bimport\s*\(/g }
];
// verifyDist: 存在を確かめるアイコン
const ICON_FILES = [
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/apple-touch-icon.png',
  'icons/icon-maskable-512.png'
];
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

// ───────────────────────── 共通の小道具 ─────────────────────────

function readText(file) {
  return fs.readFileSync(file, 'utf8').replace(/^﻿/, '');
}

function isFile(file) {
  try { return fs.statSync(file).isFile(); } catch (e) { return false; }
}

// 違反の場所を人が探せる形にする（行番号と前後の文字）
function where(text, index) {
  let line = 1;
  for (let i = 0; i < index && i < text.length; i++) {
    if (text.charCodeAt(i) === 10) line++;
  }
  const snippet = text.slice(Math.max(0, index - 20), Math.min(text.length, index + 60)).replace(/\s+/g, ' ');
  return '行 ' + line + ' 付近「' + snippet + '」';
}

// ───────────────────────── HTML の読み取り ─────────────────────────
// タグ・属性・<script>/<style> の中身を、ブラウザの HTML パーサと同じ区切り方で取り出す。

function isAsciiLetter(c) {
  return c !== undefined && /[A-Za-z]/.test(c);
}

// html[i] === '<' の位置からタグを1つ読む。閉じていなければ null
function parseTag(html, i) {
  const n = html.length;
  let p = i + 1;
  let kind = 'start';
  if (html[p] === '/') { kind = 'end'; p++; }
  const nameStart = p;
  while (p < n && !/[\s/>]/.test(html[p])) p++;
  const name = html.slice(nameStart, p).toLowerCase();
  const attrs = [];
  let selfClosing = false;
  for (;;) {
    while (p < n && /[\s/]/.test(html[p])) p++;
    if (p >= n) return null;
    if (html[p] === '>') {
      selfClosing = html[p - 1] === '/';
      p++;
      break;
    }
    const attrStart = p;
    p++; // 属性名の1文字目は '=' でも名前の一部（HTML の仕様どおり）
    while (p < n && !/[\s/>=]/.test(html[p])) p++;
    const attrName = html.slice(attrStart, p).toLowerCase();
    let q = p;
    while (q < n && /\s/.test(html[q])) q++;
    let value = '';
    let valueIndex = attrStart;
    if (html[q] === '=') {
      q++;
      while (q < n && /\s/.test(html[q])) q++;
      if (q >= n) return null;
      const quote = html[q];
      if (quote === '"' || quote === "'") {
        const close = html.indexOf(quote, q + 1);
        if (close < 0) return null;
        value = html.slice(q + 1, close);
        valueIndex = q + 1;
        p = close + 1;
      } else if (quote === '>') {
        p = q;
      } else {
        const valueStart = q;
        while (q < n && !/[\s>]/.test(html[q])) q++;
        value = html.slice(valueStart, q);
        valueIndex = valueStart;
        p = q;
      }
    } else {
      p = q;
    }
    attrs.push({ name: attrName, value: value, index: attrStart, valueIndex: valueIndex });
  }
  return { kind: kind, name: name, attrs: attrs, selfClosing: selfClosing, start: i, end: p };
}

// </name の位置を探す（大文字小文字を区別しない）。なければ -1
function findEndTag(html, name, from) {
  const re = new RegExp('</' + name + '(?=[\\s/>])', 'gi');
  re.lastIndex = from;
  const m = re.exec(html);
  return m ? m.index : -1;
}

function scanHtml(html) {
  const n = html.length;
  const tags = [];
  const scripts = [];
  const styles = [];
  const problems = [];
  let svgDepth = 0;
  let i = 0;

  function problem(detail) { problems.push({ rule: 'V2', detail: detail }); }

  // 中身をタグとして読まない要素を、終了タグまで読み飛ばす
  function skipBlock(tag) {
    const close = findEndTag(html, tag.name, tag.end);
    const block = { tag: tag, contentStart: tag.end, contentEnd: n, end: n };
    if (close < 0) {
      problem('<' + tag.name + '> が閉じていない: ' + where(html, tag.start));
      return block;
    }
    block.contentEnd = close;
    const endTag = parseTag(html, close);
    if (!endTag) {
      problem('</' + tag.name + ' が閉じていない: ' + where(html, close));
      return block;
    }
    block.end = endTag.end;
    return block;
  }

  while (i < n) {
    const lt = html.indexOf('<', i);
    if (lt < 0) break;
    const next = html[lt + 1];

    if (html.startsWith('<!--', lt)) {
      if (html.startsWith('<!-->', lt)) { i = lt + 5; continue; }
      if (html.startsWith('<!--->', lt)) { i = lt + 6; continue; }
      const a = html.indexOf('-->', lt + 4);
      const b = html.indexOf('--!>', lt + 4);
      if (a < 0 && b < 0) {
        problem('コメントが閉じていない: ' + where(html, lt));
        break;
      }
      i = (b >= 0 && (a < 0 || b < a)) ? b + 4 : a + 3;
      continue;
    }
    if (next === '!' || next === '?' || (next === '/' && !isAsciiLetter(html[lt + 2]))) {
      // DOCTYPE や、コメント扱いになる形。次の > まで
      if (next === '/' && html[lt + 2] === undefined) break;
      const gt = html.indexOf('>', lt + 1);
      if (gt < 0) {
        problem('宣言が閉じていない: ' + where(html, lt));
        break;
      }
      i = gt + 1;
      continue;
    }
    if (!isAsciiLetter(next) && next !== '/') { i = lt + 1; continue; }

    const tag = parseTag(html, lt);
    if (!tag) {
      problem('タグが閉じていない: ' + where(html, lt));
      break;
    }
    tags.push(tag);
    i = tag.end;

    if (tag.kind === 'end') {
      if (tag.name === 'svg' && svgDepth > 0) svgDepth--;
      continue;
    }
    if (tag.name === 'svg') {
      if (!tag.selfClosing) svgDepth++;
      continue;
    }
    if (tag.name === 'script' || tag.name === 'style') {
      // <svg> の中では、ブラウザはこの中身をテキストでなくタグとして読む。読み方がずれるので禁止
      if (svgDepth > 0) problem('<svg> の中の <' + tag.name + '> は使えない: ' + where(html, tag.start));
      const block = skipBlock(tag);
      (tag.name === 'script' ? scripts : styles).push(block);
      i = block.end;
      continue;
    }
    const textOnly = tag.name === 'title' || tag.name === 'textarea' || (tag.name === 'desc' && svgDepth > 0);
    if (textOnly && !(tag.selfClosing && svgDepth > 0)) {
      // 中身は文字だけのはず。< があると、HTML と SVG で読み方が分かれるので違反にする
      const block = skipBlock(tag);
      if (html.slice(block.contentStart, block.contentEnd).indexOf('<') >= 0) {
        problem('<' + tag.name + '> の中に < がある: ' + where(html, tag.start));
      }
      i = block.end;
    }
  }
  return { tags: tags, scripts: scripts, styles: styles, problems: problems };
}

// ───────────────────────── 検査 V1〜V7 ─────────────────────────

function refAllowed(name, value) {
  if (ALLOWED_REFS.indexOf(value) >= 0) return true;
  if (value.charAt(0) !== '#') return false;
  // srcset と ping は URL を複数並べられる。# で始まっても2つ目以降に別の URL を書けるので、区切りがあれば不可
  if ((name === 'srcset' || name === 'ping') && /[\s,]/.test(value)) return false;
  return true;
}

function toUrlSet(list) {
  const set = new Set([SVG_NS]);
  if (list) {
    for (const u of list) {
      if (typeof u === 'string' && u) set.add(u);
    }
  }
  return set;
}

// html（dist/index.html の中身）を検査し、違反の配列 [{ rule, detail }] を返す。
// options.allowedUrls: 表示専用 URL の集合（配列か Set）。SVG の名前空間は常に含む。
function verifyHtml(html, options) {
  const allowedUrls = toUrlSet(options && options.allowedUrls);
  const violations = [];
  function add(rule, detail) { violations.push({ rule: rule, detail: detail }); }

  html = String(html);
  const scan = scanHtml(html);
  scan.problems.forEach(function (p) { violations.push(p); });

  // スクリプトとして実行されうる文字列: <script> の中身と、on… 属性（onclick など）の値
  const chunks = scan.scripts.map(function (b) {
    return { start: b.contentStart, text: html.slice(b.contentStart, b.contentEnd) };
  });

  // V1・V2: タグ部分
  scan.tags.forEach(function (tag) {
    tag.attrs.forEach(function (attr) {
      if (URL_ATTRS.has(attr.name) && !refAllowed(attr.name, attr.value)) {
        add('V1', '<' + tag.name + '> の ' + attr.name + '="' + attr.value + '" は許可されていない参照: ' +
          where(html, attr.index));
      }
      if (/^on/.test(attr.name)) chunks.push({ start: attr.valueIndex, text: attr.value });
    });
    if (tag.kind !== 'start') return;
    if (FORBIDDEN_ELEMENTS.has(tag.name)) {
      add('V2', '禁止要素 <' + tag.name + '>: ' + where(html, tag.start));
    }
    if (AMBIGUOUS_ELEMENTS.has(tag.name)) {
      add('V2', '<' + tag.name + '> は使えない（中身の読み方がブラウザの状態で変わり、検査できない）: ' +
        where(html, tag.start));
    }
    if (tag.name === 'meta' && tag.attrs.some(function (a) {
      return a.name === 'http-equiv' && a.value.trim().toLowerCase() === 'refresh';
    })) {
      add('V2', '禁止要素 <meta http-equiv="refresh">: ' + where(html, tag.start));
    }
    if (tag.name === 'script') {
      if (tag.attrs.some(function (a) { return a.name === 'src'; })) {
        add('V2', '<script> に src がある（1ファイルに埋め込まれていない）: ' + where(html, tag.start));
      }
      if (tag.attrs.some(function (a) { return a.name === 'type' && a.value.trim().toLowerCase() === 'module'; })) {
        add('V2', '<script type="module"> は使えない: ' + where(html, tag.start));
      }
    }
  });

  // V3・V4: スクリプトの中身
  chunks.forEach(function (chunk) {
    const text = chunk.text;
    function at(index) { return where(html, chunk.start + index); }
    let m;

    FORBIDDEN_WORDS.forEach(function (word) {
      word.re.lastIndex = 0;
      while ((m = word.re.exec(text))) {
        add('V3', 'スクリプトに禁止語 ' + word.label + ': ' + at(m.index));
      }
    });

    const createRe = /\bcreateElement(NS)?\b/g;
    while ((m = createRe.exec(text))) {
      const isNs = Boolean(m[1]);
      const rest = text.slice(m.index + m[0].length);
      const open = /^\s*\(/.exec(rest);
      if (!open) {
        add('V3', m[0] + ' を呼び出し以外の形で使っている（作る要素を検査できない）: ' + at(m.index));
        continue;
      }
      const args = rest.slice(open[0].length);
      const lit = isNs
        ? /^\s*(?:(['"`])[^'"`\\$]*\1|[A-Za-z_$][\w$.]*)\s*,\s*(['"`])([^'"`\\$]*)\2\s*[,)]/.exec(args)
        : /^\s*(['"`])([^'"`\\$]*)\1\s*[,)]/.exec(args);
      if (!lit) {
        add('V3', m[0] + '( の要素名が文字列リテラルでない（作る要素を検査できない）: ' + at(m.index));
        continue;
      }
      const element = (isNs ? lit[3] : lit[2]).trim().toLowerCase();
      if ((isNs ? FORBIDDEN_CREATE_NS : FORBIDDEN_CREATE).has(element)) {
        add('V3', m[0] + '( で禁止要素 ' + element + ' を作っている: ' + at(m.index));
      }
    }

    // 属性の形の src= / srcset=（" ' ` と、\" のようにエスケープして書いた形）
    const srcRe = /\bsrc(?:set)?\s*=\s*\\?["'`]/gi;
    while ((m = srcRe.exec(text))) {
      add('V3', 'スクリプトに属性の形の src / srcset: ' + at(m.index));
    }
    // href= は href="# の形だけ
    const hrefRe = /\bhref\s*=(?!=)/gi;
    while ((m = hrefRe.exec(text))) {
      if (!/^\s*\\?["'`]#/.test(text.slice(m.index + m[0].length))) {
        add('V3', 'スクリプトの href= が "# で始まる形でない: ' + at(m.index));
      }
    }
    // <!-- があると <script> の終わりの読み方が変わる（ビルドが埋め込むときに <\!-- へ直す）
    let comment = text.indexOf('<!--');
    while (comment >= 0) {
      add('V3', 'スクリプトに <!-- がある（<\\!-- と書く）: ' + at(comment));
      comment = text.indexOf('<!--', comment + 4);
    }

    // V4: register( は serviceWorker.register('sw.js') の形だけ
    const registerRe = /\bregister\s*\(/g;
    while ((m = registerRe.exec(text))) {
      const before = text.slice(0, m.index);
      const after = text.slice(m.index + m[0].length);
      if (!/\bserviceWorker\s*\.\s*$/.test(before)) {
        add('V4', 'register( が serviceWorker.register( の形でない: ' + at(m.index));
      } else if (!/^\s*(['"])sw\.js\1\s*\)/.test(after)) {
        add('V4', "serviceWorker.register( の引数が文字列リテラル 'sw.js' だけでない: " + at(m.index));
      }
    }
  });

  // V5: url( と @import（ファイル全体）
  let m;
  const urlRe = /(?<![A-Za-z0-9_$])url\s*\(/gi;
  while ((m = urlRe.exec(html))) {
    const rest = html.slice(m.index + m[0].length, m.index + m[0].length + 5);
    if (rest.charAt(0) !== '#' && !/^data:/i.test(rest)) {
      add('V5', 'url( の直後が # でも data: でもない: ' + where(html, m.index));
    }
  }
  const importRe = /@import\b/gi;
  while ((m = importRe.exec(html))) {
    add('V5', '@import がある: ' + where(html, m.index));
  }

  // V6: URL の文字列（ファイル全体）
  const httpRe = /https?:\/\/[^\s"'<>\\)]+/gi;
  while ((m = httpRe.exec(html))) {
    if (!allowedUrls.has(m[0])) {
      add('V6', '表示専用 URL の一覧にない URL ' + m[0] + ': ' + where(html, m.index));
    }
  }

  // V7: 置き換え漏れ
  const token = html.indexOf(BUILD_ID_TOKEN);
  if (token >= 0) add('V7', BUILD_ID_TOKEN + ' が残っている: ' + where(html, token));

  return violations;
}

// ───────────────────────── 表示専用 URL の集合と版 ─────────────────────────

// 前回のビルドで読んだ中身を使い回さない（require のキャッシュを消してから読む）
function requireFresh(file) {
  const resolved = require.resolve(file);
  delete require.cache[resolved];
  try {
    return require(resolved);
  } finally {
    delete require.cache[resolved];
  }
}

// srcDir の data.js・knowledge.js から、V6 の「表示専用 URL の集合」と版を作る。
// どちらもなければ、集合は SVG の名前空間だけ・版は '0.0.0'。
function collectSources(srcDir) {
  const urls = new Set([SVG_NS]);
  const problems = [];
  let version = '0.0.0';
  function addUrl(u) { if (typeof u === 'string' && u) urls.add(u); }
  function list(x) { return Array.isArray(x) ? x : []; }

  const dataFile = path.join(srcDir, 'js', 'data.js');
  if (isFile(dataFile)) {
    try {
      const data = requireFresh(dataFile) || {};
      if (typeof data.APP_VERSION === 'string' && /^[0-9A-Za-z][0-9A-Za-z._-]*$/.test(data.APP_VERSION)) {
        version = data.APP_VERSION;
      } else {
        problems.push({ rule: 'BUILD', detail: 'js/data.js の APP_VERSION が版の文字列でない' });
      }
      list(data.PRODUCTS).forEach(function (product) {
        list(product && product.sources).forEach(function (source) { addUrl(source && source.url); });
      });
      addUrl(data.NC_SOURCE && data.NC_SOURCE.url);
    } catch (e) {
      problems.push({ rule: 'BUILD', detail: 'js/data.js を読み込めない: ' + (e && e.message) });
    }
  }
  const knowledgeFile = path.join(srcDir, 'js', 'knowledge.js');
  if (isFile(knowledgeFile)) {
    try {
      const knowledge = requireFresh(knowledgeFile) || {};
      list(knowledge.SOURCES).forEach(function (source) {
        list(source && source.urls).forEach(addUrl);
      });
    } catch (e) {
      problems.push({ rule: 'BUILD', detail: 'js/knowledge.js を読み込めない: ' + (e && e.message) });
    }
  }
  return { urls: urls, version: version, problems: problems };
}

// ───────────────────────── dist 全体の検査 ─────────────────────────

// outDir（dist）を検査し、違反の配列を返す。
// options.allowedUrls（配列か Set）か options.srcDir（data.js・knowledge.js から集合を作る）を渡す。
// どちらもなければ、表示専用 URL は SVG の名前空間だけ。
function verifyDist(outDir, options) {
  options = options || {};
  const violations = [];
  function add(rule, detail) { violations.push({ rule: rule, detail: detail }); }

  let allowedUrls = options.allowedUrls;
  if (!allowedUrls && options.srcDir) {
    const sources = collectSources(path.resolve(options.srcDir));
    allowedUrls = sources.urls;
    sources.problems.forEach(function (p) { violations.push(p); });
  }

  const indexFile = path.join(outDir, 'index.html');
  if (!isFile(indexFile)) {
    add('DIST', 'index.html がない');
  } else {
    verifyHtml(readText(indexFile), { allowedUrls: allowedUrls }).forEach(function (v) { violations.push(v); });
  }

  const manifestFile = path.join(outDir, 'manifest.webmanifest');
  if (!isFile(manifestFile)) {
    add('DIST', 'manifest.webmanifest がない');
  } else {
    const text = readText(manifestFile);
    let manifest = null;
    try { manifest = JSON.parse(text); } catch (e) { add('DIST', 'manifest.webmanifest が JSON として読めない: ' + e.message); }
    if (manifest !== null) {
      if (typeof manifest !== 'object' || Array.isArray(manifest)) {
        add('DIST', 'manifest.webmanifest がオブジェクトでない');
      } else {
        if (manifest.start_url !== './') add('DIST', 'manifest の start_url が "./" でない');
        if (manifest.scope !== './') add('DIST', 'manifest の scope が "./" でない');
        (Array.isArray(manifest.icons) ? manifest.icons : []).forEach(function (icon) {
          if (!icon || ICON_FILES.indexOf(icon.src) < 0) {
            add('DIST', 'manifest の icons の src が dist のアイコンでない: ' + JSON.stringify(icon && icon.src));
          }
        });
      }
    }
    if (/https?:\/\//i.test(text)) add('DIST', 'manifest.webmanifest に http(s):// の URL がある');
  }

  ICON_FILES.forEach(function (rel) {
    const file = path.join(outDir, rel);
    if (!isFile(file)) {
      add('DIST', rel + ' がない');
    } else if (!fs.readFileSync(file).subarray(0, 8).equals(PNG_SIGNATURE)) {
      add('DIST', rel + ' が PNG でない');
    }
  });

  const swFile = path.join(outDir, 'sw.js');
  if (isFile(swFile)) {
    const sw = readText(swFile);
    if (/importScripts/.test(sw)) add('DIST', 'sw.js に importScripts がある');
    if (/https?:\/\//i.test(sw)) add('DIST', 'sw.js に http(s):// の URL がある');
    if (sw.indexOf(CACHE_VERSION_TOKEN) >= 0) add('DIST', 'sw.js に ' + CACHE_VERSION_TOKEN + ' が残っている');
  }
  return violations;
}

// ───────────────────────── ビルド ─────────────────────────

function escapeScript(code) {
  return code.replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '<\\!--');
}

function escapeStyle(css) {
  return css.replace(/<\/(style)/gi, '<\\/$1');
}

// src の中のファイルを指す相対パスなら、そのフルパスを返す。それ以外（外部・絶対・src の外）は null
function localFile(srcDir, ref) {
  if (!ref || /^[a-z][a-z0-9+.-]*:/i.test(ref) || /^[/\\]/.test(ref) || /[?#\\]/.test(ref)) return null;
  const file = path.resolve(srcDir, ref);
  return file.indexOf(srcDir + path.sep) === 0 ? file : null;
}

function attrValue(tag, name) {
  const found = tag.attrs.find(function (a) { return a.name === name; });
  return found ? found.value : null;
}

function attrText(attr) {
  return ' ' + attr.name + (attr.value === '' ? '' : '="' + attr.value.replace(/"/g, '&quot;') + '"');
}

// src/index.html のローカルな <link rel="stylesheet"> と <script src> を、書かれた順のまま中身に置き換える
function inlineAssets(html, srcDir) {
  const scan = scanHtml(html);
  const edits = [];
  const problems = [];

  function read(ref, tagName) {
    const file = localFile(srcDir, ref);
    if (!file) return null; // ローカルでない参照はそのまま残す（検査 V1・V2 が違反にする）
    if (!isFile(file)) {
      problems.push({ rule: 'BUILD', detail: '<' + tagName + '> が指すファイルがない: ' + ref });
      return null;
    }
    return readText(file);
  }

  scan.scripts.forEach(function (block) {
    const src = attrValue(block.tag, 'src');
    if (src === null) return;
    const code = read(src, 'script');
    if (code === null) return;
    const embedded = escapeScript(code);
    const others = block.tag.attrs.filter(function (a) { return a.name !== 'src'; }).map(attrText).join('');
    edits.push({ start: block.tag.start, end: block.end, embedded: embedded,
      text: '<script' + others + '>\n' + embedded + '\n</script>' });
  });
  scan.tags.forEach(function (tag) {
    if (tag.kind !== 'start' || tag.name !== 'link') return;
    const rel = (attrValue(tag, 'rel') || '').toLowerCase().split(/\s+/);
    if (rel.indexOf('stylesheet') < 0) return;
    const css = read(attrValue(tag, 'href'), 'link');
    if (css === null) return;
    const embedded = escapeStyle(css);
    const media = tag.attrs.filter(function (a) { return a.name === 'media'; }).map(attrText).join('');
    edits.push({ start: tag.start, end: tag.end, embedded: embedded,
      text: '<style' + media + '>\n' + embedded + '\n</style>' });
  });

  edits.sort(function (a, b) { return a.start - b.start; });
  let out = '';
  let pos = 0;
  edits.forEach(function (edit) {
    out += html.slice(pos, edit.start) + edit.text;
    pos = edit.end;
  });
  out += html.slice(pos);
  return { html: out, embedded: edits.map(function (e) { return e.embedded; }), problems: problems };
}

// build({ srcDir, outDir, log }) → { ok, buildId, violations: [{ rule, detail }] }
// log は進行の1行メッセージの出力先（既定は標準出力）。
function build(options) {
  options = options || {};
  const srcDir = path.resolve(options.srcDir || DEFAULT_SRC);
  const outDir = path.resolve(options.outDir || DEFAULT_OUT);
  const log = typeof options.log === 'function' ? options.log : function (message) { console.log(message); };
  const violations = [];
  function fail(detail) {
    violations.push({ rule: 'BUILD', detail: detail });
    return { ok: false, buildId: null, violations: violations };
  }

  if (outDir === srcDir || outDir.indexOf(srcDir + path.sep) === 0 || srcDir.indexOf(outDir + path.sep) === 0) {
    return fail('srcDir と outDir が重なっている（ソースを上書きしないよう中止）: ' + srcDir + ' / ' + outDir);
  }

  // 1. src/index.html を読む
  const indexFile = path.join(srcDir, 'index.html');
  if (!isFile(indexFile)) return fail('index.html がない: ' + indexFile);

  // 2〜3. CSS と JS を埋め込む（エスケープつき）
  const inlined = inlineAssets(readText(indexFile), srcDir);
  inlined.problems.forEach(function (p) { violations.push(p); });

  // 4. ビルド ID（時刻を使わない。同じソースなら同じ値）。
  //    画面（index.html と埋め込んだ CSS・JS）・manifest・sw.js のどれを変えても ID と Service Worker の版が変わるようにする
  const idHash = crypto.createHash('sha256').update(inlined.html, 'utf8');
  const manifestForId = path.join(srcDir, 'pwa', 'manifest.webmanifest');
  if (isFile(manifestForId)) idHash.update('\u0000manifest\u0000' + readText(manifestForId), 'utf8');
  const swForId = path.join(srcDir, 'pwa', 'sw.js');
  if (isFile(swForId)) idHash.update('\u0000sw\u0000' + readText(swForId), 'utf8');
  const buildId = idHash.digest('hex').slice(0, 8);
  const html = inlined.html.split(BUILD_ID_TOKEN).join(buildId);

  // 5. dist/index.html
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'index.html'), html, 'utf8');

  // 6. manifest とアイコン
  const manifestFile = path.join(srcDir, 'pwa', 'manifest.webmanifest');
  if (isFile(manifestFile)) {
    fs.copyFileSync(manifestFile, path.join(outDir, 'manifest.webmanifest'));
  } else {
    fs.rmSync(path.join(outDir, 'manifest.webmanifest'), { force: true });
    violations.push({ rule: 'BUILD', detail: 'pwa/manifest.webmanifest がない' });
  }
  icons.makeIcons(path.join(outDir, 'icons'));

  // 7. Service Worker（版を埋める）。表示専用 URL の集合もここで作る
  const sources = collectSources(srcDir);
  sources.problems.forEach(function (p) { violations.push(p); });
  const swFile = path.join(srcDir, 'pwa', 'sw.js');
  if (isFile(swFile)) {
    const sw = readText(swFile).split(CACHE_VERSION_TOKEN).join(sources.version + '-' + buildId);
    fs.writeFileSync(path.join(outDir, 'sw.js'), sw, 'utf8');
  } else {
    fs.rmSync(path.join(outDir, 'sw.js'), { force: true }); // 前のビルドの sw.js を残さない
    log('PWA: sw.js なし');
  }

  // 8. 検査
  verifyDist(outDir, { allowedUrls: sources.urls }).forEach(function (v) { violations.push(v); });

  return { ok: violations.length === 0, buildId: buildId, violations: violations };
}

// ───────────────────────── コマンドライン ─────────────────────────

function parseArgs(argv) {
  const options = {};
  for (let i = 0; i < argv.length; i++) {
    if ((argv[i] === '--src' || argv[i] === '--out') && argv[i + 1] !== undefined) {
      options[argv[i] === '--src' ? 'srcDir' : 'outDir'] = argv[++i];
    } else {
      return null;
    }
  }
  return options;
}

function main() {
  const options = parseArgs(process.argv.slice(2));
  if (!options) {
    console.error('使い方: node scripts/build.js [--src <src フォルダ>] [--out <出力フォルダ>]');
    process.exitCode = 2;
    return;
  }
  const result = build(options);
  const outFile = path.join(path.resolve(options.outDir || DEFAULT_OUT), 'index.html');
  if (result.ok) {
    console.log('ビルド成功: ' + outFile + '（ビルド ID ' + result.buildId + '、' +
      fs.statSync(outFile).size + ' バイト）。外部参照の検査 V1〜V7 に違反なし');
    return;
  }
  console.error('ビルド失敗: 違反 ' + result.violations.length + ' 件（dist は配布しないでください）');
  result.violations.forEach(function (v) {
    console.error('- [' + v.rule + '] ' + v.detail);
  });
  process.exitCode = 1;
}

if (require.main === module) main();

module.exports = {
  build: build,
  verifyHtml: verifyHtml,
  verifyDist: verifyDist,
  collectSources: collectSources,
  ALLOWED_REFS: ALLOWED_REFS,
  SVG_NS: SVG_NS
};
