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

  // 入力画面の図（docs/design-input-diagram.md 4章）
  const FOCUS_COLOR = '#7c3aed';            // 入力中の項目
  const ERROR_COLOR = '#b91c1c';
  const MUTED = '#5b6472';
  const INPUT_SIZE = 112;                   // 断面図の1辺
  const INPUT_TILT = -18;                   // 楕円の傾き（見た目だけ。実際の向きは表さない）
  const INPUT_MAX_D = 8;                    // 共通の縮尺の上限（mm）。桁の打ち間違いでほかの図が潰れないように
  const FOCUS_KEYS = ['lumen.area', 'lumen.min', 'lumen.max', 'eem.area', 'eem.min', 'eem.max'];
  const BOUNDARY_NAMES = { lumen: '内腔', eem: 'EEM' };
  const MAP_W = 340;                        // 見取り図の幅と高さ
  const MAP_H = 186;
  const MAP_Y = 116;                        // 見取り図の血管の中心
  const MAP_H_MAX = 26;                     // 見取り図の最大の半径（px）
  const MARKER_Y = 50;
  const MARKER_NO = { prox: '1', mla: '2', dist: '3' };
  const MAP_NAMES = { prox: '近位参照部', mla: 'MLA', dist: '遠位参照部' };   // 見取り図では MLA を短く（重ならないように）
  const MAP_GRAY = '#9ca3af';                // 見取り図で値のない部位
  const HALO = ' stroke="#ffffff" stroke-width="3" paint-order="stroke"';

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

  // hMax: 最大径の半分の高さ（px）。結果タブの図は 50、見取り図は MAP_H_MAX
  function contour(input, positions, field, hMax = 50) {
    const points = [];
    for (const key of SITE_KEYS) {
      const diameter = input.sites[key][field];
      // halfHeight と同じ計算の順番（hMax = 50 のとき結果タブの図と同じ値になる）
      if (diameter !== null) points.push({ x: positions[key], h: diameter / input.maxD * hMax });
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

  function boundary(points, side, separator, yCenter = Y_CENTER) {
    return points.map(function (point) {
      return fixed(point.x) + separator + fixed(yCenter + side * point.h);
    });
  }

  function polygon(role, points, fill, yCenter = Y_CENTER) {
    if (points.length === 0) return '';
    const vertices = boundary(points, -1, ',', yCenter).concat(boundary(points, 1, ',', yCenter).reverse());
    return `<polygon data-role="${role}" points="${vertices.join(' ')}" fill="${fill}"/>`;
  }

  function outline(role, points, stroke, yCenter = Y_CENTER) {
    if (points.length === 0) return '';
    const upper = boundary(points, -1, ' ', yCenter).join(' L ');
    const lower = boundary(points, 1, ' ', yCenter).join(' L ');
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

  // ---------------------------------------------------------------- 入力画面の図

  // 境界の形（臨床仕様 2.2 と同じ優先順位）: 最小径と最大径 → 楕円、片方だけ → その径の円、面積だけ → 等価円
  function inputShape(source) {
    const b = asObject(source);
    const min = positive(b.min);
    const max = positive(b.max);
    const area = positive(b.area);
    if (min !== null && max !== null) return { kind: 'ellipse', rx: max / 2, ry: min / 2, min, max, area };
    if (min !== null || max !== null) {
      const d = min !== null ? min : max;
      return { kind: 'single', rx: d / 2, ry: d / 2, d, min, max, area };
    }
    if (area !== null) {
      const r = Math.sqrt(area / Math.PI);
      return { kind: 'area', rx: r, ry: r, min, max, area };
    }
    return null;
  }

  function normalizeInputModel(model) {
    const source = asObject(model);
    const sourceSites = asObject(source.sites);
    const stentD = positive(asObject(source.stent).diameterMm);
    const sites = {};
    let maxD = stentD || 0;
    for (const key of SITE_KEYS) {
      const site = asObject(sourceSites[key]);
      const entry = { lumen: inputShape(site.lumenShape), eem: inputShape(site.eemShape), error: site.inputError === true };
      sites[key] = entry;
      // 入力エラーの部位は共通の縮尺に入れない（打ち間違いの値でほかの図が小さくならないように）
      if (entry.error) continue;
      for (const shape of [entry.lumen, entry.eem]) {
        if (shape) maxD = Math.max(maxD, shape.rx * 2, shape.ry * 2);
      }
    }
    return { sites, stentD, maxD: maxD > 0 ? Math.min(maxD, INPUT_MAX_D) : INPUT_MAX_D };
  }

  function ellipseShape(role, cx, cy, shape, k, attrs) {
    return `<ellipse data-role="${role}" cx="${fixed(cx)}" cy="${fixed(cy)}" rx="${fixed(shape.rx * k)}" ry="${fixed(shape.ry * k)}"` +
      ` transform="rotate(${INPUT_TILT} ${fixed(cx)} ${fixed(cy)})" ${attrs}/>`;
  }

  // 最小径（短軸）・最大径（長軸）の線。中心を通り、両端に短い直交線
  function axisLines(role, cx, cy, half, item, color, attrs = '') {
    const angle = INPUT_TILT * Math.PI / 180;
    const dir = item === 'max' ? [Math.cos(angle), Math.sin(angle)] : [-Math.sin(angle), Math.cos(angle)];
    const x1 = cx - dir[0] * half;
    const y1 = cy - dir[1] * half;
    const x2 = cx + dir[0] * half;
    const y2 = cy + dir[1] * half;
    const tx = -dir[1] * 4;
    const ty = dir[0] * 4;
    const stroke = `stroke="${color}" stroke-width="2.4" stroke-linecap="round"`;
    return `<g data-role="${role}"${attrs}>` + line(x1, y1, x2, y2, stroke) +
      line(x1 - tx, y1 - ty, x1 + tx, y1 + ty, stroke) + line(x2 - tx, y2 - ty, x2 + tx, y2 + ty, stroke) + '</g>';
  }

  function describeShape(name, shape) {
    if (!shape) return name + ' 未入力';
    if (shape.kind === 'ellipse') return `${name} 楕円（最小径 ${shape.min.toFixed(2)} mm・最大径 ${shape.max.toFixed(2)} mm）`;
    if (shape.kind === 'single') return `${name} 円（径 ${shape.d.toFixed(2)} mm）`;
    return `${name} 円（面積 ${shape.area.toFixed(2)} mm² から換算）`;
  }

  // 内腔が EEM の内側に収まらない（同じ向き・同じ中心の楕円どうしとして比べる）
  function protrudes(lumen, eem) {
    return !!(lumen && eem) && (lumen.rx > eem.rx + 1e-9 || lumen.ry > eem.ry + 1e-9);
  }

  // はみ出しの注記（図の横に出す文）。近似の円のせいならそう書き、楕円どうしなら値の確認を促す
  function inputNote(site) {
    if (site.error || !protrudes(site.lumen, site.eem)) return '';
    const basis = function (shape) { return shape.kind === 'single' ? '1方向の径' : '面積'; };
    if (site.eem.kind !== 'ellipse') return `図の EEM は${basis(site.eem)}から描いた円（近似）なので、内腔がはみ出して見えます`;
    if (site.lumen.kind !== 'ellipse') return `図の内腔は${basis(site.lumen)}から描いた円（近似）なので、EEM からはみ出して見えます`;
    return '内腔が EEM からはみ出して描かれています。最小径・最大径の値を確認してください';
  }

  function inputSectionNote(model, siteKey) {
    if (SITE_KEYS.indexOf(siteKey) === -1) throw new TypeError('Invalid siteKey');
    return inputNote(normalizeInputModel(model).sites[siteKey]);
  }

  // IVUS カテーテルの目印の位置。径は内腔の中心で測る（カテーテルの中心ではない）ので、目印は中心から外す。
  // 向きは長軸と短軸の間（左下）。位置・大きさは見た目だけ
  function catheterPosition(cx, cy, shape, k) {
    const angle = INPUT_TILT * Math.PI / 180;
    const ux = (-Math.cos(angle) - Math.sin(angle)) / Math.SQRT2;
    const uy = (-Math.sin(angle) + Math.cos(angle)) / Math.SQRT2;
    const a = shape.rx * k;
    const b = shape.ry * k;
    const reach = a * b / Math.sqrt((a * a + b * b) / 2);   // この向きの、中心から境界までの長さ
    const offset = Math.min(reach * 0.5, reach - 3.5 - 1.5);
    return offset > 0 ? { x: cx + ux * offset, y: cy + uy * offset } : { x: cx, y: cy };
  }

  function catheterMark(point) {
    return `<circle data-role="catheter" cx="${fixed(point.x)}" cy="${fixed(point.y)}" r="3.50" fill="#9ca3af" stroke="#4b5563" stroke-width="1"/>`;
  }

  // 入力画面の部位ごとの断面図（設計 4.1）。opts.focus は入力中の項目（'lumen.min' など）
  function renderInputSection(model, siteKey, opts) {
    if (SITE_KEYS.indexOf(siteKey) === -1) throw new TypeError('Invalid siteKey');
    const input = normalizeInputModel(model);
    const site = input.sites[siteKey];
    const prefix = idPrefix(opts, 'pci-in-' + siteKey);
    const focusOpt = asObject(opts).focus;
    const lumen = site.lumen;
    const eem = site.eem;
    const c = INPUT_SIZE / 2;
    const k = (c - 5) / (input.maxD / 2);
    // 入力を確認する部位（E1〜E4・W11）は、値があってもなくても「入力を確認」
    const state = site.error ? 'error' : (!lumen && !eem ? 'empty' : 'ok');
    // 入力中の表示は通常の状態のときだけ
    const focus = state === 'ok' && FOCUS_KEYS.indexOf(focusOpt) >= 0 ? focusOpt : null;
    const note = state === 'ok' ? inputNote(site) : '';

    const description = [describeShape('EEM', eem), describeShape('内腔', lumen)];
    if (state === 'error') description.push('入力を確認');
    if (note) description.push(note);
    if (state === 'ok' && input.stentD !== null) description.push('提案ステント径 ' + input.stentD.toFixed(2) + ' mm');
    description.push('3部位とも同じ縮尺の模式図（楕円の向き、内腔の偏り、カテーテルの位置・大きさは見た目だけ）');
    const attrs = ` data-site="${siteKey}" data-state="${state}"` + (focus ? ` data-focus="${focus}"` : '') +
      (note ? ' data-protrude="true"' : '');
    const start = svgStart(`0 0 ${INPUT_SIZE} ${INPUT_SIZE}`, 'input-cross', prefix,
      SITE_NAMES[siteKey] + 'の断面の模式図', description.join('、'), attrs);

    if (state === 'empty') {
      return start + label('missing', '未入力', c, c + 4, 12, ' text-anchor="middle"', MUTED) + '</svg>';
    }
    if (state === 'error') {
      const dash = `stroke="${ERROR_COLOR}" stroke-dasharray="4 3"`;
      return start +
        (eem ? ellipseShape('eem-shape', c, c, eem, k, `fill="none" ${dash} stroke-width="2"`) : '') +
        (lumen ? ellipseShape('lumen-shape', c, c, lumen, k, `fill="#fef2f2" fill-opacity="0.7" ${dash} stroke-width="1.5"`) : '') +
        rect(c - 34, c - 9, 68, 18, 'data-role="error-box" rx="4" fill="#ffffff" stroke="#fca5a5"') +
        label('error-label', '入力を確認', c, c + 4, 11, ' text-anchor="middle" font-weight="bold"', ERROR_COLOR) + '</svg>';
    }

    // MLA 部位だけ、内腔を少しずらす（見た目だけ。EEM からはみ出さない範囲）
    let ox = 0;
    let oy = 0;
    if (siteKey === 'mla' && lumen && eem) {
      const shift = clamp((Math.min(eem.rx, eem.ry) - Math.max(lumen.rx, lumen.ry)) * k * 0.35, 0, 6);
      ox = shift * 0.8;
      oy = -shift * 0.6;
    }
    const lcx = c + ox;
    const lcy = c + oy;
    const both = !!(lumen && eem);
    const focusBoundary = focus ? focus.split('.')[0] : null;
    const focusItem = focus ? focus.split('.')[1] : null;
    let body = both ? '<defs>' + plaquePattern(prefix) + '</defs>' : '';
    if (eem) {
      const on = focusBoundary === 'eem';
      body += ellipseShape('eem-shape', c, c, eem, k,
        `fill="${both ? `url(#${prefix}-plaque)` : '#ffffff'}" stroke="${on ? FOCUS_COLOR : INK}" stroke-width="${on ? 3 : 2}"`);
    }
    if (lumen) {
      const on = focusBoundary === 'lumen';
      body += ellipseShape('lumen-shape', lcx, lcy, lumen, k,
        `fill="${LUMEN_FILL}" stroke="${on ? FOCUS_COLOR : '#b91c1c'}" stroke-width="${on ? 2.5 : 1.5}"`);
    }
    // 面積の欄 → その範囲を紫で塗る（EEM の面積は内腔を含む範囲）。面積が入っていれば、入れた面積そのものの円
    // （径から描いた形と大きさを比べられ、打ち間違いに気づける）。面積が空欄なら境界の形を塗る
    if (focusItem === 'area') {
      const shape = focusBoundary === 'eem' ? eem : lumen;
      const fx = focusBoundary === 'eem' ? c : lcx;
      const fy = focusBoundary === 'eem' ? c : lcy;
      const paint = `fill="${FOCUS_COLOR}" fill-opacity="${focusBoundary === 'eem' ? '0.16' : '0.28'}"`;
      if (shape && shape.area !== null) {
        body += `<circle data-role="focus-area" data-basis="area" cx="${fixed(fx)}" cy="${fixed(fy)}" r="${fixed(Math.sqrt(shape.area / Math.PI) * k)}" ${paint} stroke="${FOCUS_COLOR}" stroke-width="1.5"/>`;
      } else if (shape) {
        body += ellipseShape('focus-area', fx, fy, shape, k, `data-basis="shape" ${paint}`);
      }
    }
    // 提案ステント径の円は血管（EEM）の中心に描く（結果タブの図と同じ）
    if (input.stentD !== null) {
      body += `<circle data-role="stent-circle" cx="${fixed(c)}" cy="${fixed(c)}" r="${fixed(input.stentD / 2 * k)}" fill="none" ${STENT_DASH}/>`;
    }
    if (lumen) body += catheterMark(catheterPosition(lcx, lcy, lumen, k));
    // 最小径・最大径の欄 → 中心を通る紫の線（その値が入っているときだけ。面積からの換算の円には引かない）
    if (focusItem === 'min' || focusItem === 'max') {
      const shape = focusBoundary === 'eem' ? eem : lumen;
      const value = shape ? shape[focusItem] : null;
      if (value !== null) {
        body += axisLines('focus-axis', focusBoundary === 'eem' ? c : lcx, focusBoundary === 'eem' ? c : lcy,
          value / 2 * k, focusItem, FOCUS_COLOR, ` data-item="${focus}"`);
      }
    }
    return start + body + '</svg>';
  }

  function mapPositions(input) {
    // 番号のボタン（44 px）と部位名が重ならないよう、MLA 部位は参照部から 50 以上離す（模式図）
    const xMla = clamp(X_PROX + input.mlaRatio * (X_DIST - X_PROX), X_PROX + 50, X_DIST - 50);
    return { prox: X_PROX, mla: xMla, dist: X_DIST };
  }

  // 見取り図の大きさと番号の位置（画面で番号の上にボタンを重ねるため）
  function siteMapLayout(model) {
    const positions = mapPositions(normalizeModel(model));
    const markers = {};
    for (const key of SITE_KEYS) markers[key] = { x: positions[key], y: MARKER_Y };
    return { width: MAP_W, height: MAP_H, markers };
  }

  // 入力画面の見取り図（設計 4.2）。opts.focus は 'prox' / 'mla' / 'dist' / 'length'
  function renderSiteMap(model, opts) {
    const input = normalizeModel(model);
    const prefix = idPrefix(opts, 'pci-map');
    const focusOpt = asObject(opts).focus;
    const focus = ['prox', 'mla', 'dist', 'length'].indexOf(focusOpt) >= 0 ? focusOpt : null;
    const positions = mapPositions(input);
    const eem = contour(input, positions, 'eemD', MAP_H_MAX);
    const lumen = contour(input, positions, 'lumenD', MAP_H_MAX);
    const lengthError = asObject(model).lesionLengthError === true;
    let dimension = input.lesionLengthMm === null
      ? '病変長 未入力'
      : `病変長 ${String(Number(input.lesionLengthMm.toFixed(2)))} mm`;
    if (lengthError) dimension = '病変長 入力を確認';
    const description = SITE_KEYS.map(function (key) { return describeSite(key, input.sites[key]); });
    description.push(dimension, NOTE);
    let svg = svgStart(`0 0 ${MAP_W} ${MAP_H}`, 'site-map', prefix, '病変の見取り図', description.join('、'),
      focus ? ` data-focus="${focus}"` : '');
    if (eem.length > 0 && lumen.length > 0) svg += '<defs>' + plaquePattern(prefix) + '</defs>';
    svg += label('note', NOTE, 4, 13, 10.5, '', '#374151') +
      label('direction', '← 近位（大動脈側）', 4, 31, 11, '', MUTED) +
      label('direction', '遠位（末梢側） →', MAP_W - 4, 31, 11, ' text-anchor="end"', MUTED);
    const hasShape = eem.length > 0 || lumen.length > 0;
    if (hasShape) {
      svg += polygon('plaque', plaqueContour(eem, lumen), `url(#${prefix}-plaque)`, MAP_Y) +
        polygon('lumen-fill', lumen, LUMEN_FILL, MAP_Y) +
        outline('eem-outline', eem, EEM_STROKE, MAP_Y) +
        outline('lumen-outline', lumen, LUMEN_STROKE, MAP_Y);
    }
    for (const key of SITE_KEYS) {
      const x = positions[key];
      const on = focus === key;
      // 値のない部位（入力エラーで使えない部位を含む）は番号と名前を灰色に。外形はその部位を補わずに前後をつなぐだけ
      const site = input.sites[key];
      const missing = site.lumenD === null && site.eemD === null;
      const ring = on ? FOCUS_COLOR : (missing ? MAP_GRAY : '#1e3a8a');
      svg += line(x, 82, x, 152, `data-role="site-line" data-site="${key}" stroke="#6b7280" stroke-width="1" stroke-dasharray="4 3"`) +
        `<circle data-role="marker" data-site="${key}"${missing ? ' data-missing="true"' : ''} cx="${fixed(x)}" cy="${fixed(MARKER_Y)}" r="11.00" fill="${on ? FOCUS_COLOR : '#ffffff'}" stroke="${ring}" stroke-width="2"/>` +
        label('marker-no', MARKER_NO[key], x, MARKER_Y + 4.5, 13, ` text-anchor="middle" font-weight="bold" data-site="${key}"`, on ? '#ffffff' : ring) +
        label('marker-name', MAP_NAMES[key], x, 76, 12, ` text-anchor="middle" data-site="${key}"` + (on ? ' font-weight="bold"' : ''),
          on ? FOCUS_COLOR : (missing ? MAP_GRAY : '#374151'));
    }
    // 値がないときは形を補わず、文で知らせる（臨床仕様 10章）。縦の破線より手前に描く
    if (!hasShape) svg += label('empty', '計測値を入力すると血管の形を描きます', X_MID, MAP_Y + 4, 12, ' text-anchor="middle"' + HALO, MUTED);
    const lengthOn = focus === 'length';
    const dimStroke = `stroke="${lengthOn ? FOCUS_COLOR : INK}" stroke-width="${lengthOn ? 2 : 1.2}"`;
    const dimColor = lengthError ? ERROR_COLOR : (lengthOn ? FOCUS_COLOR : INK);
    svg += '<g data-role="dimension">' + line(X_PROX, 162, X_DIST, 162, dimStroke) +
      line(X_PROX, 157, X_PROX, 167, dimStroke) + line(X_DIST, 157, X_DIST, 167, dimStroke) + '</g>' +
      label('dimension-label', dimension, X_MID, 181, 12,
        ' text-anchor="middle"' + (lengthOn || lengthError ? ' font-weight="bold"' : ''), dimColor);
    return svg + '</svg>';
  }

  // 図の見方（設計 4.3）。症例の値ではない説明用の図なので、数値は書かない
  function renderGuide(opts) {
    const prefix = idPrefix(opts, 'pci-guide');
    const eem = { rx: 62, ry: 50 };
    const lumen = { rx: 32, ry: 23 };
    const lx = 79;
    const ly = 60;
    return svgStart('0 0 150 130', 'guide', prefix, '図の見方（説明用の図。症例の値ではない）',
      'EEM（外弾性板）の境界の内側に、内腔とプラーク＋中膜がある。最小径・最大径は内腔（血管）の中心を通る最短・最長の径で、カテーテルの中心ではない。灰色の丸は IVUS カテーテルの目印（位置・大きさは模式）') +
      '<defs>' + plaquePattern(prefix) + '</defs>' +
      ellipseShape('eem-shape', 75, 62, eem, 1, `fill="url(#${prefix}-plaque)" stroke="${INK}" stroke-width="2.5"`) +
      ellipseShape('lumen-shape', lx, ly, lumen, 1, `fill="${LUMEN_FILL}" stroke="#b91c1c" stroke-width="1.5"`) +
      axisLines('axis-max', lx, ly, lumen.rx, 'max', FOCUS_COLOR) +
      axisLines('axis-min', lx, ly, lumen.ry, 'min', FOCUS_COLOR) +
      catheterMark(catheterPosition(lx, ly, lumen, 1)) +
      label('label-max', '最大径', 104, 36, 10, ' font-weight="bold"' + HALO, '#5b21b6') +
      label('label-min', '最小径', 86, 92, 10, ' font-weight="bold"' + HALO, '#5b21b6') +
      label('label-lumen', '内腔', 56, 53, 10, ' font-weight="bold"' + HALO, '#b91c1c') +
      label('label-eem', 'EEM（外弾性板）', 75, 126, 10, ' text-anchor="middle" font-weight="bold"' + HALO, INK) +
      '</svg>';
  }

  const api = {
    renderLongitudinal, renderCrossSection, renderInputSection, inputSectionNote, renderSiteMap, renderGuide, siteMapLayout,
    escapeText, VERSION: '1.1.0'
  };
  if (typeof window !== 'undefined') { window.PCI = window.PCI || {}; window.PCI.diagram = api; }
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
