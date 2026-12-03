#!/usr/bin/env node
/*
 * ステント先生のアイコン（PNG）を、元画像 assets/icon-source.png から Node 標準の zlib だけで作る。
 *
 *   /usr/local/bin/node scripts/make-icons.js [出力フォルダ]   既定は dist/icons
 *
 * 元画像は利用者が用意したアイコン（RGB の PNG。角丸の外が黒い）。
 *  1. 黒い縁と角を消す: 角丸の内側（にじみを避けて少し内へ寄せた形）の外にある画素を、その形の上のいちばん近い点の色で
 *     塗る（背景のグラデーションをそのまま外へ延ばす）。iOS・Android がそれぞれの形で角を切るので、全面を塗った正方形にする。
 *  2. 各サイズへ面積平均で縮める（192・512・180）。
 *  3. maskable 版は、絵と文字を中心から半径 40% の安全領域に収めるため 0.72 倍に縮め、まわりは背景を延ばして塗る。
 * 時刻も乱数も使わないので、何度作っても同じ PNG になる。同じ処理の中では作った結果を使い回す。
 */
'use strict';

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const ICONS = [
  { file: 'icon-192.png', size: 192 },
  { file: 'icon-512.png', size: 512 },
  { file: 'apple-touch-icon.png', size: 180 },
  { file: 'icon-maskable-512.png', size: 512, maskable: true }
];

const SOURCE = path.join(__dirname, '..', 'assets', 'icon-source.png');
// 元画像の絵と文字のうち最も遠い点は、中心から幅の 53.1%（「生」の右下）。0.72 倍で 38.3% になり、安全領域（40%）に収まる
const MASKABLE_SCALE = 0.72;
const FRAME_INSET = 6;      // 角丸の境目のにじみ（暗い画素）を避けるため、縁から内側へ寄せる量（px）
const CORNER_MARGIN = 10;   // 角丸の半径の見積もりに足す余裕（px）
const LIGHT = 150;          // 縁を探すときの「明るい」の目安（輝度 0〜255）

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const CRC_TABLE = (function () {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buffer) {
  let c = 0xffffffff;
  for (let i = 0; i < buffer.length; i++) c = CRC_TABLE[(c ^ buffer[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const head = Buffer.alloc(4);
  head.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const tail = Buffer.alloc(4);
  tail.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([head, body, tail]);
}

function paeth(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  return (pa <= pb && pa <= pc) ? a : (pb <= pc ? b : c);
}

// rgb: 幅 × 高さ × 3 バイト（左上から行ごと）→ PNG（8 ビット RGB、透過なし）。
// 行ごとに5種類のフィルタを試し、値の絶対値の和が最も小さいものを選ぶ（グラデーションでも小さくなる）
function encodePng(width, height, rgb) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;  // ビット深度
  header[9] = 2;  // カラータイプ: RGB
  header[10] = 0; // 圧縮
  header[11] = 0; // フィルタ
  header[12] = 0; // インターレースなし
  const stride = width * 3;
  const raw = Buffer.alloc((stride + 1) * height);
  const candidates = [0, 1, 2, 3, 4].map(function () { return Buffer.alloc(stride); });
  for (let y = 0; y < height; y++) {
    const row = y * stride;
    const up = (y - 1) * stride;
    let best = 0;
    let bestScore = Infinity;
    for (let f = 0; f < 5; f++) {
      const out = candidates[f];
      let score = 0;
      for (let i = 0; i < stride; i++) {
        const x = rgb[row + i];
        const a = i >= 3 ? rgb[row + i - 3] : 0;
        const b = y > 0 ? rgb[up + i] : 0;
        const c = (i >= 3 && y > 0) ? rgb[up + i - 3] : 0;
        let v;
        if (f === 0) v = x;
        else if (f === 1) v = x - a;
        else if (f === 2) v = x - b;
        else if (f === 3) v = x - ((a + b) >> 1);
        else v = x - paeth(a, b, c);
        v &= 255;
        out[i] = v;
        score += v < 128 ? v : 256 - v;
      }
      if (score < bestScore) { bestScore = score; best = f; }
    }
    raw[y * (stride + 1)] = best;
    candidates[best].copy(raw, y * (stride + 1) + 1);
  }
  return Buffer.concat([
    PNG_SIGNATURE,
    chunk('IHDR', header),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0))
  ]);
}

// PNG（8 ビットの RGB、インターレースなし）→ { width, height, rgb }。元画像を読むためだけの最小限の読み取り
function decodePng(buffer) {
  if (!buffer.subarray(0, 8).equals(PNG_SIGNATURE)) throw new Error('アイコンの元画像が PNG ではありません');
  let p = 8;
  let header = null;
  const data = [];
  while (p + 8 <= buffer.length) {
    const length = buffer.readUInt32BE(p);
    const type = buffer.toString('ascii', p + 4, p + 8);
    const body = buffer.subarray(p + 8, p + 8 + length);
    if (type === 'IHDR') header = body;
    else if (type === 'IDAT') data.push(body);
    else if (type === 'IEND') break;
    p += 12 + length;
  }
  if (!header) throw new Error('アイコンの元画像に IHDR がありません');
  const width = header.readUInt32BE(0);
  const height = header.readUInt32BE(4);
  if (header[8] !== 8 || header[9] !== 2 || header[12] !== 0) {
    throw new Error('アイコンの元画像は 8 ビットの RGB（透過なし・インターレースなし）の PNG にしてください');
  }
  const stride = width * 3;
  const raw = zlib.inflateSync(Buffer.concat(data));
  const rgb = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const src = y * (stride + 1) + 1;
    const row = y * stride;
    for (let i = 0; i < stride; i++) {
      const a = i >= 3 ? rgb[row + i - 3] : 0;
      const b = y > 0 ? rgb[row - stride + i] : 0;
      const c = (i >= 3 && y > 0) ? rgb[row - stride + i - 3] : 0;
      let v = raw[src + i];
      if (filter === 1) v += a;
      else if (filter === 2) v += b;
      else if (filter === 3) v += (a + b) >> 1;
      else if (filter === 4) v += paeth(a, b, c);
      rgb[row + i] = v & 255;
    }
  }
  return { width, height, rgb };
}

