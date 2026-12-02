(function () {
  'use strict';

  const SITE_KEYS = ['prox', 'mla', 'dist'];
  const SITE_NAMES = { prox: '近位参照部', mla: 'MLA 部位', dist: '遠位参照部' };
  const NOTE = '模式図（縦横の縮尺は実寸と異なる）';
  const FONT = "system-ui, -apple-system, 'Hiragino Sans', 'Noto Sans JP', 'Yu Gothic UI', sans-serif";
  const INK = '#111827';
  const EEM_STROKE = 'stroke="#111827" stroke-width="2"';
  const LUMEN_STROKE = 'stroke="#b91c1c" stroke-width="1.5"';
  const STENT_STROKE = 'stroke="#1d4ed8" stroke-width="1.5"';
  const STENT_DASH = STENT_STROKE + ' stroke-dasharray="5 3"';
  const LUMEN_FILL = '#fdecec';
  const X_LEFT = 10;
  const X_PROX = 50;
  const X_MID = 170;
  const X_DIST = 290;
  const X_RIGHT = 330;
  const Y_CENTER = 120;
  const STUB = 14;

  const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

  function escapeText(value) {
    return String(value).replace(/[&<>"']/g, function (character) {
      return ENTITIES[character];
    });
  }

  function fixed(value) {
    return escapeText(value.toFixed(2));
  }

  function asObject(value) {
    return value !== null && typeof value === 'object' ? value : {};
  }

  function positive(value) {
    return Number.isFinite(value) && value > 0 ? value : null;
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function stentLabel(value) {
    // XML 1.0 cannot represent disallowed controls or unpaired surrogates as text.
    return typeof value === 'string'
      ? value.replace(/[^\u0009\u000A\u000D\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '')
      : '';
  }

  function normalizeSite(source) {
    const site = asObject(source);
    const lumenD = positive(site.lumenD);
    const eemD = positive(site.eemD);
    const invalid = site.invalid === true || (lumenD !== null && eemD !== null && lumenD > eemD);
    return {
      invalid,
      lumenD: invalid ? null : lumenD,
      eemD: invalid ? null : eemD,
      lumenArea: invalid ? null : positive(site.lumenArea),
      eemArea: invalid ? null : positive(site.eemArea),
      pb: invalid ? null : positive(site.pb)
    };
  }

  function normalizeModel(model) {
    const source = asObject(model);
    const sourceSites = asObject(source.sites);
    const stentSource = asObject(source.stent);
    const diameterMm = positive(stentSource.diameterMm);
    const sites = {};
    let maxD = diameterMm || 0;
    for (const key of SITE_KEYS) {
      const site = normalizeSite(sourceSites[key]);
      sites[key] = site;
      maxD = Math.max(maxD, site.lumenD || 0, site.eemD || 0);
    }

    return {
      sites,
      maxD,
      lesionLengthMm: positive(source.lesionLengthMm),
      mlaRatio: Number.isFinite(source.mlaRatio) ? clamp(source.mlaRatio, 0, 1) : 0.5,
      stent: diameterMm === null ? null : {
        diameterMm,
        lengthMm: positive(stentSource.lengthMm),
        label: stentLabel(stentSource.label)
      }
    };
  }

  function idPrefix(opts, fallback) {
    const prefix = asObject(opts).idPrefix;
    return typeof prefix === 'string' && /^[A-Za-z][A-Za-z0-9_-]*$/.test(prefix) ? prefix : fallback;
  }

  function svgStart(viewBox, diagram, prefix, title, description, attrs = '') {
    const titleId = prefix + '-title';
    const descId = prefix + '-desc';
    const escapedTitle = escapeText(title);
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" role="img" aria-label="${escapedTitle}" aria-labelledby="${titleId} ${descId}" data-diagram="${diagram}"${attrs}>` +
      `<title id="${titleId}">${escapedTitle}</title><desc id="${descId}">${escapeText(description)}</desc>` +
      '<rect x="0" y="0" width="100%" height="100%" fill="#ffffff"/>';
  }

  function label(role, value, x, y, size, attrs = '', color = INK) {
    const roleAttr = role ? ` data-role="${role}"` : '';
    return `<text${roleAttr} x="${fixed(x)}" y="${fixed(y)}" font-family="${FONT}" font-size="${size}" fill="${color}"${attrs}>${escapeText(value)}</text>`;
  }

  function fitLabel(value, width) {
    // Estimate the 12-unit label width without measuring text in a browser.
    let estimate = 0;
    for (const character of value) {
      if (/[ .,²]/.test(character)) estimate += 4;
      else if (/[A-Za-z0-9+-]/.test(character) && !'MmWw'.includes(character)) estimate += 9;
      else estimate += 12;
    }
    return estimate > width ? ` textLength="${fixed(width)}" lengthAdjust="spacingAndGlyphs"` : '';
  }

  function line(x1, y1, x2, y2, attrs) {
    return `<line x1="${fixed(x1)}" y1="${fixed(y1)}" x2="${fixed(x2)}" y2="${fixed(y2)}" ${attrs}/>`;
  }

  function rect(x, y, width, height, attrs) {
    return `<rect x="${fixed(x)}" y="${fixed(y)}" width="${fixed(width)}" height="${fixed(height)}" ${attrs}/>`;
  }

  function pattern(prefix, name, size, contents) {
    return `<pattern id="${prefix}-${name}" patternUnits="userSpaceOnUse" width="${fixed(size)}" height="${fixed(size)}" patternTransform="rotate(45)">${contents}</pattern>`;
  }

  function plaquePattern(prefix) {
    return pattern(prefix, 'plaque', 6, rect(0, 0, 6, 6, 'fill="#f3d9a4"') +
      line(3, 0, 3, 6, 'stroke="#92400e" stroke-width="1"'));
  }

  function stentPattern(prefix) {
    const stroke = 'stroke="#1d4ed8" stroke-width="1"';
    return pattern(prefix, 'strut', 8, line(4, 0, 4, 8, stroke) + line(0, 4, 8, 4, stroke));
  }

  function diameterStatus(site) {
    if (site.invalid) return '入力エラー';
    if (site.lumenD === null && site.eemD === null) return '未入力';
    if (site.eemD === null) return 'EEM 未入力';
    if (site.lumenD === null) return '内腔 未入力';
    return '';
  }

  function describeSite(key, site) {
    const diameters = [];
    if (site.eemD !== null) diameters.push(`EEM 径 ${site.eemD.toFixed(2)} mm`);
    if (site.lumenD !== null) diameters.push(`内腔径 ${site.lumenD.toFixed(2)} mm`);
    return SITE_NAMES[key] + ' ' + (diameters.join('・') || diameterStatus(site));
  }

  function halfHeight(diameter, maxD) {
    return diameter / maxD * 50;
  }

  function contour(input, positions, field) {
    const points = [];
    for (const key of SITE_KEYS) {
      const diameter = input.sites[key][field];
      if (diameter !== null) points.push({ x: positions[key], h: halfHeight(diameter, input.maxD) });
    }

    if (points.length === 0) return points;
    const first = points[0];
    const last = points[points.length - 1];
    if (points.length === 1) {
      return [
        { x: first.x === X_PROX ? X_LEFT : first.x - STUB, h: first.h },
        { x: last.x === X_DIST ? X_RIGHT : last.x + STUB, h: last.h }
      ];
    }

    if (first.x === X_PROX) points.unshift({ x: X_LEFT, h: first.h });
    if (last.x === X_DIST) points.push({ x: X_RIGHT, h: last.h });
    return points;
  }

  function interpolatedHeight(points, x) {
    const rightIndex = points.findIndex(function (point) { return point.x >= x; });
    const right = points[rightIndex];
    if (right.x === x) return right.h;
    const left = points[rightIndex - 1];
    return left.h + (right.h - left.h) * ((x - left.x) / (right.x - left.x));
  }

  function plaqueContour(eem, lumen) {
    if (eem.length === 0 || lumen.length === 0) return [];
    const left = Math.max(eem[0].x, lumen[0].x);
    const right = Math.min(eem[eem.length - 1].x, lumen[lumen.length - 1].x);
    if (left >= right) return [];

    const locations = new Set([left, right]);
    for (const point of eem.concat(lumen)) {
      if (point.x > left && point.x < right) locations.add(point.x);
    }
    return Array.from(locations).sort(function (a, b) { return a - b; }).map(function (x) {
      return { x, h: interpolatedHeight(eem, x) };
    });
  }

  function boundary(points, side, separator) {
    return points.map(function (point) {
      return fixed(point.x) + separator + fixed(Y_CENTER + side * point.h);
    });
  }

  function polygon(role, points, fill) {
    if (points.length === 0) return '';
    const vertices = boundary(points, -1, ',').concat(boundary(points, 1, ',').reverse());
    return `<polygon data-role="${role}" points="${vertices.join(' ')}" fill="${fill}"/>`;
  }

  function outline(role, points, stroke) {
    if (points.length === 0) return '';
    const upper = boundary(points, -1, ' ').join(' L ');
    const lower = boundary(points, 1, ' ').join(' L ');
    return `<path data-role="${role}" d="M ${upper} M ${lower}" fill="none" ${stroke}/>`;
  }

  function stentBand(input, prefix) {
    const stent = input.stent;
    if (!stent || stent.lengthMm === null || input.lesionLengthMm === null) return '';
    const width = Math.max(12, stent.lengthMm / input.lesionLengthMm * (X_DIST - X_PROX));
    const left = Math.max(X_LEFT, X_MID - width / 2);
    const right = Math.min(X_RIGHT, X_MID + width / 2);
    const height = halfHeight(stent.diameterMm, input.maxD);
    return rect(left, Y_CENTER - height, right - left, height * 2,
      `data-role="stent" fill="url(#${prefix}-strut)" fill-opacity="0.55" ${STENT_STROKE}`);
  }

  function longitudinalSiteLabel(key, site, xMla) {
    const status = diameterStatus(site);
    const value = SITE_NAMES[key] + (status ? ': ' + status : '');
    const attrs = ` data-site="${key}"`;
    if (key === 'prox') return label('site-label', value, 12, 34, 12, attrs);
    if (key === 'dist') return label('site-label', value, 328, 34, 12, attrs + ' text-anchor="end"');
    return label('site-label', value, clamp(xMla, 71, 269), 50, 12, attrs + ' text-anchor="middle"');
  }

  function legend(prefix) {
    return '<g data-role="legend">' +
      line(10, 247, 24, 247, EEM_STROKE) + label('', 'EEM', 29, 250, 10) +
      rect(74, 242, 14, 9, `fill="${LUMEN_FILL}" ${LUMEN_STROKE}`) + label('', '内腔', 93, 250, 10) +
      rect(135, 242, 14, 9, `fill="url(#${prefix}-plaque)"`) + label('', 'プラーク＋中膜', 154, 250, 10) +
      rect(256, 242, 14, 9, `fill="url(#${prefix}-strut)" ${STENT_STROKE}`) + label('', 'ステント', 275, 250, 10) +
      '</g>';
  }

  function renderLongitudinal(model, opts) {
    const input = normalizeModel(model);
    const prefix = idPrefix(opts, 'pci-long');
    const xMla = clamp(X_PROX + input.mlaRatio * (X_DIST - X_PROX), 62, 278);
    const positions = { prox: X_PROX, mla: xMla, dist: X_DIST };
    const eem = contour(input, positions, 'eemD');
    const lumen = contour(input, positions, 'lumenD');
    const dimension = input.lesionLengthMm === null
      ? '病変長 未入力'
      : `病変長 ${String(Number(input.lesionLengthMm.toFixed(2)))} mm`;
    const stentText = input.stent ? 'ステント ' + input.stent.label : '';
    const description = SITE_KEYS.map(function (key) { return describeSite(key, input.sites[key]); });
    description.push(dimension);
    if (input.stent) description.push('提案ステント ' + input.stent.label);
    description.push(NOTE);

    return svgStart('0 0 340 262', 'longitudinal', prefix, '長軸の模式図', description.join('、')) +
      '<defs>' + plaquePattern(prefix) + stentPattern(prefix) + '</defs>' +
      label('note', NOTE, 10, 14, 11, '', '#374151') +
      polygon('plaque', plaqueContour(eem, lumen), `url(#${prefix}-plaque)`) +
      polygon('lumen-fill', lumen, LUMEN_FILL) +
      outline('eem-outline', eem, EEM_STROKE) +
      outline('lumen-outline', lumen, LUMEN_STROKE) +
      stentBand(input, prefix) +
      SITE_KEYS.map(function (key) {
        return line(positions[key], 56, positions[key], 180,
          `data-role="site-line" data-site="${key}" stroke="#6b7280" stroke-width="1" stroke-dasharray="4 3"`);
      }).join('') +
      SITE_KEYS.map(function (key) { return longitudinalSiteLabel(key, input.sites[key], xMla); }).join('') +
      (stentText
        ? label('stent-label', stentText, X_MID, 194, 12, ' text-anchor="middle"' + fitLabel(stentText, 320), '#1d4ed8')
        : '') +
      '<g data-role="dimension">' +
      line(X_PROX, 208, X_DIST, 208, 'stroke="#111827" stroke-width="1"') +
      line(X_PROX, 202, X_PROX, 214, 'stroke="#111827" stroke-width="1"') +
      line(X_DIST, 202, X_DIST, 214, 'stroke="#111827" stroke-width="1"') +
      '</g>' + label('dimension-label', dimension, X_MID, 226, 12, ' text-anchor="middle"') +
      legend(prefix) + '</svg>';
  }

  function circle(role, diameter, maxD, fill, stroke) {
    const radius = diameter / maxD * 46;
    return `<circle data-role="${role}" cx="56.00" cy="72.00" r="${fixed(radius)}" fill="${fill}" ${stroke}/>`;
  }

  function renderCrossSection(model, siteKey, opts) {
    if (SITE_KEYS.indexOf(siteKey) === -1) throw new TypeError('Invalid siteKey');
    const input = normalizeModel(model);
    const site = input.sites[siteKey];
    const prefix = idPrefix(opts, 'pci-cs-' + siteKey);
    const hasEem = site.eemD !== null;
    const hasLumen = site.lumenD !== null;
    const status = diameterStatus(site);
    const center = ' text-anchor="middle"';
    const eemArea = site.eemArea === null ? '—' : site.eemArea.toFixed(2);
    const lumenArea = site.lumenArea === null ? '—' : site.lumenArea.toFixed(2);
    const pb = site.pb === null ? '—' : site.pb.toFixed(1) + '%';
    const pbText = 'PB ' + pb;
    const lumenText = `内腔 ${lumenArea} mm²`;
    const eemText = `EEM ${eemArea} mm²`;
    const stentDiameter = input.stent ? input.stent.diameterMm.toFixed(2) + ' mm' : '';
    const description = [];
    if (site.invalid) description.push('入力エラー');
    if (site.eemArea !== null) description.push(`EEM 面積 ${eemArea} mm²`);
    if (site.lumenArea !== null) description.push(`内腔面積 ${lumenArea} mm²`);
    if (site.pb !== null) description.push('PB ' + pb);
    if (input.stent) description.push('提案ステント径 ' + stentDiameter);
    description.push(NOTE);

    return svgStart('0 0 112 186', 'cross', prefix, SITE_NAMES[siteKey] + 'の断面の模式図',
      description.join('、'), ` data-site="${siteKey}"`) +
      (hasEem && hasLumen ? '<defs>' + plaquePattern(prefix) + '</defs>' : '') +
      label('title-label', SITE_NAMES[siteKey], 56, 14, 12, center + ' font-weight="bold"') +
      (hasEem ? circle('eem-circle', site.eemD, input.maxD, hasLumen ? `url(#${prefix}-plaque)` : 'none', EEM_STROKE) : '') +
      (hasLumen ? circle('lumen-circle', site.lumenD, input.maxD, LUMEN_FILL, LUMEN_STROKE) : '') +
      (input.stent && (hasEem || hasLumen) ? circle('stent-circle', input.stent.diameterMm, input.maxD, 'none', STENT_DASH) : '') +
      (status ? label('missing', status, 56, 76, 11, center) : '') +
      label('label-pb', pbText, 56, 134, 12, center + fitLabel(pbText, 106)) +
      label('label-lumen', lumenText, 56, 150, 12, center + fitLabel(lumenText, 106)) +
      label('label-eem', eemText, 56, 166, 12, center + fitLabel(eemText, 106)) +
      (input.stent
        ? '<g data-role="label-stent">' + line(3, 178, 19, 178, STENT_DASH) +
          label('', 'ステント ' + stentDiameter, 23, 182, 12, ' textLength="86.00" lengthAdjust="spacingAndGlyphs"') + '</g>'
        : '') +
      '</svg>';
  }

  const api = { renderLongitudinal, renderCrossSection, escapeText, VERSION: '1.0.0' };
  if (typeof window !== 'undefined') { window.PCI = window.PCI || {}; window.PCI.diagram = api; }
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
