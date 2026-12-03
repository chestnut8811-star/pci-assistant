#!/usr/bin/env node
/*
 * PCIアシスタントのアイコン（PNG）を Node 標準の zlib だけで生成する。
 *
 *   /usr/local/bin/node scripts/make-icons.js [出力フォルダ]   既定は dist/icons
 *
 * 水色の地に、つやのあるピンクの心臓を描く。白いカテーテルが上の大動脈から
 * 心臓表面の冠動脈へ入り、縞の入った黄色い帯（ステント）につながる。
 * maskable 版は図柄をひと回り縮め、安全領域の円内に収める。
 * 時刻も乱数も使わないので、何度作っても同じ PNG になる。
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

// サブピクセルにはパレットの番号を書き、最後に RGB を平均する。
const [SKY, INK, PINK, SHADOW, CORAL, WHITE, GOLD] = [0, 1, 2, 3, 4, 5, 6];
const PALETTE = [
  [127, 220, 255], // #7fdcff 水色の背景
  [46, 34, 72],    // #2e2248 輪郭
  [255, 86, 118],  // #ff5676 心臓
  [233, 53, 99],   // #e93563 心臓の影
  [255, 140, 157], // #ff8c9d 血管
  [255, 255, 255], // #ffffff カテーテルとツヤ
  [255, 214, 80]   // #ffd650 ステント
];

const ARTBOARD = 100;
const OUTLINE = 2.4;
const SUPERSAMPLE = 4;
const MASKABLE_SCALE = 0.9;

// 100 × 100 の座標。各行は直線の終点、または三次ベジェの制御点2つと終点。
const UPPER_VESSEL = [
  [58, 44], [58, 34, 63, 27, 70, 24], [76, 21, 81, 25, 77, 30],
  [75, 33, 70, 33, 69, 37], [68, 40, 69, 43, 70, 47]
];
const AORTA = [
  [43, 45], [42, 39, 40, 31, 42, 25], [44, 19, 50, 15, 56, 16],
  [65, 16, 70, 22, 70, 29], [69, 33, 62, 34, 62, 29],
  [62, 25, 59, 23, 55, 24], [50, 25, 49, 32, 52, 39], [55, 45]
];

const RIGHT_EDGE = [[76, 39, 81, 48, 81, 57], [82, 70, 70, 84, 58, 85], [53, 86, 47, 84, 43, 82]];
const HEART = [
  [67, 35], ...RIGHT_EDGE, [36, 79, 31, 75, 26, 70], [18, 62, 16, 52, 19, 44],
  [22, 35, 30, 33, 38, 36], [43, 38, 44, 39, 48, 37], [54, 33, 60, 33, 67, 35]
];
const HEART_SHADOW = [
  [67, 35], ...RIGHT_EDGE, [58, 84, 73, 70, 74, 59], [76, 50, 73, 40, 67, 35]
];
const GLEAM = [
  [26, 47], [28, 42, 34, 40, 39, 41], [43, 42, 41, 46, 38, 46],
  [34, 46, 32, 48, 31, 51], [28, 55, 24, 52, 26, 47]
];

// 共通部分を同じ曲線にして、チューブが冠動脈の上を通るようにする。
const CORONARY_ENTRY = [[51, 40, 54, 43, 58, 47], [62, 51, 64, 55, 63, 60]];
const CORONARY = [[49, 35], ...CORONARY_ENTRY, [63, 66, 61, 70, 57, 74]];
const CATHETER = [
  [24, 26], [28, 20, 38, 18, 44, 22], [49, 25, 48, 30, 49, 35], ...CORONARY_ENTRY
];
// ステントは冠動脈の上の短い帯。縞を2本入れて、薬のカプセルに見えないようにする。
const STENT = [[57.5, 53], [68.3, 53], [68.3, 66], [57.5, 66]];
const STENT_STRIPES = [[[57.5, 57.33], [68.3, 57.33]], [[57.5, 61.67], [68.3, 61.67]]];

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

// ベジェを折れ線にして、塗りと輪郭で同じ座標を使う。
function flatten(path) {
  const points = [path[0]];
  for (const segment of path.slice(1)) {
    if (segment.length === 2) {
      points.push(segment);
      continue;
    }
    const [x0, y0] = points[points.length - 1];
    const [x1, y1, x2, y2, x3, y3] = segment;
    const steps = 24;
    for (let step = 1; step <= steps; step++) {
      const t = step / steps;
      const u = 1 - t;
      const start = u * u * u;
      const control1 = 3 * u * u * t;
      const control2 = 3 * u * t * t;
      const end = t * t * t;
      points.push([
        start * x0 + control1 * x1 + control2 * x2 + end * x3,
        start * y0 + control1 * y1 + control2 * y2 + end * y3
      ]);
    }
  }
  return points;
}

function renderPixels(size, maskable) {
  const stride = size * SUPERSAMPLE;
  const scale = stride * (maskable ? MASKABLE_SCALE : 1) / ARTBOARD;
  const inset = (stride - ARTBOARD * scale) / 2;
  const samples = new Uint8Array(stride * stride).fill(SKY);
  const toPixels = (path) => flatten(path).map(([x, y]) => [x * scale + inset, y * scale + inset]);

  function fillSpan(row, left, right, color) {
    const start = Math.max(0, Math.ceil(left - 0.5));
    const end = Math.min(stride, Math.ceil(right - 0.5));
    if (start < end) samples.fill(color, row * stride + start, row * stride + end);
  }

  function fillPolygon(points, color) {
    const heights = points.map((point) => point[1]);
    const start = Math.max(0, Math.ceil(Math.min(...heights) - 0.5));
    const end = Math.min(stride, Math.ceil(Math.max(...heights) - 0.5));
    for (let row = start; row < end; row++) {
      const y = row + 0.5;
      const crossings = [];
      let [x1, y1] = points[points.length - 1];
      for (const [x2, y2] of points) {
        if ((y1 > y) !== (y2 > y)) crossings.push(x1 + (y - y1) * (x2 - x1) / (y2 - y1));
        x1 = x2;
        y1 = y2;
      }
      crossings.sort((a, b) => a - b);
      for (let i = 0; i < crossings.length; i += 2) {
        fillSpan(row, crossings[i], crossings[i + 1], color);
      }
    }
  }

  // 線分の左右を塗り、各頂点に円を重ねて端と角を丸める。
  function stroke(points, width, color, closed = false) {
    const radius = width * scale / 2;
    let previous = closed ? points[points.length - 1] : points[0];
    for (const [x, y] of points) {
      const [px, py] = previous;
      const dx = x - px;
      const dy = y - py;
      const length = Math.sqrt(dx * dx + dy * dy);
      if (length > 0) {
        const nx = -dy * radius / length;
        const ny = dx * radius / length;
        fillPolygon([[px + nx, py + ny], [x + nx, y + ny], [x - nx, y - ny], [px - nx, py - ny]], color);
      }
      const top = Math.max(0, Math.ceil(y - radius - 0.5));
      const bottom = Math.min(stride, Math.ceil(y + radius - 0.5));
      for (let row = top; row < bottom; row++) {
        const dy = row + 0.5 - y;
        const halfWidth = Math.sqrt(Math.max(0, radius * radius - dy * dy));
        fillSpan(row, x - halfWidth, x + halfWidth, color);
      }
      previous = [x, y];
    }
  }

  function outlinedVessel(path) {
    const points = toPixels(path);
    fillPolygon(points, CORAL);
    stroke(points, OUTLINE, INK, true);
  }

  function outlinedStroke(path, width, color) {
    const points = toPixels(path);
    stroke(points, width + 2 * OUTLINE, INK);
    stroke(points, width, color);
  }

  outlinedVessel(UPPER_VESSEL);
  outlinedVessel(AORTA);
  const heart = toPixels(HEART);
  fillPolygon(heart, PINK);
  fillPolygon(toPixels(HEART_SHADOW), SHADOW);
  stroke(heart, OUTLINE, INK, true);
  fillPolygon(toPixels(GLEAM), WHITE);
  outlinedStroke(CORONARY, 4.8, CORAL);
  outlinedStroke(CATHETER, 5.6, WHITE);
  const stent = toPixels(STENT);
  fillPolygon(stent, GOLD);
  for (const stripe of STENT_STRIPES) stroke(toPixels(stripe), 1.8, INK);
  stroke(stent, OUTLINE, INK, true);

  const rgb = Buffer.alloc(size * size * 3);
  const sampleCount = SUPERSAMPLE * SUPERSAMPLE;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let red = 0;
      let green = 0;
      let blue = 0;
      for (let sy = 0; sy < SUPERSAMPLE; sy++) {
        const row = (y * SUPERSAMPLE + sy) * stride + x * SUPERSAMPLE;
        for (let sx = 0; sx < SUPERSAMPLE; sx++) {
          const color = PALETTE[samples[row + sx]];
          red += color[0];
          green += color[1];
          blue += color[2];
        }
      }
      const offset = (y * size + x) * 3;
      rgb[offset] = Math.round(red / sampleCount);
      rgb[offset + 1] = Math.round(green / sampleCount);
      rgb[offset + 2] = Math.round(blue / sampleCount);
    }
  }
  return rgb;
}

// size × size の PNG（Buffer）を返す
function renderIcon(size, { maskable = false } = {}) {
  return encodePng(size, size, renderPixels(size, maskable));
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

module.exports = { ICONS: ICONS, renderIcon: renderIcon, makeIcons: makeIcons, encodePng: encodePng };
