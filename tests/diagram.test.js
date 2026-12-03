'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const vm = require('node:vm');
const diagram = require('../src/js/diagram.js');
const { renderLongitudinal, renderCrossSection, escapeText } = diagram;

const SITES = ['prox', 'mla', 'dist'];
const SITE_NAMES = ['近位参照部', 'MLA 部位', '遠位参照部'];
const NOTE = '模式図（縦横の縮尺は実寸と異なる）';
const SVG_NS = 'http://www.w3.org/2000/svg';
const FULL = {
  sites: {
    prox: { lumenD: 3.40, eemD: 4.10, lumenArea: 9.00, eemArea: 13.20, pb: 31.8, invalid: false },
    mla: { lumenD: 1.60, eemD: 3.60, lumenArea: 2.00, eemArea: 10.20, pb: 80.4, invalid: false },
    dist: { lumenD: 2.70, eemD: 3.20, lumenArea: 5.70, eemArea: 8.00, pb: 28.8, invalid: false }
  },
  lesionLengthMm: 18,
  mlaRatio: 0.5,
  stent: { diameterMm: 3.00, lengthMm: 18, label: '3.00 × 18 mm' }
};

function assertEntities(value) {
  assert.doesNotMatch(value, /&(?!(?:amp|lt|gt|quot|#39);)/);
}

function readAttributes(source) {
  const attributes = {};
  const attribute = /\s+([A-Za-z_][\w:.-]*)="([^"<]*)"/y;
  while (attribute.lastIndex < source.length) {
    const match = attribute.exec(source);
    assert.ok(match, 'Expected a double-quoted attribute in ' + source);
    const [, name, value] = match;
    assert.equal(Object.prototype.hasOwnProperty.call(attributes, name), false, 'Duplicate attribute ' + name);
    assertEntities(value);
    attributes[name] = value;
  }
  return attributes;
}

function parseSvg(svg) {
  assert.ok(svg.startsWith('<svg '));
  assert.ok(svg.endsWith('</svg>'));
  const stack = [];
  const token = /<(\/?)([A-Za-z][\w:.-]*)([^<>]*?)(\/?)>|([^<]+)/gy;
  let root;
  while (token.lastIndex < svg.length) {
    const match = token.exec(svg);
    assert.ok(match, 'Expected a tag or escaped text in ' + svg);
    const [, closing, name, attrSource, selfClosing, body] = match;
    const parent = stack[stack.length - 1];
    if (body !== undefined) {
      assert.ok(parent, 'Text outside the root element');
      assertEntities(body);
      parent.text += body;
    } else if (closing) {
      assert.equal(parent && parent.name, name, 'Mismatched closing tag');
      assert.equal(attrSource + selfClosing, '');
      stack.pop();
    } else {
      const node = { name, attrs: readAttributes(attrSource), children: [], text: '' };
      if (parent) {
        parent.children.push(node);
      } else {
        assert.equal(root, undefined, 'More than one root element');
        root = node;
      }
      if (!selfClosing) stack.push(node);
    }
  }
  assert.equal(stack.length, 0, 'Unclosed tags');
  assert.equal(root.name, 'svg');
  return root;
}

function descendants(node) {
  return node.children.reduce(function (nodes, child) {
    return nodes.concat(child, descendants(child));
  }, []);
}

function byRole(root, role, site) {
  return descendants(root).find(function (node) {
    return node.attrs['data-role'] === role && (site === undefined || node.attrs['data-site'] === site);
  });
}

function assertAttributes(node, expected) {
  for (const [key, value] of Object.entries(expected)) {
    assert.equal(node.attrs[key], value, node.name + ' ' + key);
  }
}

function roleOrder(root) {
  return root.children.map(function (node) { return node.attrs['data-role']; }).filter(Boolean);
}

function assertNoRoles(root, roles) {
  for (const role of roles) assert.equal(byRole(root, role), undefined, 'Unexpected ' + role);
}

function renderFour(model, opts) {
  return [renderLongitudinal(model, opts)].concat(SITES.map(function (key) {
    return renderCrossSection(model, key, opts);
  }));
}

test('1. 4枚のSVGは整形式で、説明とアクセシブルな名前を持つ', function () {
  const [long, ...crosses] = renderFour(FULL).map(parseSvg);
  for (const root of [long, ...crosses]) {
    const [title, desc, background] = root.children;
    assert.deepEqual(root.children.slice(0, 3).map(function (node) { return node.name; }),
      ['title', 'desc', 'rect']);
    assertAttributes(root, {
      xmlns: SVG_NS,
      role: 'img',
      'aria-label': title.text,
      'aria-labelledby': title.attrs.id + ' ' + desc.attrs.id
    });
    assert.equal(root.attrs.width, undefined);
    assert.equal(root.attrs.height, undefined);
    assertAttributes(background, { x: '0', y: '0', width: '100%', height: '100%', fill: '#ffffff' });
  }
  assertAttributes(long, { viewBox: '0 0 340 262', 'data-diagram': 'longitudinal' });
  assert.equal(long.children[0].text, '長軸の模式図');
  assert.equal(long.children[1].text,
    '近位参照部 EEM 径 4.10 mm・内腔径 3.40 mm、MLA 部位 EEM 径 3.60 mm・内腔径 1.60 mm、' +
    '遠位参照部 EEM 径 3.20 mm・内腔径 2.70 mm、病変長 18 mm、提案ステント 3.00 × 18 mm、' + NOTE);
  for (const [index, root] of crosses.entries()) {
    assertAttributes(root, { viewBox: '0 0 112 186', 'data-diagram': 'cross', 'data-site': SITES[index] });
    assert.equal(root.children[0].text, SITE_NAMES[index] + 'の断面の模式図');
    assert.ok(root.children[1].text.endsWith(NOTE));
    assert.ok(descendants(root).filter(function (node) { return node.name === 'text'; })
      .every(function (node) { return !node.text.includes(NOTE); }));
  }
  assert.equal(crosses[0].children[1].text,
    'EEM 面積 13.20 mm²、内腔面積 9.00 mm²、PB 31.8%、提案ステント径 3.00 mm、' + NOTE);
});

test('2. FULL の描画順、座標、縮尺、ラベル、線種と模様が仕様どおり', function () {
  const [long, ...crosses] = renderFour(FULL).map(parseSvg);
  assert.deepEqual(roleOrder(long), [
    'note', 'plaque', 'lumen-fill', 'eem-outline', 'lumen-outline', 'stent',
    'site-line', 'site-line', 'site-line', 'site-label', 'site-label', 'site-label',
    'stent-label', 'dimension', 'dimension-label', 'legend'
  ]);
  for (const cross of crosses) {
    assert.deepEqual(roleOrder(cross), [
      'title-label', 'eem-circle', 'lumen-circle', 'stent-circle',
      'label-pb', 'label-lumen', 'label-eem', 'label-stent'
    ]);
  }
  assert.equal(byRole(long, 'note').text, NOTE);
  assertAttributes(byRole(long, 'note'), { x: '10.00', y: '14.00', 'font-size': '11', fill: '#374151' });
  assert.equal(byRole(long, 'dimension-label').text, '病変長 18 mm');
  assert.equal(byRole(long, 'stent-label').text, 'ステント 3.00 × 18 mm');
  assert.equal(byRole(crosses[0], 'label-pb').text, 'PB 31.8%');
  assert.equal(byRole(crosses[0], 'label-lumen').text, '内腔 9.00 mm²');
  assert.equal(byRole(crosses[0], 'label-eem').text, 'EEM 13.20 mm²');

  const eem = byRole(long, 'eem-outline');
  assertAttributes(eem, { fill: 'none', stroke: '#111827', 'stroke-width': '2' });
  assert.match(eem.attrs.d, /^M 10\.00 70\.00 L 50\.00 70\.00\b/);
  assert.match(eem.attrs.d, / M 10\.00 170\.00 L 50\.00 170\.00\b/);
  const eemYs = eem.attrs.d.match(/L 50\.00 (\d+\.\d+)/g).map(function (piece) {
    return Number(piece.split(' ')[2]);
  });
  assert.equal(((eemYs[1] - eemYs[0]) / FULL.sites.prox.eemD).toFixed(2), '24.39');
  assert.match(byRole(long, 'lumen-outline').attrs.d, /L 170\.00 100\.49\b.*L 170\.00 139\.51\b/);
  const mlaLine = byRole(long, 'site-line', 'mla');
  assertAttributes(mlaLine, { x1: '170.00', x2: '170.00', y1: '56.00', y2: '180.00', 'stroke-dasharray': '4 3' });
  for (const [index, key] of SITES.entries()) {
    assert.equal(byRole(long, 'site-label', key).text, SITE_NAMES[index]);
  }

  assertAttributes(byRole(long, 'stent'), {
    x: '50.00', width: '240.00', y: '83.41', height: '73.17',
    fill: 'url(#pci-long-strut)', 'fill-opacity': '0.55', stroke: '#1d4ed8', 'stroke-width': '1.5'
  });
  const longer = { ...FULL, stent: { ...FULL.stent, lengthMm: 23 } };
  assertAttributes(byRole(parseSvg(renderLongitudinal(longer)), 'stent'), { x: '16.67', width: '306.67' });
  const [span, leftTick, rightTick] = byRole(long, 'dimension').children;
  assertAttributes(span, { x1: '50.00', x2: '290.00', y1: '208.00', y2: '208.00' });
  assertAttributes(leftTick, { x1: '50.00', x2: '50.00', y1: '202.00', y2: '214.00' });
  assertAttributes(rightTick, { x1: '290.00', x2: '290.00', y1: '202.00', y2: '214.00' });

  assertAttributes(byRole(long, 'plaque'), { fill: 'url(#pci-long-plaque)' });
  const [plaque, strut] = long.children.find(function (node) { return node.name === 'defs'; }).children;
  assertAttributes(plaque, { width: '6.00', height: '6.00', patternTransform: 'rotate(45)' });
  assertAttributes(plaque.children[0], { fill: '#f3d9a4' });
  assertAttributes(plaque.children[1], { stroke: '#92400e', 'stroke-width': '1' });
  assertAttributes(strut, { width: '8.00', height: '8.00', patternTransform: 'rotate(45)' });
  assert.equal(strut.children.length, 2);
  assert.equal(strut.children[0].attrs.x1, strut.children[0].attrs.x2);
  assert.equal(strut.children[1].attrs.y1, strut.children[1].attrs.y2);
  assert.deepEqual(byRole(long, 'legend').children.filter(function (node) { return node.name === 'text'; })
    .map(function (node) { return node.text; }), ['EEM', '内腔', 'プラーク＋中膜', 'ステント']);

  const eemCircle = byRole(crosses[0], 'eem-circle');
  assertAttributes(eemCircle, { cx: '56.00', cy: '72.00', r: '46.00', fill: 'url(#pci-cs-prox-plaque)' });
  assert.equal((2 * Number(eemCircle.attrs.r) / FULL.sites.prox.eemD).toFixed(2), '22.44');
  assertAttributes(byRole(crosses[0], 'lumen-circle'), { r: '38.15', fill: '#fdecec' });
  assertAttributes(byRole(crosses[0], 'stent-circle'), { r: '33.66', fill: 'none', 'stroke-dasharray': '5 3' });
  const [sample, stentText] = byRole(crosses[0], 'label-stent').children;
  assert.equal(Number(sample.attrs.x2) - Number(sample.attrs.x1), 16);
  assert.equal(sample.attrs['stroke-dasharray'], '5 3');
  assert.equal(stentText.text, 'ステント 3.00 mm');
  assert.equal(stentText.attrs.y, '182.00');
});

test('3. 欠損の表示、単独部位の短い輪郭、プラークの重なりと補間', function () {
  for (const model of [{}, null, undefined, 3, 'sites', false]) {
    const [long, ...crosses] = renderFour(model).map(parseSvg);
    assert.equal(byRole(long, 'dimension-label').text, '病変長 未入力');
    assertNoRoles(long, ['eem-outline', 'lumen-outline', 'lumen-fill', 'plaque', 'stent', 'stent-label']);
    for (const [index, cross] of crosses.entries()) {
      assert.equal(byRole(long, 'site-label', SITES[index]).text, SITE_NAMES[index] + ': 未入力');
      assert.ok(byRole(long, 'site-line', SITES[index]));
      assert.equal(byRole(cross, 'missing').text, '未入力');
      assertNoRoles(cross, ['eem-circle', 'lumen-circle', 'stent-circle']);
    }
  }

  const missingMlaEem = { ...FULL, sites: { ...FULL.sites, mla: { ...FULL.sites.mla, eemD: null } } };
  const long = parseSvg(renderLongitudinal(missingMlaEem));
  const mla = parseSvg(renderCrossSection(missingMlaEem, 'mla'));
  assert.equal(byRole(long, 'site-label', 'mla').text, 'MLA 部位: EEM 未入力');
  assert.match(long.children[1].text, /MLA 部位 内腔径 1\.60 mm/);
  assert.doesNotMatch(byRole(long, 'eem-outline').attrs.d, /[ML] 170\.00 /);
  assert.match(byRole(long, 'plaque').attrs.points, /170\.00,75\.49 .*170\.00,164\.51/);
  assert.equal(byRole(mla, 'missing').text, 'EEM 未入力');
  assertNoRoles(mla, ['eem-circle']);
  assert.ok(byRole(mla, 'lumen-circle'));

  const bounds = [['10.00', '64.00'], ['156.00', '184.00'], ['276.00', '330.00']];
  for (const [index, key] of SITES.entries()) {
    const [left, right] = bounds[index];
    const single = parseSvg(renderLongitudinal({ sites: { [key]: { eemD: 4, lumenD: 2 } } }));
    assert.equal(byRole(single, 'eem-outline').attrs.d,
      `M ${left} 70.00 L ${right} 70.00 M ${left} 170.00 L ${right} 170.00`);
    assert.equal(byRole(single, 'lumen-outline').attrs.d,
      `M ${left} 95.00 L ${right} 95.00 M ${left} 145.00 L ${right} 145.00`);
  }

  const overlapModel = { sites: { prox: { eemD: 4 }, mla: { lumenD: 2 }, dist: { eemD: 2, lumenD: 1 } } };
  const overlap = parseSvg(renderLongitudinal(overlapModel));
  assert.equal(byRole(overlap, 'plaque').attrs.points,
    '170.00,82.50 290.00,95.00 330.00,95.00 330.00,145.00 290.00,145.00 170.00,157.50');
  assert.equal(byRole(overlap, 'site-label', 'prox').text, '近位参照部: 内腔 未入力');
  const eemOnly = parseSvg(renderCrossSection(overlapModel, 'prox'));
  assert.equal(byRole(eemOnly, 'missing').text, '内腔 未入力');
  assert.equal(byRole(eemOnly, 'eem-circle').attrs.fill, 'none');
  const disjoint = parseSvg(renderLongitudinal({ sites: { prox: { eemD: 4 }, dist: { lumenD: 2 } } }));
  assert.ok(byRole(disjoint, 'eem-outline'));
  assert.ok(byRole(disjoint, 'lumen-outline'));
  assertNoRoles(disjoint, ['plaque']);
});

test('4. 入力エラーの部位は径・面積・PBを描画と縮尺に使わない', function () {
  const model = {
    ...FULL,
    sites: {
      ...FULL.sites,
      prox: { ...FULL.sites.prox, eemD: 20, invalid: true },
      mla: { ...FULL.sites.mla, lumenD: 25 }
    }
  };
  const [long, prox, mla, dist] = renderFour(model).map(parseSvg);
  for (const [index, cross] of [prox, mla].entries()) {
    assert.equal(byRole(long, 'site-label', SITES[index]).text, SITE_NAMES[index] + ': 入力エラー');
    assert.ok(long.children[1].text.includes(SITE_NAMES[index] + ' 入力エラー'));
    assert.equal(byRole(cross, 'missing').text, '入力エラー');
    assert.equal(cross.children[1].text, '入力エラー、提案ステント径 3.00 mm、' + NOTE);
    assertNoRoles(cross, ['eem-circle', 'lumen-circle', 'stent-circle']);
    assert.equal(byRole(cross, 'label-pb').text, 'PB —');
    assert.equal(byRole(cross, 'label-lumen').text, '内腔 — mm²');
    assert.equal(byRole(cross, 'label-eem').text, 'EEM — mm²');
  }
  assert.equal(byRole(long, 'eem-outline').attrs.d,
    'M 276.00 70.00 L 330.00 70.00 M 276.00 170.00 L 330.00 170.00');
  assert.equal(byRole(dist, 'eem-circle').attrs.r, '46.00');
});

test('5. 不正な数値を欠損として扱い、表示用の桁数を保つ', function () {
  const empty = renderFour({});
  for (const value of [NaN, Infinity, -Infinity, -1, 0, '3.40', null, undefined]) {
    const model = {
      sites: { prox: { lumenD: value, eemD: value, lumenArea: value, eemArea: value, pb: value } },
      lesionLengthMm: value,
      stent: { diameterMm: value, lengthMm: value, label: 'test' }
    };
    const output = renderFour(model);
    assert.deepEqual(output, empty);
    for (const svg of output) assert.doesNotMatch(svg, /NaN|undefined|Infinity|null/);
  }
  const rounded = parseSvg(renderLongitudinal({ lesionLengthMm: 18.101 }));
  assert.equal(byRole(rounded, 'dimension-label').text, '病変長 18.1 mm');
  const cross = parseSvg(renderCrossSection({ sites: { prox: { pb: 52, lumenArea: 4.8, eemArea: 10 } } }, 'prox'));
  assert.equal(byRole(cross, 'label-pb').text, 'PB 52.0%');
  assert.equal(byRole(cross, 'label-lumen').text, '内腔 4.80 mm²');
  assert.equal(byRole(cross, 'label-eem').text, 'EEM 10.00 mm²');
});

test('6. MLAとステントの位置を制限し、同じ径を同じ縮尺で描く', function () {
  for (const [ratio, x, labelX] of [
    [0.25, '110.00', '110.00'], [0.5, '170.00', '170.00'], [0.75, '230.00', '230.00'],
    [0, '62.00', '71.00'], [1, '278.00', '269.00'], [null, '170.00', '170.00'],
    [-1, '62.00', '71.00'], [2, '278.00', '269.00'],
    ['0.25', '170.00', '170.00'], [NaN, '170.00', '170.00'], [Infinity, '170.00', '170.00']
  ]) {
    const long = parseSvg(renderLongitudinal({ ...FULL, mlaRatio: ratio }));
    assertAttributes(byRole(long, 'site-line', 'mla'), { x1: x, x2: x });
    assertAttributes(byRole(long, 'site-label', 'mla'), { x: labelX, y: '50.00' });
  }
  for (const [lengthMm, expectedX, expectedWidth] of [[0.1, 164, 12], [18, 50, 240], [100, 10, 320]]) {
    const model = { ...FULL, stent: { ...FULL.stent, lengthMm } };
    const band = byRole(parseSvg(renderLongitudinal(model)), 'stent');
    assertAttributes(band, { x: expectedX.toFixed(2), width: expectedWidth.toFixed(2) });
    assert.equal(Number(band.attrs.x) + Number(band.attrs.width) / 2, 170);
  }
  const long = parseSvg(renderLongitudinal(FULL));
  assert.match(byRole(long, 'eem-outline').attrs.d, /50\.00 70\.00 L 170\.00 76\.10 L 290\.00 80\.98/);
  const model = {
    sites: { prox: { eemD: 4.1, lumenD: 2 }, mla: { eemD: 3, lumenD: 2 }, dist: { eemD: 2, lumenD: 2 } },
    stent: { diameterMm: 6 }
  };
  const crosses = SITES.map(function (key) { return parseSvg(renderCrossSection(model, key)); });
  for (const cross of crosses) {
    assert.equal(byRole(cross, 'lumen-circle').attrs.r, '15.33');
    assert.equal(byRole(cross, 'stent-circle').attrs.r, '46.00');
  }
  const tiny = { sites: { prox: { eemD: Number.MIN_VALUE } } };
  assert.equal(byRole(parseSvg(renderCrossSection(tiny, 'prox')), 'eem-circle').attrs.r, '46.00');
  assert.match(byRole(parseSvg(renderLongitudinal(tiny)), 'eem-outline').attrs.d, /10\.00 70\.00/);
  const large = { sites: { prox: { eemArea: 1e20 } } };
  assertAttributes(byRole(parseSvg(renderCrossSection(large, 'prox')), 'label-eem'),
    { textLength: '106.00', lengthAdjust: 'spacingAndGlyphs' });
});

test('7. ステントの帯、円、ラベルはそれぞれの出力条件に従う', function () {
  const [long, ...crosses] = renderFour({ ...FULL, stent: null }).map(parseSvg);
  assertNoRoles(long, ['stent', 'stent-label']);
  for (const cross of crosses) assertNoRoles(cross, ['stent-circle', 'label-stent']);

  for (const model of [
    { ...FULL, stent: { ...FULL.stent, lengthMm: null } },
    { ...FULL, lesionLengthMm: null }
  ]) {
    const [long, prox] = renderFour(model).map(parseSvg);
    assertNoRoles(long, ['stent']);
    assert.equal(byRole(long, 'stent-label').text, 'ステント 3.00 × 18 mm');
    assert.ok(byRole(prox, 'stent-circle'));
    assert.ok(byRole(prox, 'label-stent'));
  }
  const onlyStent = { stent: { diameterMm: 3, label: 42 } };
  const cross = parseSvg(renderCrossSection(onlyStent, 'prox'));
  assertNoRoles(cross, ['stent-circle']);
  assert.ok(byRole(cross, 'label-stent'));
  assert.equal(byRole(parseSvg(renderLongitudinal(onlyStent)), 'stent-label').text, 'ステント ');

  const longLabel = '必要長'.repeat(30);
  const wideLabel = parseSvg(renderLongitudinal({ stent: { diameterMm: 3, label: longLabel } }));
  assert.equal(byRole(wideLabel, 'stent-label').text, 'ステント ' + longLabel);
  assertAttributes(byRole(wideLabel, 'stent-label'), { textLength: '320.00', lengthAdjust: 'spacingAndGlyphs' });
});

test('8. ステントの文言をエスケープし、禁止要素・属性・外部参照を生成しない', function () {
  const injection = `<script>alert(1)</script>&"'`;
  const escaped = '&lt;script&gt;alert(1)&lt;/script&gt;&amp;&quot;&#39;';
  assert.equal(escapeText(injection), escaped);
  assert.equal(escapeText(42), '42');
  assert.equal(escapeText(null), 'null');
  const unusualLabel = parseSvg(renderLongitudinal({ stent: { diameterMm: 3, label: 'A\u0000\uD800🟦' } }));
  assert.equal(byRole(unusualLabel, 'stent-label').text, 'ステント A🟦');
  const [long, ...crosses] = renderFour({ ...FULL, stent: { ...FULL.stent, label: injection } });
  assert.equal(byRole(parseSvg(long), 'stent-label').text, 'ステント ' + escaped);
  assert.ok(parseSvg(long).children[1].text.includes('提案ステント ' + escaped));
  const forbidden = /^(?:script|foreignObject|image|use|a)$/i;
  for (const svg of [long, ...crosses]) {
    const root = parseSvg(svg);
    for (const node of [root, ...descendants(root)]) {
      assert.doesNotMatch(node.name, forbidden);
      for (const [name, value] of Object.entries(node.attrs)) {
        assert.doesNotMatch(name, /^(?:on|(?:.*:)?href$)/i);
        if (name === 'style') assert.doesNotMatch(value, /url\s*\(/i);
      }
    }
    assert.deepEqual(svg.match(/https?:[^\s"]+/g), [SVG_NS]);
  }
});

test('9. idは接頭辞で分離され、模様の参照先も各図の中にある', function () {
  const defaultPrefixes = ['pci-long', 'pci-cs-prox', 'pci-cs-mla', 'pci-cs-dist'];
  const ids = new Set();
  for (const [index, svg] of renderFour(FULL).entries()) {
    const prefix = defaultPrefixes[index];
    const localIds = new Set();
    const nodes = descendants(parseSvg(svg));
    for (const { attrs } of nodes) {
      if (attrs.id !== undefined) {
        assert.ok(attrs.id.startsWith(prefix + '-'));
        assert.ok(!ids.has(attrs.id), 'Repeated id ' + attrs.id);
        ids.add(attrs.id);
        localIds.add(attrs.id);
      }
    }
    for (const { attrs } of nodes) {
      if (attrs.fill && attrs.fill.startsWith('url(')) {
        const ref = attrs.fill.match(/^url\(#([\w-]+)\)$/);
        assert.ok(ref && localIds.has(ref[1]));
      }
    }
  }
  for (const svg of renderFour(FULL, { idPrefix: 'Chart-1_a' })) {
    const ids = descendants(parseSvg(svg)).map(function (node) { return node.attrs.id; }).filter(Boolean);
    assert.ok(ids.length >= 2);
    assert.ok(ids.every(function (id) { return id.startsWith('Chart-1_a-'); }));
  }
  for (const idPrefix of ['bad prefix', 'bad"prefix', 'bad\n', '1bad', '', 12]) {
    assert.deepEqual(renderFour(FULL, { idPrefix }), renderFour(FULL));
  }
});

test('10. 生成は決定的でモデルを変更せず、Nodeとclassic scriptで公開される', function () {
  const sites = {};
  for (const key of SITES) sites[key] = Object.freeze({ ...FULL.sites[key] });
  const frozen = Object.freeze({
    ...FULL, sites: Object.freeze(sites), stent: Object.freeze({ ...FULL.stent })
  });
  assert.deepEqual(renderFour(frozen), renderFour(frozen));
  assert.deepEqual(frozen, FULL);
  for (const key of ['x', 'constructor', null, undefined]) {
    assert.throws(function () { renderCrossSection(frozen, key); }, TypeError);
  }
  assert.equal(diagram.VERSION, '1.1.0');
  assert.deepEqual(Object.keys(diagram).sort(), ['VERSION', 'escapeText', 'inputSectionNote', 'renderCrossSection', 'renderGuide',
    'renderInputSection', 'renderLongitudinal', 'renderSiteMap', 'siteMapLayout']);

  const source = fs.readFileSync(require.resolve('../src/js/diagram.js'), 'utf8');
  const window = { PCI: { existing: true } };
  vm.runInNewContext(source, { window });
  assert.equal(window.PCI.existing, true);
  assert.equal(window.PCI.diagram.VERSION, diagram.VERSION);
  assert.equal(window.PCI.diagram.renderLongitudinal(frozen), renderLongitudinal(frozen));
  assert.equal(window.PCI.diagram.renderCrossSection(frozen, 'mla'), renderCrossSection(frozen, 'mla'));
});

// ───────────────────────── 入力画面の図（docs/design-input-diagram.md 4章） ─────────────────────────

const { renderInputSection, inputSectionNote, renderSiteMap, renderGuide, siteMapLayout } = diagram;
const FOCUS = '#7c3aed';
const INPUT = {
  sites: {
    prox: { lumenShape: { area: 8.4, min: 3.1, max: 3.4 }, eemShape: { area: 12.6, min: 3.9, max: 4.1 }, inputError: false },
    mla: { lumenShape: { area: 2.1, min: 1.4, max: 1.9 }, eemShape: { area: 11.0, min: 3.6, max: 3.9 }, inputError: false },
    dist: { lumenShape: { area: 6.2, min: null, max: null }, eemShape: { area: null, min: 3.3, max: null }, inputError: false }
  },
  stent: { diameterMm: 3.00, lengthMm: 18, label: '3.00 × 18 mm' }
};
const K = 51 / (4.1 / 2);   // (112/2 − 5) ÷ 最大径の半分。この INPUT では近位の EEM 最大径 4.1 mm が最大
const px = (mm) => (mm * K).toFixed(2);

function inputSvg(model, key, opts) { return parseSvg(renderInputSection(model, key, opts)); }

test('11. 入力画面の断面図: 楕円・1方向の円・等価円と、3部位で共通の縮尺', function () {
  const prox = inputSvg(INPUT, 'prox');
  assertAttributes(prox, { 'data-diagram': 'input-cross', 'data-site': 'prox', 'data-state': 'ok', viewBox: '0 0 112 112' });
  assertAttributes(byRole(prox, 'eem-shape'), { rx: '51.00', ry: px(3.9 / 2), cx: '56.00', cy: '56.00', transform: 'rotate(-18 56.00 56.00)' });
  assertAttributes(byRole(prox, 'lumen-shape'), { rx: px(3.4 / 2), ry: px(3.1 / 2) });
  assert.match(byRole(prox, 'eem-shape').attrs.fill, /^url\(#pci-in-prox-plaque\)$/);
  assertAttributes(byRole(prox, 'stent-circle'), { r: px(1.5), 'stroke-dasharray': '5 3' });
  assert.ok(byRole(prox, 'catheter'));
  assert.ok(prox.children[1].text.includes('EEM 楕円（最小径 3.90 mm・最大径 4.10 mm）'));
  // 遠位: 内腔は面積だけ → 等価円、EEM は最小径だけ → その径の円
  const dist = inputSvg(INPUT, 'dist');
  const r = Math.sqrt(6.2 / Math.PI);
  assertAttributes(byRole(dist, 'lumen-shape'), { rx: px(r), ry: px(r) });
  assertAttributes(byRole(dist, 'eem-shape'), { rx: px(1.65), ry: px(1.65) });
  assert.ok(dist.children[1].text.includes('内腔 円（面積 6.20 mm² から換算）'));
  assert.ok(dist.children[1].text.includes('EEM 円（径 3.30 mm）'));
  // 同じ径は部位が違っても同じ大きさ
  const same = { sites: { prox: { eemShape: { min: 3, max: 3 } }, dist: { eemShape: { min: 3, max: 3 } }, mla: { eemShape: { max: 4 } } } };
  assert.equal(byRole(inputSvg(same, 'prox'), 'eem-shape').attrs.rx, byRole(inputSvg(same, 'dist'), 'eem-shape').attrs.rx);
  // 縮尺の上限は 8 mm（打ち間違いの値でほかの図が潰れない）。入力エラーの部位は縮尺に入れない
  const typo = { sites: { prox: { eemShape: { max: 41 } }, dist: { eemShape: { min: 3.2, max: 3.4 } } } };
  assert.equal(byRole(inputSvg(typo, 'dist'), 'eem-shape').attrs.rx, (1.7 * 51 / 4).toFixed(2));
  const errorBig = { sites: { prox: { eemShape: { max: 30 }, lumenShape: { max: 31 }, inputError: true }, dist: { eemShape: { min: 4, max: 4 } } } };
  assert.equal(byRole(inputSvg(errorBig, 'dist'), 'eem-shape').attrs.rx, '51.00');
});

test('12. 入力中の表示: 6つの欄それぞれ、その境界を紫にし、面積は塗り、径は中心を通る線', function () {
  for (const boundary of ['lumen', 'eem']) {
    for (const item of ['area', 'min', 'max']) {
      const focus = boundary + '.' + item;
      const svg = inputSvg(INPUT, 'prox', { focus });
      assert.equal(svg.attrs['data-focus'], focus);
      const own = byRole(svg, boundary + '-shape');
      const other = byRole(svg, (boundary === 'eem' ? 'lumen' : 'eem') + '-shape');
      assert.equal(own.attrs.stroke, FOCUS, focus);
      assert.notEqual(other.attrs.stroke, FOCUS, focus);
      if (item === 'area') {
        // 面積が入っていれば、入れた面積そのものの円（径から描いた形と比べられる）
        const area = byRole(svg, 'focus-area');
        assert.ok(area, focus);
        assert.equal(area.name, 'circle');
        assert.equal(area.attrs['data-basis'], 'area');
        assert.equal(area.attrs.r, px(Math.sqrt(INPUT.sites.prox[boundary + 'Shape'].area / Math.PI)));
        assert.equal(byRole(svg, 'focus-axis'), undefined);
      } else {
        const axis = byRole(svg, 'focus-axis');
        assert.equal(axis.attrs['data-item'], focus);
        const main = axis.children[0].attrs;
        const length = Math.hypot(main.x2 - main.x1, main.y2 - main.y1);
        const value = INPUT.sites.prox[boundary + 'Shape'][item];
        assert.ok(Math.abs(length - value * K) < 0.02, focus + ' の線の長さ');
        assert.equal(byRole(svg, 'focus-area'), undefined);
      }
    }
  }
  // 面積が空欄の境界で面積の欄を選んだら、境界の形を塗る
  const shapeArea = byRole(inputSvg(INPUT, 'dist', { focus: 'eem.area' }), 'focus-area');
  assertAttributes(shapeArea, { 'data-basis': 'shape', rx: px(1.65), ry: px(1.65) });
  // 面積だけの円に、入っていない最小径の線は引かない
  const areaOnly = inputSvg(INPUT, 'dist', { focus: 'lumen.min' });
  assert.equal(byRole(areaOnly, 'focus-axis'), undefined);
  assert.equal(byRole(areaOnly, 'lumen-shape').attrs.stroke, FOCUS);
  // 知らない値は入力中として扱わない
  for (const focus of ['lumen', 'eem.mean', 'x', 12, null]) {
    const svg = inputSvg(INPUT, 'prox', { focus });
    assert.equal(svg.attrs['data-focus'], undefined);
    assert.equal(descendants(svg).some(function (node) { return node.attrs.stroke === FOCUS; }), false);
  }
});

test('13. 未入力・入力エラー・片方の境界だけの描き方', function () {
  const empty = inputSvg({}, 'mla');
  assert.equal(empty.attrs['data-state'], 'empty');
  assert.equal(byRole(empty, 'missing').text, '未入力');
  assertNoRoles(empty, ['eem-shape', 'lumen-shape', 'stent-circle', 'catheter']);
  // 入力エラー: 両方の境界を赤の破線で描き「入力を確認」。ステント・カテーテル・入力中の表示は出さない
  const error = { sites: { dist: { lumenShape: { min: 3.6, max: 3.8 }, eemShape: { min: 3.3, max: 3.5 }, inputError: true } }, stent: { diameterMm: 3 } };
  const err = inputSvg(error, 'dist', { focus: 'lumen.min' });
  assert.equal(err.attrs['data-state'], 'error');
  assertAttributes(byRole(err, 'eem-shape'), { stroke: '#b91c1c', 'stroke-dasharray': '4 3', fill: 'none' });
  assertAttributes(byRole(err, 'lumen-shape'), { stroke: '#b91c1c', 'stroke-dasharray': '4 3' });
  assert.equal(byRole(err, 'error-label').text, '入力を確認');
  assertNoRoles(err, ['stent-circle', 'catheter', 'focus-axis', 'focus-area']);
  assert.ok(err.children[1].text.includes('入力を確認'));
  // EEM だけ: 斜線なし（白）、カテーテルなし、ステントの円は中心
  const eemOnly = inputSvg({ sites: { prox: { eemShape: { min: 3.8, max: 4.0 } } }, stent: { diameterMm: 3 } }, 'prox');
  assert.equal(byRole(eemOnly, 'eem-shape').attrs.fill, '#ffffff');
  assertNoRoles(eemOnly, ['lumen-shape', 'catheter']);
  assertAttributes(byRole(eemOnly, 'stent-circle'), { cx: '56.00', cy: '56.00' });
  assert.equal(descendants(eemOnly).some(function (node) { return node.name === 'pattern'; }), false);
  // MLA 部位だけ内腔を少しずらす。ずらしても EEM からはみ出さない
  const mla = byRole(inputSvg(INPUT, 'mla'), 'lumen-shape').attrs;
  const prox = byRole(inputSvg(INPUT, 'prox'), 'lumen-shape').attrs;
  assert.notEqual(mla.cx, '56.00');
  assert.deepEqual([prox.cx, prox.cy], ['56.00', '56.00']);
  const shift = Math.hypot(mla.cx - 56, mla.cy - 56);
  assert.ok(shift > 0 && shift <= 6.0001);
  assert.ok(shift + 1.9 / 2 * K <= 3.6 / 2 * K, 'EEM の内側');
  const thin = { sites: { mla: { lumenShape: { min: 3.4, max: 3.5 }, eemShape: { min: 3.5, max: 3.6 } } } };
  assertAttributes(byRole(inputSvg(thin, 'mla'), 'lumen-shape'), { cx: '56.00', cy: '56.00' });
  assert.throws(function () { renderInputSection(INPUT, 'x'); }, TypeError);
});

test('14. 見取り図: 番号・部位名・病変長・入力中の表示、値のない部位は形を補わない', function () {
  const model = { sites: { prox: { lumenD: 3.25, eemD: 4.0 }, mla: { lumenD: 1.65, eemD: 3.75 }, dist: { lumenD: 2.8, eemD: 3.4 } }, lesionLengthMm: 18.1, mlaRatio: 0.5 };
  const map = parseSvg(renderSiteMap(model, { focus: 'mla' }));
  assertAttributes(map, { 'data-diagram': 'site-map', viewBox: '0 0 340 186', 'data-focus': 'mla' });
  assert.equal(byRole(map, 'note').text, NOTE);
  assert.deepEqual(descendants(map).filter(function (n) { return n.attrs['data-role'] === 'direction'; }).map(function (n) { return n.text; }),
    ['← 近位（大動脈側）', '遠位（末梢側） →']);
  SITES.forEach(function (key, index) {
    assert.equal(byRole(map, 'marker-no', key).text, String(index + 1));
    assert.equal(byRole(map, 'marker-name', key).text, ['近位参照部', 'MLA', '遠位参照部'][index]);
    assert.equal(byRole(map, 'marker', key).attrs.fill, key === 'mla' ? FOCUS : '#ffffff');
  });
  assert.equal(byRole(map, 'dimension-label').text, '病変長 18.1 mm');
  assert.ok(byRole(map, 'eem-outline') && byRole(map, 'lumen-outline') && byRole(map, 'plaque'));
  assertNoRoles(map, ['stent', 'stent-label', 'empty']);
  // 病変長の欄を入力中 → 寸法線を紫に
  const length = parseSvg(renderSiteMap(model, { focus: 'length' }));
  assert.equal(byRole(length, 'dimension').children[0].attrs.stroke, FOCUS);
  assert.equal(byRole(length, 'dimension-label').attrs.fill, FOCUS);
  // 値が何もない → 外形を描かず文で知らせる。病変長は「未入力」
  const empty = parseSvg(renderSiteMap({}));
  assert.equal(byRole(empty, 'empty').text, '計測値を入力すると血管の形を描きます');
  assertNoRoles(empty, ['eem-outline', 'lumen-outline', 'plaque', 'lumen-fill']);
  assert.equal(byRole(empty, 'dimension-label').text, '病変長 未入力');
  assert.equal(empty.attrs['data-focus'], undefined);
  // 入力エラーの部位（invalid）は描かない
  const invalid = parseSvg(renderSiteMap({ sites: { prox: { lumenD: 3, eemD: 4, invalid: true } } }));
  assert.equal(byRole(invalid, 'empty').text, '計測値を入力すると血管の形を描きます');
  // MLA の位置は mlaRatio から。番号のボタンと部位名が重ならないよう参照部から 50 以上離す。ボタンの位置と一致
  for (const [ratio, x] of [[0.5, '170.00'], [0, '100.00'], [1, '240.00'], [0.25, '110.00'], [0.15, '100.00']]) {
    const m = { ...model, mlaRatio: ratio };
    assert.equal(byRole(parseSvg(renderSiteMap(m)), 'marker', 'mla').attrs.cx, x);
    assert.equal(siteMapLayout(m).markers.mla.x.toFixed(2), x);
  }
  assert.deepEqual(siteMapLayout({}), { width: 340, height: 186, markers: { prox: { x: 50, y: 50 }, mla: { x: 170, y: 50 }, dist: { x: 290, y: 50 } } });
});

test('15. 図の見方は数値を含まず、新しい図も禁止要素・外部参照を作らず、id は図ごとに分かれる', function () {
  const guide = parseSvg(renderGuide());
  assert.equal(guide.attrs['data-diagram'], 'guide');
  for (const node of [guide, ...descendants(guide)]) assert.doesNotMatch(node.text, /[0-9０-９]/);
  assert.deepEqual(['label-max', 'label-min', 'label-lumen', 'label-eem'].map(function (role) { return byRole(guide, role).text; }),
    ['最大径', '最小径', '内腔', 'EEM（外弾性板）']);
  const svgs = [
    ['pci-in-prox', renderInputSection(INPUT, 'prox', { focus: 'eem.area' })],
    ['pci-in-mla', renderInputSection(INPUT, 'mla')],
    ['pci-in-dist', renderInputSection(INPUT, 'dist')],
    ['pci-map', renderSiteMap({ sites: { prox: { lumenD: 3, eemD: 4 }, dist: { lumenD: 2.5, eemD: 3 } } })],
    ['pci-guide', renderGuide()]
  ];
  const forbidden = /^(?:script|foreignObject|image|use|a)$/i;
  const ids = new Set();
  for (const [prefix, svg] of svgs) {
    const root = parseSvg(svg);
    const nodes = [root, ...descendants(root)];
    const local = new Set();
    for (const node of nodes) {
      assert.doesNotMatch(node.name, forbidden);
      for (const name of Object.keys(node.attrs)) assert.doesNotMatch(name, /^(?:on|(?:.*:)?href$)/i);
      if (node.attrs.id !== undefined) {
        assert.ok(node.attrs.id.startsWith(prefix + '-'), node.attrs.id);
        assert.ok(!ids.has(node.attrs.id));
        ids.add(node.attrs.id);
        local.add(node.attrs.id);
      }
    }
    for (const node of nodes) {
      if (node.attrs.fill && node.attrs.fill.startsWith('url(')) assert.ok(local.has(node.attrs.fill.slice(5, -1)));
    }
    assert.deepEqual(svg.match(/https?:[^\s"]+/g), [SVG_NS]);
  }
  // 接頭辞の指定、決定性、モデルを変えない
  assert.ok(renderInputSection(INPUT, 'prox', { idPrefix: 'in-1' }).includes('id="in-1-title"'));
  assert.ok(renderSiteMap({}, { idPrefix: 'map-1' }).includes('id="map-1-title"'));
  const frozen = JSON.parse(JSON.stringify(INPUT));
  Object.freeze(frozen);
  assert.equal(renderInputSection(frozen, 'mla', { focus: 'lumen.max' }), renderInputSection(INPUT, 'mla', { focus: 'lumen.max' }));
  assert.deepEqual(frozen, JSON.parse(JSON.stringify(INPUT)));
});

test('16. はみ出しの注記、カテーテルの目印、ステントの円の中心、入力を確認の優先、見取り図の灰色と病変長', function () {
  // EEM が1方向の径・面積だけ（近似の円）で、内腔の楕円が外に出る → 近似のための注記
  const single = { sites: { dist: { eemShape: { max: 3.5 }, lumenShape: { min: 3.0, max: 3.8 } } } };
  assert.equal(inputSectionNote(single, 'dist'), '図の EEM は1方向の径から描いた円（近似）なので、内腔がはみ出して見えます');
  assert.equal(inputSvg(single, 'dist').attrs['data-protrude'], 'true');
  const area = { sites: { dist: { eemShape: { area: 10 }, lumenShape: { min: 2.6, max: 3.6 } } } };
  assert.equal(inputSectionNote(area, 'dist'), '図の EEM は面積から描いた円（近似）なので、内腔がはみ出して見えます');
  const lumenApprox = { sites: { dist: { eemShape: { min: 3.0, max: 4.0 }, lumenShape: { min: 3.2 } } } };
  assert.equal(inputSectionNote(lumenApprox, 'dist'), '図の内腔は1方向の径から描いた円（近似）なので、EEM からはみ出して見えます');
  // 楕円どうしで外に出る → 値の確認を促す
  const ellipses = { sites: { dist: { eemShape: { min: 3.0, max: 4.0 }, lumenShape: { min: 3.2, max: 3.4 } } } };
  assert.equal(inputSectionNote(ellipses, 'dist'), '内腔が EEM からはみ出して描かれています。最小径・最大径の値を確認してください');
  assert.ok(inputSvg(ellipses, 'dist').children[1].text.includes('最小径・最大径の値を確認'));
  // 収まっていれば注記なし。入力を確認の部位も注記なし
  assert.equal(inputSectionNote(INPUT, 'prox'), '');
  assert.equal(inputSvg(INPUT, 'prox').attrs['data-protrude'], undefined);
  assert.equal(inputSectionNote({ sites: { dist: { ...ellipses.sites.dist, inputError: true } } }, 'dist'), '');
  assert.throws(function () { inputSectionNote(INPUT, 'x'); }, TypeError);

  // カテーテルの目印は内腔の中心から外し（径は内腔の中心で測る）、内腔の内側に置く。小さい内腔では中心
  const prox = inputSvg(INPUT, 'prox');
  const lumen = byRole(prox, 'lumen-shape').attrs;
  const cath = byRole(prox, 'catheter').attrs;
  const offset = Math.hypot(cath.cx - lumen.cx, cath.cy - lumen.cy);
  const a = 3.4 / 2 * K;
  const b = 3.1 / 2 * K;
  assert.ok(offset > 5, 'カテーテルは中心にない');
  assert.ok(offset + 3.5 <= a * b / Math.sqrt((a * a + b * b) / 2), 'カテーテルは内腔の内側');
  const tiny = inputSvg({ sites: { prox: { lumenShape: { min: 0.3, max: 0.3 }, eemShape: { min: 4, max: 4 } } } }, 'prox');
  assert.deepEqual([byRole(tiny, 'catheter').attrs.cx, byRole(tiny, 'catheter').attrs.cy],
    [byRole(tiny, 'lumen-shape').attrs.cx, byRole(tiny, 'lumen-shape').attrs.cy]);
  const guide = parseSvg(renderGuide());
  const guideCath = byRole(guide, 'catheter').attrs;
  const guideLumen = byRole(guide, 'lumen-shape').attrs;
  assert.ok(Math.hypot(guideCath.cx - guideLumen.cx, guideCath.cy - guideLumen.cy) > 5, '図の見方でも径の線の交点から外す');

  // 提案ステント径の円は EEM の中心（MLA で内腔をずらしても）。提案がなければ描かない
  assertAttributes(byRole(inputSvg(INPUT, 'mla'), 'stent-circle'), { cx: '56.00', cy: '56.00' });
  assertNoRoles(inputSvg({ sites: INPUT.sites }, 'prox'), ['stent-circle']);

  // 入力を確認の部位は、値がなくても「入力を確認」（未入力より優先）。入力中の表示も出さない
  const onlyError = inputSvg({ sites: { mla: { inputError: true } } }, 'mla', { focus: 'lumen.area' });
  assert.equal(onlyError.attrs['data-state'], 'error');
  assert.equal(onlyError.attrs['data-focus'], undefined);
  assert.equal(byRole(onlyError, 'error-label').text, '入力を確認');
  assertNoRoles(onlyError, ['missing', 'eem-shape', 'lumen-shape', 'focus-area']);

  // 見取り図: 値のない部位は灰色（入力中なら紫）。病変長が数値でなければ「入力を確認」
  const partial = { sites: { prox: { lumenD: 3, eemD: 4 }, dist: { lumenD: 2.5, eemD: 3 } }, lesionLengthError: true, lesionLengthMm: null };
  const map = parseSvg(renderSiteMap(partial));
  assertAttributes(byRole(map, 'marker', 'mla'), { stroke: '#9ca3af', 'data-missing': 'true' });
  assert.equal(byRole(map, 'marker-name', 'mla').attrs.fill, '#9ca3af');
  assert.equal(byRole(map, 'marker', 'prox').attrs['data-missing'], undefined);
  assert.equal(byRole(parseSvg(renderSiteMap(partial, { focus: 'mla' })), 'marker', 'mla').attrs.fill, FOCUS);
  assert.equal(byRole(map, 'dimension-label').text, '病変長 入力を確認');
  assert.equal(byRole(map, 'dimension-label').attrs.fill, '#b91c1c');
});
