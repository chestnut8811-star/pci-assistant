/*
 * PCI.store — 設定と入力途中の値の保存・読み込みと検証（設計書 3.4・4.5）
 *
 * - 保存先は create(storage) で受け取った storage だけ（localStorage か、同じ形のオブジェクトか、null）。
 *   このファイルは localStorage・document・時刻・乱数に直接触れない。
 * - 保存するのは設定と入力途中の値の2キーだけ。個人を特定できる値は持たない。
 * - 壊れた値・古い値・手で書き換えた値を読んでも落ちない（既定値に戻す）。例外を外に出さない。
 */
(function (root) {
  'use strict';
  var isNode = typeof module !== 'undefined' && module.exports;
  var data = isNode ? require('./data.js') : root.PCI.data;

  var KEYS = { settings: 'pciAssistant.v1.settings', draft: 'pciAssistant.v1.draft' };
  var PROBE_KEY = 'pciAssistant.v1.probe';   // 保存できるかの確認用。書いてすぐ消す
  var MAX_FIELD_CHARS = 16;                  // 入力欄の文字数の上限（設計書 3.4）

  var SITES = ['prox', 'mla', 'dist'];
  var BOUNDARIES = ['lumen', 'eem'];
  var ITEMS = ['area', 'min', 'max'];
  var SIZING_RULES = ['eem', 'lumen'];

  function productIds() {
    return ['generic'].concat(data.PRODUCTS.map(function (p) { return p.id; }), ['custom']);
  }

  function safeGet(obj, key) {
    if (obj === null || obj === undefined || typeof obj !== 'object') return undefined;
    try { return obj[key]; } catch (e) { return undefined; }
  }

  // ---- 既定値 ----------------------------------------------------------

  function defaultSettings() {
    return { productId: 'generic', sizingRule: 'eem', marginMm: 0, custom: null };
  }

  function defaultDraft() {
    var draft = { vessel: '', segment: '', sites: {}, lesionLength: '', mlaPosition: '' };
    SITES.forEach(function (s) {
      draft.sites[s] = {};
      BOUNDARIES.forEach(function (b) { draft.sites[s][b] = { area: '', min: '', max: '' }; });
    });
    return draft;
  }

  // ---- 検証（純粋関数。必ず正しい形のオブジェクトを返す） ----------------

  function sanitizeSettings(any) {
    var out = defaultSettings();

    var sizingRule = safeGet(any, 'sizingRule');
    if (SIZING_RULES.indexOf(sizingRule) >= 0) out.sizingRule = sizingRule;

    var margin = safeGet(any, 'marginMm');
    if (typeof margin === 'number' && isFinite(margin) && Math.floor(margin) === margin &&
        margin >= 0 && margin <= data.LIMITS.marginMaxMm) out.marginMm = margin;

    // カスタム製品は 7.8 の検証に通ったものだけ残す
    var custom = safeGet(any, 'custom');
    if (custom !== null && custom !== undefined) {
      var r = data.normalizeCustomProduct(custom);
      if (r.ok) out.custom = r.product;
    }

    var productId = safeGet(any, 'productId');
    if (typeof productId === 'string' && productIds().indexOf(productId) >= 0) out.productId = productId;
    if (out.productId === 'custom' && out.custom === null) out.productId = 'generic';

    return out;
  }

  // 文字列で 16 文字以内のものだけ採用する。数値として正しいかは見ない（計算モジュールが E4 を出す）
  function fieldText(value) {
    return typeof value === 'string' && value.length <= MAX_FIELD_CHARS ? value : '';
  }

  function sanitizeDraft(any) {
    var out = defaultDraft();

    var vessel = safeGet(any, 'vessel');
    var segments = [];
    data.VESSELS.forEach(function (v) {
      if (v.id === vessel) { out.vessel = v.id; segments = v.segments; }
    });
    var segment = safeGet(any, 'segment');
    if (typeof segment === 'string' && segments.indexOf(segment) >= 0) out.segment = segment;

    var sites = safeGet(any, 'sites');
    SITES.forEach(function (s) {
      var site = safeGet(sites, s);
      BOUNDARIES.forEach(function (b) {
        var boundary = safeGet(site, b);
        ITEMS.forEach(function (i) { out.sites[s][b][i] = fieldText(safeGet(boundary, i)); });
      });
    });
    out.lesionLength = fieldText(safeGet(any, 'lesionLength'));
    out.mlaPosition = fieldText(safeGet(any, 'mlaPosition'));
    return out;
  }

  // ---- 保存先とのやり取り ------------------------------------------------

  function parseJson(text) {
    if (typeof text !== 'string') return undefined;
    try { return JSON.parse(text); } catch (e) { return undefined; }
  }

  // 実際に書いて読めるかを確かめる（プライベートブラウズ・容量超過・例外なら false）
  function probe(storage) {
    if (storage === null || storage === undefined) return false;
    try {
      if (typeof storage.getItem !== 'function' || typeof storage.setItem !== 'function' ||
          typeof storage.removeItem !== 'function') return false;
      storage.setItem(PROBE_KEY, '1');
      var ok = storage.getItem(PROBE_KEY) === '1';
      storage.removeItem(PROBE_KEY);
      return ok;
    } catch (e) {
      return false;
    }
  }

  // storage: localStorage、同じ形（getItem / setItem / removeItem）のオブジェクト、または null。
  // 保存できないときは保存せずにメモリ上だけで動かす（available === false）
  function create(storage) {
    var memory = {};   // 保存できなかった値の置き場（キー → JSON 文字列。null は「消した」）
    var usable = probe(storage);
    var api;

    // メモリに置いた値（この画面で保存できなかった新しい値）を優先し、なければ保存先から読む
    function read(key) {
      if (Object.prototype.hasOwnProperty.call(memory, key)) return memory[key];
      if (storage === null || storage === undefined) return null;
      try { return storage.getItem(key); } catch (e) { return null; }
    }

    // 保存できたら true。できなければメモリに置いて false（available も false にする）
    function write(key, value) {
      var text;
      try { text = JSON.stringify(value); } catch (e) { return false; }
      if (usable) {
        try {
          storage.setItem(key, text);
          delete memory[key];
          api.available = true;
          return true;
        } catch (e) { /* 下でメモリに置く */ }
      }
      memory[key] = text;
      api.available = false;
      return false;
    }

    function remove(key) {
      if (usable) {
        try {
          storage.removeItem(key);
          delete memory[key];
          api.available = true;
          return true;
        } catch (e) { /* 下でメモリに置く */ }
      }
      memory[key] = null;
      api.available = false;
      return false;
    }

    api = {
      available: usable,   // 作成時に確かめた結果。その後の保存・削除の成否で更新する
      loadSettings: function () { return sanitizeSettings(parseJson(read(KEYS.settings))); },
      saveSettings: function (settings) { return write(KEYS.settings, sanitizeSettings(settings)); },
      loadDraft: function () { return sanitizeDraft(parseJson(read(KEYS.draft))); },
      saveDraft: function (draft) { return write(KEYS.draft, sanitizeDraft(draft)); },
      clearDraft: function () { return remove(KEYS.draft); }
    };
    return api;
  }

  var api = {
    KEYS: KEYS,
    defaultSettings: defaultSettings,
    defaultDraft: defaultDraft,
    sanitizeSettings: sanitizeSettings,
    sanitizeDraft: sanitizeDraft,
    create: create
  };

  if (typeof window !== 'undefined') { window.PCI = window.PCI || {}; window.PCI.store = api; }
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : this);
