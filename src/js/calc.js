/*
 * PCI.calc — 計算（AI 下書き・臨床未監修）
 *
 * - 規則・数値・文言の正は docs/clinical-spec.md（以下「臨床仕様」。コメントの章番号はその文書のもの）。
 *   定数と文言は PCI.data から取り、ここでは決めない。
 * - 数値は内部で 0.01 単位の整数（% は 0.1 単位の整数）で持ち、比較と丸めを整数で行う（臨床仕様 2.1）。
 *   変数名の末尾 H は 0.01 単位の整数、T は 0.1 % 単位の整数。
 * - 同じ入力には同じ結果を返す。document / window（末尾の登録の1行を除く）/ localStorage / 時刻 / 乱数に触れない。
 * - エラーがあるときに止める範囲は設計書 4.3（暫定 Q2）のとおり。矛盾した値をほかの欄で代用しない。
 */
(function (root) {
  'use strict';
  var isNode = typeof module !== 'undefined' && module.exports;
  var data = isNode ? require('./data.js') : root.PCI.data;

  var SITES = ['prox', 'mla', 'dist'];
  var BOUNDARIES = ['lumen', 'eem'];
  var ITEMS = ['area', 'min', 'max'];
  var SEVERITY_RANK = { error: 0, warning: 1, info: 2 };
  var SITE_RANK = { prox: 0, mla: 1, dist: 2 };

  // 欄のキー（20 欄）。並びは画面と同じ: 近位 → MLA → 遠位、内腔 → EEM、面積 → 最小径 → 最大径、病変長、MLA 位置
  var FIELD_KEYS = [];
  SITES.forEach(function (s) {
    BOUNDARIES.forEach(function (b) {
      ITEMS.forEach(function (i) { FIELD_KEYS.push(s + '.' + b + '.' + i); });
    });
  });
  FIELD_KEYS.push('lesionLength', 'mlaPosition');

  var VESSEL_IDS = data.VESSELS.map(function (v) { return v.id; });

  // ------------------------------------------------------------------
  // 数値の扱い
  // ------------------------------------------------------------------

  function toH(n) { return Math.round(n * 100); }            // mm・mm² → 0.01 単位の整数
  function fromH(h) { return h === null ? null : h / 100; }  // 0.01 単位の整数 → mm・mm²
  function fromT(t) { return t === null ? null : t / 10; }   // 0.1 % 単位の整数 → %

  // 四捨五入（0.5 切り上げ）の割り算。n ≥ 0、d > 0 の整数
  function divRoundHalfUp(n, d) { return Math.floor((2 * n + d) / (2 * d)); }

  // 等価円径 d = 2√(A/π)（2.2）。面積も径も 0.01 単位の整数
  function equivalentDiameterH(areaH) {
    return Math.floor(2 * Math.sqrt(areaH / 100 / Math.PI) * 100 + 0.5 + 1e-9);
  }

  // 文字列・数値 → { status: 'empty' | 'ok' | 'invalid' | 'negative', hundredths }
  function parseField(raw) {
    var p = data.parseDecimal(raw);
    return { status: p.status, hundredths: p.hundredths };
  }

  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  function fixed2H(h) {          // 325 → '3.25'
    var a = Math.abs(h);
    return (h < 0 ? '-' : '') + Math.floor(a / 100) + '.' + pad2(a % 100);
  }
  function lengthH(h) {          // 1800 → '18'、1810 → '18.1'
    var a = Math.abs(h);
    var sign = h < 0 ? '-' : '';
    var frac = a % 100;
    if (frac === 0) return sign + Math.floor(a / 100);
    if (frac % 10 === 0) return sign + Math.floor(a / 100) + '.' + (frac / 10);
    return sign + Math.floor(a / 100) + '.' + pad2(frac);
  }
  function percentT(t) {         // 520 → '52.0'
    var a = Math.abs(t);
    return (t < 0 ? '-' : '') + Math.floor(a / 10) + '.' + (a % 10);
  }

  function isNumber(n) { return typeof n === 'number' && isFinite(n); }
  function roundUnits(n, scale) {   // 表示用の値 → 整数（0.5 切り上げ。1e-9 は 3.245 × 100 = 324.4999… の補正）
    var a = Math.floor(Math.abs(n) * scale + 0.5 + 1e-9);
    return n < 0 ? -a : a;
  }

  var fmt = {
    diameter: function (n) { return isNumber(n) ? fixed2H(roundUnits(n, 100)) : '—'; },
    area: function (n) { return isNumber(n) ? fixed2H(roundUnits(n, 100)) : '—'; },
    percent: function (n) { return isNumber(n) ? percentT(roundUnits(n, 10)) : '—'; },
    length: function (n) { return isNumber(n) ? lengthH(roundUnits(n, 100)) : '—'; }
  };

  // ------------------------------------------------------------------
  // 文言の組み立て
  // ------------------------------------------------------------------

  function isJapaneseLetter(ch) {   // ひらがな・カタカナ・漢字
    var c = ch.charCodeAt(0);
    return (c >= 0x3041 && c <= 0x3096) || (c >= 0x30a1 && c <= 0x30fa) || c === 0x30fc || c === 0x3005 ||
      (c >= 0x3400 && c <= 0x9fff) || (c >= 0xf900 && c <= 0xfaff);
  }
  function isAsciiAlnum(ch) { return /^[A-Za-z0-9]$/.test(ch); }

  // template の {name} を values で埋める。埋めた語と隣の文字が「和文と英数字」で接するときは、
  // 臨床仕様の表記（「遠位参照部の EEM 径」「平均 EEM 径」）に合わせて半角スペースを1つ入れる
  function fill(template, values) {
    var parts = [];
    template.split(/(\{[a-z]+\})/).forEach(function (token) {
      if (token === '') return;
      var m = /^\{([a-z]+)\}$/.exec(token);
      if (m && Object.prototype.hasOwnProperty.call(values, m[1])) {
        var v = String(values[m[1]]);
        if (v !== '') parts.push({ text: v, filled: true });
      } else {
        parts.push({ text: token, filled: false });
      }
    });
    var out = '';
    for (var i = 0; i < parts.length; i++) {
      var cur = parts[i];
      if (i > 0 && (cur.filled || parts[i - 1].filled) && out !== '') {
        var a = out.charAt(out.length - 1);
        var b = cur.text.charAt(0);
        if ((isJapaneseLetter(a) && isAsciiAlnum(b)) || (isAsciiAlnum(a) && isJapaneseLetter(b))) out += ' ';
      }
      out += cur.text;
    }
    return out;
  }

  // 欄の呼び名（W1 の {項目}）
  function fieldLabel(key) {
    if (Object.prototype.hasOwnProperty.call(data.FIELD_LABELS, key)) return data.FIELD_LABELS[key];
    var p = key.split('.');
    return fill(data.FIELD_LABEL_TEMPLATE, {
      site: data.SITE_LABELS[p[0]], boundary: data.BOUNDARY_LABELS[p[1]], item: data.ITEM_LABELS[p[2]]
    });
  }

  function fieldSite(key) {
    var s = key.split('.')[0];
    return SITES.indexOf(s) >= 0 ? s : null;
  }

  function copySource(source) {
    return { label: source.label, refs: source.refs.slice(), confidence: source.confidence, note: source.note };
  }

  // ------------------------------------------------------------------
  // 入力と設定の読み取り（どんな値でも例外を出さない）
  // ------------------------------------------------------------------

  function safeGet(obj, key) {
    if (obj === null || obj === undefined || typeof obj !== 'object') return undefined;
    try { return obj[key]; } catch (e) { return undefined; }
  }

  function readInput(input) {
    var vessel = safeGet(input, 'vessel');
    if (typeof vessel !== 'string' || VESSEL_IDS.indexOf(vessel) < 0) vessel = '';
    var raw = {};
    var sites = safeGet(input, 'sites');
    SITES.forEach(function (s) {
      var site = safeGet(sites, s);
      BOUNDARIES.forEach(function (b) {
        var boundary = safeGet(site, b);
        ITEMS.forEach(function (i) { raw[s + '.' + b + '.' + i] = safeGet(boundary, i); });
      });
    });
    raw.lesionLength = safeGet(input, 'lesionLength');
    raw.mlaPosition = safeGet(input, 'mlaPosition');
    return { vessel: vessel, raw: raw };
  }

  // 不正な設定は既定値扱い（製品 = 汎用、径の決め方 = EEM 基準、マージン = 0）
  function readSettings(settings) {
    var rule = safeGet(settings, 'sizingRule');
    if (rule !== 'eem' && rule !== 'lumen') rule = 'eem';
    var margin = safeGet(settings, 'marginMm');
    if (typeof margin !== 'number' || !isFinite(margin) || Math.floor(margin) !== margin ||
        margin < 0 || margin > data.LIMITS.marginMaxMm) margin = 0;
    var custom = null;
    var rawCustom = safeGet(settings, 'custom');
    if (rawCustom !== null && rawCustom !== undefined) {
      var r = data.normalizeCustomProduct(rawCustom);
      if (r.ok) custom = r.product;
    }
    var productId = safeGet(settings, 'productId');
    var product = typeof productId === 'string' ? data.getProduct(productId, custom) : null;
    if (!product) product = data.GENERIC_PRODUCT;
    return { rule: rule, marginMm: margin, marginH: margin * 100, custom: custom, product: product };
  }

  function sizesH(product) {
    return product.sizes.map(function (s) {
      return { dH: toH(s.d), lengthsH: s.lengths.map(toH), limitH: s.limit === null ? null : toH(s.limit) };
    });
  }
  function findSize(sizes, dH) {
    for (var i = 0; i < sizes.length; i++) if (sizes[i].dH === dH) return sizes[i];
    return null;
  }

  // ------------------------------------------------------------------
  // 注意・情報の集め方（6章）
  // ------------------------------------------------------------------

  function createMessages() {
    var list = [];
    var textByKey = {};
    return {
      // id: 'E1' など、key: 一意キー、opts: { site, field, values, text, order }
      add: function (id, key, opts) {
        var def = data.MESSAGES[id];
        var o = opts || {};
        var text = o.text !== undefined ? o.text : fill(def.template, o.values || {});
        textByKey[key] = text;
        list.push({
          message: {
            id: id, key: key, severity: def.severity, text: text,
            site: o.site || null, field: o.field || null, refs: def.refs.slice()
          },
          rank: [SEVERITY_RANK[def.severity], Number(id.slice(1)),
            o.site ? SITE_RANK[o.site] : SITES.length, o.order || 0, list.length]
        });
      },
      text: function (key) { return Object.prototype.hasOwnProperty.call(textByKey, key) ? textByKey[key] : null; },
      // 並び: エラー → 注意 → 情報、同じ重大度の中は ID 番号順 → 部位は近位・MLA・遠位の順
      sorted: function () {
        return list.slice().sort(function (a, b) {
          for (var i = 0; i < a.rank.length; i++) if (a.rank[i] !== b.rank[i]) return a.rank[i] - b.rank[i];
          return 0;
        }).map(function (entry) { return entry.message; });
      }
    };
  }

  // ------------------------------------------------------------------
  // 部位ごとの計算（2章、E1〜E3、I1）
  // ------------------------------------------------------------------

  // F: 欄のキー → { status: 'empty' | 'ok' | 'error', h }
  // 戻り値の b.<境界>: areaState・dState は 'ok'（使える）/ 'empty'（空欄）/ 'error'（エラーで使えない）
  function evalSite(siteKey, F, messages) {
    var siteLabel = data.SITE_LABELS[siteKey];
    var site = { key: siteKey, e1: false, e2: false, e3: false, w11: false, b: {}, pmH: null, pbT: null };

    BOUNDARIES.forEach(function (bk, bIndex) {
      var base = siteKey + '.' + bk;
      var a = F[base + '.area'];
      var mn = F[base + '.min'];
      var mx = F[base + '.max'];
      var b = {
        areaState: a.status, areaH: a.status === 'ok' ? a.h : null,
        minH: mn.status === 'ok' ? mn.h : null, maxH: mx.status === 'ok' ? mx.h : null,
        dState: 'empty', dH: null, method: null, cause: null, fromArea: false
      };
      if (mn.status === 'error' || mx.status === 'error') {
        // E4 の径の欄がある → この境界の平均径は使えない（ほかの欄へ代用しない）
        b.dState = 'error';
        b.cause = 'E4:' + base + (mn.status === 'error' ? '.min' : '.max');
      } else if (mn.status === 'ok' && mx.status === 'ok') {
        if (mn.h > mx.h) {
          // E3: 最小径 > 最大径 → 平均径は使えない（面積からの換算にも切り替えない）
          b.dState = 'error';
          b.cause = 'E3:' + base;
          b.minH = null;
          b.maxH = null;
          site.e3 = true;
          messages.add('E3', b.cause, {
            site: siteKey, field: base + '.min', order: bIndex,
            values: { site: siteLabel, boundary: data.BOUNDARY_LABELS[bk] }
          });
        } else {
          b.dState = 'ok';
          b.dH = Math.floor((mn.h + mx.h + 1) / 2);   // (最小径 + 最大径) / 2 を小数第2位に四捨五入
          b.method = 'minmax';
        }
      } else if (mn.status === 'ok' || mx.status === 'ok') {
        b.dState = 'ok';
        b.dH = mn.status === 'ok' ? mn.h : mx.h;
        b.method = 'single';
      } else {
        b.fromArea = true;   // 径がない → 面積から換算（E1 の判定のあとで決める）
      }
      site.b[bk] = b;
    });

    var lumen = site.b.lumen;
    var eem = site.b.eem;

    // E1: 内腔面積 > EEM 面積 → この部位の面積は両方使えない
    if (lumen.areaState === 'ok' && eem.areaState === 'ok' && lumen.areaH > eem.areaH) {
      site.e1 = true;
      messages.add('E1', 'E1:' + siteKey, { site: siteKey, values: { site: siteLabel } });
      BOUNDARIES.forEach(function (bk) {
        site.b[bk].areaState = 'error';
        site.b[bk].areaH = null;
      });
    }

    // 径がなく面積がある → 等価円径（I1）。面積がエラーなら平均径も使えない
    BOUNDARIES.forEach(function (bk, bIndex) {
      var b = site.b[bk];
      var base = siteKey + '.' + bk;
      if (!b.fromArea) return;
      if (b.areaState === 'ok') {
        b.dState = 'ok';
        b.dH = equivalentDiameterH(b.areaH);
        b.method = 'area';
        messages.add('I1', 'I1:' + base, {
          site: siteKey, order: bIndex,
          values: { site: siteLabel, boundary: data.BOUNDARY_LABELS[bk] }
        });
      } else if (b.areaState === 'error') {
        b.dState = 'error';
        b.cause = site.e1 ? 'E1:' + siteKey : 'E4:' + base + '.area';
      }
    });

    // E2: 内腔の平均径 > EEM の平均径（入力された径どうしだけ比べる）→ この部位の平均径は両方使えない
    var entered = function (b) { return b.dState === 'ok' && (b.method === 'minmax' || b.method === 'single'); };
    if (entered(lumen) && entered(eem) && lumen.dH > eem.dH) {
      site.e2 = true;
      messages.add('E2', 'E2:' + siteKey, { site: siteKey, values: { site: siteLabel } });
      BOUNDARIES.forEach(function (bk) {
        var b = site.b[bk];
        b.dState = 'error';
        b.cause = 'E2:' + siteKey;
        b.dH = null;
        b.method = null;
        b.minH = null;
        b.maxH = null;
      });
    }

    // W11: 内腔の平均径 > EEM の平均径で、どちらかが面積から換算した値（E2 に当たらないとき。6章）
    if (!site.e2 && lumen.dState === 'ok' && eem.dState === 'ok' && lumen.dH > eem.dH &&
        (lumen.method === 'area' || eem.method === 'area')) {
      site.w11 = true;
      messages.add('W11', 'W11:' + siteKey, { site: siteKey, values: { site: siteLabel } });
    }

    // プラーク＋中膜面積と PB（面積の入力値からだけ計算する。2.3）
    if (lumen.areaState === 'ok' && eem.areaState === 'ok') {
      site.pmH = eem.areaH - lumen.areaH;
      site.pbT = divRoundHalfUp(site.pmH * 1000, eem.areaH);
    }
    return site;
  }

  function boundaryResult(b) {
    return {
      area: fromH(b.areaH), min: fromH(b.minH), max: fromH(b.maxH),
      meanDiameter: fromH(b.dH),
      method: b.method,
      methodLabel: b.method === null ? null : data.TEXTS.methodLabels[b.method]
    };
  }

  // ------------------------------------------------------------------
  // 径の規則（3章）。ステント・NC バルーン・製品別の候補で同じ関数を使う
  // ------------------------------------------------------------------

  // どの境界のどの値を使うかを決める。EEM が「空欄」のときだけ内腔基準に切り替える。エラーのときは止める
  function resolveBasis(site, ruleRequested) {
    var eem = site.b.eem;
    var lumen = site.b.lumen;
    if (ruleRequested === 'eem') {
      if (eem.dState === 'ok') return { rule: 'eem', basisH: eem.dH, switched: false };
      if (eem.dState === 'error') return { none: 'error', cause: eem.cause };
      if (lumen.dState === 'ok') return { rule: 'lumen', basisH: lumen.dH, switched: true };
      if (lumen.dState === 'error') return { none: 'error', cause: lumen.cause };
      return { none: 'no-basis' };
    }
    // 内腔基準を選んでいるときは EEM 基準へ切り替えない（13.1 の Q9）
    if (lumen.dState === 'ok') return { rule: 'lumen', basisH: lumen.dH, switched: false };
    if (lumen.dState === 'error') return { none: 'error', cause: lumen.cause };
    return { none: 'no-lumen' };
  }

  // EEM 基準: basis 以下で最大（切り下げ）。最小径より小さければなし、最大径より大きければ最大径で頭打ち
  // 内腔基準: basis 以上で最小（切り上げ）。最大径より大きければなし
  function pickDiameter(candidatesH, rule, basisH) {
    var list = candidatesH.slice().sort(function (a, b) { return a - b; });
    var out = { valueH: null, capped: false, belowMin: false, minH: null, maxH: null };
    if (list.length === 0) return out;
    out.minH = list[0];
    out.maxH = list[list.length - 1];
    var i;
    if (rule === 'eem') {
      for (i = 0; i < list.length; i++) if (list[i] <= basisH) out.valueH = list[i];
      out.capped = out.valueH !== null && basisH > out.maxH;
    } else {
      for (i = list.length - 1; i >= 0; i--) if (list[i] >= basisH) out.valueH = list[i];
      out.belowMin = out.valueH !== null && basisH < out.minH;
    }
    return out;
  }

  // none: null（選べた）/ 'no-basis' / 'no-lumen' / 'error' / 'out-of-range'
  function applyRule(candidatesH, ruleRequested, site) {
    var basis = resolveBasis(site, ruleRequested);
    if (basis.none) {
      return {
        valueH: null, ruleUsed: null, basisH: null, capped: false, belowMin: false, switched: false,
        none: basis.none, cause: basis.cause || null, minH: null, maxH: null
      };
    }
    var pick = pickDiameter(candidatesH, basis.rule, basis.basisH);
    return {
      valueH: pick.valueH, ruleUsed: basis.rule, basisH: basis.basisH, capped: pick.capped, belowMin: pick.belowMin, switched: basis.switched,
      none: pick.valueH === null ? 'out-of-range' : null, cause: null, minH: pick.minH, maxH: pick.maxH
    };
  }

  // 5章: 必要長以上で最短の長さ
  function pickLength(lengthsH, requiredH) {
    var out = { valueH: null, maxH: null };
    lengthsH.forEach(function (len) {
      if (out.maxH === null || len > out.maxH) out.maxH = len;
      if (len >= requiredH && (out.valueH === null || len < out.valueH)) out.valueH = len;
    });
    return out;
  }

  // 4章・8章: 近位部の NC 目安と拡張限界の照合
  function checkLimit(diameterH, limitH, proxNcH) {
    if (diameterH === null) return 'na';
    if (limitH === null) return 'unknown';
    if (proxNcH === null) return 'na';
    return proxNcH > limitH ? 'exceed' : 'ok';
  }

  // ------------------------------------------------------------------
  // compute
  // ------------------------------------------------------------------

  function computeCore(input, settings) {
    var cfg = readSettings(settings);
    var inp = readInput(input);
    var L = data.LIMITS;
    var T = data.TEXTS;
    var messages = createMessages();

    // ---- 1. 20 欄の解析。E4・E5・W1 --------------------------------------
    var F = {};
    var e5 = false;
    FIELD_KEYS.forEach(function (key, index) {
      var p = parseField(inp.raw[key]);
      var isMlaPosition = key === 'mlaPosition';
      if (p.status === 'empty') {
        F[key] = { status: 'empty', h: null };
      } else if (p.status === 'ok' && (isMlaPosition || p.hundredths > 0)) {
        F[key] = { status: 'ok', h: p.hundredths };   // MLA 位置だけは 0 も有効
      } else if (isMlaPosition && p.status === 'negative') {
        F[key] = { status: 'error', h: null };
        e5 = true;
      } else {
        F[key] = { status: 'error', h: null };
        messages.add('E4', 'E4:' + key, { site: fieldSite(key), field: key, order: index });
      }
    });
    // E5: MLA 位置 > L（負は上で判定済み）。エラーの MLA 位置は未入力と同じ扱い
    if (F.mlaPosition.status === 'ok' && F.lesionLength.status === 'ok' && F.mlaPosition.h > F.lesionLength.h) {
      F.mlaPosition = { status: 'error', h: null };
      e5 = true;
    }
    if (e5) messages.add('E5', 'E5', { field: 'mlaPosition' });

    // W1: 想定範囲外（アプリの入力チェック用の範囲）
    var dMinH = toH(L.diameterMinMm), dMaxH = toH(L.diameterMaxMm);
    var aMinH = toH(L.areaMinMm2), aMaxH = toH(L.areaMaxMm2);
    var lMaxH = toH(L.lesionLengthMaxMm);
    FIELD_KEYS.forEach(function (key, index) {
      var f = F[key];
      if (f.status !== 'ok' || key === 'mlaPosition') return;
      var out;
      if (key === 'lesionLength') out = f.h > lMaxH;
      else if (key.slice(-5) === '.area') out = f.h < aMinH || f.h > aMaxH;
      else out = f.h < dMinH || f.h > dMaxH;
      if (out) {
        messages.add('W1', 'W1:' + key, {
          site: fieldSite(key), field: key, order: index, values: { item: fieldLabel(key) }
        });
      }
    });

    var fields = {};
    FIELD_KEYS.forEach(function (key) { fields[key] = { status: F[key].status, value: fromH(F[key].h) }; });

    // ---- 2・3. 境界ごと・部位ごと ----------------------------------------
    var S = {};
    SITES.forEach(function (s) { S[s] = evalSite(s, F, messages); });

    // ---- 4. 部位をまたぐ値 ------------------------------------------------
    var proxLumen = S.prox.b.lumen, distLumen = S.dist.b.lumen, mlaLumen = S.mla.b.lumen;
    var proxAreaH = proxLumen.areaH, distAreaH = distLumen.areaH, mlaAreaH = mlaLumen.areaH;

    // 平均 RLA（両参照部の内腔面積があるとき）。rlaSumH = 平均 RLA × 2（丸める前の値として持つ）
    var rlaSumH = proxAreaH !== null && distAreaH !== null ? proxAreaH + distAreaH : null;
    var meanRlaH = rlaSumH === null ? null : Math.floor((rlaSumH + 1) / 2);

    // 面積狭窄率。参照は平均 RLA。片方の参照部が「空欄」ならもう片方を使う。
    // 参照部の面積がエラーのときは代用せず計算を止める
    var refKind = null, refAreaH = null, stenosisT = null;
    if (proxLumen.areaState !== 'error' && distLumen.areaState !== 'error') {
      if (rlaSumH !== null) { refKind = 'mean'; refAreaH = meanRlaH; }
      else if (proxAreaH !== null) { refKind = 'prox'; refAreaH = proxAreaH; }
      else if (distAreaH !== null) { refKind = 'dist'; refAreaH = distAreaH; }
    }
    if (refKind !== null && mlaAreaH !== null) {
      var num = refKind === 'mean' ? rlaSumH - 2 * mlaAreaH : refAreaH - mlaAreaH;
      var den = refKind === 'mean' ? rlaSumH : refAreaH;
      if (num > 0) {
        stenosisT = divRoundHalfUp(num * 1000, den);
        if (stenosisT <= 0) stenosisT = null;   // 0 % 以下は出さない（13.1 の Q3）
      }
    }

    // W2: MLA 部位の内腔面積 > どちらかの参照部の内腔面積
    if (mlaAreaH !== null && ((proxAreaH !== null && mlaAreaH > proxAreaH) || (distAreaH !== null && mlaAreaH > distAreaH))) {
      messages.add('W2', 'W2', {});
    }
    // W3: 参照部の PB ≥ 50%（丸め後の値で判定）
    ['prox', 'dist'].forEach(function (s) {
      if (S[s].pbT !== null && S[s].pbT >= L.pbLandingPercent * 10) {
        messages.add('W3', 'W3:' + s, { site: s, values: { side: data.SIDE_LABELS[s], x: percentT(S[s].pbT) } });
      }
    });
    // W10: 遠位参照部の平均径 > 近位参照部の平均径（同じ境界で比較。換算値を含む。設計書 Q15）
    var w10 = BOUNDARIES.some(function (bk) {
      var p = S.prox.b[bk], d = S.dist.b[bk];
      return p.dState === 'ok' && d.dState === 'ok' && d.dH > p.dH;
    });
    if (w10) messages.add('W10', 'W10', {});

    // ---- 5. 製品 → 径 → 長さ → NC 目安 → 拡張限界 → W9 -------------------
    var product = cfg.product;
    var productSizes = sizesH(product);
    var candidatesH = productSizes.map(function (s) { return s.dH; });

    // 径の提案（3章）
    var dia = applyRule(candidatesH, cfg.rule, S.dist);
    var diameterH = dia.valueH;
    var reasonNone = null;
    var diameterText = null;
    var roundUpDeltaH = null;

    if (dia.ruleUsed === 'lumen' && dia.switched) messages.add('I2', 'I2', {});
    if (dia.none === 'out-of-range' || dia.capped || dia.belowMin) {
      var w8 = fill(data.MESSAGES.W8.template, {
        boundary: data.BOUNDARY_LABELS[dia.ruleUsed], x: fixed2H(dia.basisH), min: fixed2H(dia.minH), max: fixed2H(dia.maxH)
      });
      if (dia.capped) w8 += '。' + fill(data.MESSAGES.W8.templateCapped, { max: fixed2H(dia.maxH) });
      if (dia.belowMin) w8 += '。' + fill(data.MESSAGES.W8.templateBelowMin, { min: fixed2H(dia.minH) });
      messages.add('W8', 'W8', { text: w8 });
    }
    // 使った値の求め方（3.3）。1方向・面積から換算なら W12
    var basisMethod = dia.ruleUsed === null ? null : S.dist.b[dia.ruleUsed].method;
    if (dia.valueH !== null && (basisMethod === 'area' || basisMethod === 'single')) {
      var w12def = data.MESSAGES.W12;
      messages.add('W12', 'W12', { site: 'dist', text: fill(basisMethod === 'area' ? w12def.template : w12def.templateSingle, {
        boundary: data.BOUNDARY_LABELS[dia.ruleUsed], x: fixed2H(dia.basisH)
      }) });
    }
    if (diameterH !== null) {
      if (basisMethod === 'minmax') {
        diameterText = fill(dia.ruleUsed === 'eem' ? T.diameterEem : T.diameterLumen, {
          d: fixed2H(diameterH), x: fixed2H(dia.basisH)
        });
      } else {
        diameterText = fill(dia.ruleUsed === 'eem' ? T.diameterEemBy : T.diameterLumenBy, {
          d: fixed2H(diameterH), x: fixed2H(dia.basisH), label: T.basisLabels[dia.ruleUsed][basisMethod]
        });
      }
      if (dia.ruleUsed === 'lumen') {
        roundUpDeltaH = diameterH - dia.basisH;
        // W4: 切り上げ幅 > 0.25 mm
        // 最小径より小さい内腔から切り上げたときは W8 で知らせるので W4 は出さない（6章の補足）
        if (!dia.belowMin && roundUpDeltaH > toH(L.roundUpMaxMm)) messages.add('W4', 'W4', { values: { x: fixed2H(roundUpDeltaH) } });
        // W5: 提案径 > 遠位参照部の平均 EEM 径
        var distEem = S.dist.b.eem;
        if (distEem.dState === 'ok' && diameterH > distEem.dH) {
          messages.add('W5', 'W5', { values: { x: fixed2H(diameterH), y: fixed2H(distEem.dH) } });
        }
      }
    } else if (dia.none === 'no-basis') {
      reasonNone = T.reasonNoBasis;
    } else if (dia.none === 'no-lumen') {
      reasonNone = T.reasonNoLumen;
    } else if (dia.none === 'out-of-range') {
      reasonNone = messages.text('W8');
    } else if (dia.none === 'error') {
      reasonNone = messages.text(dia.cause);   // 計算を止めたエラーの文言
    }

    var selectedSize = diameterH === null ? null : findSize(productSizes, diameterH);
    var limitH = selectedSize === null ? null : selectedSize.limitH;

    // 長さの提案（5章）
    var lesionH = F.lesionLength.h;
    var requiredH = lesionH === null ? null : lesionH + cfg.marginH;
    var lengthStatus = 'none', lengthValueH = null, lengthMaxH = null, lengthText = null;
    if (selectedSize !== null && product.kind !== 'generic' && selectedSize.lengthsH.length > 0) {
      lengthMaxH = pickLength(selectedSize.lengthsH, 0).maxH;
    }
    if (requiredH !== null) {
      if (product.kind === 'generic' || selectedSize === null) {
        // 汎用、または径が未確定: 長さは丸めずに必要長だけを出す
        lengthStatus = 'required-only';
        lengthText = fill(T.lengthRequired, { x: lengthH(requiredH) });
      } else {
        var pickedLength = pickLength(selectedSize.lengthsH, requiredH);
        if (pickedLength.valueH !== null) {
          lengthStatus = 'ok';
          lengthValueH = pickedLength.valueH;
          lengthText = fill(T.lengthValue, { x: lengthH(lengthValueH) });
        } else {
          // W7: 必要長を1本で覆える長さがない
          lengthStatus = 'no-fit';
          messages.add('W7', 'W7', {
            values: { x: lengthH(requiredH), y: lengthMaxH === null ? '—' : lengthH(lengthMaxH) }
          });
          lengthText = messages.text('W7');
        }
      }
    }

    // 提案の見出しと、図に描くステント（設計書 4.3「diagram の作り方」、Q5）
    var headline = null, stent = null;
    if (diameterH !== null) {
      var stentLengthH = null;
      if (lengthStatus === 'ok') {
        headline = fill(T.headlineFull, { d: fixed2H(diameterH), x: lengthH(lengthValueH) });
        stentLengthH = lengthValueH;
      } else if (lengthStatus === 'required-only') {
        headline = fill(T.headlineRequired, { d: fixed2H(diameterH), x: lengthH(requiredH) });
        stentLengthH = requiredH;
      } else {
        headline = fill(T.headlineDiameterOnly, { d: fixed2H(diameterH) });
      }
      stent = { diameterMm: fromH(diameterH), lengthMm: fromH(stentLengthH), label: headline };
    }

    // 後拡張 NC バルーン径の目安（4章。W4・W5・W8 に当たる注意は出さない。設計書 Q6）
    var ncListH = data.NC_DIAMETERS.map(toH);
    var ncDist = applyRule(ncListH, cfg.rule, S.dist);
    var ncProx = applyRule(ncListH, cfg.rule, S.prox);
    var ncSide = function (r) {
      return { value: fromH(r.valueH), ruleUsed: r.ruleUsed, basisValue: fromH(r.basisH), capped: r.capped };
    };
    // 照合値（4章）: 目安が求まり頭打ちでなければ目安。求まらない（リストの範囲外）・頭打ちなら近位参照部の平均径そのもの
    var proxCheckH = null, proxCheckIsBasis = false;
    if (ncProx.valueH !== null && !ncProx.capped) {
      proxCheckH = ncProx.valueH;
    } else if (ncProx.basisH !== null && (ncProx.capped || ncProx.none === 'out-of-range')) {
      proxCheckH = ncProx.basisH;
      proxCheckIsBasis = true;
    }
    var ncMaxH = ncListH[ncListH.length - 1];
    var proxText = null;
    if (ncProx.capped) {
      proxText = fill(T.ncProxCapped, { x: fixed2H(ncProx.valueH), y: fixed2H(ncProx.basisH) });
    } else if (ncProx.none === 'out-of-range' && ncProx.ruleUsed === 'lumen' && ncProx.basisH > ncMaxH) {
      proxText = fill(T.ncProxOutOfRange, { x: fixed2H(ncMaxH), y: fixed2H(ncProx.basisH) });
    } else if (ncProx.valueH !== null && diameterH !== null) {
      proxText = ncProx.valueH > diameterH ? fill(T.ncProxConsider, { x: fixed2H(ncProx.valueH) }) : T.ncProxWithin;
    }

    // 拡張限界との照合（W6・I3。設計書 Q7）
    var limitCheck = checkLimit(diameterH, limitH, proxCheckH);
    if (limitCheck === 'exceed') {
      var w6def = data.MESSAGES.W6;
      var w6Values = { x: fixed2H(proxCheckH), product: product.name, d: fixed2H(diameterH), y: fixed2H(limitH) };
      if (proxCheckIsBasis) w6Values.boundary = data.BOUNDARY_LABELS[ncProx.ruleUsed];
      var w6Text = fill(proxCheckIsBasis ? w6def.templateBasis : w6def.template, w6Values);
      // カスタム製品の拡張限界は施設が入れた値。末尾の括弧書きだけを差し替える（製品名に同じ語があっても触らない）
      if (product.kind === 'custom') {
        var at = w6Text.lastIndexOf(w6def.limitSourcePreset);
        if (at >= 0) w6Text = w6Text.slice(0, at) + w6def.limitSourceCustom + w6Text.slice(at + w6def.limitSourcePreset.length);
      }
      messages.add('W6', 'W6', { text: w6Text });
    } else if (limitCheck === 'unknown') {
      messages.add('I3', 'I3', {});
    }

    // I4: 近位部の照合値が提案径より大きい（テーパー。4章）
    if (proxCheckH !== null && diameterH !== null && proxCheckH > diameterH) {
      var i4def = data.MESSAGES.I4;
      messages.add('I4', 'I4', { text: fill(proxCheckIsBasis ? i4def.templateBasis : i4def.template, {
        x: fixed2H(proxCheckH), d: fixed2H(diameterH), boundary: data.BOUNDARY_LABELS[ncProx.ruleUsed]
      }) });
    }

    // W9: 対象血管 = LMT
    if (inp.vessel === 'LMT') messages.add('W9', 'W9', {});

    // ---- 6. 拡張目標（9章） ------------------------------------------------
    var TG = data.TARGETS;
    var targets;
    if (inp.vessel === 'LMT') {
      // 9.3: 数値の計算はせず、基準の一覧を出す。9.1・9.2 は出さない
      targets = {
        mode: 'LM', primary: null, others: [],
        lm: TG.lm.map(function (o) {
          return { name: o.name, valueText: o.valueText, source: copySource(o.source), note: o.note };
        })
      };
    } else {
      // 9.1: 相対（平均 RLA × 0.8）と絶対（5.5 mm²）。大小比較は丸める前の値、表示だけ丸める（設計書 Q4）
      var ratio10 = Math.round(L.msaRelativeRatio * 10);            // 0.8 → 8
      var absoluteH = toH(L.msaAbsoluteMm2);
      var relative = { value: null, text: TG.primary.relative.missing };
      var aboveReference = null;
      if (rlaSumH !== null) {
        var relativeH = divRoundHalfUp(rlaSumH * ratio10, 20);       // 平均 RLA × 0.8 = rlaSum × 8 / 20
        relative = { value: fromH(relativeH), text: fill(TG.primary.relative.template, { x: fixed2H(relativeH) }) };
        // 平均 RLA（表示する丸め後の値）が絶対値の基準より小さい → 注記（9.1）
        if (meanRlaH < absoluteH) aboveReference = fill(TG.primary.aboveReferenceTemplate, { x: fixed2H(meanRlaH) });
      }
      // 9.2: ほかの基準
      var ultimateRatio10 = Math.round(L.ultimateRatio * 10);       // 0.9 → 9
      var others = TG.others.map(function (o) {
        var valueH = null, valueText = null;
        if (o.id === 'ultimate' && distAreaH !== null) {
          valueH = divRoundHalfUp(distAreaH * ultimateRatio10, 10);
          valueText = fill(TG.otherValueTemplate, { label: o.valueLabel, x: fixed2H(valueH) });
        } else if (o.id === 'ivus-xpl' && distAreaH !== null) {
          valueH = distAreaH;
          valueText = fill(TG.otherValueTemplate, { label: o.valueLabel, x: fixed2H(valueH) });
        } else if (o.id === 'optivus') {
          // 提案ステント長で場合分け。長さを選べていなければ必要長で判定し、その旨を書く。どちらもなければ計算しない
          var judgeH = lengthValueH !== null ? lengthValueH : requiredH;
          if (judgeH !== null) {
            var isLong = judgeH >= toH(L.optivusLengthMm);
            if (isLong && distAreaH !== null) valueH = distAreaH;
            if (!isLong && rlaSumH !== null) valueH = divRoundHalfUp(rlaSumH * ratio10, 20);
            if (valueH !== null) {
              valueText = fill(TG.otherValueWithBasisTemplate, {
                label: isLong ? o.valueLabelLong : o.valueLabelShort,
                x: fixed2H(valueH),
                basis: fill(lengthValueH !== null ? o.basisStent : o.basisRequired, { x: lengthH(judgeH) }),
                condition: isLong ? o.conditionLong : o.conditionShort
              });
            }
          }
        }
        return {
          id: o.id, name: o.name, criteria: o.criteria,
          value: fromH(valueH), valueText: valueText, source: copySource(o.source)
        };
      });
      targets = {
        mode: 'nonLM',
        primary: {
          relative: relative,
          absolute: {
            value: TG.primary.absolute.value, text: TG.primary.absolute.text,
            caveat: TG.primary.absoluteCaveat, aboveReference: aboveReference
          },
          source: copySource(TG.primary.source)
        },
        others: others,
        lm: null
      };
    }

    // ---- 製品別の候補（8章）。各製品の径リストで同じ規則を使う ------------------
    var rows = data.listProducts(cfg.custom).map(function (p) {
      var sizes = sizesH(p);
      var r = applyRule(sizes.map(function (s) { return s.dH; }), cfg.rule, S.dist);
      var size = r.valueH === null ? null : findSize(sizes, r.valueH);
      var rowLengthH = null, rowLengthStatus = 'none', rowMaxH = null;
      if (size !== null) {
        var maxPick = pickLength(size.lengthsH, 0);
        rowMaxH = maxPick.maxH;
        if (requiredH !== null) {
          var lp = pickLength(size.lengthsH, requiredH);
          rowLengthH = lp.valueH;
          rowLengthStatus = lp.valueH === null ? 'no-fit' : 'ok';
        }
      }
      var rowLimitH = size === null ? null : size.limitH;
      var check = checkLimit(r.valueH, rowLimitH, proxCheckH);
      return {
        id: p.id, name: p.name, selected: p.id === product.id,
        diameter: fromH(r.valueH), diameterStatus: r.valueH === null ? 'none' : (r.capped ? 'capped' : 'ok'),
        length: fromH(rowLengthH), lengthStatus: rowLengthStatus, maxLength: fromH(rowMaxH),
        limit: fromH(rowLimitH),
        ncCheck: check, ncCheckLabel: T.ncCheckLabels[check]
      };
    });

    // ---- 補足文（3.3・5章）。LMT のときだけ例外の注記を足す ---------------------
    var notes = data.NOTES.filter(function (n) {
      return n.id !== 'lm-exception' || inp.vessel === 'LMT';
    }).map(function (n) { return { id: n.id, text: n.text, refs: n.refs.slice() }; });

    // ---- 結果の組み立て ----------------------------------------------------
    var sitesResult = {};
    var diagramSites = {};
    // 入力画面の断面図に使う、境界ごとの入力値（解析できた欄だけ。矛盾があっても入力のまま渡す）
    var shapeOf = function (base) {
      var value = function (item) {
        var f = F[base + '.' + item];
        return f && f.status === 'ok' ? fromH(f.h) : null;
      };
      return { area: value('area'), min: value('min'), max: value('max') };
    };
    // E4（0 以下・数値でない）の欄がある部位。計算はその境界を使わないので、図も「入力を確認」にする
    var hasFieldError = function (siteKey) {
      return BOUNDARIES.some(function (bk) {
        return ['area', 'min', 'max'].some(function (item) {
          var f = F[siteKey + '.' + bk + '.' + item];
          return !!f && f.status === 'error';
        });
      });
    };
    SITES.forEach(function (s) {
      var site = S[s];
      var invalid = site.e1 || site.e2;
      sitesResult[s] = {
        key: s, label: data.SITE_LABELS[s], invalid: invalid,
        lumen: boundaryResult(site.b.lumen), eem: boundaryResult(site.b.eem),
        plaqueMediaArea: fromH(site.pmH), pb: fromT(site.pbT)
      };
      diagramSites[s] = {
        lumenD: fromH(site.b.lumen.dH), eemD: fromH(site.b.eem.dH),
        lumenArea: fromH(site.b.lumen.areaH), eemArea: fromH(site.b.eem.areaH),
        pb: fromT(site.pbT), invalid: invalid,
        lumenShape: shapeOf(s + '.lumen'), eemShape: shapeOf(s + '.eem'),
        // 入力画面の断面図を「入力を確認」で描く（E1・E2・E3・W11、E4 の欄がある部位）
        inputError: site.e1 || site.e2 || site.e3 || site.w11 || hasFieldError(s)
      };
    });

    var ruleUsed = dia.ruleUsed;
    var ruleKey = (ruleUsed || cfg.rule) === 'lumen' ? 'diameterLumen' : 'diameterEem';
    var mlaRatio = null;
    if (lesionH !== null && F.mlaPosition.h !== null) mlaRatio = (lesionH - F.mlaPosition.h) / lesionH;

    return {
      vessel: inp.vessel,
      fields: fields,
      sites: sitesResult,
      reference: {
        meanRla: fromH(meanRlaH),
        stenosis: {
          value: fromT(stenosisT),
          refKind: refKind,
          refLabel: refKind === null ? null : T.refLabels[refKind],
          refArea: fromH(refAreaH)
        }
      },
      product: { id: product.id, kind: product.kind, name: product.name },
      proposal: {
        diameter: {
          status: diameterH === null ? 'none' : 'ok',
          value: fromH(diameterH),
          ruleRequested: cfg.rule,
          ruleUsed: ruleUsed,
          ruleLabel: ruleUsed === null ? null : data.RULES[ruleKey].label,
          basisValue: fromH(dia.basisH),
          roundDir: ruleUsed === null ? null : (ruleUsed === 'eem' ? 'down' : 'up'),
          capped: dia.capped,
          roundUpDelta: fromH(roundUpDeltaH),
          text: diameterText,
          reasonNone: reasonNone,
          candidates: candidatesH.map(fromH),
          source: copySource(data.RULES[ruleKey].source)
        },
        length: {
          status: lengthStatus,
          lesionLength: fromH(lesionH),
          marginMm: cfg.marginMm,
          required: fromH(requiredH),
          value: fromH(lengthValueH),
          surplus: lengthValueH === null ? null : fromH(lengthValueH - requiredH),
          maxAvailable: fromH(lengthMaxH),
          text: lengthText,
          source: copySource(data.RULES.length.source)
        },
        limit: fromH(limitH),
        headline: headline
      },
      nc: {
        list: data.NC_DIAMETERS.slice(),
        dist: ncSide(ncDist),
        prox: ncSide(ncProx),
        proxText: proxText,
        limitCheck: limitCheck,
        // 拡張限界と照合した値（4章）。checkIsBasis は近位参照部の平均径そのものを使ったとき
        checkValue: fromH(proxCheckH),
        checkIsBasis: proxCheckIsBasis,
        source: copySource(data.RULES.nc.source)
      },
      targets: targets,
      products: rows,
      messages: messages.sorted(),
      notes: notes,
      diagram: {
        sites: diagramSites,
        lesionLengthMm: fromH(lesionH),
        lesionLengthError: F.lesionLength.status === 'error',   // 見取り図に「病変長 入力を確認」と出す
        mlaRatio: mlaRatio,
        stent: stent
      }
    };
  }

  // InputState（欄は文字列でも数値でもよい）と Settings → Result。どんな入力でも例外を投げない
  function compute(input, settings) {
    try {
      return computeCore(input, settings);
    } catch (e) {
      return computeCore(null, null);   // 読み取れない入力は「何も入力されていない」として扱う
    }
  }

  var api = {
    compute: compute,
    parseField: parseField,
    fmt: fmt,
    FIELD_KEYS: FIELD_KEYS.slice()
  };

  if (typeof window !== 'undefined') { window.PCI = window.PCI || {}; window.PCI.calc = api; }
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : this);
