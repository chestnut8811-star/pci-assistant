// PCI.knowledge — 「根拠・知識」画面の文面（SECTIONS）と出典一覧（SOURCES）。
// SECTIONS は docs/clinical-spec.md 12章、SOURCES は docs/research/01_IVUSサイジング基準.md の出典一覧の写し。
// 医療内容のため、文面を要約・言い換え・追記しない。直すときは元の文書を先に直し、ここへ写す。
// URL は連結せず完全な文字列リテラルで書く（ビルドの検査 V6）。
(function (root) {
  'use strict';

  var SECTIONS = [
    {
      id: '12.1',
      title: 'このアプリの考え方',
      items: [
        { lead: null, text: 'IVUS で測った参照部・病変部の値から、ステント径と長さの候補を出す計算補助ツールです。生成 AI は使わず、下に書いた規則で計算します。' },
        { lead: null, text: 'どのサイジング法を使っても、イメージングガイド PCI の効果は特定の方法に強く結び付いてはいない、とされています [S4]。施設・術者の方針を優先してください。' },
        { lead: null, text: '規則は IVUS 用です。OCT の内腔は IVUS より約10%小さく測られるため、そのまま当てはめないでください [S4]。' }
      ]
    },
    {
      id: '12.2',
      title: 'IVUS の計測項目と式 [S1]',
      items: [
        { lead: null, text: '内腔面積: 内腔の境界（内膜の leading edge）で囲まれた面積。' },
        { lead: null, text: 'EEM 面積: 中膜と外膜の境界（外膜の leading edge）で囲まれた面積。' },
        { lead: null, text: '最小径・最大径: 内腔（血管）の中心を通る最短・最長の径。カテーテルの中心ではなく、内腔の中心で測る。' },
        { lead: null, text: 'プラーク＋中膜面積 = EEM 面積 − 内腔面積。plaque burden = (EEM 面積 − 内腔面積) / EEM 面積。' },
        { lead: null, text: '面積狭窄率 = (参照内腔面積 − MLA) / 参照内腔面積。参照（近位・遠位・最大・平均）はあらかじめ決めて明示する。' },
        { lead: null, text: '平均参照内腔面積 = (近位 + 遠位) / 2 [S1][S12]。' },
        { lead: null, text: '石灰化が 90° を超える部位では EEM を計測しない。大きな側枝の起始部も EEM を計測できない。' },
        { lead: null, text: '長さは自動プルバック（秒×速度）か縦断像で測る。手動プルバックでは測れない。心周期でトランスデューサが長軸方向に最大 5 mm 動く。' }
      ]
    },
    {
      id: '12.3',
      title: '参照部とランディングゾーン',
      items: [
        { lead: null, text: '参照部: 病変の近位（遠位）で、同じセグメント内の内腔が最大の部位。通常は病変から 10 mm 以内で、大きな側枝を挟まない。プラークが最も少ない部位とは限らない [S1]。' },
        { lead: null, text: '病変どうしの間が 5 mm 未満なら1つの病変として扱う [S1]。' },
        { lead: null, text: 'ステント端（ランディングゾーン）は plaque burden 50% 未満の部位が推奨されている [S4][S5][S10][S18]。55% 未満を使った試験・研究もある [S11][S17]。' }
      ]
    },
    {
      id: '12.4',
      title: 'ステント径の決め方',
      items: [
        { lead: 'EEM 基準（本アプリの既定）', text: '遠位参照部の平均 EEM 径を、使えるステント径へ切り下げる（通常 0.25 mm 刻み）[S4][S6]。EEM が約180°しか見えないときは1方向の径でもよい [S4]。' },
        { lead: '内腔基準', text: 'EEM が見えないときは、遠位参照部の平均内腔径を次のステント径へ切り上げる（0〜0.25 mm）[S4][S6]。' },
        { lead: null, text: '平均内腔径がステント径と等しいとき: EAPCI 2018 の切り上げ幅は 0〜0.25 mm で、0 mm（その径のまま）を含む。本アプリはその径を選ぶ [S4]。ILUMIEN IV（OCT 試験）の試験計画書は、等しいときも一つ大きい径にする [S33]。' },
        { lead: null, text: '近位・中間部は、遠位参照で径を決めたあと後拡張で合わせるのが実用的とされる [S4]。ただし径が大きく変わる長い病変（例: LAD 中部〜LM）は例外になりうる [S4]。' },
        { lead: null, text: '保守的な順に: 最小の参照内腔 → 平均参照内腔 → 最大参照内腔 → （IVUS のみ）参照部の平均 mid-wall → 最小の参照 EEM → （IVUS のみ）MLA 部位の media-to-media [S4]。EAPCI 2018 は、本文では MLA 部位の media-to-media を mid-wall とも呼び、図では参照部の平均を mid-wall と呼んでいる [S4]。' },
        { lead: null, text: '本アプリでは計算しない方法: EEM から 0.5 mm 以上切り下げる慣行 [S15]（確度 中）、ULTIMATE 試験の 0.8×EEM または内腔 1:1 [S14]（確度 中・二次情報）、mid-wall（計算式を明記した一次資料が見つからず要確認）。' },
        { lead: null, text: '平均径の求め方: EAPCI 2018 は直交2方向の EEM 径の平均を使う [S4]。本アプリは最小径と最大径の平均で代用する（要確認）。面積から換算した等価円径をステント径に使う根拠は見つかっていない（要確認）。' },
        { lead: null, text: 'EAPCI 2018 の例示（3.76 → 3.5 mm）は 0.25 mm 刻みの切り下げ（3.75 mm）と合わない。本アプリは「選んだ製品にある径へ切り下げ」で実装している。' }
      ]
    },
    {
      id: '12.5',
      title: 'ステント長の決め方',
      items: [
        { lead: null, text: 'ステント長は遠位参照部から近位参照部までの距離（ILUMIEN IV、OCT）[S6]。' },
        { lead: null, text: '両端に足すマージンの数値推奨は見つからなかった。必要なら設定で施設の値を入れる。' },
        { lead: null, text: '造影との co-registration は長さの決定と正確な留置に有用 [S4]。' },
        { lead: null, text: '分岐部（provisional）では、近位主枝を最短の POT バルーン長（6〜8 mm）以上覆える長さにする [S8]。' }
      ]
    },
    {
      id: '12.6',
      title: '後拡張・POT',
      items: [
        { lead: null, text: 'ILUMIEN IV（OCT 試験）は、ステントの近位・遠位セグメントを、それぞれの参照部の EEM 径（切り下げ）か内腔径（切り上げ）で選んだ NC バルーンで後拡張した [S6]。本アプリの「NC バルーン径の目安」はこの方法の準用（参考）。' },
        { lead: null, text: 'POT は近位主枝径に 1:1 のバルーンで、バルーンの遠位肩をカリナの直前に置く [S8]。' },
        { lead: null, text: 'IVUS ガイドでの後拡張は予後の改善と関連した（ULTIMATE・IVUS-XPL の副次解析）[S1]。' },
        { lead: null, text: '各ステントには拡張限界（添付文書の値）がある。近位参照部が大きいときは、選んだステントで届くかを確認する [S5][D]。' }
      ]
    },
    {
      id: '12.7',
      title: '留置後の拡張目標',
      items: [
        { lead: null, text: 'EAPCI 2018 / CVIT ACS 2026: 相対拡張（MSA / 平均参照内腔面積）> 80%、非 LM の MSA > 5.5 mm²（IVUS）[S4][S22]。' },
        { lead: null, text: 'ULTIMATE: ステント部の MLA > 5.0 mm² または遠位参照の 90%、端 5 mm の PB < 50%、中膜に及ぶ 3 mm 超の解離なし [S10]。' },
        { lead: null, text: 'OPTIVUS（日本）: ステント長 28 mm 以上は MSA > 遠位参照内腔面積、28 mm 未満は MSA > 平均参照内腔面積の 80% [S12]。' },
        { lead: null, text: '試験ごとに基準が違う（80% / 90% / 遠位の 100%、5.0 / 5.5 mm²）。施設の基準を決めて使う。' },
        { lead: null, text: 'エッジ解離: 60° を超える、中膜以深、3 mm を超える解離では追加ステントが検討される [S5][S6]。' },
        { lead: null, text: '圧着不良: 0.4 mm 未満かつ長さ 1 mm 未満は是正不要とされる（OCT 由来）[S4][S5]。' }
      ]
    },
    {
      id: '12.8',
      title: '左主幹部（LM）の注意',
      items: [
        { lead: null, text: 'LM は分岐部の戦略・POT を含めた個別の検討が必要。本アプリの径・長さは単一血管の考え方による参考値。' },
        { lead: null, text: '目標 MSA は資料で異なる: EAPCI 2018 は遠位 LM > 7・近位 LM > 8 mm² [S4]、Kang 2011 は LCx 入口 5.0・LAD 入口 6.3・POC 7.2・LM 8.2 mm² [S16]、DKCRUSH VIII は LM ≥ 10・LAD ≥ 7・LCx ≥ 6 mm² [S5]（IVUS-ACS も同じ値 [S14]）。2026 年の EAPCI/EBC コンセンサスは、韓国のデータによる「5-6-7-8」基準が欧米の試験で疑問視されていると述べている [S5]。' },
        { lead: null, text: 'ランディング部に有意なプラークがあるときは、血管径ではなく内腔径でステントを選ぶよう勧められている（LM の文脈）[S5]。' }
      ]
    },
    {
      id: '12.9',
      title: 'ガイドラインでの位置づけ（要点）',
      items: [
        { lead: null, text: 'JCS/JSCVS 2018（安定冠動脈疾患の血行再建）: LMCA・CTO・びまん性などの複雑病変で IVUS を推奨（I/A）、ステント留置の最適化に IIa/B [S23]。' },
        { lead: null, text: 'ESC 2024（慢性冠症候群）: 解剖学的に複雑な病変の PCI で IVUS/OCT ガイドを推奨（I/A）[S1][S25]（原文未確認）。' },
        { lead: null, text: 'CVIT ACS 2026: 至適 PCI のため IVUS または OCT を使うべきとしている [S22]。' },
        { lead: null, text: '2026 年の大規模試験では結果が分かれた: IVUS-CHIP・OPTIMAL は有意差なし [S28][S29]、DKCRUSH VIII は IVUS ガイドが有効 [S30]（学会報道による・確度 中）。' }
      ]
    }
  ];

  var SOURCES = [
    {
      id: 'S1',
      short: 'CVIT 2025 IVUS コンセンサス',
      citation: 'Saito Y, Kobayashi Y, Fujii K, et al. CVIT 2025 clinical expert consensus document on intravascular ultrasound. Cardiovasc Interv Ther. 2025;40(2):211–. doi:10.1007/s12928-025-01090-0.',
      urls: [
        'https://pmc.ncbi.nlm.nih.gov/articles/PMC11910423/'
      ],
      note: null,
      checked: '全文を確認'
    },
    {
      id: 'S4',
      short: 'EAPCI 2018',
      citation: 'Räber L, Mintz GS, Koskinas KC, et al. Clinical use of intracoronary imaging. Part 1 (EAPCI expert consensus). EuroIntervention. 2018;14:656–677（Eur Heart J. 2018;39:3281–3300）.',
      urls: [
        'https://eurointervention.pcronline.com/article/clinical-use-of-intracoronary-imaging-part-1-guidance-and-optimization-of-coronary-interventions-an-expert-consensus-document-of-the-european-association-of-percutaneous-cardiovascular-interventions'
      ],
      note: null,
      checked: '全文を確認'
    },
    {
      id: 'S5',
      short: 'EAPCI・EBC LM コンセンサス 2026',
      citation: 'Johnson TW, Gonzalo N, de la Torre Hernandez JM, et al. Intracoronary imaging for left main PCI: a clinical consensus statement of the EAPCI of the ESC and the EBC. Eur Heart J. 2026;47(37):5247–5265.',
      urls: [
        'https://pmc.ncbi.nlm.nih.gov/articles/PMC13634641/'
      ],
      note: null,
      checked: '全文を確認'
    },
    {
      id: 'S6',
      short: 'ILUMIEN IV（デザイン論文）',
      citation: 'Ali Z, Landmesser U, Karimi Galougahi K, et al. Design and rationale of ILUMIEN IV: OPTIMAL PCI. EuroIntervention. 2021;16(13):1092–1099.',
      urls: [
        'https://eurointervention.pcronline.com/article/optical-coherence-tomography-guided-coronary-stent-implantation-compared-to-angiography-a-multicenter-randomized-trial-in-pci-design-and-rationale-of-ilumien-iv-optimal-pci'
      ],
      note: null,
      checked: '全文を確認'
    },
    {
      id: 'S8',
      short: 'EBC 第16回コンセンサス',
      citation: 'Albiero R, Burzotta F, Lassen JF, et al. Treatment of coronary bifurcation lesions, part I (16th EBC consensus). EuroIntervention. 2022;18(5):e362–e376.',
      urls: [
        'https://eurointervention.pcronline.com/article/treatment-of-coronary-bifurcation-lesions-part-i-implanting-the-first-stent-in-the-provisional-pathway-the-16th-expert-consensus-document-of-the-european-bifurcation-club'
      ],
      note: null,
      checked: '全文を確認'
    },
    {
      id: 'S10',
      short: 'ULTIMATE',
      citation: 'Gao XF, Ge Z, Kong XQ, et al. 3-Year Outcomes of the ULTIMATE Trial. JACC Cardiovasc Interv. 2021;14:247–257. ／ Zhang J, et al. ULTIMATE. J Am Coll Cardiol. 2018;72:3126–3137.',
      urls: [
        'https://doi.org/10.1016/j.jcin.2020.10.001',
        'https://pubmed.ncbi.nlm.nih.gov/30261237/'
      ],
      note: null,
      checked: '全文を確認（3年報告。1年報告は抄録のみ）'
    },
    {
      id: 'S11',
      short: 'IVUS-ACS',
      citation: 'Li X, Ge Z, Kan J, et al. IVUS-ACS. Lancet. 2024;403:1855–1865. ／ 試験登録 NCT03971500',
      urls: [
        'https://pubmed.ncbi.nlm.nih.gov/38604212/',
        'https://clinicaltrials.gov/study/NCT03971500'
      ],
      note: null,
      checked: '抄録と試験登録を確認'
    },
    {
      id: 'S12',
      short: 'OPTIVUS-Complex PCI',
      citation: 'Yamamoto K, Shiomi H, Morimoto T, et al. Optimal IVUS-Guided PCI in Patients With Multivessel Disease (OPTIVUS-Complex PCI). JACC Asia. 2023;3(2):211–225.',
      urls: [
        'https://pmc.ncbi.nlm.nih.gov/articles/PMC10167516/'
      ],
      note: null,
      checked: '全文を確認'
    },
    {
      id: 'S13',
      short: 'RENOVATE-COMPLEX-PCI',
      citation: 'Lee JM, et al. RENOVATE-COMPLEX-PCI. N Engl J Med. 2023;388:1668–1679. ／ 基準の記載: Choi KH, Park TK, Song YB, et al. JAMA Netw Open. 2024;7(6):e2417613.',
      urls: [
        'https://pubmed.ncbi.nlm.nih.gov/36876735/',
        'https://pmc.ncbi.nlm.nih.gov/articles/PMC11197449/'
      ],
      note: null,
      checked: '副次解析の全文を確認（NEJM 本文は抄録のみ）'
    },
    {
      id: 'S14',
      short: 'Kim 2024（JACC Asia）',
      citation: 'Kim Y, Kim JH, Hong SJ, et al. Widespread Use of Imaging-Guided PCI in Asia. JACC Asia. 2024;4(9):639–. Table 1・6・7.',
      urls: [
        'https://pmc.ncbi.nlm.nih.gov/articles/PMC11450943/'
      ],
      note: null,
      checked: '全文を確認（総説の表＝二次資料）'
    },
    {
      id: 'S15',
      short: 'Lee 2022（JAHA）',
      citation: 'Lee SY, Zhang JJ, Mintz GS, et al. Procedural Characteristics of IVUS-Guided PCI and Their Clinical Implications. J Am Heart Assoc. 2022;11(14):e025258.',
      urls: [
        'https://pmc.ncbi.nlm.nih.gov/articles/PMC9707812/'
      ],
      note: null,
      checked: '全文を確認'
    },
    {
      id: 'S16',
      short: 'Kang 2011',
      citation: 'Kang SJ, Ahn JM, Song H, et al. Comprehensive IVUS assessment of stent area … unprotected left main disease. Circ Cardiovasc Interv. 2011;4:562–569.',
      urls: [
        'https://pubmed.ncbi.nlm.nih.gov/22045969/'
      ],
      note: null,
      checked: '抄録のみ'
    },
    {
      id: 'S17',
      short: 'Kang 2013',
      citation: 'Kang SJ, Cho YR, Park GM, et al. IVUS predictors for edge restenosis after newer generation DES implantation. Am J Cardiol. 2013;111:1408–1414.',
      urls: [
        'https://pubmed.ncbi.nlm.nih.gov/23433757/'
      ],
      note: null,
      checked: '抄録のみ'
    },
    {
      id: 'S18',
      short: 'Morino 2010',
      citation: 'Morino Y, Tamiya S, Masuda N, et al. IVUS criteria for determination of optimal longitudinal positioning of sirolimus-eluting stents. Circ J. 2010;74:1609–1616.',
      urls: [
        'https://pubmed.ncbi.nlm.nih.gov/20534942/'
      ],
      note: null,
      checked: '抄録のみ'
    },
    {
      id: 'S22',
      short: 'CVIT ACS 2026',
      citation: 'Ozaki Y, Tobe A, Onuma Y, et al. CVIT expert consensus document on primary PCI for ACS in 2026. Cardiovasc Interv Ther. 2026;41(2):209–.',
      urls: [
        'https://pmc.ncbi.nlm.nih.gov/articles/PMC13002680/'
      ],
      note: null,
      checked: '全文を確認'
    },
    {
      id: 'S23',
      short: 'JCS/JSCVS 2018',
      citation: 'Nakamura M, Yaku H, Ako J, et al. JCS/JSCVS 2018 Guideline on Revascularization of Stable Coronary Artery Disease. Circ J. 2022;86:477–588, Table 52.',
      urls: [
        'https://www.jstage.jst.go.jp/article/circj/86/3/86_CJ-20-1282/_pdf'
      ],
      note: null,
      checked: '全文を確認'
    },
    {
      id: 'S25',
      short: 'ESC 2024 CCS',
      citation: 'Vrints C, et al. 2024 ESC Guidelines for the management of chronic coronary syndromes. Eur Heart J. 2024;45:3415–3537. ／ PCR の報道',
      urls: [
        'https://doi.org/10.1093/eurheartj/ehae177',
        'https://www.pcronline.com/News/Congress-coverages/ESC/2024/ESC-CCS-Guidelines'
      ],
      note: '原文は入手できず',
      checked: '原文は入手できず（学会報道と S1 の記載で確認）'
    },
    {
      id: 'S28',
      short: 'IVUS-CHIP',
      citation: 'Diletti R, et al. IVUS-Guided or Angiography-Guided Complex High-Risk PCI（IVUS-CHIP）. N Engl J Med. 2026;394:2200–2211.',
      urls: [
        'https://pubmed.ncbi.nlm.nih.gov/41911016/'
      ],
      note: null,
      checked: '抄録のみ'
    },
    {
      id: 'S29',
      short: 'OPTIMAL',
      citation: 'Testa L, et al. IVUS-Guided versus Angiography-Guided PCI in Unprotected Left Main Coronary Disease（OPTIMAL）. N Engl J Med. 2026;394:2189–2199.',
      urls: [
        'https://pubmed.ncbi.nlm.nih.gov/41911017/'
      ],
      note: null,
      checked: '抄録のみ'
    },
    {
      id: 'S30',
      short: 'DKCRUSH VIII',
      citation: 'Gao X, Kan J, et al. DKCRUSH VIII. J Am Coll Cardiol. 2026;87:2080–2095. ／ PCR の報道',
      urls: [
        'https://pubmed.ncbi.nlm.nih.gov/41914946/',
        'https://www.pcronline.com/News/Congress-coverages/ACC/2026/IVUS-vs-angiography-guidance-in-complex-bifurcation-PCI'
      ],
      note: null,
      checked: '書誌と学会報道のみ'
    },
    // 2026-12-04 追加（12.4 の内腔基準の補足）
    {
      id: 'S33',
      short: 'ILUMIEN IV（試験計画書）',
      citation: 'ILUMIEN IV: OPTIMAL PCI. Clinical Investigation Plan（2022-10-06）6.5.3.4〜6.5.3.5.',
      urls: [
        'https://cdn.clinicaltrials.gov/large-docs/77/NCT03507777/Prot_000.pdf'
      ],
      note: null,
      checked: '全文を入手（6.5.3.4〜6.5.3.5 を確認）'
    }
  ];

  var api = { SECTIONS: SECTIONS, SOURCES: SOURCES };
  if (typeof window !== 'undefined') { window.PCI = window.PCI || {}; window.PCI.knowledge = api; }
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : this);
