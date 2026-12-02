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
  assert.equal(diagram.VERSION, '1.0.0');
  assert.deepEqual(Object.keys(diagram).sort(), ['VERSION', 'escapeText', 'renderCrossSection', 'renderLongitudinal']);

  const source = fs.readFileSync(require.resolve('../src/js/diagram.js'), 'utf8');
  const window = { PCI: { existing: true } };
  vm.runInNewContext(source, { window });
  assert.equal(window.PCI.existing, true);
  assert.equal(window.PCI.diagram.VERSION, diagram.VERSION);
  assert.equal(window.PCI.diagram.renderLongitudinal(frozen), renderLongitudinal(frozen));
  assert.equal(window.PCI.diagram.renderCrossSection(frozen, 'mla'), renderCrossSection(frozen, 'mla'));
});
