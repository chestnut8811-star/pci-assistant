/*
 * PCI.data — 臨床の定数・製品プリセット・文言の置き場（AI 下書き・臨床未監修）
 *
 * - 数値・規則・文言の正は docs/clinical-spec.md（以下「臨床仕様」。コメントの章番号はその文書のもの）。
 *   ここは臨床仕様を「写す」場所で、計算ロジックは持たない。臨床仕様にない数値・規則を足さない。
 * - 製品の出典 URL は docs/research/02_デバイス情報.md 7節の文字列をそのまま写す
 *   （ビルドの検査 V6 が拾えるよう、連結せず完全な文字列リテラルで書く）。
 * - document / window（末尾の登録の1行を除く）/ localStorage / 時刻 / 乱数に触れない。
 */
(function (root) {
  'use strict';

  function deepFreeze(obj) {
    if (obj && typeof obj === 'object' && !Object.isFrozen(obj)) {
      Object.freeze(obj);
      Object.getOwnPropertyNames(obj).forEach(function (name) { deepFreeze(obj[name]); });
    }
    return obj;
  }

  // ------------------------------------------------------------------
  // 基本の定数
  // ------------------------------------------------------------------

  var APP_VERSION = '1.0.0';
  var DISCLAIMER = '計算補助・教育用です。最終判断は術者が行ってください。';   // 11章
  var DRAFT_NOTICE = 'AI 下書き・臨床未監修';                                  // 11章

  var SITE_LABELS = { prox: '近位参照部', mla: 'MLA 部位', dist: '遠位参照部' };   // 1.2
  var BOUNDARY_LABELS = { lumen: '内腔', eem: 'EEM' };
  var ITEM_LABELS = { area: '面積', min: '最小径', max: '最大径' };
  var SIDE_LABELS = { prox: '近位', dist: '遠位' };                              // W3 の {近位/遠位}
  var FIELD_LABELS = { lesionLength: '病変長', mlaPosition: 'MLA 位置' };        // 1.3
  // W1 の {項目} に入れる欄の呼び名（例「遠位参照部の EEM 最小径」「MLA 部位の内腔面積」）
  var FIELD_LABEL_TEMPLATE = '{site}の{boundary}{item}';

  // 1.1 対象血管と AHA 分類のセグメント番号
  var VESSELS = [
    { id: 'RCA', segments: ['1', '2', '3', '4'] },
    { id: 'LMT', segments: ['5'] },
    { id: 'LAD', segments: ['6', '7', '8', '9', '10'] },
    { id: 'LCx', segments: ['11', '12', '13', '14', '15'] }
  ];

  // 7.1 汎用の径
  var GENERIC_DIAMETERS = [2.25, 2.5, 2.75, 3, 3.5, 4];

  // 4章 NC バルーン径のリスト（2.00〜4.00 を 0.25 刻み、続けて 4.50 / 5.00 / 5.50 / 6.00）
  var NC_DIAMETERS = [2, 2.25, 2.5, 2.75, 3, 3.25, 3.5, 3.75, 4, 4.5, 5, 5.5, 6];
  // 出典: 02_デバイス情報.md 5節（NC TREK NEO の国内製品ページのコンプライアンスチャートの径の列）・7節。
  // 使用目的（ステント留置時の後拡張。径の制限なし）は添文。2026-12-04 に NC イマージから替えた
  // （NC イマージは使用目的で、ステント留置時の後拡張を 2.0〜5.0 mm 径のモデルに限る）
  var NC_SOURCE = {
    label: 'NC TREK NEO 国内製品ページのコンプライアンスチャート、添文 381005_22300BZX00272000_B_01_02（2022年9月 第1版）',
    url: 'https://www.cardiovascular.abbott/jp/ja/hcp/products/coronary/nc-trek-neo-coronary-dilatation-catheter.html'
  };

  // 入力チェックと判定の閾値（単位は mm・mm²・%）
  var LIMITS = {
    diameterMinMm: 1.0,        // W1: 径 < 1.0 mm
    diameterMaxMm: 7.0,        // W1: 径 > 7.0 mm
    areaMinMm2: 0.5,           // W1: 面積 < 0.5 mm²
    areaMaxMm2: 40,            // W1: 面積 > 40 mm²
    lesionLengthMaxMm: 150,    // W1: L > 150 mm
    pbLandingPercent: 50,      // W3: 参照部の PB ≥ 50%
    roundUpMaxMm: 0.25,        // W4: 内腔基準の切り上げ幅 > 0.25 mm
    msaAbsoluteMm2: 5.5,       // 9.1: MSA > 5.5 mm²（IVUS、非 LM）
    msaRelativeRatio: 0.8,     // 9.1: MSA > 平均 RLA × 0.8
    ultimateRatio: 0.9,        // 9.2 ULTIMATE: 遠位 RLA × 0.9
    optivusLengthMm: 28,       // 9.2 OPTIVUS: ステント長 28 mm で場合分け
    marginMaxMm: 10,           // 1.4: マージン 0〜10 mm
    customDiameterMinMm: 1.0,  // 7.8: カスタムの径 1.0〜7.0 mm
    customDiameterMaxMm: 7.0,
    customLengthMinMm: 1,      // 7.8: カスタムの長さ 1〜150 mm
    customLengthMaxMm: 150,
    customNameMaxChars: 30     // 設計書 Q14: 名前は 1〜30 文字
  };

  // ------------------------------------------------------------------
  // 製品（7章）。径・長さ・拡張限界・出典・確度・注記は 7.2〜7.7 の表の写し
  // ------------------------------------------------------------------

  var GENERIC_PRODUCT = {
    id: 'generic',
    kind: 'generic',
    name: '汎用（製品指定なし）',
    maker: null,
    sizes: [
      { d: 2.25, lengths: [], limit: null },
      { d: 2.5, lengths: [], limit: null },
      { d: 2.75, lengths: [], limit: null },
      { d: 3, lengths: [], limit: null },
      { d: 3.5, lengths: [], limit: null },
      { d: 4, lengths: [], limit: null }
    ],
    confidence: null,
    confidenceNote: null,
    sources: [],
    notes: []
  };

  var PRODUCTS = [
    // 7.2
    {
      id: 'xience-skypoint',
      kind: 'preset',
      name: 'XIENCE Skypoint',
      maker: 'アボット',
      sizes: [
        { d: 2.25, lengths: [8, 12, 15, 18, 23, 28, 33, 38], limit: 3.75 },
        { d: 2.5, lengths: [8, 12, 15, 18, 23, 28, 33, 38, 48], limit: 3.75 },
        { d: 2.75, lengths: [12, 15, 18, 23, 28, 33, 38], limit: 3.75 },
        { d: 3, lengths: [8, 12, 15, 18, 23, 28, 33, 38, 48], limit: 3.75 },
        { d: 3.25, lengths: [12, 15, 18, 23, 28, 33, 38], limit: 3.75 },
        { d: 3.5, lengths: [8, 12, 15, 18, 23, 28, 33, 38, 48], limit: 5.75 },
        { d: 4, lengths: [8, 12, 15, 18, 23, 28, 33, 38, 48], limit: 5.75 },
        { d: 4.5, lengths: [15, 23], limit: 5.75 },
        { d: 5, lengths: [15], limit: 5.75 }
      ],
      confidence: '確定',
      confidenceNote: 'カタログは 2022 年版のため現在の販売状況は要確認',
      sources: [
        {
          label: '添文 381005_30200BZX00320000_A_01_05（2024年1月 第4版）',
          url: 'https://www.pmda.go.jp/PmdaSearch/kikiDetail/ResultDataSetPDF/381005_30200BZX00320000_A_01_05'
        },
        {
          label: 'Skypoint 48 添文 381005_30200BZX00330000_A_01_05（2024年1月 第4版）',
          url: 'https://www.pmda.go.jp/PmdaSearch/kikiDetail/ResultDataSetPDF/381005_30200BZX00330000_A_01_05'
        },
        { label: '国内カタログ MAT-2203133 v2.0（2022）', url: null }
      ],
      notes: ['48 mm は XIENCE Skypoint 48（別製品）。']
    },
    // 7.3
    {
      id: 'synergy-xd',
      kind: 'preset',
      name: 'SYNERGY XD',
      maker: 'ボストン・サイエンティフィック',
      sizes: [
        { d: 2.25, lengths: [12, 16, 20, 24, 28, 32, 38], limit: 3.5 },
        { d: 2.5, lengths: [12, 16, 20, 24, 28, 32, 38], limit: 3.5 },
        { d: 2.75, lengths: [12, 16, 20, 24, 28, 32, 38], limit: 3.5 },
        { d: 3, lengths: [8, 12, 16, 20, 24, 28, 32, 38], limit: 4.25 },
        { d: 3.5, lengths: [8, 12, 16, 20, 24, 28, 32, 38], limit: 4.25 },
        { d: 4, lengths: [12, 16, 20, 24, 28, 32, 38], limit: 5.75 }
      ],
      confidence: '中',
      confidenceNote: '資料間で食い違い',
      sources: [
        { label: '国内製品ページの表', url: 'https://www.bostonscientific.com/jp-JP/products/stent/SynergyXD.html' },
        {
          label: '添文 300500_22700BZX00372000_A_01_11（2025年3月 第9版）',
          url: 'https://www.pmda.go.jp/PmdaSearch/kikiDetail/ResultDataSetPDF/300500_22700BZX00372000_A_01_11'
        }
      ],
      notes: ['国内製品ページの表による（8 mm と 2.75×12 mm は受注生産）。添付文書の承認範囲には 4.50 / 5.00 mm と 48 mm も含まれ、2023 年のパンフには 2.50〜4.00 mm で 8〜48 mm の記載がある。国内の販売状況は要確認。']
    },
    // 7.4
    {
      id: 'synergy-megatron',
      kind: 'preset',
      name: 'SYNERGY MEGATRON',
      maker: 'ボストン・サイエンティフィック',
      sizes: [
        { d: 3.5, lengths: [8, 12, 16, 20, 24, 28, 32], limit: 6 },
        { d: 4, lengths: [8, 12, 16, 20, 24, 28, 32], limit: 6 },
        { d: 4.5, lengths: [8, 12, 16, 20, 24], limit: 6 },
        { d: 5, lengths: [12, 16], limit: 6 }
      ],
      confidence: '確定',
      confidenceNote: null,
      sources: [
        {
          label: '添文 300500_30500BZX00230000_A_01_04（2026年2月 第3版）',
          url: 'https://www.pmda.go.jp/PmdaSearch/kikiDetail/ResultDataSetPDF/300500_30500BZX00230000_A_01_04'
        },
        { label: 'パンフ（2023年12月）', url: null }
      ],
      notes: ['6.0 mm は in vitro 試験の機械的な拡張限界で、留置部位への臨床的影響を考慮した値ではない（パンフの注記）。']
    },
    // 7.5
    {
      id: 'resolute-onyx',
      kind: 'preset',
      name: 'Resolute Onyx / Onyx Frontier',
      maker: '日本メドトロニック',
      sizes: [
        // 拡張限界は添文の表4「拡張限度」（2026-12-04 訂正。以前は全径 null）
        { d: 2.25, lengths: [8, 12, 15, 18, 22, 26, 30, 34, 38], limit: 3.5 },
        { d: 2.5, lengths: [8, 12, 15, 18, 22, 26, 30, 34, 38], limit: 3.5 },
        { d: 2.75, lengths: [8, 12, 15, 18, 22, 26, 30, 34, 38], limit: 4 },
        { d: 3, lengths: [8, 12, 15, 18, 22, 26, 30, 34, 38], limit: 4 },
        { d: 3.5, lengths: [8, 12, 15, 18, 22, 26, 30, 34, 38], limit: 5 },
        { d: 4, lengths: [8, 12, 15, 18, 22, 26, 30, 34, 38], limit: 5 }
      ],
      confidence: '確定',
      confidenceNote: null,
      sources: [
        {
          label: '添文 530366_22900BZX00186000_A_01_05（2023年12月 第5版）表1・表4',
          url: 'https://www.pmda.go.jp/PmdaSearch/kikiDetail/ResultDataSetPDF/530366_22900BZX00186000_A_01_05'
        }
      ],
      notes: ['国内製品ページの表には 8 mm がない（販売状況は要確認）。添付文書は後拡張のバルーン径：動脈径を 1.0〜1.1 とし、1.2 を超えないよう記載。国内では 4.5 / 5.0 mm は未承認。Onyx SV（2.0 mm）は国内の使用目的が限られるため含めない。']
    },
    // 7.6
    {
      id: 'ultimaster-nagomi',
      kind: 'preset',
      name: 'Ultimaster Nagomi',
      maker: 'テルモ',
      sizes: [
        { d: 2.25, lengths: [9, 12, 15, 18, 21, 24, 28, 33, 38], limit: 3.5 },
        { d: 2.5, lengths: [9, 12, 15, 18, 21, 24, 28, 33, 38, 44, 50], limit: 3.5 },
        { d: 2.75, lengths: [9, 12, 15, 18, 21, 24, 28, 33, 38, 44, 50], limit: 4.3 },
        { d: 3, lengths: [9, 12, 15, 18, 21, 24, 28, 33, 38, 44, 50], limit: 4.3 },
        { d: 3.5, lengths: [9, 12, 15, 18, 21, 24, 28, 33, 38], limit: 6.25 },
        { d: 4, lengths: [9, 12, 15, 18, 21, 24, 28, 33, 38], limit: 6.25 }
      ],
      confidence: '確定',
      confidenceNote: null,
      sources: [
        {
          label: '添文 470034_30300BZX00264000_A_01_04（2023年7月 第3版）',
          url: 'https://www.pmda.go.jp/PmdaSearch/kikiDetail/ResultDataSetPDF/470034_30300BZX00264000_A_01_04'
        }
      ],
      notes: []
    },
    // 7.7
    {
      id: 'orsiro-mission',
      kind: 'preset',
      name: 'Orsiro Mission',
      maker: 'テレフレックスメディカルジャパン',
      sizes: [
        { d: 2.25, lengths: [9, 13, 15, 18, 22, 26, 30], limit: 4 },
        { d: 2.5, lengths: [9, 13, 15, 18, 22, 26, 30, 35, 40], limit: 4 },
        { d: 2.75, lengths: [9, 13, 15, 18, 22, 26, 30, 35, 40], limit: 4 },
        { d: 3, lengths: [9, 13, 15, 18, 22, 26, 30, 35, 40], limit: 4 },
        { d: 3.5, lengths: [9, 13, 15, 18, 22, 26, 30, 35, 40], limit: 5 },
        { d: 4, lengths: [9, 13, 15, 18, 22, 26, 30, 35, 40], limit: 5 }
      ],
      confidence: '確定',
      confidenceNote: null,
      sources: [
        {
          label: '添文 100358_30300BZX00263000_A_03_01（2026年6月 第1版）',
          url: 'https://www.pmda.go.jp/PmdaSearch/kikiDetail/ResultDataSetPDF/100358_30300BZX00263000_A_03_01'
        }
      ],
      notes: ['最大拡張径は病変の抵抗がない非臨床試験で評価した値（添付文書）。']
    }
  ];

  // 7章 冒頭の共通の注記（製品の表に添える）
  var PRODUCT_GENERAL_NOTES = [
    '長さは「その径で選べる長さ」の表。拡張限界は添付文書の値（多くは病変の抵抗がない非臨床試験の値）。',
    '製品の表示径は「拡張後のステント内径」と明記している製品が多い [D]。'
  ];

  var CUSTOM_CONFIDENCE = '施設設定';   // 7.8

  // ------------------------------------------------------------------
  // 注意・情報の文言（6章）。値の入る所は {site} などの形
  // ------------------------------------------------------------------

  var MESSAGES = {
    E1: { severity: 'error', template: '{site}: 内腔面積が EEM 面積より大きい値です', refs: ['S1'] },
    E2: { severity: 'error', template: '{site}: 内腔径が EEM 径より大きい値です', refs: ['S1'] },
    E3: { severity: 'error', template: '{site}{boundary}: 最小径が最大径より大きい値です', refs: [] },
    E4: { severity: 'error', template: '正の数値を入力してください', refs: [] },
    E5: { severity: 'error', template: 'MLA 位置は 0〜病変長の範囲で入力してください', refs: [] },
    W1: { severity: 'warning', template: '{item} が想定範囲外です（単位・桁を確認）', refs: [] },
    W2: { severity: 'warning', template: 'MLA 部位の内腔面積が参照部より大きい値です（部位の取り違えがないか確認）', refs: [] },
    W3: {
      severity: 'warning',
      template: '{side}参照部の PB {x}%: ランディングゾーンは PB 50% 未満の部位が推奨されています',
      refs: ['S4', 'S5', 'S10', 'S18']
    },
    W4: {
      severity: 'warning',
      template: '切り上げ幅 {x} mm（EAPCI 2018 の目安は 0〜0.25 mm）。ラインナップに中間の径がありません',
      refs: ['S4']
    },
    W5: { severity: 'warning', template: '提案径 {x} mm が遠位参照部の平均 EEM 径 {y} mm を上回ります', refs: [] },
    // 出典は [D]（添付文書）。refs は出典一覧（S 番号）だけを持つので空
    W6: {
      severity: 'warning',
      template: '近位部の後拡張の目安 {x} mm が、{product} {d} mm の拡張限界 {y} mm（添付文書）を超えます',
      // 照合値が近位参照部の平均径そのもののとき（NC 目安が求まらない・頭打ち。6章の補足）
      templateBasis: '近位参照部の{boundary}径 {x} mm が、{product} {d} mm の拡張限界 {y} mm（添付文書）を超えます',
      // カスタム製品では末尾の括弧書きを差し替える（13.1）
      limitSourcePreset: '（添付文書）',
      limitSourceCustom: '（施設設定）',
      refs: []
    },
    W7: { severity: 'warning', template: '必要長 {x} mm を1本で覆える長さがない（この径の最長 {y} mm）', refs: [] },
    // 頭打ちのときは template + '。' + templateCapped を1件で出す（設計書 Q10）
    W8: {
      severity: 'warning',
      template: '遠位参照部の{boundary}径 {x} mm がラインナップ（{min}〜{max} mm）の範囲外です',
      templateCapped: 'ラインナップの最大径 {max} mm で頭打ちです',
      // 内腔基準で平均内腔径が最小径より小さいとき（6章の補足）
      templateBelowMin: '最小径 {min} mm を提案しています',
      refs: []
    },
    W9: {
      severity: 'warning',
      template: 'LM 病変は分岐部の戦略・POT を含めた個別の検討が必要です。本アプリの径・長さは単一血管の考え方による参考値です',
      refs: ['S4', 'S5']
    },
    W10: { severity: 'warning', template: '遠位参照部が近位参照部より大きい値です（部位の取り違えがないか確認）', refs: [] },
    W11: {
      severity: 'warning',
      template: '{site}: 内腔径が EEM 径より大きい値です（面積からの換算値を含む比較。入力を確認）',
      refs: ['S1']
    },
    W12: {
      severity: 'warning',
      template: 'ステント径の計算に、遠位参照部の{boundary}の等価円径（面積から換算）{x} mm を使っています（要確認）。最小径・最大径を入力すると平均径で計算します',
      templateSingle: 'ステント径の計算に、遠位参照部の{boundary}径を1方向（{x} mm）だけ使っています。最小径・最大径の両方を入力すると平均径で計算します',
      refs: []
    },
    I1: { severity: 'info', template: '{site}{boundary}の径は面積から換算した等価円径です（要確認）', refs: [] },
    I2: {
      severity: 'info',
      template: '遠位参照部の EEM がないため内腔基準で計算しました（石灰化が 90° を超えるときは EEM を計測しない [S1]）',
      refs: ['S1']
    },
    I3: { severity: 'info', template: '拡張限界は製品の添付文書で確認してください', refs: [] },
    I4: {
      severity: 'info',
      template: '近位部の後拡張の目安 {x} mm は提案径 {d} mm より大きい値です。中間〜近位は後拡張で合わせる考え方があります（参考）',
      // 照合値が近位参照部の径そのもの（NC 目安が求まらない・頭打ち）のとき
      templateBasis: '近位参照部の{boundary}径 {x} mm は提案径 {d} mm より大きい値です。中間〜近位は後拡張で合わせる考え方があります（参考）',
      refs: ['S4', 'S6']
    }
  };

  // ------------------------------------------------------------------
  // 規則の表示名と出典（3〜5章）
  // ------------------------------------------------------------------

  var RULES = {
    // 3.1 [S4] Box 3、[S6]（確度: 高。[S6] は OCT 試験）
    diameterEem: {
      label: 'EEM 基準',
      source: { label: 'EAPCI 2018 Box 3、ILUMIEN IV（OCT 試験）', refs: ['S4', 'S6'], confidence: '高', note: null }
    },
    // 3.2 [S4] Box 3、[S6]（確度: 高）
    diameterLumen: {
      label: '内腔基準',
      source: { label: 'EAPCI 2018 Box 3、ILUMIEN IV（OCT 試験）', refs: ['S4', 'S6'], confidence: '高', note: null }
    },
    // 4章 IVUS への準用なので確度は中
    nc: {
      label: '後拡張 NC バルーン径の目安',
      source: { label: '参考（OCT 試験 ILUMIEN IV の方法を準用）', refs: ['S6'], confidence: '中', note: null }
    },
    // 5章（確度は 13.1 の Q11 で確定）
    length: {
      label: 'ステント長の提案',
      source: { label: 'ILUMIEN IV（OCT 試験）', refs: ['S6'], confidence: '中', note: 'OCT 試験の方法を準用' }
    }
  };

  // ------------------------------------------------------------------
  // 計算結果に添える文面（2〜5章）
  // ------------------------------------------------------------------

  var TEXTS = {
    // 2.2 平均径の求め方のラベル
    methodLabels: { minmax: '径（最小・最大の平均）', single: '径（1方向）', area: '面積から換算（要確認）' },
    // 2.3 面積狭窄率の参照の種別
    refLabels: { mean: '平均 RLA', prox: '近位参照部の内腔面積', dist: '遠位参照部の内腔面積' },
    // 3.3「どの規則で、どの値から、どう丸めたか」（3.1 の表示例の形。内腔基準は 3.2 の語で同じ形にしたもの）
    diameterEem: '{d} mm（遠位参照部の平均 EEM 径 {x} mm を切り下げ）',
    diameterLumen: '{d} mm（遠位参照部の平均内腔径 {x} mm を切り上げ）',
    // 3.3: 1方向・面積から換算のときの言い分け（2026-12-02）
    diameterEemBy: '{d} mm（遠位参照部の{label} {x} mm を切り下げ）',
    diameterLumenBy: '{d} mm（遠位参照部の{label} {x} mm を切り上げ）',
    basisLabels: {
      eem: { minmax: '平均 EEM 径', single: 'EEM 径（1方向）', area: 'EEM の等価円径（面積から換算・要確認）' },
      lumen: { minmax: '平均内腔径', single: '内腔径（1方向）', area: '内腔の等価円径（面積から換算・要確認）' }
    },
    // 3.2 径の提案がないときの案内
    reasonNoBasis: '遠位参照部の内腔または EEM を入力してください',
    reasonNoLumen: '内腔基準: 遠位参照部の内腔（径または面積）を入力してください',
    // 5章 長さ
    lengthValue: '{x} mm',
    lengthRequired: '必要長 {x} mm 以上',
    // 提案の見出し（10章の「{径} × {長さ} mm」、設計書 Q5）
    headlineFull: '{d} × {x} mm',
    headlineRequired: '{d} mm × 必要長 {x} mm 以上',
    headlineDiameterOnly: '径 {d} mm',
    // 4章 近位部の目安
    ncProxConsider: '近位部は {x} mm の NC バルーンでの後拡張を検討（参考）',
    ncProxWithin: '近位部の目安はステント径以下',
    // 4章: 近位参照部の平均径が NC バルーン径のリストを外れるとき（2026-12-02）
    ncProxCapped: '近位部の目安は NC バルーン径のリストの最大 {x} mm で頭打ちです（近位参照部の EEM 径 {y} mm）',
    ncProxOutOfRange: '近位参照部の内腔径 {y} mm は NC バルーン径のリスト（最大 {x} mm）を超えます',
    // 8章 近位 NC 目安と拡張限界の照合
    ncCheckLabels: { ok: '○', exceed: '超過', unknown: '不明', na: '—' }
  };

  // 常時表示の補足文（3.3 の2文、5章の2文）
  var NOTES = [
    { id: 'proximal-practice', text: '実用的には遠位参照で径を決め、中間〜近位は後拡張で合わせる', refs: ['S4'] },
    { id: 'lm-exception', text: '径が大きく変わる長い病変（例: LAD 中部〜LM）はこの方法の例外になりうる', refs: ['S4'] },
    { id: 'length-measure', text: '長さは自動プルバック（秒×速度）か縦断像で測る。手動プルバックでは測れない', refs: ['S1'] },
    { id: 'length-motion', text: '心周期で最大 5 mm 動く', refs: ['S1'] }
  ];

  // 入力欄のヘルプ文（1.2 の3文、1.3 の2文。出典の印は臨床仕様の文のまま残す）
  var HELP = {
    ivus: [
      { text: '最小径・最大径は血管（内腔）の中心を通る最短・最長の径 [S1]', refs: ['S1'] },
      { text: 'EEM が約180°しか見えないときは1方向の径だけでもよい [S4]', refs: ['S4'] },
      { text: '石灰化が 90° を超える部位では EEM を計測しない [S1]（EEM 欄は空欄にする）', refs: ['S1'] }
    ],
    length: [
      { text: '手動プルバックでは長さを測れない [S1]', refs: ['S1'] },
      { text: '心周期でトランスデューサが長軸方向に最大 5 mm 動く [S1]', refs: ['S1'] }
    ]
  };

  // ------------------------------------------------------------------
  // 留置後の拡張目標（9章）
  // ------------------------------------------------------------------

  var TARGETS = {
    // 9.1 既定（非 LM）。確度は「高」（臨床仕様 9.1、2026-12-02）
    primary: {
      title: 'EAPCI 2018 Box 4 ／ CVIT ACS 2026 ／ RENOVATE',
      relative: {
        label: '相対',
        criteria: 'MSA > 平均 RLA × 0.8',
        template: '> {x} mm²',
        missing: '両参照部の内腔面積が必要'
      },
      absolute: {
        label: '絶対',
        criteria: 'MSA > 5.5 mm²（IVUS、非 LM）',
        value: 5.5,
        valueText: '5.5',
        text: '> 5.5 mm²'
      },
      // 2つを並べて出す。大きい方の1行まとめは出さない（9.1、2026-12-02）
      absoluteCaveat: '絶対値の基準は、小血管では達成できない場合があり、大血管ではステントの過小サイズにつながりうる [S4]',
      aboveReferenceTemplate: '絶対値の基準（5.5 mm²）が平均 RLA（{x} mm²）を上回ります',
      source: {
        label: 'EAPCI 2018 Box 4 ／ CVIT ACS 2026 ／ RENOVATE',
        refs: ['S4', 'S22', 'S13'],
        confidence: '高',
        note: 'RENOVATE の相対基準は資料により 80% と 90% の記載がある'
      }
    },
    // 9.2 ほかの基準。valueLabel は「計算して出す値」の列
    others: [
      {
        id: 'ultimate',
        name: 'ULTIMATE',
        criteria: 'ステント部の MLA > 5.0 mm² または遠位参照内腔面積の 90%（いずれか）、端から 5 mm の PB < 50%、中膜に及ぶ 3 mm 超の解離なし',
        valueLabel: '遠位 RLA × 0.9',
        source: { label: 'ULTIMATE', refs: ['S10'], confidence: '高', note: null }
      },
      {
        id: 'optivus',
        name: 'OPTIVUS（日本）',
        criteria: 'ステント長 ≥ 28 mm: MSA > 遠位 RLA ／ < 28 mm: MSA > 平均 RLA × 0.8（非 LM）',
        valueLabel: null,
        valueLabelLong: '遠位 RLA',             // ステント長 ≥ 28 mm
        valueLabelShort: '平均 RLA × 0.8',      // ステント長 < 28 mm
        conditionLong: '≥ 28 mm',
        conditionShort: '< 28 mm',
        basisStent: '提案ステント長 {x} mm',
        basisRequired: '必要長 {x} mm で判定',
        source: { label: 'OPTIVUS-Complex PCI、CVIT 2025 IVUS コンセンサス', refs: ['S12', 'S1'], confidence: '高', note: null }
      },
      {
        id: 'ivus-xpl',
        name: 'IVUS-XPL',
        criteria: 'MSA ≥ 遠位 RLA',
        valueLabel: '遠位 RLA',
        source: { label: 'Kim 2024（JACC Asia）', refs: ['S14'], confidence: '中', note: null }
      },
      {
        id: 'cvit-2025',
        name: 'CVIT 2025 の定義',
        criteria: '拡張不良は通常「参照の 80% 未満」か「MSA < 5.0 または 5.5 mm²」で定義される',
        valueLabel: null,
        source: { label: 'CVIT 2025 IVUS コンセンサス', refs: ['S1'], confidence: '高', note: null }
      }
    ],
    // 値の書き方: 「{計算して出す値の名前} = {値} mm²」。OPTIVUS は場合分けの根拠を括弧で添える
    otherValueTemplate: '{label} = {x} mm²',
    otherValueWithBasisTemplate: '{label} = {x} mm²（{basis}: {condition}）',
    // 9.3 LM（数値の計算はしない）
    lm: [
      {
        name: 'EAPCI 2018 ／ RENOVATE',
        valueText: '遠位 LM > 7 mm²、近位 LM > 8 mm²',
        source: { label: 'EAPCI 2018、RENOVATE-COMPLEX-PCI', refs: ['S4', 'S13'], confidence: '高', note: null },
        note: null
      },
      {
        name: 'Kang 2011（韓国・SES の時代）',
        valueText: 'LCx 入口 5.0、LAD 入口 6.3、POC 7.2、POC より近位の LM 8.2 mm²',
        source: { label: 'Kang 2011', refs: ['S16', 'S5'], confidence: '高', note: null },
        note: '2026 年の EAPCI/EBC LM コンセンサスが、欧米の試験から「5-6-7-8」基準に疑問を示している [S5]'
      },
      {
        name: 'DKCRUSH VIII（IVUS-ACS も同じ値）',
        valueText: 'LM ≥ 10、LAD ≥ 7、LCx ≥ 6 mm²',
        source: { label: 'EAPCI・EBC LM コンセンサス 2026 Table 3（DK-Crush VIII）、Kim 2024 Table 6（IVUS-ACS は LM > 10、LAD > 7、LCx > 6 mm²。総説の表による）', refs: ['S5', 'S14'], confidence: '高', note: 'IVUS-ACS の値は総説の表による・確度 中' },
        note: null
      },
      {
        name: '相対拡張（LM）',
        valueText: '80〜90%。テーパーのある LM は近位参照内腔の 80% 相当',
        source: { label: 'EAPCI・EBC LM コンセンサス 2026', refs: ['S5'], confidence: '高', note: null },
        note: null
      }
    ]
  };

  // カスタム製品の検証エラーの文言（7.8 の規則を欄ごとに言い直したもの）
  var CUSTOM_ERRORS = {
    name: '名前は 1〜30 文字で入力してください',
    diametersEmpty: '径を1つ以上入力してください',
    diametersInvalid: '径は 1.0〜7.0 mm の正の数で入力してください',
    lengthsEmpty: '長さを1つ以上入力してください',
    lengthsInvalid: '長さは 1〜150 mm の正の数で入力してください',
    limitInvalid: '径 {d} mm の拡張限界は、その径以上の正の数で入力してください'
  };

  // ------------------------------------------------------------------
  // 数値の読み取り（臨床仕様 2.1、設計書 4.3「数値の扱い」）
  // PCI.calc.parseField の実体。カスタム製品の検証（7.8）でも同じ読み方を使うのでここに置く
  // ------------------------------------------------------------------

  var MAX_INT_DIGITS = 9;   // 整数部がこれより長い値は数値として扱わない（整数演算の精度を保つための上限）

  // 全角の数字・小数点・カンマ・マイナスを半角に直す
  function toHalfWidth(text) {
    return text
      .replace(/[０-９]/g, function (ch) { return String.fromCharCode(ch.charCodeAt(0) - 0xFEE0); })
      .replace(/．/g, '.')
      .replace(/，/g, ',')
      .replace(/[－−]/g, '-');
  }

  function numberToText(n) {
    var s = String(n);
    if (/e/i.test(s) && Math.abs(n) < 1) return n.toFixed(20);   // 1e-7 のような指数表記を小数に直す
    return s;
  }

  // 文字列・数値 → { status: 'empty' | 'ok' | 'invalid' | 'negative', hundredths: 0.01 単位の整数 | null }
  // 浮動小数点を経ずに、文字列のまま整数部と小数部に分けて整数にする。小数第3位以下は 0.5 切り上げ（設計書 Q1）
  function parseDecimal(raw) {
    var s;
    if (raw === null || raw === undefined) return { status: 'empty', hundredths: null };
    if (typeof raw === 'number') {
      if (!isFinite(raw)) return { status: 'invalid', hundredths: null };
      s = numberToText(raw);
    } else if (typeof raw === 'string') {
      s = raw;
    } else {
      return { status: 'invalid', hundredths: null };
    }
    s = toHalfWidth(s).replace(/\s+/g, '');
    if (s === '') return { status: 'empty', hundredths: null };
    // カンマが1つで小数点がなければ小数点に読み替える（「3,2」→ 3.2）
    if (s.indexOf('.') < 0 && s.indexOf(',') >= 0 && s.indexOf(',') === s.lastIndexOf(',')) s = s.replace(',', '.');
    var m = /^(-?)(?:(\d+)\.?(\d*)|\.(\d+))$/.exec(s);
    if (!m) return { status: 'invalid', hundredths: null };
    var intPart = (m[2] === undefined ? '0' : m[2]).replace(/^0+(?=\d)/, '');
    var fracPart = m[2] === undefined ? m[4] : m[3];
    if (intPart.length > MAX_INT_DIGITS) return { status: 'invalid', hundredths: null };
    var h = Number(intPart) * 100 + Number((fracPart + '00').slice(0, 2));
    if (fracPart.length > 2 && fracPart.charCodeAt(2) >= 53) h += 1;   // 小数第3位が 5 以上なら切り上げ
    if (m[1] === '-' && h > 0) return { status: 'negative', hundredths: -h };
    return { status: 'ok', hundredths: h };
  }

  // ------------------------------------------------------------------
  // 製品の取り出し
  // ------------------------------------------------------------------

  function getProduct(id, custom) {
    if (id === 'generic') return GENERIC_PRODUCT;
    if (id === 'custom') return custom && typeof custom === 'object' ? custom : null;
    for (var i = 0; i < PRODUCTS.length; i++) {
      if (PRODUCTS[i].id === id) return PRODUCTS[i];
    }
    return null;
  }

  // 8章の表に並べる製品（プリセット6＋カスタムがあれば末尾に1つ）
  function listProducts(custom) {
    var list = PRODUCTS.slice();
    if (custom && typeof custom === 'object') list.push(custom);
    return list;
  }

  // ------------------------------------------------------------------
  // カスタム製品の検証（7.8、設計書 Q14）
  // ------------------------------------------------------------------

  function prop(obj, key) {
    if (obj === null || obj === undefined || typeof obj !== 'object') return undefined;
    return obj[key];
  }

  // 「2.25, 2.5 3.0」のような文字列か配列 → { values: 0.01 単位の整数の配列, bad: 読めない要素があった }
  function parseList(value) {
    var tokens = [];
    var out = { values: [], bad: false };
    var i;
    if (value === null || value === undefined) return out;
    if (Array.isArray(value)) {
      for (i = 0; i < value.length; i++) tokens.push(value[i]);
    } else if (typeof value === 'string') {
      tokens = toHalfWidth(value).split(/[\s,、\/／;；]+/).filter(function (t) { return t !== ''; });
    } else if (typeof value === 'number') {
      tokens = [value];
    } else {
      out.bad = true;
      return out;
    }
    for (i = 0; i < tokens.length; i++) {
      var t = tokens[i];
      var p = (typeof t === 'string' || typeof t === 'number') ? parseDecimal(t) : { status: 'invalid', hundredths: null };
      if (p.status === 'empty') continue;
      if (p.status !== 'ok' || p.hundredths <= 0) { out.bad = true; continue; }
      out.values.push(p.hundredths);
    }
    return out;
  }

  function uniqueSorted(values) {
    var seen = {};
    var list = [];
    values.forEach(function (v) {
      if (!seen[v]) { seen[v] = true; list.push(v); }
    });
    list.sort(function (a, b) { return a - b; });
    return list;
  }

  function sameNumbers(a, b) {
    if (a.length !== b.length) return false;
    for (var i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
    return true;
  }

  function fixed2(h) {
    var frac = h % 100;
    return Math.floor(h / 100) + '.' + (frac < 10 ? '0' : '') + frac;
  }

  // 保存済みの Product の形（sizes を持つ）を入力の形 { name, diameters, lengths, limits } に直す。
  // 長さは全径共通（7.8）。径ごとに長さが違っていれば不正として扱う
  function productToRaw(product) {
    var sizes = product.sizes;
    var raw = { name: product.name, diameters: [], lengths: [], limits: {}, lengthsMismatch: false };
    var first = null;
    for (var i = 0; i < sizes.length; i++) {
      var size = sizes[i];
      var d = prop(size, 'd');
      raw.diameters.push(d);
      var lens = uniqueSorted(parseList(prop(size, 'lengths')).values);
      if (i === 0) {
        first = lens;
        raw.lengths = prop(size, 'lengths');
      } else if (!sameNumbers(first, lens)) {
        raw.lengthsMismatch = true;
      }
      var limit = prop(size, 'limit');
      if (limit !== null && limit !== undefined && (typeof d === 'number' || typeof d === 'string')) {
        raw.limits[String(d)] = limit;
      }
    }
    return raw;
  }

  function normalizeCustomCore(input) {
    var raw = input;
    if (raw === null || raw === undefined || typeof raw !== 'object') raw = {};
    if (Array.isArray(prop(raw, 'sizes'))) raw = productToRaw(raw);

    var errors = [];
    var L = LIMITS;

    // 名前: 前後の空白を除いて 1〜30 文字
    var name = prop(raw, 'name');
    name = typeof name === 'string' ? name.trim() : '';
    var nameLength = Array.from(name).length;
    if (nameLength < 1 || nameLength > L.customNameMaxChars) errors.push({ field: 'name', text: CUSTOM_ERRORS.name });

    // 径: 正の数、1.0〜7.0 mm、重複を除いて昇順
    var dParsed = parseList(prop(raw, 'diameters'));
    var dMin = Math.round(L.customDiameterMinMm * 100);
    var dMax = Math.round(L.customDiameterMaxMm * 100);
    var diameters = uniqueSorted(dParsed.values);
    var dBad = dParsed.bad || diameters.some(function (v) { return v < dMin || v > dMax; });
    if (dBad) errors.push({ field: 'diameters', text: CUSTOM_ERRORS.diametersInvalid });
    else if (diameters.length === 0) errors.push({ field: 'diameters', text: CUSTOM_ERRORS.diametersEmpty });

    // 長さ: 正の数、1〜150 mm、重複を除いて昇順（全径共通）
    var lParsed = parseList(prop(raw, 'lengths'));
    var lMin = Math.round(L.customLengthMinMm * 100);
    var lMax = Math.round(L.customLengthMaxMm * 100);
    var lengths = uniqueSorted(lParsed.values);
    var lBad = lParsed.bad || prop(raw, 'lengthsMismatch') === true ||
      lengths.some(function (v) { return v < lMin || v > lMax; });
    if (lBad) errors.push({ field: 'lengths', text: CUSTOM_ERRORS.lengthsInvalid });
    else if (lengths.length === 0) errors.push({ field: 'lengths', text: CUSTOM_ERRORS.lengthsEmpty });

    // 拡張限界: 入力したものだけ。「その径以上」の値（未満は拒否）
    var limitByDiameter = {};
    var limits = prop(raw, 'limits');
    if (limits !== null && limits !== undefined && typeof limits === 'object' && !dBad) {
      Object.keys(limits).forEach(function (key) {
        var k = parseDecimal(key);
        if (k.status !== 'ok' || diameters.indexOf(k.hundredths) < 0) return;   // 径のリストにない欄は使わない
        var value = limits[key];
        var p = (typeof value === 'string' || typeof value === 'number') ? parseDecimal(value)
          : (value === null || value === undefined ? { status: 'empty', hundredths: null } : { status: 'invalid', hundredths: null });
        if (p.status === 'empty') return;                                        // 未入力
        if (p.status !== 'ok' || p.hundredths <= 0 || p.hundredths < k.hundredths) {
          errors.push({ field: 'limits', text: CUSTOM_ERRORS.limitInvalid.replace('{d}', fixed2(k.hundredths)) });
          return;
        }
        limitByDiameter[k.hundredths] = p.hundredths;
      });
    }

    if (errors.length > 0) return { ok: false, errors: errors };

    return {
      ok: true,
      product: {
        id: 'custom',
        kind: 'custom',
        name: name,
        maker: null,
        sizes: diameters.map(function (d) {
          return {
            d: d / 100,
            lengths: lengths.map(function (len) { return len / 100; }),
            limit: Object.prototype.hasOwnProperty.call(limitByDiameter, d) ? limitByDiameter[d] / 100 : null
          };
        }),
        confidence: CUSTOM_CONFIDENCE,
        confidenceNote: null,
        sources: [],
        notes: []
      }
    };
  }

  // raw = { name, diameters, lengths, limits }（diameters・lengths は文字列か数値配列、limits は { '<径>': 値 }）。
  // 保存済みの Product（sizes を持つ形）を渡してもよい（読み込み時の再検証用）。例外を外に出さない
  function normalizeCustomProduct(raw) {
    try {
      return normalizeCustomCore(raw);
    } catch (e) {
      return { ok: false, errors: [] };
    }
  }

  // ------------------------------------------------------------------

  var api = {
    APP_VERSION: APP_VERSION,
    DISCLAIMER: DISCLAIMER,
    DRAFT_NOTICE: DRAFT_NOTICE,
    SITE_LABELS: SITE_LABELS,
    BOUNDARY_LABELS: BOUNDARY_LABELS,
    ITEM_LABELS: ITEM_LABELS,
    SIDE_LABELS: SIDE_LABELS,
    FIELD_LABELS: FIELD_LABELS,
    FIELD_LABEL_TEMPLATE: FIELD_LABEL_TEMPLATE,
    VESSELS: VESSELS,
    GENERIC_DIAMETERS: GENERIC_DIAMETERS,
    NC_DIAMETERS: NC_DIAMETERS,
    NC_SOURCE: NC_SOURCE,
    LIMITS: LIMITS,
    PRODUCTS: PRODUCTS,
    GENERIC_PRODUCT: GENERIC_PRODUCT,
    PRODUCT_GENERAL_NOTES: PRODUCT_GENERAL_NOTES,
    CUSTOM_CONFIDENCE: CUSTOM_CONFIDENCE,
    CUSTOM_ERRORS: CUSTOM_ERRORS,
    MESSAGES: MESSAGES,
    RULES: RULES,
    TEXTS: TEXTS,
    NOTES: NOTES,
    HELP: HELP,
    TARGETS: TARGETS,
    parseDecimal: parseDecimal,
    getProduct: getProduct,
    listProducts: listProducts,
    normalizeCustomProduct: normalizeCustomProduct
  };
  deepFreeze(api);

  if (typeof window !== 'undefined') { window.PCI = window.PCI || {}; window.PCI.data = api; }
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : this);