function luminance(rgb, i) {
  return 0.2126 * rgb[i] + 0.7152 * rgb[i + 1] + 0.0722 * rgb[i + 2];
}

// 黒い縁と角丸の位置を見つけ、残す形（にじみを避けて内へ寄せた角丸の四角）を返す。縁がなければ null
function findFrame(image) {
  const { width: w, height: h, rgb } = image;
  const light = function (x, y) { return luminance(rgb, (y * w + x) * 3) > LIGHT; };
  const firstLight = function (n, at) {
    for (let i = 0; i < n; i++) if (at(i)) return i;
    return 0;
  };
  const half = Math.floor(Math.min(w, h) / 2);
  const midX = Math.floor(w / 2);
  const midY = Math.floor(h / 2);
  const left = firstLight(half, function (i) { return light(i, midY); });
  const right = firstLight(half, function (i) { return light(w - 1 - i, midY); });
  const top = firstLight(half, function (i) { return light(midX, i); });
  const bottom = firstLight(half, function (i) { return light(midX, h - 1 - i); });
  const corners = [
    [0, 0, 1, 1, Math.max(left, top)], [w - 1, 0, -1, 1, Math.max(right, top)],
    [0, h - 1, 1, -1, Math.max(left, bottom)], [w - 1, h - 1, -1, -1, Math.max(right, bottom)]
  ];
  // 対角線上で明るくなるまでの深さ − 縁の幅 = 半径 ×（1 − 1/√2）
  let radius = 0;
  for (const [x0, y0, dx, dy, edge] of corners) {
    const depth = firstLight(half, function (i) { return light(x0 + dx * i, y0 + dy * i); });
    radius = Math.max(radius, (depth - edge) / (1 - Math.SQRT1_2));
  }
  if (left === 0 && right === 0 && top === 0 && bottom === 0 && radius <= 0) return null;
  return {
    l: left + FRAME_INSET, t: top + FRAME_INSET,
    r: w - right - FRAME_INSET, b: h - bottom - FRAME_INSET,
    rad: Math.max(0, radius) + CORNER_MARGIN
  };
}

// 残す形の外の点 → 形の上のいちばん近い点（座標は画素の中心が x + 0.5）。形の内側なら null
function nearestInside(x, y, g) {
  const qx = x < g.l ? g.l : (x > g.r ? g.r : x);
  const qy = y < g.t ? g.t : (y > g.b ? g.b : y);
  const cx = qx < g.l + g.rad ? g.l + g.rad : (qx > g.r - g.rad ? g.r - g.rad : null);
  const cy = qy < g.t + g.rad ? g.t + g.rad : (qy > g.b - g.rad ? g.b - g.rad : null);
  if (cx !== null && cy !== null) {
    const dx = x - cx;
    const dy = y - cy;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d > g.rad) return [cx + dx / d * g.rad, cy + dy / d * g.rad];
  }
  return qx === x && qy === y ? null : [qx, qy];
}

// 双線形で1点の色を取る（範囲の外は端の色を延ばす）
function sampleInto(image, x, y, out, o) {
  const { width: w, height: h, rgb } = image;
  const fx = Math.min(Math.max(x - 0.5, 0), w - 1);
  const fy = Math.min(Math.max(y - 0.5, 0), h - 1);
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const x1 = Math.min(x0 + 1, w - 1);
  const y1 = Math.min(y0 + 1, h - 1);
  const ax = fx - x0;
  const ay = fy - y0;
  for (let c = 0; c < 3; c++) {
    const v = (1 - ax) * (1 - ay) * rgb[(y0 * w + x0) * 3 + c] + ax * (1 - ay) * rgb[(y0 * w + x1) * 3 + c] +
      (1 - ax) * ay * rgb[(y1 * w + x0) * 3 + c] + ax * ay * rgb[(y1 * w + x1) * 3 + c];
    out[o + c] = Math.round(v);
  }
}

