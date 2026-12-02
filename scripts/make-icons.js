#!/usr/bin/env node
/*
 * PCIアシスタントのアイコン（PNG）を Node 標準の zlib だけで生成する。
 *
 *   /usr/local/bin/node scripts/make-icons.js [出力フォルダ]   既定は dist/icons
 *
 * 図柄: 濃い青の正方形に、白い横帯（上下2本の線と、その間の網目）でステントを表す。文字なし。
 * 時刻も乱数も使わないので、何度作っても同じ PNG になる。
 */
'use strict';

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const ICONS = [
  { file: 'icon-192.png', size: 192 },
  { file: 'icon-512.png', size: 512 },
  { file: 'apple-touch-icon.png', size: 180 }
];

const BACKGROUND = [30, 58, 138];   // #1e3a8a（濃い青）
const FOREGROUND = [255, 255, 255]; // 白

// 図柄（1辺を 1 とした座標）
const BAND = { left: 0.16, right: 0.84, top: 0.36, bottom: 0.64, cells: 4, halfWidth: 0.02 };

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

// rgb: 幅 × 高さ × 3 バイト（左上から行ごと）→ PNG（8 ビット RGB、透過なし）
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
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0; // 行ごとのフィルタ: なし
    rgb.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0))
  ]);
}

// 帯を作る線分（上下の線と、マスごとの × 印）
function bandSegments() {
  const b = BAND;
  const segments = [
    [b.left, b.top, b.right, b.top],
    [b.left, b.bottom, b.right, b.bottom]
  ];
  const cell = (b.right - b.left) / b.cells;
  for (let k = 0; k < b.cells; k++) {
    const x0 = b.left + k * cell;
    const x1 = x0 + cell;
    segments.push([x0, b.top, x1, b.bottom]);
    segments.push([x0, b.bottom, x1, b.top]);
  }
  return segments;
}

function distanceToSegment(px, py, s) {
  const dx = s[2] - s[0];
  const dy = s[3] - s[1];
  let t = ((px - s[0]) * dx + (py - s[1]) * dy) / (dx * dx + dy * dy);
  t = t < 0 ? 0 : (t > 1 ? 1 : t);
  const ex = px - (s[0] + t * dx);
  const ey = py - (s[1] + t * dy);
  return Math.sqrt(ex * ex + ey * ey);
}

function renderPixels(size) {
  const segments = bandSegments();
  const rgb = Buffer.alloc(size * size * 3);
  const reach = BAND.halfWidth + 1 / size;
  for (let y = 0; y < size; y++) {
    const py = (y + 0.5) / size;
    const nearBand = py > BAND.top - reach && py < BAND.bottom + reach;
    for (let x = 0; x < size; x++) {
      let coverage = 0;
      if (nearBand) {
        const px = (x + 0.5) / size;
        let d = Infinity;
        for (let i = 0; i < segments.length; i++) {
          const di = distanceToSegment(px, py, segments[i]);
          if (di < d) d = di;
        }
        // 線の縁を1ピクセルの幅でなだらかにする
        coverage = (BAND.halfWidth - d) * size + 0.5;
        coverage = coverage < 0 ? 0 : (coverage > 1 ? 1 : coverage);
      }
      const o = (y * size + x) * 3;
      for (let c = 0; c < 3; c++) {
        rgb[o + c] = Math.round(BACKGROUND[c] + (FOREGROUND[c] - BACKGROUND[c]) * coverage);
      }
    }
  }
  return rgb;
}

// size × size の PNG（Buffer）を返す
function renderIcon(size) {
  return encodePng(size, size, renderPixels(size));
}

// outDir に3つのアイコンを書き出し、書いたファイルのパスを返す
function makeIcons(outDir) {
  fs.mkdirSync(outDir, { recursive: true });
  return ICONS.map(function (icon) {
    const file = path.join(outDir, icon.file);
    fs.writeFileSync(file, renderIcon(icon.size));
    return file;
  });
}

if (require.main === module) {
  const outDir = path.resolve(process.argv[2] || path.join(__dirname, '..', 'dist', 'icons'));
  makeIcons(outDir).forEach(function (file) { console.log('アイコン: ' + file); });
}

module.exports = { ICONS: ICONS, renderIcon: renderIcon, makeIcons: makeIcons, encodePng: encodePng };
