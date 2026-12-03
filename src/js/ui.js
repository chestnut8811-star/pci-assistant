/* ステント先生 — 画面制御（DOM に触れるのはこのファイルだけ）
 * 計算は PCI.calc、図は PCI.diagram、保存は PCI.store、文面は PCI.data / PCI.knowledge が持つ。
 * 動的な文字列はすべて esc() を通してから HTML に入れる。外部への通信はしない。 */
(function () {
  'use strict';

  var VIEWS = ['input', 'result', 'knowledge', 'settings'];
  var SITE_KEYS = ['prox', 'mla', 'dist'];
  var BOUNDARIES = ['lumen', 'eem'];
  var ITEMS = ['area', 'min', 'max'];
  var SEV_LABEL = { error: 'エラー', warning: '注意', info: '情報' };
  var SAVE_DELAY_MS = 300;

  var PCI = window.PCI || {};
  var data, calc, diagram, store, knowledge;
  var storeApi = null;
  var state = { input: null, settings: null };
  var saveTimer = null;
  var draftDirty = false;
  var saveFailed = { draft: false, settings: false };   // 最後の保存が失敗したもの（どちらかが失敗中なら警告を出す）
  var currentViewName = null;
  var scrollPos = {};
  var sourceShort = {};
  var openDetails = {};   // 結果画面を描き直しても折りたたみの開閉を保つ

  // 入力画面の図（docs/design-input-diagram.md）
  var SITE_FIELD_RE = /^(prox|mla|dist)\.(lumen|eem)\.(area|min|max)$/;
  var ITEM_LABELS = { area: '面積', min: '最小径', max: '最大径' };
  var focusState = { site: null, part: null, field: null };   // 入力中の欄
  var lastResult = null;
  var blurTimer = null;
  var revealTimer = null;
  var skipRevealUntil = 0;

  // ---------------------------------------------------------------- 小道具

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $all(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  function esc(value) {
    return String(value === null || value === undefined ? '' : value).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function isNum(v) { return typeof v === 'number' && isFinite(v); }

  function fmtD(v) {
    if (!isNum(v)) return '—';
    return (calc.fmt && calc.fmt.diameter) ? calc.fmt.diameter(v) : v.toFixed(2);
  }
  function fmtA(v) {
    if (!isNum(v)) return '—';
    return (calc.fmt && calc.fmt.area) ? calc.fmt.area(v) : v.toFixed(2);
  }
  function fmtP(v) {
    if (!isNum(v)) return '—';
    return (calc.fmt && calc.fmt.percent) ? calc.fmt.percent(v) : v.toFixed(1);
  }
  function fmtL(v) {
    if (!isNum(v)) return '—';
    return (calc.fmt && calc.fmt.length) ? calc.fmt.length(v) : String(Number(v.toFixed(2)));
  }

  function confClass(conf) {
    if (conf === '高' || conf === '確定') return 'high';
    if (conf === '中') return 'mid';
    if (conf === '低' || conf === '要確認') return 'low';
    return 'fac';
  }

  function confHtml(conf, note) {
    if (!conf) return '';
    return '<span class="conf ' + confClass(conf) + '">確度 ' + esc(conf) + '</span>' + (note ? '<span class="conf-note">（' + esc(note) + '）</span>' : '');
  }

  function refsText(refs) {
    if (!refs || !refs.length) return '';
    var names = [];
    refs.forEach(function (id) {
      var name = sourceShort[id] || id;
      if (names.indexOf(name) < 0) names.push(name);
    });
    return names.join('、');
  }

  // SourceInfo { label, refs, confidence, note } → 「出典: …」の行
  function citeHtml(source, prefix) {
    if (!source) return '';
    var text = source.label || refsText(source.refs);
    return '<span class="cite">' + esc(prefix || '出典') + ': ' + esc(text) + confHtml(source.confidence, source.note) + '</span>';
  }

  function fieldName(key) {
    if (!key) return '';
    if (data.FIELD_LABELS && data.FIELD_LABELS[key]) return data.FIELD_LABELS[key];
    var p = String(key).split('.');
    if (p.length !== 3) return '';
    return (data.SITE_LABELS[p[0]] || '') + ' ' + (data.BOUNDARY_LABELS[p[1]] || '') + ' ' + (data.ITEM_LABELS[p[2]] || '');
  }

  function msgHtml(m) {
    var refs = refsText(m.refs);
    var text = (m.id === 'E4' && m.field) ? fieldName(m.field) + ': ' + m.text : m.text;
    return '<div class="msg ' + esc(m.severity) + '" data-msg="' + esc(m.id) + '">' +
      '<span class="sev">' + esc(SEV_LABEL[m.severity] || '') + '</span>' +
      '<span class="body">' + esc(text) + (refs ? '<span class="refs">出典: ' + esc(refs) + '</span>' : '') + '</span>' +
      '</div>';
  }

  function siteOfField(field) {
    if (!field) return null;
    var p = String(field).split('.');
    return SITE_KEYS.indexOf(p[0]) >= 0 ? p[0] : null;
  }

  // ---------------------------------------------------------------- 入力状態

  function getField(input, key) {
    if (key === 'lesionLength' || key === 'mlaPosition') return typeof input[key] === 'string' ? input[key] : '';
    var p = key.split('.');
    var site = input.sites && input.sites[p[0]];
    var b = site && site[p[1]];
    return b && typeof b[p[2]] === 'string' ? b[p[2]] : '';
  }

  function setField(input, key, value) {
    if (key === 'lesionLength' || key === 'mlaPosition') { input[key] = value; return; }
    var p = key.split('.');
    input.sites[p[0]][p[1]][p[2]] = value;
  }

  function fillInputs() {
    $all('input[data-field]').forEach(function (el) {
      el.value = getField(state.input, el.getAttribute('data-field'));
    });
    $('#vessel').value = state.input.vessel || '';
    renderSegmentOptions();
    $('#segment').value = state.input.segment || '';
  }

  // ---------------------------------------------------------------- 保存

  function scheduleSave() {
    draftDirty = true;
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(flushSave, SAVE_DELAY_MS);
  }

  function flushSave() {
    if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; }
    if (!draftDirty) return;
    var ok = storeApi.saveDraft(state.input);
    draftDirty = ok === false;   // 失敗したら、次の機会（入力・画面を離れるとき）にもう一度保存する
    noteSaveResult('draft', ok);
  }

  function noteSaveResult(kind, ok) {
    saveFailed[kind] = ok === false;
    var failing = saveFailed.draft || saveFailed.settings;
    var box = $('#storage-warning');
    if (box) box.hidden = !failing;
    $('#about-storage').textContent = failing ? 'この端末では入力を保存できません（再読み込みで消えます）。' : '';
  }

  function saveSettings() {
    noteSaveResult('settings', storeApi.saveSettings(state.settings));
  }

  // ---------------------------------------------------------------- 選択肢の組み立て

  function renderVesselOptions() {
    var html = '<option value="">未選択</option>';
    data.VESSELS.forEach(function (v) {
      html += '<option value="' + esc(v.id) + '">' + esc(v.id) + '</option>';
    });
    $('#vessel').innerHTML = html;
  }

  function renderSegmentOptions() {
    var vessel = state.input.vessel || '';
    var segs = [];
    data.VESSELS.forEach(function (v) { if (v.id === vessel) segs = v.segments; });
    var html = '<option value="">未選択</option>';
    segs.forEach(function (s) { html += '<option value="' + esc(s) + '">#' + esc(s) + '</option>'; });
    var sel = $('#segment');
    sel.innerHTML = html;
    sel.disabled = segs.length === 0;
    if (segs.indexOf(state.input.segment) < 0) state.input.segment = '';
    sel.value = state.input.segment || '';
  }

  function productLabel(p) {
    if (!p) return '';
    if (p.kind === 'custom') return 'カスタム: ' + p.name;
    return p.name + (p.maker ? '（' + p.maker + '）' : '');
  }

  function renderProductOptions() {
    var html = '<option value="generic">' + esc(data.GENERIC_PRODUCT.name) + '</option>';
    data.PRODUCTS.forEach(function (p) {
      html += '<option value="' + esc(p.id) + '">' + esc(productLabel(p)) + '</option>';
    });
    if (state.settings.custom) {
      html += '<option value="custom">' + esc(productLabel(state.settings.custom)) + '</option>';
    }
    $all('select[data-control="productId"]').forEach(function (sel) {
      sel.innerHTML = html;
      sel.value = state.settings.productId;
    });
  }

  function renderMarginOptions() {
    var html = '';
    var max = (data.LIMITS && isNum(data.LIMITS.marginMaxMm)) ? data.LIMITS.marginMaxMm : 10;
    for (var i = 0; i <= max; i++) html += '<option value="' + i + '">' + i + ' mm</option>';
    var sel = $('#settings-margin');
    sel.innerHTML = html;
    sel.value = String(state.settings.marginMm);
  }

  function syncSettingsControls() {
    $all('select[data-control="productId"]').forEach(function (sel) { sel.value = state.settings.productId; });
    $all('[data-seg="sizingRule"] button').forEach(function (b) {
      b.setAttribute('aria-checked', b.getAttribute('data-value') === state.settings.sizingRule ? 'true' : 'false');
    });
    var m = $('#settings-margin');
    if (m) m.value = String(state.settings.marginMm);
  }

  // ---------------------------------------------------------------- 再計算と描画

  function recompute() {
    var r = null;
    try {
      r = calc.compute(state.input, state.settings);
    } catch (e) {
      r = null;
    }
    if (!r) {
      $('#result-body').innerHTML = '<div class="msg error"><span class="sev">エラー</span><span class="body">計算できませんでした。入力を見直してください。</span></div>';
      return;
    }
    renderInputSide(r);
    renderInputDiagrams(r);
    renderProposalBar(r);
    renderResult(r);
  }

  // 入力画面の図: 3部位の断面図と見取り図を、入力中の欄に合わせて描き直す（縮尺が共通なので3枚とも）
  function renderInputDiagrams(r) {
    lastResult = r;
    var model = (r && r.diagram) || {};
    SITE_KEYS.forEach(function (key) {
      var box = $('[data-fig="' + key + '"]');
      if (box) {
        var focus = focusState.site === key ? focusState.part : null;
        try {
          box.innerHTML = diagram.renderInputSection(model, key, { focus: focus, idPrefix: 'in-' + key });
        } catch (e) {
          box.innerHTML = '';
        }
      }
      var note = $('[data-focus-for="' + key + '"]');
      if (note) {
        var html = focusNoteHtml(r, key);
        note.innerHTML = html;
        note.hidden = !html;
      }
      // 内腔が EEM からはみ出して描かれるときの注記（近似の円のせいか、値の確認が要るか）
      var fit = $('[data-note-for="' + key + '"]');
      if (fit) {
        var text = '';
        try { text = diagram.inputSectionNote(model, key); } catch (e) { text = ''; }
        fit.textContent = text;
        fit.hidden = !text;
      }
    });
    renderSiteMapFigure(model);
  }

  // 「入力中: 内腔の最小径（図の紫の線）」。図に紫の表示が出ているときだけ括弧の案内を付ける
  function focusNoteHtml(r, key) {
    if (focusState.site !== key || !focusState.part) return '';
    var parts = focusState.part.split('.');
    var b = parts[0];
    var item = parts[1];
    var name = (b === 'eem' ? 'EEM の' : data.BOUNDARY_LABELS[b] + 'の') + ITEM_LABELS[item];
    var s = r && r.diagram && r.diagram.sites ? r.diagram.sites[key] : null;
    var shape = s ? s[b + 'Shape'] : null;
    var hint = '';
    if (s && !s.inputError && shape) {
      if (item === 'area' && (isNum(shape.area) || isNum(shape.min) || isNum(shape.max))) hint = '（図の紫の範囲）';
      if (item !== 'area' && isNum(shape[item])) hint = '（図の紫の線）';
    }
    return '入力中: <b>' + esc(name) + '</b>' + esc(hint);
  }

  function renderSiteMapFigure(model) {
    var box = $('#site-map');
    if (!box) return;
    var focus = focusState.site ||
      (focusState.field === 'lesionLength' ? 'length' : (focusState.field === 'mlaPosition' ? 'mla' : null));
    try {
      box.innerHTML = diagram.renderSiteMap(model, { focus: focus, idPrefix: 'in-map' });
      var layout = diagram.siteMapLayout(model);
      $all('.map-btn').forEach(function (btn) {
        var m = layout.markers[btn.getAttribute('data-goto')];
        if (!m) return;
        btn.style.left = (m.x / layout.width * 100).toFixed(3) + '%';
        btn.style.top = (m.y / layout.height * 100).toFixed(3) + '%';
      });
    } catch (e) {
      box.innerHTML = '';
    }
  }

  // 見取り図の番号 → その部位のカードへ移り、最初の空欄（なければ内腔の面積）にカーソルを置く
  function gotoSite(key) {
    var card = $('fieldset[data-site="' + key + '"]');
    if (!card) return;
    var inputs = $all('input[data-field]', card);
    var target = inputs.filter(function (el) { return el.value === ''; })[0] || inputs[0];
    skipRevealUntil = Date.now() + 900;   // 動かしている間は 4.4 の位置合わせをしない
    try { card.scrollIntoView({ block: 'start', behavior: 'smooth' }); } catch (e) { card.scrollIntoView(true); }
    if (!target) return;
    try { target.focus({ preventScroll: true }); } catch (e) { target.focus(); }
    // 動かし終えたら、キーボードで隠れていないか一度だけ合わせ直す
    setTimeout(function () {
      if (document.activeElement === target) revealSiteCard(card);
    }, 950);
  }

  // 4.4: キーボードが出ていても、部位のカード全体（図と入力欄）が見えるように画面を動かす。
  // カードが見える範囲より高いときは何もしない（ブラウザの既定の動きに任せる）
  function revealSiteCard(card) {
    var main = $('#main');
    if (!card || !main) return;
    var vv = window.visualViewport;
    var viewTop = vv ? vv.offsetTop : 0;
    var viewBottom = viewTop + (vv ? vv.height : window.innerHeight);
    var m = main.getBoundingClientRect();
    var top = Math.max(m.top, viewTop);
    var bottom = Math.min(m.bottom, viewBottom);
    var c = card.getBoundingClientRect();
    if (c.height > bottom - top) return;
    if (c.top < top) main.scrollTop -= (top - c.top) + 6;
    else if (c.bottom > bottom) main.scrollTop += (c.bottom - bottom) + 6;
  }

  function scheduleReveal(el) {
    if (revealTimer) clearTimeout(revealTimer);
    revealTimer = setTimeout(function () {
      revealTimer = null;
      if (Date.now() < skipRevealUntil || document.activeElement !== el) return;
      revealSiteCard(el.closest ? el.closest('fieldset.site') : null);
    }, 350);
  }

  // 入力画面: 欄の状態、部位ごとの注意、派生値
  function renderInputSide(r) {
    var invalidFields = {};
    var warnFields = {};
    Object.keys(r.fields || {}).forEach(function (k) {
      if (r.fields[k] && r.fields[k].status === 'error') invalidFields[k] = true;
    });

    var bySite = { prox: [], mla: [], dist: [], lesion: [] };
    (r.messages || []).forEach(function (m) {
      var fieldSite = siteOfField(m.field);
      if (m.id === 'E3' && m.field) {
        invalidFields[m.field] = true;
        var other = m.field.replace(/\.min$/, '.MAX').replace(/\.max$/, '.min').replace(/\.MAX$/, '.max');
        invalidFields[other] = true;
      }
      if (m.id === 'W1' && m.field) warnFields[m.field] = true;
      // E1（面積の矛盾）・E2（径の矛盾）は部位の注意なので、関係する欄のうち値の入っている欄を赤枠にする
      if ((m.id === 'E1' || m.id === 'E2') && m.site) {
        var items = m.id === 'E1' ? ['area'] : ['min', 'max'];
        BOUNDARIES.forEach(function (b) {
          items.forEach(function (it) {
            var k = m.site + '.' + b + '.' + it;
            if (getField(state.input, k) !== '') invalidFields[k] = true;
          });
        });
      }

      if (m.field === 'lesionLength' || m.field === 'mlaPosition') { bySite.lesion.push(m); return; }
      var site = fieldSite || m.site;
      if (!site || !bySite[site]) return;
      if (['E1', 'E2', 'E3', 'E4', 'W1', 'W3', 'W11', 'W12'].indexOf(m.id) >= 0) bySite[site].push(m);
    });

    $all('input[data-field]').forEach(function (el) {
      var k = el.getAttribute('data-field');
      if (invalidFields[k]) el.setAttribute('aria-invalid', 'true'); else el.removeAttribute('aria-invalid');
      el.classList.toggle('has-warn', !invalidFields[k] && !!warnFields[k]);
    });

    Object.keys(bySite).forEach(function (key) {
      var box = $('[data-msgs-for="' + key + '"]');
      if (box) box.innerHTML = bySite[key].map(msgHtml).join('');
    });

    SITE_KEYS.forEach(function (key) {
      var s = r.sites && r.sites[key];
      var box = $('[data-derived="' + key + '"]');
      if (!box) return;
      if (!s) { box.innerHTML = ''; return; }
      var parts = [];
      BOUNDARIES.forEach(function (b) {
        var br = s[b];
        if (!br || !isNum(br.meanDiameter)) return;
        var badge = (br.method === 'area' || br.method === 'single') ? '<span class="conv">' + esc(br.methodLabel) + '</span>' : '';
        parts.push('<span><span class="k">' + esc(data.BOUNDARY_LABELS[b]) + '径</span> <span class="v">' + esc(fmtD(br.meanDiameter)) + '</span> mm' + badge + '</span>');
      });
      if (isNum(s.pb)) parts.push('<span><span class="k">PB</span> <span class="v">' + esc(fmtP(s.pb)) + '</span>%</span>');
      if (isNum(s.plaqueMediaArea)) parts.push('<span><span class="k">プラーク＋中膜</span> <span class="v">' + esc(fmtA(s.plaqueMediaArea)) + '</span> mm²</span>');
      box.innerHTML = parts.length ? '<div class="dl">' + parts.join('') + '</div>' : '';
    });
  }

  function countSeverity(r) {
    var c = { error: 0, warning: 0, info: 0 };
    (r.messages || []).forEach(function (m) { if (c[m.severity] !== undefined) c[m.severity] += 1; });
    return c;
  }

  function renderProposalBar(r) {
    var p = r.proposal || {};
    var d = p.diameter || {};
    var el = $('#pbar-value');
    if (p.headline) {
      el.textContent = p.headline;
      el.className = 'pbar-value';
    } else {
      el.textContent = d.reasonNone || '入力すると提案を表示します';
      el.className = 'pbar-value none';
    }
    var c = countSeverity(r);
    var badges = '';
    if (c.error) badges += '<span class="cnt error">エラー ' + c.error + '</span>';
    if (c.warning) badges += '<span class="cnt warning">注意 ' + c.warning + '</span>';
    $('#pbar-badges').innerHTML = badges;

    var tb = $('#tab-badge');
    var n = c.error + c.warning;
    tb.hidden = n === 0;
    tb.textContent = n ? String(n) : '';
    tb.className = 'tab-badge' + (c.error ? ' error' : '');
    tb.setAttribute('aria-label', n ? 'エラー・注意 ' + n + ' 件' : '');
  }

  // ---------------------------------------------------------------- 結果画面

  function renderResult(r) {
    var html = '';
    html += proposalCardHtml(r);
    html += messagesCardHtml(r);
    html += diagramCardHtml(r);
    html += ncCardHtml(r);
    html += targetsCardHtml(r);
    html += derivedCardHtml(r);
    html += productsCardHtml(r);
    $('#result-body').innerHTML = html;
  }

  function proposalCardHtml(r) {
    var p = r.proposal || {};
    var d = p.diameter || {};
    var len = p.length || {};
    var prodName = r.product ? (r.product.kind === 'custom' ? 'カスタム: ' + r.product.name : r.product.name) : '';
    var html = '<div class="card proposal-card">';
    html += '<p class="eyebrow">提案ステント（' + esc(prodName) + '）</p>';

    if (d.status === 'ok' && isNum(d.value)) {
      html += '<div class="big">' + esc(fmtD(d.value)) + '<span class="u">mm</span>';
      if (len.status === 'ok' && isNum(len.value)) {
        html += '<span class="x">×</span>' + esc(fmtL(len.value)) + '<span class="u">mm</span>';
      }
      html += '</div>';
      if (len.status === 'required-only' && isNum(len.required)) {
        html += '<p class="basis"><b>× 必要長 ' + esc(fmtL(len.required)) + ' mm 以上</b>（製品を選ぶと長さを丸めます）</p>';
      }
    } else {
      html += '<div class="big none">' + esc(d.reasonNone || '遠位参照部の内腔または EEM を入力してください') + '</div>';
    }

    if (d.text) {
      html += '<p class="basis">径: ' + esc(d.text) + citeHtml(d.source, d.ruleLabel ? d.ruleLabel : '出典') + '</p>';
    }

    if (isNum(len.required)) {
      var lt = '長さ: ';
      if (len.status === 'ok' && isNum(len.value)) lt += esc(fmtL(len.value)) + ' mm（必要長 ' + esc(fmtL(len.required)) + ' mm';
      else lt += '必要長 ' + esc(fmtL(len.required)) + ' mm';
      if (isNum(len.lesionLength)) {
        lt += (len.status === 'ok' ? ' = ' : '（= ') + '病変長 ' + esc(fmtL(len.lesionLength)) + ' mm + マージン ' + esc(fmtL(len.marginMm || 0)) + ' mm）';
      } else {
        lt += len.status === 'ok' ? '）' : '';
      }
      html += '<p class="basis">' + lt + citeHtml(len.source) + '</p>';
    } else if (d.status === 'ok') {
      html += '<p class="basis">長さ: 病変長を入力すると提案します。</p>';
    }

    if (d.status === 'ok') {
      var limitSrc = (r.product && r.product.kind === 'custom') ? '施設設定' : '添付文書';
      if (isNum(p.limit)) html += '<p class="basis">拡張限界（' + limitSrc + '）: <b>' + esc(fmtD(p.limit)) + ' mm</b></p>';
      else html += '<p class="basis">拡張限界: 不明（製品の添付文書で確認）</p>';
    }

    var notes = r.notes || [];
    if (notes.length) {
      html += '<ul class="note-list">' + notes.map(function (n) {
        var refs = refsText(n.refs);
        return '<li>' + esc(n.text) + (refs ? '（' + esc(refs) + '）' : '') + '</li>';
      }).join('') + '</ul>';
    }
    html += '</div>';
    return html;
  }

  function messagesCardHtml(r) {
    var msgs = r.messages || [];
    var html = '<div class="card"><h2 class="card-title">注意・情報</h2>';
    if (!msgs.length) html += '<div class="msg-none">注意・情報はありません。</div>';
    else html += msgs.map(msgHtml).join('');
    html += '</div>';
    return html;
  }

  function diagramCardHtml(r) {
    var model = r.diagram || {};
    var html = '<div class="card"><h2 class="card-title">図</h2><figure class="diagram">';
    try {
      html += '<div class="long">' + diagram.renderLongitudinal(model) + '</div>';
      html += '<div class="cs-row">' + SITE_KEYS.map(function (k) { return diagram.renderCrossSection(model, k); }).join('') + '</div>';
    } catch (e) {
      html += '<p class="hint">図を描けませんでした。</p>';
    }
    html += '<figcaption>模式図（縦横の縮尺は実寸と異なる）。破線の円は提案ステント径。</figcaption></figure></div>';
    return html;
  }

  function ncCardHtml(r) {
    var nc = r.nc;
    if (!nc) return '';
    var src = nc.source || {};
    var html = '<div class="card"><h2 class="card-title">後拡張 NC バルーン径の目安</h2>';
    html += '<p class="hint">' + esc(src.label || '') + confHtml(src.confidence, src.note) + '</p>';
    html += '<dl class="kv">';
    html += '<dt>遠位部</dt><dd>' + (nc.dist && isNum(nc.dist.value) ? esc(fmtD(nc.dist.value)) + ' mm' : '—') + '</dd>';
    html += '<dt>近位部</dt><dd>' + (nc.prox && isNum(nc.prox.value) ? esc(fmtD(nc.prox.value)) + ' mm' : '—') + '</dd>';
    html += '</dl>';
    if (nc.proxText) html += '<p class="basis">' + esc(nc.proxText) + '</p>';
    if (nc.checkIsBasis && isNum(nc.checkValue)) html += '<p class="hint">拡張限界との照合には、近位参照部の平均径 ' + esc(fmtD(nc.checkValue)) + ' mm をそのまま使いました。</p>';
    var lc = nc.limitCheck;
    var limit = r.proposal ? r.proposal.limit : null;
    var checkWhat = nc.checkIsBasis ? '近位参照部の径' : '近位部の目安';
    if (lc === 'exceed') html += '<p class="basis"><b class="exceed-text">' + checkWhat + 'が提案ステントの拡張限界' + (isNum(limit) ? '（' + esc(fmtD(limit)) + ' mm）' : '') + 'を超えます。</b></p>';
    else if (lc === 'ok') html += '<p class="basis">' + checkWhat + 'は提案ステントの拡張限界' + (isNum(limit) ? '（' + esc(fmtD(limit)) + ' mm）' : '') + '以内です。</p>';
    else if (lc === 'unknown') html += '<p class="basis">拡張限界が不明のため照合していません（添付文書で確認）。</p>';
    html += '<p class="hint">NC バルーン径のリスト: ' + esc((nc.list || []).map(fmtD).join(' / ')) + ' mm（' + esc(data.NC_SOURCE ? data.NC_SOURCE.label : '') + '）</p>';
    html += '</div>';
    return html;
  }

  function targetsCardHtml(r) {
    var t = r.targets;
    if (!t) return '';
    var html = '<div class="card"><h2 class="card-title">留置後の拡張目標（参考）</h2>';
    html += '<p class="hint">留置後の値の入力・判定はしません。参照部の値から目安を出します。</p>';
    if (t.mode === 'LM') {
      (t.lm || []).forEach(function (row) {
        html += '<div class="crit"><div class="name">' + esc(row.name) + '</div>' +
          '<div class="val">' + esc(row.valueText) + '</div>' +
          (row.note ? '<div class="note-inline">' + esc(row.note) + '</div>' : '') +
          citeHtml(row.source) + '</div>';
      });
    } else if (t.primary) {
      var pr = t.primary;
      html += '<p class="hint">次の2つの基準を並べて示します（どちらも EAPCI 2018 Box 4・CVIT ACS 2026）。</p>';
      html += '<dl class="kv">';
      html += '<dt>相対</dt><dd>MSA ' + esc(pr.relative ? pr.relative.text : '—') + '（平均 RLA × 0.8）</dd>';
      html += '<dt>絶対</dt><dd>MSA ' + esc(pr.absolute ? pr.absolute.text : '—') + '（IVUS、非 LM）</dd>';
      html += '</dl>';
      if (pr.absolute && pr.absolute.aboveReference) html += '<div class="msg warning"><span class="sev">注意</span><span class="body">' + esc(pr.absolute.aboveReference) + '</span></div>';
      if (pr.absolute && pr.absolute.caveat) html += '<p class="basis">' + esc(pr.absolute.caveat.replace(/ \[S4\]$/, '')) + '（' + esc(refsText(['S4'])) + '）</p>';
      html += citeHtml(pr.source);
      var others = t.others || [];
      if (others.length) {
        html += '<details class="help" data-keep="targets-others"' + (openDetails['targets-others'] ? ' open' : '') + '><summary>ほかの基準</summary>';
        others.forEach(function (o) {
          html += '<div class="crit"><div class="name">' + esc(o.name) + '</div>' +
            '<div>' + esc(o.criteria) + '</div>' +
            (o.valueText ? '<div class="val">' + esc(o.valueText) + '</div>' : '') +
            citeHtml(o.source) + '</div>';
        });
        html += '</details>';
      }
    }
    html += '</div>';
    return html;
  }

  function derivedCardHtml(r) {
    var html = '<div class="card"><h2 class="card-title">計測値と派生値</h2><div class="table-wrap"><table class="data">';
    html += '<thead><tr><th></th>' + SITE_KEYS.map(function (k) { return '<th>' + esc(data.SITE_LABELS[k]) + '</th>'; }).join('') + '</tr></thead><tbody>';
    function row(label, fn) {
      html += '<tr><td>' + esc(label) + '</td>' + SITE_KEYS.map(function (k) {
        var s = r.sites ? r.sites[k] : null;
        return '<td>' + (s ? fn(s) : '—') + '</td>';
      }).join('') + '</tr>';
    }
    function diaCell(br) {
      if (!br || !isNum(br.meanDiameter)) return '—';
      var mark = br.method === 'area' ? '<br><span class="conv">面積から換算</span>' : (br.method === 'single' ? '<br><span class="conv">1方向</span>' : '');
      return esc(fmtD(br.meanDiameter)) + mark;
    }
    row('内腔面積 (mm²)', function (s) { return esc(fmtA(s.lumen ? s.lumen.area : null)); });
    row('EEM 面積 (mm²)', function (s) { return esc(fmtA(s.eem ? s.eem.area : null)); });
    row('内腔径 (mm)', function (s) { return diaCell(s.lumen); });
    row('EEM 径 (mm)', function (s) { return diaCell(s.eem); });
    row('P+M 面積 (mm²)', function (s) { return esc(fmtA(s.plaqueMediaArea)); });
    row('PB (%)', function (s) { return esc(fmtP(s.pb)); });
    html += '</tbody></table></div>';

    var ref = r.reference || {};
    html += '<dl class="kv" style="margin-top:10px">';
    html += '<dt>平均 RLA</dt><dd>' + (isNum(ref.meanRla) ? esc(fmtA(ref.meanRla)) + ' mm²' : '—') + '</dd>';
    var st = ref.stenosis || {};
    var stText = isNum(st.value) ? esc(fmtP(st.value)) + '%' : '—';
    if (st.refLabel) stText += '（参照: ' + esc(st.refLabel) + (isNum(st.refArea) ? ' ' + esc(fmtA(st.refArea)) + ' mm²' : '') + '）';
    html += '<dt>面積狭窄率</dt><dd>' + stText + '</dd>';
    html += '</dl>';
    html += '<p class="hint">PB・面積狭窄率・平均 RLA は CVIT 2025 IVUS コンセンサスの定義で、面積の入力値からだけ計算します（径だけでは PB とランディングゾーンの判定はできません）。平均径は最小径と最大径の平均で、直交2方向の平均の代用です（要確認）。</p>';
    html += '</div>';
    return html;
  }

  function productsCardHtml(r) {
    var rows = r.products || [];
    var mainDia = (r.proposal && r.proposal.diameter) || {};
    var hasBasis = isNum(mainDia.basisValue);
    if (!rows.length) return '';
    var html = '<div class="card"><h2 class="card-title">製品別の候補</h2>';
    html += '<p class="hint">各製品の径・長さの表で同じ規則を当てたときの候補です。近位 NC は、近位部の後拡張の目安（NC バルーン径のリスト外・頭打ちのときは近位参照部の径）がその径の拡張限界内か（○）を示します。</p>';
    rows.forEach(function (row) {
      var dia;
      if (isNum(row.diameter)) {
        dia = '径 ' + esc(fmtD(row.diameter)) + ' mm';
        if (row.diameterStatus === 'capped') dia += '（最大径で頭打ち）';
      } else {
        dia = hasBasis ? '径 該当なし（ラインナップ外）' : '径 —';
      }
      var len;
      if (row.lengthStatus === 'ok' && isNum(row.length)) len = '長さ ' + esc(fmtL(row.length)) + ' mm';
      else if (row.lengthStatus === 'no-fit') len = '長さ 該当なし（最長 ' + esc(fmtL(row.maxLength)) + ' mm）';
      else len = '長さ —';
      var lim = '拡張限界 ' + (isNum(row.limit) ? esc(fmtD(row.limit)) + ' mm' : '不明');
      // 内腔基準で、この製品の径への切り上げ幅が 0.25 mm を超えるとき（W4 と同じ条件）を行にも出す
      var upNote = '';
      if (mainDia.ruleUsed === 'lumen' && hasBasis && isNum(row.diameter)) {
        var deltaH = Math.round(row.diameter * 100) - Math.round(mainDia.basisValue * 100);
        if (deltaH > 25) upNote = '<span class="exceed">切り上げ幅 ' + esc(fmtD(deltaH / 100)) + ' mm</span>';
      }
      var nc = '近位 NC ' + '<span class="' + (row.ncCheck === 'exceed' ? 'exceed' : '') + '">' + esc(row.ncCheckLabel || '—') + '</span>';
      html += '<div class="prod-row' + (row.selected ? ' selected' : '') + '">' +
        '<div class="prod-name">' + esc(row.name) + (row.selected ? '<span class="tag-sel">選択中</span>' : '') + '</div>' +
        '<div class="prod-vals"><span>' + dia + '</span><span>' + len + '</span><span>' + lim + '</span><span>' + nc + '</span>' + upNote + '</div>' +
        '</div>';
    });
    html += '</div>';
    return html;
  }

  // ---------------------------------------------------------------- 知識画面

  function renderKnowledge() {
    var html = '';
    (knowledge.SECTIONS || []).forEach(function (sec, i) {
      html += '<details class="kn"' + (i === 0 ? ' open' : '') + '><summary>' + esc(String(sec.id).replace(/^12\./, '')) + '. ' + esc(sec.title) + '</summary><ul class="kn-items">';
      (sec.items || []).forEach(function (it) {
        html += '<li>' + (it.lead ? '<b>' + esc(it.lead) + '</b>: ' : '') + esc(it.text) + '</li>';
      });
      html += '</ul></details>';
    });

    html += '<details class="kn"><summary>出典一覧（文献）</summary><ol class="sources">';
    (knowledge.SOURCES || []).forEach(function (s) {
      html += '<li><span class="sid">[' + esc(s.id) + ']</span><b>' + esc(s.short) + '</b>' + (s.checked ? '<span class="conf fac">' + esc(s.checked) + '</span>' : '') + '<br>' + esc(s.citation) +
        (s.note ? ' <span class="note-inline">（' + esc(s.note) + '）</span>' : '') +
        (s.urls || []).map(function (u) { return '<span class="url">' + esc(u) + '</span>'; }).join('') + '</li>';
    });
    html += '</ol></details>';

    html += '<details class="kn"><summary>出典一覧（製品の添付文書など）</summary><p class="hint">本文の [D] は、ここに挙げた製品の添付文書・メーカー資料を指します。</p><ol class="sources">';
    data.PRODUCTS.forEach(function (p) {
      html += '<li><b>' + esc(productLabel(p)) + '</b>' + (p.sources || []).map(function (s) {
        return '<br>' + esc(s.label) + (s.url ? '<span class="url">' + esc(s.url) + '</span>' : '');
      }).join('') + '</li>';
    });
    if (data.NC_SOURCE) {
      html += '<li><b>NC バルーン径のリスト</b><br>' + esc(data.NC_SOURCE.label) +
        (data.NC_SOURCE.url ? '<span class="url">' + esc(data.NC_SOURCE.url) + '</span>' : '') + '</li>';
    }
    html += '</ol><p class="hint">URL は文字として表示しています（長押しで選択してコピーできます）。</p></details>';

    $('#knowledge-body').innerHTML = html;
  }

  // ---------------------------------------------------------------- 設定画面

  function sizesTableHtml(p) {
    var html = '<div class="table-wrap"><table class="data"><thead><tr><th>径 (mm)</th><th class="len">長さ (mm)</th><th>拡張限界 (mm)</th></tr></thead><tbody>';
    (p.sizes || []).forEach(function (s) {
      html += '<tr><td>' + esc(fmtD(s.d)) + '</td><td class="len">' + (s.lengths && s.lengths.length ? esc(s.lengths.map(fmtL).join(', ')) : '—') + '</td><td>' + (isNum(s.limit) ? esc(fmtD(s.limit)) : '不明') + '</td></tr>';
    });
    html += '</tbody></table></div>';
    return html;
  }

  function productDetailHtml(p) {
    if (!p) return '';
    var html = '<div class="prod-detail">';
    if (p.kind === 'generic') {
      html += '<p class="meta">径: ' + esc(p.sizes.map(function (s) { return fmtD(s.d); }).join(' / ')) + ' mm（主要5系統に共通）。長さと拡張限界は持たず、必要長だけを出します。製品別の候補は結果画面に出ます。</p>';
      html += '</div>';
      return html;
    }
    html += sizesTableHtml(p);
    html += '<ul class="meta">';
    if (p.maker) html += '<li>製造販売: ' + esc(p.maker) + '</li>';
    if (p.confidence) html += '<li>' + confHtml(p.confidence, p.confidenceNote) + '</li>';
    (p.sources || []).forEach(function (s) {
      html += '<li>出典: ' + esc(s.label) + (s.url ? '<span class="url">' + esc(s.url) + '</span>' : '') + '</li>';
    });
    (p.notes || []).forEach(function (n) { html += '<li>注記: ' + esc(n) + '</li>'; });
    html += '</ul>';
    if (p.kind === 'preset' && data.PRODUCT_GENERAL_NOTES) {
      html += '<ul class="meta">' + data.PRODUCT_GENERAL_NOTES.map(function (n) { return '<li>' + esc(n) + '</li>'; }).join('') + '</ul>';
    }
    html += '</div>';
    return html;
  }

  function renderSettings() {
    renderProductOptions();
    renderMarginOptions();
    syncSettingsControls();
    var current = data.getProduct(state.settings.productId, state.settings.custom) || data.GENERIC_PRODUCT;
    $('#settings-product-detail').innerHTML = productDetailHtml(current);
    var others = '';
    data.PRODUCTS.forEach(function (p) {
      if (p.id === current.id) return;
      others += '<h3 class="card-sub">' + esc(productLabel(p)) + '</h3>' + productDetailHtml(p);
    });
    $('#settings-other-products').innerHTML = others;
  }

  // カスタム製品のフォーム
  function parseDiameterList(text) {
    var out = [];
    String(text || '').split(/[\s,、，\/／;；]+/).forEach(function (t) {
      if (!t) return;
      var p = data.parseDecimal(t);
      if (p.status === 'ok' && p.hundredths > 0) {
        var v = p.hundredths / 100;
        if (out.indexOf(v) < 0) out.push(v);
      }
    });
    out.sort(function (a, b) { return a - b; });
    return out;
  }

  function renderCustomLimits(prefill) {
    var box = $('#custom-limits');
    var keep = prefill || {};
    $all('input[data-limit-for]', box).forEach(function (el) {
      if (el.value !== '') keep[el.getAttribute('data-limit-for')] = el.value;
    });
    var ds = parseDiameterList($('#custom-diameters').value);
    if (!ds.length) { box.innerHTML = ''; return; }
    var html = '<span class="field-label">径ごとの拡張限界 (mm、任意)</span><div class="limits-grid">';
    ds.forEach(function (d) {
      var key = fmtD(d);
      html += '<label class="field"><span class="field-label">' + esc(key) + ' mm</span>' +
        '<input type="text" inputmode="decimal" autocomplete="off" data-limit-for="' + esc(key) + '" aria-label="径 ' + esc(key) + ' mm の拡張限界 (mm)" value="' + esc(keep[key] || '') + '"></label>';
    });
    html += '</div>';
    box.innerHTML = html;
  }

  function fillCustomForm() {
    var c = state.settings.custom;
    $('#custom-name').value = c ? c.name : '';
    $('#custom-diameters').value = c ? c.sizes.map(function (s) { return fmtD(s.d); }).join(', ') : '';
    $('#custom-lengths').value = c && c.sizes.length ? c.sizes[0].lengths.map(fmtL).join(', ') : '';
    var limits = {};
    if (c) c.sizes.forEach(function (s) { if (isNum(s.limit)) limits[fmtD(s.d)] = fmtD(s.limit); });
    $('#custom-limits').innerHTML = '';
    renderCustomLimits(limits);
    $('#custom-msgs').innerHTML = '';
  }

  function saveCustom() {
    var limits = {};
    $all('#custom-limits input[data-limit-for]').forEach(function (el) {
      if (el.value.trim() !== '') limits[el.getAttribute('data-limit-for')] = el.value.trim();
    });
    var res = data.normalizeCustomProduct({
      name: $('#custom-name').value,
      diameters: $('#custom-diameters').value,
      lengths: $('#custom-lengths').value,
      limits: limits
    });
    var box = $('#custom-msgs');
    if (!res || !res.ok) {
      var errs = (res && res.errors) || [];
      box.innerHTML = (errs.length ? errs : [{ text: '入力を確認してください' }]).map(function (e) {
        return msgHtml({ id: 'custom', severity: 'error', text: e.text, refs: [] });
      }).join('');
      return;
    }
    state.settings.custom = res.product;
    state.settings.productId = 'custom';
    saveSettings();
    renderSettings();
    fillCustomForm();
    box.innerHTML = msgHtml({ id: 'custom', severity: 'info', text: '保存しました。使う製品を「カスタム」に切り替えました。', refs: [] });
    recompute();
  }

  function deleteCustom() {
    if (!state.settings.custom) {
      var typed = ['#custom-name', '#custom-diameters', '#custom-lengths'].some(function (sel) { return $(sel).value.trim() !== ''; });
      if (typed && !window.confirm('入力中のカスタム製品を消去しますか？')) return;
      fillCustomForm();
      return;
    }
    if (!window.confirm('カスタム製品を削除しますか？')) return;
    state.settings.custom = null;
    if (state.settings.productId === 'custom') state.settings.productId = 'generic';
    saveSettings();
    renderSettings();
    fillCustomForm();
    $('#custom-msgs').innerHTML = msgHtml({ id: 'custom', severity: 'info', text: '削除しました。', refs: [] });
    recompute();
  }

  function renderAbout() {
    var build = ($('#app').getAttribute('data-build') || '');
    var buildText = /^[0-9a-f]{8}$/.test(build) ? build : '開発版';
    $('#about-version').textContent = '版 ' + data.APP_VERSION + '（ビルド ' + buildText + '）';
    $('#about-storage').textContent = storeApi.available ? '' : 'この端末では入力を保存できません（再読み込みで消えます）。';

    var proto = location.protocol;
    var standalone = false;
    try {
      standalone = (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true;
    } catch (e) { standalone = false; }
    $('#install-card').hidden = !((proto === 'https:' || proto === 'http:') && !standalone);
  }

  function renderHelp() {
    var h = data.HELP || {};
    $('#help-measure').innerHTML = (h.ivus || []).map(function (x) { return '<li>' + esc(x.text) + '</li>'; }).join('');
    $('#help-length').innerHTML = (h.length || []).map(function (x) { return '<li>' + esc(x.text) + '</li>'; }).join('');
    var guide = $('#guide-fig');
    if (guide) {
      try { guide.innerHTML = diagram.renderGuide({ idPrefix: 'in-guide' }); } catch (e) { guide.innerHTML = ''; }
    }
  }

  // ---------------------------------------------------------------- 画面の切り替え

  function viewFromHash() {
    var name = (location.hash || '').replace(/^#/, '');
    return VIEWS.indexOf(name) >= 0 ? name : 'input';
  }

  function route() {
    var main = $('#main');
    var next = viewFromHash();
    if (currentViewName) scrollPos[currentViewName] = main.scrollTop;
    VIEWS.forEach(function (name) {
      var el = document.getElementById('view-' + name);
      if (el) el.hidden = name !== next;
    });
    $all('.tab').forEach(function (t) {
      if (t.getAttribute('data-tab') === next) t.setAttribute('aria-current', 'page');
      else t.removeAttribute('aria-current');
    });
    $('#proposal-bar').hidden = next !== 'input';
    currentViewName = next;
    main.scrollTop = scrollPos[next] || 0;
  }

  // ---------------------------------------------------------------- イベント

  function onFieldInput(e) {
    var el = e.target;
    var key = el.getAttribute('data-field');
    if (!key) return;
    setField(state.input, key, el.value);
    recompute();
    scheduleSave();
  }

  function onFieldFocus(e) {
    var key = e.target.getAttribute('data-field');
    if (!key) return;
    if (blurTimer) { clearTimeout(blurTimer); blurTimer = null; }
    var m = SITE_FIELD_RE.exec(key);
    focusState = m ? { site: m[1], part: m[2] + '.' + m[3], field: key } : { site: null, part: null, field: key };
    if (lastResult) renderInputDiagrams(lastResult);
    if (m) scheduleReveal(e.target);
  }

  // 欄から欄へ移るときは focus が続けて来るので、少し待ってから「入力中」を消す
  function onFieldBlur() {
    if (blurTimer) clearTimeout(blurTimer);
    blurTimer = setTimeout(function () {
      blurTimer = null;
      focusState = { site: null, part: null, field: null };
      if (lastResult) renderInputDiagrams(lastResult);
    }, 0);
  }

  function onFieldKeydown(e) {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    var fields = $all('input[data-field]');
    var i = fields.indexOf(e.target);
    if (i >= 0 && i < fields.length - 1) fields[i + 1].focus();
    else e.target.blur();
  }

  function onNewInput() {
    if (!window.confirm('入力をすべて消去しますか？（設定は残ります）')) return;
    if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; }
    draftDirty = false;
    state.input = store.defaultDraft();
    if (storeApi.clearDraft() !== false) noteSaveResult('draft', true);
    fillInputs();
    recompute();
    $('#main').scrollTop = 0;
  }

  function bindEvents() {
    $all('input[data-field]').forEach(function (el) {
      el.addEventListener('input', onFieldInput);
      el.addEventListener('keydown', onFieldKeydown);
      el.addEventListener('focus', onFieldFocus);
      el.addEventListener('blur', onFieldBlur);
    });
    $all('.map-btn').forEach(function (btn) {
      btn.addEventListener('click', function () { gotoSite(btn.getAttribute('data-goto')); });
    });
    if (window.visualViewport) {
      // キーボードの出入りで見える高さが変わったら、入力中の部位のカードを見える位置へ
      window.visualViewport.addEventListener('resize', function () {
        var el = document.activeElement;
        if (el && el.getAttribute && SITE_FIELD_RE.test(el.getAttribute('data-field') || '')) scheduleReveal(el);
      });
    }

    $('#vessel').addEventListener('change', function (e) {
      state.input.vessel = e.target.value;
      renderSegmentOptions();
      recompute();
      scheduleSave();
    });
    $('#segment').addEventListener('change', function (e) {
      state.input.segment = e.target.value;
      recompute();
      scheduleSave();
    });

    $all('select[data-control="productId"]').forEach(function (sel) {
      sel.addEventListener('change', function (e) {
        state.settings.productId = e.target.value;
        saveSettings();
        renderSettings();
        recompute();
      });
    });

    $all('[data-seg="sizingRule"] button').forEach(function (b) {
      b.addEventListener('click', function () {
        state.settings.sizingRule = b.getAttribute('data-value');
        saveSettings();
        syncSettingsControls();
        recompute();
      });
    });

    $('#settings-margin').addEventListener('change', function (e) {
      state.settings.marginMm = parseInt(e.target.value, 10) || 0;
      saveSettings();
      recompute();
    });

    $('#proposal-bar').addEventListener('click', function () { location.hash = '#result'; });
    $('#btn-new').addEventListener('click', onNewInput);

    $('#custom-diameters').addEventListener('input', function () { renderCustomLimits(); });
    $('#custom-save').addEventListener('click', saveCustom);
    $('#custom-delete').addEventListener('click', deleteCustom);

    window.addEventListener('hashchange', route);
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'hidden') flushSave();
    });
    window.addEventListener('pagehide', flushSave);
  }

  function registerServiceWorker() {
    try {
      if (!('serviceWorker' in navigator)) return;
      var proto = location.protocol;
      var host = location.hostname;
      if (!(proto === 'https:' || host === 'localhost' || host === '127.0.0.1')) return;
      navigator.serviceWorker.register('sw.js').catch(function () { /* 登録できなくても画面は動く */ });
    } catch (e) { /* 何もしない */ }
  }

  function showFatal() {
    var main = document.getElementById('main');
    if (main) main.innerHTML = '<div class="card"><p>アプリの読み込みに失敗しました。ファイルが壊れている可能性があります。</p></div>';
  }

  // ---------------------------------------------------------------- 起動

  function init() {
    data = PCI.data; calc = PCI.calc; diagram = PCI.diagram; store = PCI.store; knowledge = PCI.knowledge;
    if (!data || !calc || !diagram || !store || !knowledge) { showFatal(); return; }

    (knowledge.SOURCES || []).forEach(function (s) { sourceShort[s.id] = s.short; });

    var ls = null;
    try { ls = window.localStorage; } catch (e) { ls = null; }
    storeApi = store.create(ls);
    state.settings = storeApi.loadSettings();
    state.input = storeApi.loadDraft();

    var jsNote = $('#js-required');
    if (jsNote) jsNote.hidden = true;
    $('#disclaimer').textContent = data.DISCLAIMER;
    $all('[data-text="draft"]').forEach(function (el) { el.textContent = data.DRAFT_NOTICE; });

    renderVesselOptions();
    fillInputs();
    renderHelp();
    renderKnowledge();
    renderSettings();
    fillCustomForm();
    renderAbout();
    bindEvents();
    recompute();
    route();
    if (!storeApi.available) { noteSaveResult('draft', false); noteSaveResult('settings', false); }
    $('#result-body').addEventListener('toggle', function (e) {
      var key = e.target && e.target.getAttribute && e.target.getAttribute('data-keep');
      if (key) openDetails[key] = e.target.open;
    }, true);
    registerServiceWorker();
  }

  var api = { init: init };
  window.PCI = window.PCI || {};
  window.PCI.ui = api;

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