// 黒い縁と角を、残す形の上の色で塗りつぶした画像
function cleanFrame(image) {
  const g = findFrame(image);
  if (!g) return image;
  const { width: w, height: h } = image;
  const rgb = Buffer.from(image.rgb);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const q = nearestInside(x + 0.5, y + 0.5, g);
      if (q) sampleInto(image, q[0], q[1], rgb, (y * w + x) * 3);
    }
  }
  return { width: w, height: h, rgb };
}

// 面積平均の縮小で使う、出力の各画素に重なる入力の画素と重み
function areaWeights(from, to) {
  const scale = from / to;
  const list = [];
  for (let d = 0; d < to; d++) {
    const a = d * scale;
    const b = (d + 1) * scale;
    const items = [];
    for (let i = Math.floor(a); i < Math.min(Math.ceil(b), from); i++) {
      const weight = (Math.min(i + 1, b) - Math.max(i, a)) / scale;
      if (weight > 0) items.push([i, weight]);
    }
    list.push(items);
  }
  return list;
}

function resizeArea(image, size) {
  const { width: w, height: h, rgb } = image;
  const cols = areaWeights(w, size);
  const rows = areaWeights(h, size);
  const tmp = new Float64Array(size * h * 3);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      for (const [i, weight] of cols[x]) {
        const s = (y * w + i) * 3;
        r += rgb[s] * weight;
        g += rgb[s + 1] * weight;
        b += rgb[s + 2] * weight;
      }
      const o = (y * size + x) * 3;
      tmp[o] = r;
      tmp[o + 1] = g;
      tmp[o + 2] = b;
    }
  }
  const out = Buffer.alloc(size * size * 3);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      for (const [j, weight] of rows[y]) {
        const s = (j * size + x) * 3;
        r += tmp[s] * weight;
        g += tmp[s + 1] * weight;
        b += tmp[s + 2] * weight;
      }
      const o = (y * size + x) * 3;
      out[o] = Math.min(255, Math.max(0, Math.round(r)));
      out[o + 1] = Math.min(255, Math.max(0, Math.round(g)));
      out[o + 2] = Math.min(255, Math.max(0, Math.round(b)));
    }
  }
  return out;
}

// maskable 用: 中心を基準に scale 倍に縮め、まわりは端の色（背景）を延ばす
function shrinkToCenter(image, scale) {
  const { width: w, height: h } = image;
  const rgb = Buffer.alloc(w * h * 3);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      sampleInto(image, (x + 0.5 - w / 2) / scale + w / 2, (y + 0.5 - h / 2) / scale + h / 2, rgb, (y * w + x) * 3);
    }
  }
  return { width: w, height: h, rgb };
}

let cache = null;   // 同じ処理の中で使い回す（元画像は変わらない）

function prepared() {
  if (cache) return cache;
  const source = decodePng(fs.readFileSync(SOURCE));
  if (source.width !== source.height) throw new Error('アイコンの元画像は正方形にしてください');
  const clean = cleanFrame(source);
  cache = { clean, maskable: null, rendered: new Map() };
  return cache;
}

// size × size の PNG（Buffer）を返す
function renderIcon(size, { maskable = false } = {}) {
  const state = prepared();
  const key = size + (maskable ? 'm' : '');
  if (!state.rendered.has(key)) {
    let image = state.clean;
    if (maskable) {
      if (!state.maskable) state.maskable = shrinkToCenter(state.clean, MASKABLE_SCALE);
      image = state.maskable;
    }
    state.rendered.set(key, encodePng(size, size, resizeArea(image, size)));
  }
  return state.rendered.get(key);
}

// outDir にアイコンを書き出し、書いたファイルのパスを返す
function makeIcons(outDir) {
  fs.mkdirSync(outDir, { recursive: true });
  return ICONS.map(function (icon) {
    const file = path.join(outDir, icon.file);
    fs.writeFileSync(file, renderIcon(icon.size, icon));
    return file;
  });
}

if (require.main === module) {
  const outDir = path.resolve(process.argv[2] || path.join(__dirname, '..', 'dist', 'icons'));
  makeIcons(outDir).forEach(function (file) { console.log('アイコン: ' + file); });
}

module.exports = {
  ICONS: ICONS, SOURCE: SOURCE, MASKABLE_SCALE: MASKABLE_SCALE,
  renderIcon: renderIcon, makeIcons: makeIcons, encodePng: encodePng, decodePng: decodePng
};
