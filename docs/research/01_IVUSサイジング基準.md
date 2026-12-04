# IVUS ガイド PCI のステントサイジング基準（一次資料調査）

- 作成: 2026-12-02 / AI 調査担当（Claude、source-researcher サブエージェント）の報告本文を保存したもの。**AI下書き・臨床未監修**。数値・規則は下記の出典の原文で確認できた範囲だけを書いている。
- 確度の基準:
  - **高** = 一次資料の原文で確認した（確定）。
  - **中** = 二次資料でしか確認できていない（二次情報）。または一次資料だが、OCT 試験や LM・分岐部など別の文脈の規則。
  - **低** = 裏付けが足りない（要確認）。
- 出典は末尾の「出典一覧」の [S番号] を参照（著者・誌名・年・URL）。各項目には該当箇所（Box・表・節）を併記した。引用は原文のまま、25語以内。
- 2026-12-03 追記: 別アプリ「ステント先生ver.2」の裏取り（`../ステント先生ver.2/docs/clinical-review.md`）で原文を読み直し、次の点を足した（各所に「2026-12-03」と書いた）。
  - ILUMIEN III の径の決め方（1-1。本文を確認）
  - ILUMIEN IV の試験計画書の丸め方（1-1・1-2。[S33] を追加）
  - EAPCI 2018 の Figure 3 にある参照部の mid-wall（1-3）
  - CVIT ACS 2026 の圧着不良の後半（5-4・8・9）
  - 2026-12-04: ILUMIEN IV の試験計画書の丸め方（[S33]）と EAPCI 2018 の Figure 3 の並びを、アプリの臨床仕様（`docs/clinical-spec.md` 3.2・12.4・13章）と知識画面に入れた。ILUMIEN III と CVIT ACS 2026 の圧着不良の後半はアプリで使っていないので、仕様は変えていない。

## 0. 結論
1. ステント径: 遠位参照部の平均 EEM 径を「使えるステント径へ切り下げ（通常 0.25 mm 刻み）」、EEM が見えなければ平均内腔径を「次のステント径へ切り上げ（0〜0.25 mm）」。EAPCI 2018 と ILUMIEN IV（OCT）で一致する（ただし、内腔径がステント径と等しいときの扱いだけ違う。1-2）。近位側は NC バルーンの後拡張と POT で合わせる。
2. 留置後: 「MSA/平均参照内腔面積 > 80%、非LM の MSA > 5.5 mm²（IVUS）」が EAPCI 2018・CVIT ACS 2026・RENOVATE で共通。試験ごとに 90%、遠位参照の 100%、> 5.0 mm² などの別基準がある。
3. CVIT の IVUS 文書（2019→2021→2023→2025年版）は計測の定義を標準化した文書で、径の決め方は書かれていない。2025〜2026年の新しい資料は CVIT 2025 IVUS、EAPCI/EBC 左主幹部コンセンサス（EHJ 2026）、CVIT ACS 2026、IVUS-CHIP・OPTIMAL（NEJM 2026、有意差なし）、DKCRUSH VIII（JACC 2026、IVUS ガイド有効）。

## 1. ステント径の決め方

### 1-1. EEM（外弾性板）基準
- **遠位参照部の平均 EEM 径（直交2方向の平均）を、最寄りの 0.25 mm 刻みのステント径へ切り下げる**
  - 出典: [S4] Box 3 / 引用: "the mean EEM (2 orthogonal measurements) with down rounding to the nearest 0.25 mm stent size (e.g. 3.76 → 3.5 mm)" / 確度: 高
  - 注: 例示の 3.76→3.5 mm は、0.25 mm 刻みで切り下げると 3.75 mm になるはずで、規則と合わない。原文に理由の説明はない（要確認）。[S6] は「入手可能なステント径へ（通常 0.25 mm 刻み）」と書いている。アプリで「使うステント製品の径リストに対して切り下げる」と実装すれば、どちらとも矛盾しない（実装上の解釈）。
- **EEM が約180°しか見えないときは、1方向の計測でもよい**
  - 出典: [S4] 本文「Stent diameter」 / 引用: "derived from two orthogonal measurements, or only from one measurement in case the visibility of the EEM is limited to approximately 180°" / 確度: 高
- **ILUMIEN IV（OCT）も同じ規則: 遠位参照の平均 EEL 径を、入手可能なステント径へ切り下げる**
  - 出典: [S6] OCT-guided PCI の節、[S7] Methods / 引用: "the distal reference EEL diameter will be rounded down to the nearest available stent size (usually in 0.25 mm increments)" / 確度: 高（OCT 試験。IVUS に使うのは外挿）
  - 試験計画書の補足（2026-12-03 追記）: 平均 EEL 径が既存のステント径と等しければ、その径を使う（切り下げない）。例として、平均 3.15 mm なら 3.0 mm
    - 出典: [S33] 6.5.3.4 / 引用: "No rounding down is required." / 確度: 高（OCT 試験）
- **ILUMIEN III（OCT 群）: 近位・遠位参照の平均 EEL 径の小さい方を、0.25 mm 刻みへ切り下げる**（2026-12-03 追記。本文で確認）
  - 参照部の EEL が 180° を超えて見えることを、EEL で径を決める条件とした。
  - EEL が見えなければ、近位・遠位参照の内腔径を使う（丸め方は付録にあり、未確認）。
  - 長さは遠位〜近位の参照部間の距離。
  - IVUS 群は、施設の通常の方法で行った（規則は OCT 群だけ）。
  - 出典: [S32] Procedures / 引用: "the smaller of these diameters rounded down to the nearest 0·25 mm" / 確度: 高（OCT 群の規則）
  - 出典: [S32] Results / 引用: "the threshold required to make external elastic lamina-based stent sizing decisions"（180° 超の可視性について） / 確度: 高
- **変法①: EEM 径から「少なくとも 0.5 mm」切り下げる**（IVUS-XPL・ULTIMATE の研究者による論文が、慣行として記述。Maehara 2017 を引用しているが原典は未確認）
  - 出典: [S15] Discussion / 引用: "external elastic lamina diameters of proximal reference, distal reference, or lesion, usually rounded down by (at least) 0.5 mm" / 確度: 中
- **変法②（ULTIMATE）: 遠位参照の EEM 径 × 0.8、または遠位参照の内腔径に 1:1**
  - 出典: [S14] Table 7（総説の表。ULTIMATE 原著の本文は入手できず） / 引用: "Ratio of 0.8 to EEL ϕ or 1:1 to lumen ϕ of the distal reference site" / 確度: 中（二次情報）
- **変法③（RENOVATE・OCTIVUS の IVUS 群）: 参照部の EEM 径を使う**。丸め方とどの参照部かは表に書かれていない。
  - 出典: [S14] Table 7 / 引用: "IVUS: EEL ϕ at reference sites" / 確度: 中（二次情報）
- **SCAI の教育記事: 遠位参照の media-to-media 平均径を、最寄りのステント径へ切り下げる。EEM が不明なら平均内腔径を切り上げる**
  - 出典: [S27]（SCAI QI Tip。コンセンサス文書ではない。Web 取得ツール経由の引用） / 引用: "distal reference media-to-media average vessel diameter should be sized down to the nearest stent size" / 確度: 中
- **EEM 計測の制約（CVIT）: 石灰化の音響陰影が 90° 未満なら外挿して計測してよいが、90° を超えたら EEM は計測しない。大きな側枝の起始部も計測できない**
  - 出典: [S1]「External elastic membrane measurement」 / 引用: "If calcification is more extensive than 90° of arc, EEM measurements should be avoided." / 確度: 高
- **実際に EEM が見える割合: ILUMIEN III で遠位 EEM が 180° を超えて見えたのは 77%**
  - 出典: [S4] 本文 / 引用: "the distal EEM was visible for >180° in 77% of patients included in the ILUMIEN 3 study" / 確度: 高

### 1-2. 内腔基準
- **遠位参照部の平均内腔径から 0〜0.25 mm 切り上げる**
  - 出典: [S4] Box 3 / 引用: "the mean distal lumen diameter with up rounding stent (0-0.25 mm) may be used (e.g. 3.76 → 4.0 mm)" / 確度: 高
- **ILUMIEN IV（OCT）: EEL が見えないときは、遠位参照の平均内腔径を次のステント径へ切り上げる**
  - 出典: [S6] / 引用: "the stent diameter is chosen using the mean lumen diameter at the distal reference rounded up to the next stent size" / 確度: 高（OCT）
  - 試験計画書の補足（2026-12-03 追記）: 平均内腔径が既存のステント径と等しくても、一つ大きい径にする（常に切り上げ）
    - 出典: [S33] 6.5.3.4 / 引用: "Rounding up is always required." / 確度: 高（OCT 試験）
  - 注: EAPCI 2018 の「0〜0.25 mm 切り上げ」は、等しいとき（0 mm）にその径のままでよい。2つの資料の規則が違うのは、内腔径がステント径と等しいときだけ。
- **ULTIMATE: 遠位参照の内腔径に 1:1**（1-1 の変法②と同じ表） / 確度: 中
- **一般的な記述: 参照部の内腔径から、次のステント径へ切り上げることが多い**
  - 出典: [S15] / 引用: "reference lumen diameters often rounded up to the next stent size" / 確度: 中
- **ランディング予定部位に有意なプラークがあるときは、血管径ではなく内腔径でステントを選ぶ（LM の文脈）**
  - 出典: [S5]「Landing zone selection」 / 引用: "it is advised to base stent selection on lumen rather than vessel dimensions" / 確度: 高（LM の文脈）
- **注意: OCT の内腔は IVUS より約10%小さく測られる**（OCT 試験の内腔規則をそのまま IVUS に使うときの注意点）
  - 出典: [S4] / 引用: "minimum lumen area (MLA) derived by OCT is smaller (~10%) compared with IVUS" / 確度: 高

### 1-3. mid-wall／media-to-media 基準
- **EAPCI が示す方法の序列**: 最も保守的なのは最小の参照内腔。そこから、平均参照内腔 → 最大参照内腔 → 最小の参照 EEM と大きくなり、最も積極的なのは（IVUS のみ）MLA 部位の media-to-media（mid-wall）
  - 出典: [S4]「Stent diameter」・Figure 3 / 引用: "More conservative approaches advocate a stent diameter based on the smallest reference lumen dimensions." / 確度: 高
  - 引用: "more aggressive approaches by IVUS (not applicable to OCT) are based on a media-to-media (or mid-wall approach) at the site of the minimal lumen diameter" / 確度: 高
- **EAPCI 2018 の Figure 3（IVUS の表）は、参照部の mid-wall も方法の一つとして載せている**（2026-12-03 追記。図を目視で確認）
  - 保守的な順に並べると、次のとおり（括弧内は図の例の径）。
    1. 最小の参照内腔（3.4 mm）
    2. 平均参照内腔（3.4）
    3. 最大参照内腔（3.5）
    4. 参照部の平均 mid-wall（"Mean mid-wall reference"、3.8）
    5. 最小の参照 EEL（4.0）
    6. 病変部の EEL 間（"EEL-to-EEL (lesion)"、4.1）
  - 本文の「MLA 部位の media-to-media（mid-wall）」は、図の「EEL-to-EEL (lesion)」にあたる。
  - 参照部の mid-wall の式は、図にも本文にもない。
  - 出典: [S4] Figure 3 / 確度: 高（図の表）
- **mid-wall の計算式（例: (内腔径 + EEM 径)/2）を明記した一次資料は見つからなかった** / 確度: 低（要確認）。EAPCI は "media-to-media (or mid-wall approach)" と並べて書いており、用語の定義が資料ごとに揃っていない。同じ EAPCI 2018 の中でも、本文（MLA 部位）と Figure 3（参照部の平均）で mid-wall の使い方が違う（2026-12-03 追記）。
- **PRAVIO（AVIO の前段研究）**: 後拡張バルーンの径を、ステント内の複数部位の media-to-media 径から決める（4章を参照）

### 1-4. どの参照部を使うか・テーパーのある血管
- **実用的には遠位参照（EEM でも内腔でも）で径を決め、ステントの中間〜近位は後拡張で合わせる**
  - 出典: [S4] / 引用: "the use of the distal lumen reference (either EEM or lumen based) represents a straightforward approach … with subsequent post-dilatation of the mid- and proximal part" / 確度: 高
- **例外: 径が大きく変わる長い病変（例: LAD 中部〜LM）**。代わりの方法は書かれていない。
  - 出典: [S4] / 引用: "An important exception to this strategy may be long lesions with large diameter changes (e.g. mid-LAD to LM lesion)." / 確度: 高
- **どのサイジング法を使うかと予後との結び付きは、強くない**
  - 出典: [S4] Box 3 / 引用: "The beneficial effect of imaging-guided PCI does not appear to be strictly linked to the algorithm used for stent sizing by IVUS or OCT." / 確度: 高
- **分岐部（provisional）: MV ステントは遠位 MV 径に 1:1、近位 MV は POT で合わせる**（[S8]、4章を参照） / 確度: 高
- **テーパーのある LM: 近位参照内腔の 80% 相当の拡張を目標にし、選んだステントの拡張限界を考える**
  - 出典: [S5] / 引用: "When treating a funnelled/tapering LM achieving stent expansion equivalent to 80% of the proximal vessel reference lumen is advised." / 確度: 高（LM）
  - 出典: [S5] / 引用: "with consideration of the expansion limits of the stent selected" / 確度: 高。各ステントの最大拡張径はメーカーの添付文書を参照（02_デバイス情報.md で調査）

## 2. 参照部とランディングゾーン
- **参照部の定義（CVIT。ACC 2001 と同じ枠組み）: 狭窄の近位（または遠位）で、同じセグメント内の最大内腔の部位。通常は狭窄から 10 mm 以内で、大きな側枝を挟まない。プラークが最も少ない部位とは限らない**
  - 出典: [S1]「Definition of lesion/stenosis and reference」 / 引用: "the site with the largest lumen proximal to a stenosis but within the same segment (usually within 10 mm of the stenosis…" / 確度: 高
  - ACC 2001 [S31] の原文は入手できなかった（出版社サイトが 403）。逐語で同じかは要確認。CVIT 2021/2023/2025 の定義文が同一であることは確認した。
- **最大参照は近位・遠位の大きい方。平均参照内腔は近位と遠位の平均**
  - 出典: [S1] / 引用: "Average reference lumen size: the average value of lumen size at the proximal and distal reference sites." / 確度: 高
- **どの参照を使うかは事前に決めて明示する**
  - 出典: [S1] / 引用: "The reference segment used for identifying lesions and stenoses should be predefined and specified as proximal, distal, largest, or average of references." / 確度: 高
- **病変同士の間が 5 mm 未満なら、1つの病変として扱う**
  - 出典: [S1] / 引用: "distinct lesions or stenoses require at least 5 mm between them. If not, the disease should be considered as a single lesion." / 確度: 高
- **トレースと計測は境界の leading edge で行い、内腔の中心を基準にする**
  - 出典: [S1] / 引用: "All tracing and measurements should be performed at the leading edge of boundaries, never the trailing edge" / 確度: 高
- **ランディングゾーンは plaque burden < 50%**
  - 出典: [S4]「Stent length」 / 引用: "Avoidance of definition of the landing zone within an area of residual plaque burden (e.g. >50%) and particularly lipid-rich plaque is clinically important" / 確度: 高
  - 出典: [S5] / 引用: "stent landing zones should be segments with <50% plaque burden (IVUS)" / 確度: 高
  - 出典: [S18]（日本、Morino 2010。ROC で求めた閾値は 51.6%） / 引用: "The proposed stepwise IVUS criteria mainly targeting plaque burden <50% are feasible and useful" / 確度: 高
  - 出典: [S10] ULTIMATE: ステント端から 5 mm の PB < 50%（5章を参照） / 確度: 高
- **別の閾値: < 55%**
  - 出典: [S17]（> 54.5% で感度81%・特異度80%） / 引用: "edge restenosis was predicted by post-stenting reference segment plaque burden >55%" / 確度: 高
  - 出典: [S11] IVUS-ACS の試験登録 / 引用: "plaque burden 5-mm proximal or distal to the stent edge is <55%" / 確度: 高
  - 出典: [S5] Table 3（DK-Crush VIII）: "<55% plaque burden" / 確度: 高
- **より厳しい < 40%**: [S5] Table 3（de la Torre Hernandez の LM プロトコルと LEMON） / 確度: 高（LM の文脈）
- **参照部の MLA**: [S17] では参照部 MLA 5.7 mm² がエッジ再狭窄を予測した（感度72%・特異度59%）。閾値は近位 < 7.1 mm²、遠位 < 4.8 mm² と部位で異なる / 確度: 高

## 3. ステント長の決め方
- **長さはモーター式プルバックで測る（秒 × 速度）。手動プルバックでは長さは測れない**
  - 出典: [S1]「Length」 / 引用: "Length measurements by IVUS can be performed using a motorized transducer pullback system (number of seconds × pullback speed)." / 確度: 高
  - 出典: [S1] / 引用: "In a case with manual pullback without a motorized transducer pullback system, length cannot be measured." / 確度: 高
- **長さの誤差要因: 拡張期と収縮期で、トランスデューサが長軸方向に最大 5 mm 動く**
  - 出典: [S1] / 引用: "an IVUS transducer can longitudinally move as much as 5 mm between diastole and systole" / 確度: 高
- **プルバックの開始位置は資料で異なる**: CVIT は関心部位から 10 mm 以上遠位、EAPCI は病変から 20 mm 以上遠位で、入口部まで引く
  - 出典: [S1] / 引用: "which should start at least 10 mm distal to the region of interest" / 確度: 高
  - 出典: [S4] / 引用: "The imaging run should start at least 20 mm distal to the lesion and end at the left main or RCA ostium" / 確度: 高
- **ステント長 = 遠位参照部から近位参照部までの距離（ILUMIEN IV、OCT の自動内腔検出で測る）**
  - 出典: [S6] / 引用: "Stent length will be determined by the distance from distal to proximal reference site using the OCT automated lumen detection feature." / 確度: 高（OCT）
- **造影との co-registration は、長さを決めるのに有用**
  - 出典: [S4] Box 3 / 引用: "Co-registration of angiography and IVUS or OCT is a useful tool to determine stent length and allows for precise stent placement." / 確度: 高
- **分岐部 provisional: 近位 MV を、最も短い POT バルーンの長さ（6〜8 mm）以上カバーできる長さにする**
  - 出典: [S8] Step 1 / 引用: "allowing for pMV coverage of a segment equal to or longer than the shortest available POT balloon (6-8 mm)" / 確度: 高
  - 出典: [S5] Figure 5 / 引用: "Stent length selection should consider the need for proximal extension of the POT balloon" / 確度: 高（LM）
- **長さとリスク（SES の時代）**
  - 出典: [S19] / 引用: "Lesions with final minimum stent area<5.5 mm2 and stent length>40 mm had the highest rate of angiographic restenosis" / 確度: 高（SES の時代の結果）
- **両端のマージン（参照部を越えて各端に何 mm 足すか）の数値推奨は見つからなかった**。[S1][S2][S3][S4][S5][S6][S8][S9] を確認した / 確度: 低（要確認。臨床側で決める事項）

## 4. 後拡張・POT
- **NC バルーンは、ステントの近位・遠位セグメントごとに、その側の参照部の EEM 径（切り下げ）か内腔径（切り上げ）で選ぶ**
  - 出典: [S6] / 引用: "optimisation will be performed with non-compliant balloons in the proximal and distal segments of the stent based on the respective EEL or lumen diameter measurements" / 確度: 高（OCT 試験）
  - 出典: [S6] / 引用: "by rounding down (EEL) or up (lumen) to the nearest non-compliant balloon size" / 確度: 高（OCT 試験）
  - 再撮像のあと、新しい参照部の計測値に基づいて、高圧や大きい径の NC バルーンで拡張を繰り返す: [S6] "iterative high-pressure or larger non-compliant balloon inflations performed, based on new reference segment measurements" / 確度: 高
- **POT は近位 MV 径に 1:1、バルーンの遠位肩をカリナの直前に置く**
  - 出典: [S8] Step 2 / 引用: "Systematic post-dilation (1st POT) with a balloon sized 1:1 to the pMV" / 確度: 高
  - 出典: [S8] Step 2 / 引用: "accurate placement of the distal shoulder immediately proximal to the carina" / 確度: 高
  - 注: 近位 MV 径を EEM・内腔・QCA のどれで測るかは、[S8] に明記がない（要確認）
  - 出典: [S9] / 引用: "Implantation of a main vessel (MV) stent (sized according to the distal MV diameter) across the SB ostium … followed by the proximal optimisation technique (POT)" / 確度: 高
- **POT による過拡張とステント伸長に注意（POT バルーンをやや近位に置くなどの対策が提案されている）**
  - 出典: [S8] / 引用: "To avoid pMV stent elongation due to excessive stent overexpansion by POT, 2 solutions have been proposed" / 確度: 高
- **KBI: MV バルーンは遠位 MV 径に 1:1、SB バルーン（NC 推奨）は SB 径に 1:1**
  - 出典: [S8] Step 4 / 引用: "an MV balloon sized 1:1 according to the dMV and an SB/aSB balloon (preferably an NC balloon…) sized 1:1 according to the SB/aSB diameter" / 確度: 高
- **LM: 留置後に参照部の血管径を測り直し、当初のステント径を超えていれば、それに合った径の後拡張バルーンを使う**
  - 出典: [S5] / 引用: "where positive vessel adaptation exceeds the original stent diameter selection, an appropriately sized post-dilatation balloon should be used" / 確度: 高（LM）
- **LM: 目標 MSA と等価内腔径から、後拡張バルーンの径を考える**（図中の数値は本文になく、未確認）
  - 出典: [S5] Figure 6 の説明文 / 引用: "Consideration of optimal stent areas and the equivalent lumen diameter is important to ensure that sizing of post-dilatation balloons is appropriate" / 確度: 高（LM）
- **前拡張（LM）: 有意なプラークがあれば参照内腔径、なければ血管径より 0.5 mm 小さいバルーン。1:1 のバルーンで十分に広がるかも確かめる**
  - 出典: [S5] / 引用: "Predilatation, sized 0.5 mm less the ICI-defined reference lumen or vessel diameter (dependent upon the presence or absence of significant plaque, respectively)" / 確度: 高（LM）
  - 出典: [S5] / 引用: "full expansion with a balloon sized 1:1 to the reference segment is achieved" / 確度: 高（LM）
- **PRAVIO（AVIO の前段研究）: 後拡張バルーンの径はステント内の複数部位の media-to-media 径から決め、MSA がそのバルーン断面積の 70% 以上を最適とする**
  - 出典: [S20] / 引用: "The size of this balloon was calculated according to vessel media-to-media diameters at various sites inside the stented segment." / 確度: 高（PRAVIO）
  - 出典: [S20] / 引用: "Optimization was defined as achieving >/or 70% of the cross-sectional area (CSA) of the postdilation balloon." / 確度: 高（PRAVIO）
  - AVIO 本試験の最終的な規則は抄録に書かれていない（要確認）
- **IVUS ガイドで行った後拡張は、予後の改善と関連した（ULTIMATE・IVUS-XPL の副次解析）**
  - 出典: [S1] / 引用: "a sub-analysis of the ULTIMATE and IVUS-XPL trials showed that IVUS-guided post-dilation was associated with improved outcomes" / 確度: 高
- **mid-wall 基準で NC バルーン径を決めると書いた一次資料は見つからなかった** / 確度: 低（要確認）

## 5. 留置後の拡張・至適化の基準

### 5-1. 非LM 病変
- **EAPCI 2018: MSA/平均参照内腔面積 > 80%、MSA > 5.5 mm²（IVUS）/ > 4.5 mm²（OCT）**
  - 出典: [S4] Box 4 / 引用: "A relative stent expansion of >80% (MSA divided by average reference lumen area) should be obtained in routine clinical practice." / 確度: 高
  - 出典: [S4] Box 4 / 引用: "An MSA of >5.5 mm2 by IVUS and > 4.5 mm2 by OCT should be achieved in non-left main lesions." / 確度: 高
  - 90% は達成できないことが多く、80% が妥当と判断した: [S4] "this expert group believes that the cut-off >80% for the MSA (relative to average reference lumen area) appears to be a reasonable approach" / 確度: 高
  - MSA が遠位参照内腔面積を超えるとイベント率が低い: [S4] "MSA greater than the distal reference lumen area was associated with a very low adverse event rate (1.5% within 1 year)" / 確度: 高
- **CVIT 2025: 拡張不良は通常「参照の 80% 未満」または「MSA < 5.0 または 5.5 mm²」で定義される**
  - 出典: [S1]「Stent measurements」 / 引用: "defined by stent expansion < 80% of the reference vessels or a single cut-off value of minimum stent area (e.g., < 5.0 or 5.5 mm2)" / 確度: 高
- **CVIT ACS 2026 の推奨: EAPCI と同じ（> 80%、IVUS > 5.5 mm²、OCT > 4.5 mm²）**
  - 出典: [S22] Recommendations / 引用: "A relative stent expansion of > 80% (MSA divided by average reference lumen area), and an MSA of > 5.5 mm2 by IVUS … should be achieved." / 確度: 高
- **ULTIMATE: 次の3条件をすべて満たすこと**
  - ① ステント部の MLA > 5.0 mm²、または遠位参照 MLA の 90%
  - ② ステント端から 5 mm の PB < 50%
  - ③ 中膜に及ぶ長さ 3 mm 超のエッジ解離がない
  - 出典: [S10]（3年報告） / 引用: "minimal luminal area (MLA) in the stented segment >5.0 mm2 or 90% of the MLA at the distal reference segments" / 確度: 高
  - 出典: [S10] / 引用: "no edge dissection involving the media with length longer than 3 mm" / 確度: 高
  - 3条件の達成率は 53%（[S14] Table 6） / 確度: 中
- **IVUS-ACS: ① MSA > 5.0 mm² または遠位参照 MLA の 90%、② ステント端から 5 mm の PB < 55%、③ Type B を超えるエッジ解離がない**
  - 出典: [S11] NCT03971500 / 引用: "the minimal stent area (MSA) in the stented segment is >5.0 mm^2, or 90% of the MLA at the distal reference segments" / 確度: 高
  - 出典: [S11] / 引用: "absence of >Type B edge dissection" / 確度: 高
- **IVUS-XPL: MSA ≥ 遠位参照内腔面積（100%）**
  - 出典: [S14] Table 6/7（JAMA 本文は入手できず） / 引用: "MSA ≥100% of the distal RLA" / 確度: 中
- **OPTIVUS（日本の多施設研究）: ステント長 ≥ 28 mm なら MSA > 遠位参照内腔面積、< 28 mm なら MSA > 0.8 × 平均参照内腔面積（非LM）**
  - 出典: [S12] Methods（CVIT 2025 [S1] にも同じ記載） / 引用: "MSA > the distal reference lumen area if the stent length ≥28 mm, and MSA >0.8 × average reference lumen area…" / 確度: 高
  - 基準の根拠は IVUS-XPL と EAPCI のコンセンサス。全ステント病変で基準を満たしたのは 40.1%（[S12]） / 確度: 高
- **RENOVATE-COMPLEX-PCI: 非LM の MSA > 5.5 mm²（IVUS）/ > 4.5 mm²（OCT）、MSA > 平均参照内腔の 80%**
  - 出典: [S13]（研究グループ自身の副次解析） / 引用: "minimum stent area (MSA) greater than 5.5 mm2 on IVUS or greater than 4.5 mm2 on OCT for non–left main stenosis" / 確度: 高
  - 出典: [S13] / 引用: "MSA greater than 80% of average reference lumen area" / 確度: 高
  - 食い違い: [S14] Table 7 は "MSA ≥90% of mean RLA" と書いている / 確度: 中。NEJM のプロトコル原文は入手できず（要確認）
- **OCTIVUS: MSA ≥ 平均参照内腔の 80%**（[S14] Table 7） / 確度: 中
- **ILUMIEN IV（OCT）: ステントの近位・遠位セグメントそれぞれで、最寄りの参照部の 90% 以上**
  - 出典: [S6] / 引用: "an MSA of at least 90% in both the proximal and distal segments of the stent relative to the closest reference segment" / 確度: 高（OCT）
  - 拡張率の定義: [S7] "Minimal stent expansion is defined as the minimal stent area divided by the average of proximal and distal reference lumen areas × 100." / 確度: 高
- **ILUMIEN III（OCT）: ステントの近位半分・遠位半分それぞれで、各参照部の 90% 以上**
  - 出典: [S4]（EAPCI による要約。Lancet の本文は入手できず） / 引用: "Post-dilatation was required to achieve a stent expansion of at least 90% in both the proximal and distal halves of the stent" / 確度: 高
- **DKCRUSH VIII（分岐部）の非LM 基準**: 側枝・遠位 MV の MLA > 5.0 mm²、近位 MV > 6.0 mm²、または遠位参照 MLA の 90% 超。PB < 55%、中膜に及ぶ 3 mm 超の解離がない
  - 出典: [S30] PCR の学会報道 / 確度: 中（[S5] Table 3 の "≥ 90% distal reference lumen" と一部一致）
- **MUSIC（1998、BMS の時代）: 完全な圧着、MLA が平均参照内腔の 90% 以上または最小参照内腔の 100% 以上（MLA > 9.0 mm² なら 80%／90%）、対称な拡張**
  - 出典: [S21] Nagaraja 2020 Table 2（Web 取得ツール経由の引用） / 引用: "MLA≥90% of the average reference lumen area or ≥100% of the lumen area of the reference segment with the lowest lumen area" / 確度: 中（二次情報）
  - 対称性の数値（最小径/最大径 ≥ 0.7）は、他の二次資料でしか確認できていない / 確度: 低
- **絶対値の歴史的根拠: MSA 5.5 mm² と長さ 40 mm が再狭窄の有無を最もよく分けた（SES）**: [S19] / 確度: 高

### 5-2. 左主幹部（LM）
- **Kang 2011（SES、韓国の 403例）: 区域別の MSA 閾値は LCx 入口 5.0、LAD 入口 6.3、POC 7.2、POC より近位の LM 8.2 mm²**
  - 出典: [S16] / 引用: "The MSA cutoffs that best predicted ISR on a segmental basis were 5.0 mm(2) (ostial LCX ISR), 6.3 mm(2) (ostial LAD ISR), 7.2 mm(2)… and 8.2 mm(2)" / 確度: 高
  - 注: 「5.0/6.0/7.0/8.0」は、2026 LM コンセンサスが "5-6-7-8 criteria" と呼ぶ簡略形。原著の数値は上のとおり。
- **2026 LM コンセンサス: 5-6-7-8 は欧米の試験で疑問視されている。目標 MSA は、参照血管に応じて幅を持たせて示す（Figure 6）**
  - 出典: [S5] / 引用: "Recent trials recruiting Western patients have challenged the historical 5-6-7-8 criteria (Cx-LAD-bifurcation-LM lumen areas), defined in a Korean population" / 確度: 高
  - 欧米の LM MSA の実績値: EXCEL 9.9 ± 2.3 mm²、NOBLE 12.5 ± 3.0 mm²（[S5] 本文・Table 4） / 確度: 高
  - 韓国の LM 2ステント研究: LCx 入口 5.7 mm²、LAD 入口 8.3 mm²（[S5] "The ostial LAD MSA cutoff was 8.3 mm2"） / 確度: 高
  - Figure 6 の数値の幅は本文に書かれておらず、確認できていない / 確度: 低（要確認）
- **EAPCI 2018・RENOVATE: 遠位 LM > 7 mm²、近位 LM > 8 mm²**
  - 出典: [S4] / 引用: "For LM lesions, cut-offs values are higher (e.g. >7 mm2 for distal LM and >8 mm2 for proximal left main by IVUS)." / 確度: 高
  - 出典: [S13] / 引用: "an absolute MSA greater than 7 mm2 for distal left main and greater than 8 mm2 for proximal left main" / 確度: 高
- **IVUS-ACS・DKCRUSH VIII: LM ≥ 10、LAD 入口・近位 ≥ 7、LCx 入口・近位 ≥ 6 mm²**
  - 出典: [S5] Table 3（DK-Crush VIII）: "Absolute MSA criteria LM ≥10 mm2 … LAD ≥7 mm2 Cx ≥6 mm2" / 確度: 高
  - IVUS-ACS は [S14] Table 6（LM > 10、LAD > 7、LCx > 6。表には LAD の重複誤記がある） / 確度: 中
- **LM の相対拡張は 80〜90%。de la Torre Hernandez のプロトコルは近位 LM 参照内腔の 90% 超（テーパーなら 80%、びまん性病変なら最小血管面積の 90%）**
  - 出典: [S5]・Table 3 / 引用: "Contemporary studies of ICI-guided LM PCI have adopted 80–90% relative expansion as appropriate criteria for optimization" / 確度: 高
- **2ステント後の LCx の MSA は 6〜7 mm² が許容の目安**
  - 出典: [S5] / 引用: "to achieve an acceptable MSA (circumflex MSA 6–7 mm2)" / 確度: 高
- **拡張の評価は、ステント全長と両端 5 mm を含めて行う**
  - 出典: [S5] / 引用: "Stent expansion requires quantitative assessment of the entire stent segment, including regions 5 mm proximal and distal to the stent." / 確度: 高
- **SCAI の教育記事: LM は 8 mm²**（[S27]） / 確度: 中

### 5-3. エッジ解離
- **EAPCI 2018 が挙げるリスク因子**: [S4] Box 4 "extensive lateral (>60°), and longitudinal extension (>2 mm), involvement of deeper layers (medial or adventitia) and localization distal to the stent increase the risk" / 確度: 高
- **2026 LM コンセンサス（この条件なら追加ステントが妥当）**: [S5] "with an arc extending >60°, extensive vessel injury, with extension into or beyond the media and a longitudinal extension of >3 mm" / 確度: 高
- **ILUMIEN IV（≥ 60° かつ ≥ 3 mm を主要解離とし、追加 DES を推奨）**: [S6] "major edge dissection, defined as ≥60° of the circumference of the vessel at the site of dissection and ≥3 mm in length" / 確度: 高（OCT）
- **ILUMIEN III（≥ 60° および/または ≥ 3 mm を major とした。解離部の内腔が参照の 90% 未満なら追加ステントを検討）**: [S22] "when the intra-dissection lumen area is < 90% of the respective reference area, additional stent implantation was considered" / 確度: 高
- **RENOVATE**: ステント端から 5 mm 以内、中膜に及び、≥ 60° および/または ≥ 3 mm（[S13]） / 確度: 高
- **ULTIMATE**: 中膜に及ぶ 3 mm 超の解離がない（[S10]） / 確度: 高
- **IVUS-ACS**: Type B を超える解離がない（[S11]） / 確度: 高
- **OCTIVUS**: ≤ 60°・≤ 2 mm（[S14]） / 確度: 中

### 5-4. 圧着不良
- **EAPCI 2018（OCT 由来。前向きの検証が必要と明記）**: [S4] Box 4 "Acute malapposition of <0.4 mm with longitudinal extension <1 mm … should not be corrected" / 確度: 高
- **2026 LM コンセンサス**: [S5] "minor malapposed segments need not be corrected (<400 μm) but larger segments of malapposition (>400 μm with longitudinal extent >1 mm) should be corrected" / 確度: 高
- **CVIT ACS 2026**: [S22] "Acute incomplete stent apposition with a distance of ≤ 250 micron is likely to be resolved at follow-up." / 確度: 高
  - 同じ箇所の続き（2026-12-03 追記）: 距離が 250 μm を超えるときは、追加の後拡張を考慮する。[S22] "Additional post-dilatation is considered when malapposition distance is > 250 micron" / 確度: 高（ACS の文脈）
- **RENOVATE の major 圧着不良**: 距離 0.4 mm 以上かつ長さ 1 mm 超（[S13]） / 確度: 高
- **IVUS は OCT より圧着不良を見つけにくい**: [S4] "Malapposition can be more reliably detected by OCT compared with IVUS" / 確度: 高

### 5-5. 対称性・偏心
- [S1] ステントの対称性（symmetry）= (最大径 − 最小径)/最大径 / 確度: 高
- [S5] 偏心 = 最小径/最大径で、0.80 未満なら有意。DK-Crush VIII は symmetry index > 0.8 を基準にしている / 確度: 高
- 注: 同じ「対称性」でも式の向きが逆になっている。アプリでは式を画面に明示すること（実装上の注意）。

### 5-6. 参照部に残った病変（OCT）
- [S6] ILUMIEN IV: ステント端から 5 mm の参照部に MLA < 4.5 mm² の限局病変があれば、追加の DES を入れる（解剖学的に無理な場合を除く） / 確度: 高（OCT）

## 6. 基本の定義と計算式（主に CVIT 2025 [S1]）

| 項目 | 定義・式 | 原文引用 | 確度 |
|---|---|---|---|
| 内腔面積 | 内腔境界（内膜の leading edge）で囲まれた面積 | "Lumen area: the area bounded by the luminal border" | 高 |
| EEM 面積 | 外膜の leading edge（中膜と外膜の境界）で囲まれた面積 | "EEM area: the area bounded by the leading edge of adventitia" | 高 |
| プラーク＋中膜面積 | EEM 面積 − 内腔面積 | "Plaque plus media area: the EEM area – the lumen area" | 高 |
| plaque burden | (EEM − 内腔)/EEM | "Plaque burden: plaque plus media area divided by the EEM area." | 高 |
| 面積狭窄率 | (参照内腔面積 − MLA)/参照内腔面積。参照の種別を明示する | "Lumen area stenosis: [(reference lumen area – minimum lumen area [MLA])/reference lumen area]." | 高 |
| 最小径・最大径 | 血管（内腔・ステント）の中心を通る最短径・最長径。カテーテルの中心ではない | "measurements should bisect the geometric center of the vessel rather than the center of the IVUS catheter" | 高 |
| 平均参照内腔面積 | (近位 + 遠位)/2 | [S12] "average reference lumen area = [proximal reference lumen area + distal reference lumen area]/2" | 高 |
| ステント拡張 | MSA/事前に決めた参照面積 | "the minimum stent area compared to the predefined reference area (proximal, distal, largest, or average)" | 高 |
| 内腔の偏心 | 原文は「(最大内腔径 − 最小ステント径)/最大内腔径」 | "(maximum lumen diameter – minimum stent diameter)/maximum lumen diameter" | 要確認（"stent" は誤記の可能性） |

- **平均径**: EAPCI は「直交2方向の EEM 径の平均」としている [S4]。CVIT は最小径と最大径しか定義しておらず、(最小径 + 最大径)/2 を平均径とする明文は見つからなかった / 確度: 低（要確認）
- **面積から等価円の直径への換算**: d = 2√(A/π)（幾何学の式）。2026 LM コンセンサスは、後拡張バルーンの検討に "equivalent lumen diameter" を使っている [S5]。ステント径の決定に等価円直径を使うと明記した一次資料は見つからなかった / 確度: 低（要確認）。なお計算上、断面が楕円なら等価円直径は (最小径 + 最大径)/2 以下になる（幾何学的な性質で、臨床の根拠ではない）。
- **Finet 則（参照径の推定）**: [S5] では、OCTOBER で EEM が見えないときの代わりに "DLM = 2/3(DLAD + DCx)" を使った / 確度: 高（推定法として）
- **OCT と IVUS の計測値の違い**: OCT の MLA は IVUS より約10%小さい [S4] / 確度: 高

## 7. ガイドラインでの位置づけ
- **ESC 2024 慢性冠症候群**: 解剖学的に複雑な病変（特に LM、真の分岐部、長い病変）の PCI では、IVUS か OCT によるガイドを推奨（Class I、LoE A）
  - 出典: [S1] Introduction / 引用: "strongly recommend intracoronary imaging guidance by IVUS or OCT in PCI on anatomically complex lesions (Class I, Level of evidence A)"
  - 出典: [S25] PCR の報道 / 引用: "in particular left main stem, true bifurcations and long lesions (IA)"
  - 確度: 中（ESC の原文は入手できなかったが、2つの資料が一致）
- **ESC 2023 ACS**: ACS での IVUS/OCT ガイドは IIa（LoE A）。[S14] Table 1 / 確度: 中
- **ACC/AHA/SCAI 2021 冠血行再建**: ステント留置時の IVUS は Class 2a（特に LM と複雑病変）。[S27]。[S14] Table 1 では LoE は B 系 / 確度: 中（LoE は要確認）
- **2025 ACC/AHA/ACEP/NAEMSP/SCAI ACS**: PCI ガイドとしての血管内イメージングが Class 1 になった。[S26] の ACC 解説 "intravascular imaging to guide the PCI procedure is now a class 1 recommendation." / 確度: 中（対象病変の文言と LoE は要確認）
- **JCS/JSCVS 2018 安定冠動脈疾患の血行再建（英語版 Circ J 2022）Table 52**:
  - 複雑病変（LMCA、CTO、びまん性病変）で IVUS を推奨: I/A
  - ステント留置の最適化: IIa/B
  - 入口部・分岐部・石灰化病変: IIa/C
  - ステント血栓症・再狭窄の減少: IIa/C
  - MLA や PB で PCI の適応を決めること: III/C
  - 出典: [S23] Table 52 / 引用: "IVUS is recommended in complex disease such as LMCA disease, CTO, and diffuse lesions" / 確度: 高
- **JCS 2022 フォーカスアップデート**: PCI 中のイメージングガイドの推奨は見当たらない（イメージングから求める FFR の記述だけ）。[S24] / 確度: 高。2025〜2026年の JCS 新版は検索で見つからなかった（要確認）
- **CVIT ACS 2026**: [S22] "IVUS or OCT should be used to guide optimal PCI." / 確度: 高。日本では保険償還があり、ほとんどの PCI でイメージングを使っている（[S1][S22]）。

## 8. 2025〜2026年の新しい資料・試験
- **CVIT 2025 IVUS [S1]**: 2023年版から増えたのは臨床エビデンスの節。参照部と拡張不良の定義文は 2021/2023/2025年版で同じであることを確認した。
- **EAPCI/EBC 左主幹部コンセンサス（EHJ 2026、オンライン公開 2026-05-15）[S5]**: ランディング PB < 50%、前拡張は 0.5 mm 小さく、相対拡張 80〜90%、5-6-7-8 への疑問、解離と圧着不良の閾値を示した。
- **CVIT ACS 2026 [S22]**: 拡張 > 80%、MSA > 5.5 mm²（IVUS）、圧着不良 ≤ 250 μm は自然に解消する見込みで、> 250 μm なら追加の後拡張を考慮（後半は 2026-12-03 追記）。
- **IVUS-CHIP（NEJM 2026、複雑で高リスクの PCI、2,020例）[S28]**: TVF は 13.9% 対 11.1%、HR 1.25（0.97–1.60）、P = 0.08。有意差なし。
- **OPTIMAL（NEJM 2026、非保護 LM、806例）[S29]**: 33.7% 対 30.9%、HR 1.11（0.87–1.42）、P = 0.40。有意差なし。IVUS 群で、留置後の IVUS を受けて最適化を追加したのは 29.3%（[S5]）。
- **DKCRUSH VIII（JACC 2026、複雑な分岐部）[S30]**: 1年 TVF は 6.1% 対 14.7%、HR 0.40（0.23–0.71）、P = 0.002。IVUS ガイドが有効（数値は学会報道による。確度: 中）。
- **見つからなかったもの**: IMPROVE 試験の結果、サイジング規則を含む SCAI の expert consensus。

## 9. 資料どうしの食い違い（どれが正しいかは決めていない）

| 項目 | 資料A | 資料B 以降 | 新しさ・権威 |
|---|---|---|---|
| EEM からの切り下げ幅 | 最寄りの使えるステント径へ（通常 0.25 mm 刻み）[S4][S6] | 少なくとも 0.5 mm 切り下げ [S15]／0.8 × EEM（ULTIMATE）[S14] | A はコンセンサス（2018）と RCT プロトコル（2021）。B は二次的な記述 |
| EAPCI の例示 | 規則は「最寄りの 0.25 mm 刻みへ切り下げ」 | 例示は 3.76→3.5 mm（規則どおりなら 3.75 mm） | 同じ文書の中で合わない。原文に説明なし |
| 相対拡張の閾値 | 平均参照の > 80%（EAPCI 2018、CVIT ACS 2026、RENOVATE [S13]、OCTIVUS [S14]） | 90%（ULTIMATE・IVUS-ACS は遠位参照、ILUMIEN III/IV は最寄りの参照）／遠位参照の 100%（IVUS-XPL、OPTIVUS のステント長 ≥ 28 mm） | どれも一次資料だが、基準にする参照部が違う |
| 非LM の絶対 MSA | > 5.5 mm²（EAPCI、RENOVATE、CVIT ACS 2026） | > 5.0 mm²（ULTIMATE、IVUS-ACS、DKCRUSH VIII の側枝・遠位 MV）、> 6.0 mm²（DKCRUSH VIII の近位 MV） | CVIT 2025 は「5.0 または 5.5」と併記 |
| ランディング PB | < 50%（EAPCI、LM 2026、ULTIMATE、Morino） | < 55%（IVUS-ACS、DKCRUSH VIII、Kang 2013）／< 40%（LM の一部プロトコル） | 最新の 2026 LM コンセンサスは < 50% |
| エッジ解離 | > 60°・> 2 mm（EAPCI のリスク因子） | ≥ 60° かつ ≥ 3 mm（ILUMIEN IV）、≥ 60° および/または ≥ 3 mm（ILUMIEN III、RENOVATE）、中膜に及ぶ > 3 mm（ULTIMATE、DKCRUSH VIII）、≤ 60°・≤ 2 mm（OCTIVUS、二次情報） | 2026 LM は > 60°・中膜以深・> 3 mm |
| 圧着不良 | < 0.4 mm かつ < 1 mm なら是正不要（EAPCI、LM 2026） | ≤ 250 μm は自然に解消する見込み、> 250 μm なら追加の後拡張を考慮（CVIT ACS 2026） | どちらも OCT 由来の閾値 |
| LM の MSA | 5.0/6.3/7.2/8.2 mm²（Kang 2011） | > 7/> 8（EAPCI 2018、RENOVATE）、≥ 10/≥ 7/≥ 6（IVUS-ACS、DKCRUSH VIII）、5.7/8.3（2ステント、Kim 2024） | 最新は 2026 LM コンセンサスで、5-6-7-8 に疑問を示した |
| プルバックの開始位置 | 関心部位から ≥ 10 mm 遠位（CVIT 2025） | 病変から ≥ 20 mm 遠位（EAPCI 2018） | CVIT の方が新しい |
| EEM を計測してよいか | 石灰化 > 90° なら EEM を計測しない（CVIT、面積の計測） | EEM が約180°見えれば1方向の径で可（EAPCI、径の計測） | 対象が面積と径で異なる |
| RENOVATE の相対拡張 | > 80%（研究グループ自身の副次解析 [S13]） | ≥ 90%（総説の表 [S14]） | 研究グループ側の方が一次資料に近い。NEJM プロトコルは未確認 |
| 対称性の式 | (最大 − 最小)/最大（CVIT） | 最小/最大 < 0.80 で有意（LM 2026）、symmetry index > 0.8（DK-Crush VIII） | 用語と式の向きが違う |
| ガイドラインの推奨度 | ESC 2024 CCS: I/A（複雑病変） | ACC/AHA/SCAI 2021: 2a、2025 ACC/AHA ACS: 1、JCS 2018: I/A（複雑病変）・IIa/B（最適化） | ESC 2024 と ACC/AHA 2025 が新しい |
| 臨床試験の結果 | ULTIMATE、IVUS-XPL、IVUS-ACS、RENOVATE、DKCRUSH VIII（有効） | IVUS-CHIP、OPTIMAL（2026、有意差なし） | 2026年の2試験が最新 |

## 10. アプリに実装できる規則の一覧
既定値にどの規則を使うかは臨床側（医師）の判断。アプリでは採用した規則名と出典を画面に出すことを想定している。

| 規則名 | 入力 | 計算式・閾値 | 出典 | 確度 |
|---|---|---|---|---|
| plaque burden | EEM 面積、内腔面積 | PB(%) = (EEM − 内腔)/EEM × 100 | [S1] | 高 |
| プラーク＋中膜面積 | 同上 | EEM − 内腔 | [S1] | 高 |
| 平均参照内腔面積 | 近位 RLA、遠位 RLA | (近位 + 遠位)/2 | [S1][S12] | 高 |
| 面積狭窄率 | 参照内腔面積（種別を明示）、MLA | (参照 − MLA)/参照 × 100 | [S1] | 高 |
| ステント拡張率 | MSA、参照面積（種別を明示） | MSA/参照 × 100（ILUMIEN IV は参照 = 平均 RLA） | [S1][S7] | 高 |
| 1病変か2病変か | 病変同士の間隔 | 5 mm 未満なら1病変 | [S1] | 高 |
| 径・EEM 法 | 遠位参照の平均 EEM 径（直交2方向。約180°しか見えなければ1方向）、使うステントの径リスト | 平均 EEM 以下で最大の使えるステント径へ切り下げ（通常 0.25 mm 刻み） | [S4] Box 3、[S6] | 高（[S6] は OCT） |
| 径・内腔法 | 遠位参照の平均内腔径 | 次の使えるステント径へ切り上げ（0〜0.25 mm） | [S4] Box 3、[S6] | 高 |
| EEM 法を使えないとき | 参照部の石灰化の弧、側枝 | 石灰化 > 90° または大きな側枝の起始部なら EEM を計測しない → 内腔法へ | [S1] | 高 |
| LM でプラークが強い参照部 | 参照部の PB | 有意なプラークがあれば内腔法を使う | [S5] | 高（LM） |
| 変法: EEM から 0.5 mm 以上切り下げ | 参照の EEM 径 | EEM − 0.5 mm 以下の径 | [S15] | 中 |
| 変法: ULTIMATE | 遠位参照の EEM 径または内腔径 | 0.8 × EEM、または内腔に 1:1 | [S14] | 中（二次情報） |
| ランディングゾーン | 候補部位の PB | PB < 50%（別の閾値は < 55%） | [S4][S5][S10][S18]／[S11][S17] | 高 |
| ステント長 | 遠位・近位参照の位置（モーター式プルバック） | 遠位参照〜近位参照の距離（秒 × 速度）。手動プルバックでは計測不可。マージンは出典なし | [S1][S6] | 高（マージンは要確認） |
| 長さの誤差の表示 | — | 心周期で長軸方向に最大 5 mm 動く | [S1] | 高 |
| 分岐部 MV ステント | 遠位 MV 径 | 1:1。長さは近位 MV を最短 POT バルーン長（6〜8 mm）以上カバー | [S8] | 高 |
| POT バルーン | 近位 MV 径 | 1:1。遠位肩をカリナ直前に置く | [S8] | 高（径の計測法は未規定） |
| KBI バルーン | 遠位 MV 径、SB 径 | MV は遠位 MV に 1:1、SB は SB に 1:1（NC 推奨） | [S8] | 高 |
| NC 後拡張（セグメント別） | 近位・遠位参照の EEM 径または内腔径 | 各セグメントを、その側の参照の EEM（切り下げ）か内腔（切り上げ）で NC 径を選ぶ | [S6] | 高（OCT 試験） |
| 前拡張（LM） | 参照の内腔径または血管径 | 0.5 mm 小さく（有意なプラークあり→内腔径、なし→血管径） | [S5] | 高（LM） |
| 拡張基準（EAPCI） | MSA、平均 RLA | MSA/平均 RLA > 80%、かつ非LM の MSA > 5.5 mm²（IVUS）/ > 4.5 mm²（OCT） | [S4][S22][S13] | 高 |
| 拡張基準（ULTIMATE） | MSA、遠位 RLA、端部 PB、解離 | MSA > 5.0 mm² または遠位の ≥ 90%、端 5 mm の PB < 50%、中膜に及ぶ > 3 mm の解離なし | [S10] | 高 |
| 拡張基準（IVUS-ACS） | 同上 | > 5.0 mm² または遠位の 90%、端 5 mm の PB < 55%、Type B を超える解離なし | [S11] | 高 |
| 拡張基準（OPTIVUS、日本） | MSA、遠位 RLA・平均 RLA、ステント長 | 長さ ≥ 28 mm: MSA > 遠位 RLA、< 28 mm: MSA > 0.8 × 平均 RLA（非LM） | [S12][S1] | 高 |
| 拡張基準（ILUMIEN IV） | 近位・遠位セグメントの MSA、各参照の RLA | 各セグメントで最寄りの参照の ≥ 90%、端 5 mm の MLA ≥ 4.5 mm² | [S6] | 高（OCT） |
| 拡張基準（IVUS-XPL） | MSA、遠位 RLA | MSA ≥ 遠位 RLA | [S14][S4] | 中 |
| 拡張基準（MUSIC） | MSA、平均 RLA・最小 RLA | 平均の ≥ 90% または最小の ≥ 100%（MSA > 9.0 mm² なら 80%／90%）、完全な圧着、対称な拡張 | [S21] | 中（対称性 0.7 は要確認） |
| LM（Kang 2011） | 区域ごとの MSA | LCx 入口 5.0／LAD 入口 6.3／POC 7.2／LM 8.2 mm² | [S16] | 高（SES の時代・韓国のデータ。2026 年に疑問視） |
| LM（EAPCI 2018・RENOVATE） | LM の MSA | 遠位 LM > 7、近位 LM > 8 mm² | [S4][S13] | 高 |
| LM（IVUS-ACS・DKCRUSH VIII） | LM・LAD・LCx の MSA | LM ≥ 10、LAD ≥ 7、LCx ≥ 6 mm² | [S5] Table 3、[S14] | 高／中 |
| LM の相対拡張 | MSA、近位・遠位参照 | 80〜90%。テーパーのある LM は近位参照内腔の 80% | [S5] | 高 |
| エッジ解離（追加ステントを検討） | 弧、深さ、長さ | > 60°、中膜以深、> 3 mm（ILUMIEN IV は ≥ 60° かつ ≥ 3 mm） | [S5][S6] | 高 |
| 圧着不良 | 距離、長さ | < 0.4 mm かつ < 1 mm は是正不要。> 0.4 mm かつ > 1 mm は是正 | [S4][S5] | 高（OCT 由来） |
| 偏心 | ステントの最小径・最大径 | 最小/最大 < 0.80 で有意（CVIT の symmetry は (最大 − 最小)/最大） | [S5][S1] | 高 |
| Finet 則 | LAD 径、LCx 径 | D_LM = 2/3 × (D_LAD + D_LCx) | [S5] | 高（推定法として） |
| PRAVIO/AVIO | 後拡張バルーン径（ステント内の media-to-media 平均） | MSA ≥ バルーン断面積の 70% | [S20] | 高（AVIO 本試験の最終規則は要確認） |
| 等価円直径 | 面積 A | d = 2√(A/π) | 幾何学の式。[S5] は後拡張の検討に使う | 中（ステント径に使う根拠は要確認） |
| プルバック | — | 関心部位から ≥ 10 mm 遠位（CVIT）／病変から ≥ 20 mm 遠位（EAPCI）で開始 | [S1][S4] | 高（数値が不一致） |

## 11. 要確認事項
- **本文を入手できなかった一次資料**（出版社サイトが 403 などで取得を拒否）:
  - ACC 2001 [S31]（JACC）
  - ULTIMATE 1年報告（JACC）: 0.8 × EEM の規則の原文
  - IVUS-XPL（JAMA）
  - RENOVATE（NEJM のプロトコル。80% か 90% か）
  - OCTIVUS（Circulation）: IVUS/OCT 共通アルゴリズムの詳細
  - ILUMIEN III（Lancet）の付録: 内腔で決めるときの丸め方（径の決め方の本文は 2026-12-03 に確認。1-1）
  - IVUS-ACS（Lancet）: LM 基準の原文
  - OCTOBER のプロトコル（Am Heart J 2018）
  - ESC 2024 CCS と 2025 ACC/AHA ACS の推奨文言・LoE の原文
- **OPTIVUS の補足資料にある LM 基準**: 取得できなかった。
- **LM 2026 コンセンサスの Figure 6**: 目標 MSA の数値の幅は図にしかなく、本文から読めなかった。
- **MUSIC の対称性 0.7**: 原著で確認できていない。
- **計算の定義**: mid-wall の計算式、(最小径 + 最大径)/2 を平均径とする明文、等価円直径をステント径の決定に使う根拠は、いずれも見つかっていない。
- **CVIT の内腔偏心の式**: 原文に "minimum stent diameter" とあり、誤記の可能性がある。
- **各ステントの最大拡張径**: 02_デバイス情報.md で国内添文を調査済み。
- **両端のマージンの数値推奨**: 見つからなかった。
- **EBC の POT 径**: 近位 MV 径を EEM・内腔・QCA のどれで測るかが書かれていない。

## 12. 調べた範囲（見つからなかったものを含む）
- **全文を読めた資料**: CVIT 2021/2023/2025 IVUS、CVIT ACS 2026、EAPCI 2018（EuroIntervention 版）、EAPCI/EBC LM 2026、ILUMIEN IV デザイン論文、ILUMIEN IV の EHJ 論文（2024・2025）、EBC 第15回・第16回、ULTIMATE 3年報告、OPTIVUS、RENOVATE 副次解析（JAMA Netw Open）、JAHA 2022、JACC Asia 2024 総説、JCS/JSCVS 2018（英語版）、JCS 2022 フォーカスアップデート。2026-12-03 に ILUMIEN III（Lancet の本文）と ILUMIEN IV の試験計画書 [S33] を追加。
- **抄録だけ読めた資料**: ULTIMATE 1年報告、IVUS-XPL、Kang 2011/2013、Morino 2010、Hong 2006、PRAVIO、AVIO、MUSIC、RENOVATE、OCTIVUS とそのデザイン論文、IVUS-ACS とそのデザイン論文、IVUS-CHIP、OPTIMAL、ACC 2001。DKCRUSH VIII は書誌情報まで。
- **試験登録で確認**: ClinicalTrials.gov（ULTIMATE、IVUS-XPL、RENOVATE、OCTIVUS、ILUMIEN III/IV、OCTOBER、IVUS-ACS、DKCRUSH VIII）。プロトコル上の基準が書かれていたのは IVUS-ACS だけだった。
- **一次資料ではないもの**: 学会報道・教育記事（PCRonline の ESC 2024 と DKCRUSH VIII、ACC Journal Scan、SCAI QI Tip）。

## 出典一覧
- [S1] Saito Y, Kobayashi Y, Fujii K, et al. CVIT 2025 clinical expert consensus document on intravascular ultrasound. Cardiovasc Interv Ther. 2025;40(2):211–. doi:10.1007/s12928-025-01090-0. https://pmc.ncbi.nlm.nih.gov/articles/PMC11910423/
- [S2] Saito Y, et al. CVIT 2023 clinical expert consensus document on intravascular ultrasound. Cardiovasc Interv Ther. 2024;39:1–14. https://pmc.ncbi.nlm.nih.gov/articles/PMC10764584/
- [S3] Saito Y, et al. Clinical expert consensus document on intravascular ultrasound from the Japanese Association of Cardiovascular Intervention and Therapeutics (2021). Cardiovasc Interv Ther. 2022;37:40–51. https://pmc.ncbi.nlm.nih.gov/articles/PMC8789720/
- [S4] Räber L, Mintz GS, Koskinas KC, et al. Clinical use of intracoronary imaging. Part 1 (EAPCI expert consensus). EuroIntervention. 2018;14:656–677（Eur Heart J. 2018;39:3281–3300）. https://eurointervention.pcronline.com/article/clinical-use-of-intracoronary-imaging-part-1-guidance-and-optimization-of-coronary-interventions-an-expert-consensus-document-of-the-european-association-of-percutaneous-cardiovascular-interventions
- [S5] Johnson TW, Gonzalo N, de la Torre Hernandez JM, et al. Intracoronary imaging for left main PCI: a clinical consensus statement of the EAPCI of the ESC and the EBC. Eur Heart J. 2026;47(37):5247–5265. https://pmc.ncbi.nlm.nih.gov/articles/PMC13634641/
- [S6] Ali Z, Landmesser U, Karimi Galougahi K, et al. Design and rationale of ILUMIEN IV: OPTIMAL PCI. EuroIntervention. 2021;16(13):1092–1099. https://eurointervention.pcronline.com/article/optical-coherence-tomography-guided-coronary-stent-implantation-compared-to-angiography-a-multicenter-randomized-trial-in-pci-design-and-rationale-of-ilumien-iv-optimal-pci
- [S7] Landmesser U, Ali ZA, Maehara A, et al. OCT predictors of clinical outcomes after stent implantation: the ILUMIEN IV trial. Eur Heart J. 2024;45(43):4630–4643. https://pmc.ncbi.nlm.nih.gov/articles/PMC11560276/ （同じ規則の記載: Ali ZA, et al. Eur Heart J. 2025;46(32):3201–3210. https://pmc.ncbi.nlm.nih.gov/articles/PMC12369818/ ）
- [S8] Albiero R, Burzotta F, Lassen JF, et al. Treatment of coronary bifurcation lesions, part I (16th EBC consensus). EuroIntervention. 2022;18(5):e362–e376. https://eurointervention.pcronline.com/article/treatment-of-coronary-bifurcation-lesions-part-i-implanting-the-first-stent-in-the-provisional-pathway-the-16th-expert-consensus-document-of-the-european-bifurcation-club
- [S9] Burzotta F, et al. PCI for bifurcation coronary lesions: the 15th consensus document from the EBC. EuroIntervention. 2021;16:1307–1317. https://eurointervention.pcronline.com/article/percutaneouscoronaryinterventionforbifurcationcoronary-lesionsthe15thconsensus-document-from-the-european-bifurcation-club
- [S10] Gao XF, Ge Z, Kong XQ, et al. 3-Year Outcomes of the ULTIMATE Trial. JACC Cardiovasc Interv. 2021;14:247–257. https://doi.org/10.1016/j.jcin.2020.10.001 ／ Zhang J, et al. ULTIMATE. J Am Coll Cardiol. 2018;72:3126–3137. https://pubmed.ncbi.nlm.nih.gov/30261237/
- [S11] Li X, Ge Z, Kan J, et al. IVUS-ACS. Lancet. 2024;403:1855–1865. https://pubmed.ncbi.nlm.nih.gov/38604212/ ／ 試験登録 NCT03971500: https://clinicaltrials.gov/study/NCT03971500
- [S12] Yamamoto K, Shiomi H, Morimoto T, et al. Optimal IVUS-Guided PCI in Patients With Multivessel Disease (OPTIVUS-Complex PCI). JACC Asia. 2023;3(2):211–225. https://pmc.ncbi.nlm.nih.gov/articles/PMC10167516/
- [S13] Lee JM, et al. RENOVATE-COMPLEX-PCI. N Engl J Med. 2023;388:1668–1679. https://pubmed.ncbi.nlm.nih.gov/36876735/ ／ 基準の記載: Choi KH, Park TK, Song YB, et al. JAMA Netw Open. 2024;7(6):e2417613. https://pmc.ncbi.nlm.nih.gov/articles/PMC11197449/
- [S14] Kim Y, Kim JH, Hong SJ, et al. Widespread Use of Imaging-Guided PCI in Asia. JACC Asia. 2024;4(9):639–. Table 1・6・7. https://pmc.ncbi.nlm.nih.gov/articles/PMC11450943/
- [S15] Lee SY, Zhang JJ, Mintz GS, et al. Procedural Characteristics of IVUS-Guided PCI and Their Clinical Implications. J Am Heart Assoc. 2022;11(14):e025258. https://pmc.ncbi.nlm.nih.gov/articles/PMC9707812/
- [S16] Kang SJ, Ahn JM, Song H, et al. Comprehensive IVUS assessment of stent area … unprotected left main disease. Circ Cardiovasc Interv. 2011;4:562–569. https://pubmed.ncbi.nlm.nih.gov/22045969/
- [S17] Kang SJ, Cho YR, Park GM, et al. IVUS predictors for edge restenosis after newer generation DES implantation. Am J Cardiol. 2013;111:1408–1414. https://pubmed.ncbi.nlm.nih.gov/23433757/
- [S18] Morino Y, Tamiya S, Masuda N, et al. IVUS criteria for determination of optimal longitudinal positioning of sirolimus-eluting stents. Circ J. 2010;74:1609–1616. https://pubmed.ncbi.nlm.nih.gov/20534942/
- [S19] Hong MK, Mintz GS, Lee CW, et al. IVUS predictors of angiographic restenosis after sirolimus-eluting stent implantation. Eur Heart J. 2006;27:1305–1310. https://pubmed.ncbi.nlm.nih.gov/16682378/
- [S20] Gerber RT, Latib A, Ielasi A, et al. The PRAVIO study. Catheter Cardiovasc Interv. 2009;74:348–356. https://pubmed.ncbi.nlm.nih.gov/19213067/ ／ Chieffo A, et al. AVIO trial. Am Heart J. 2013;165:65–72. https://pubmed.ncbi.nlm.nih.gov/23237135/
- [S21] de Jaegere P, et al. MUSIC Study. Eur Heart J. 1998;19:1214–1223. https://pubmed.ncbi.nlm.nih.gov/9740343/ ／ 基準表: Nagaraja V, Kalra A, Puri R. Cardiovasc Diagn Ther. 2020;10:1429–1444, Table 2. https://pmc.ncbi.nlm.nih.gov/articles/PMC7666918/
- [S22] Ozaki Y, Tobe A, Onuma Y, et al. CVIT expert consensus document on primary PCI for ACS in 2026. Cardiovasc Interv Ther. 2026;41(2):209–. https://pmc.ncbi.nlm.nih.gov/articles/PMC13002680/
- [S23] Nakamura M, Yaku H, Ako J, et al. JCS/JSCVS 2018 Guideline on Revascularization of Stable Coronary Artery Disease. Circ J. 2022;86:477–588, Table 52. https://www.jstage.jst.go.jp/article/circj/86/3/86_CJ-20-1282/_pdf
- [S24] JCS 2022 Guideline Focused Update on Diagnosis and Treatment in Patients With Stable Coronary Artery Disease. https://www.j-circ.or.jp/cms/wp-content/uploads/2022/03/JCS2022_Nakano.pdf
- [S25] Vrints C, et al. 2024 ESC Guidelines for the management of chronic coronary syndromes. Eur Heart J. 2024;45:3415–3537. https://doi.org/10.1093/eurheartj/ehae177 （原文は入手できず）／ PCR の報道: https://www.pcronline.com/News/Congress-coverages/ESC/2024/ESC-CCS-Guidelines
- [S26] Rao SV, et al. 2025 ACC/AHA/ACEP/NAEMSP/SCAI Guideline for ACS. doi:10.1016/j.jacc.2024.11.009（原文は入手できず）／ ACC の解説: https://www.acc.org/Latest-in-Cardiology/Journal-Scans/2025/02/27/17/01/ACC-AHA-Issue-New-Acute-Coronary-Syndromes-Guideline
- [S27] Paul TK, Kerrigan JL, Bagai J. Practical Aspects of IVUS-Guided PCI（SCAI QI Tip, 2022）. https://scai.org/practical-aspects-ivus-guided-percutaneous-coronary-intervention
- [S28] Diletti R, et al. IVUS-Guided or Angiography-Guided Complex High-Risk PCI（IVUS-CHIP）. N Engl J Med. 2026;394:2200–2211. https://pubmed.ncbi.nlm.nih.gov/41911016/
- [S29] Testa L, et al. IVUS-Guided versus Angiography-Guided PCI in Unprotected Left Main Coronary Disease（OPTIMAL）. N Engl J Med. 2026;394:2189–2199. https://pubmed.ncbi.nlm.nih.gov/41911017/
- [S30] Gao X, Kan J, et al. DKCRUSH VIII. J Am Coll Cardiol. 2026;87:2080–2095. https://pubmed.ncbi.nlm.nih.gov/41914946/ ／ PCR の報道: https://www.pcronline.com/News/Congress-coverages/ACC/2026/IVUS-vs-angiography-guidance-in-complex-bifurcation-PCI
- [S31] Mintz GS, Nissen SE, Anderson WD, et al. ACC Clinical Expert Consensus Document on Standards for Acquisition, Measurement and Reporting of IVUS Studies. J Am Coll Cardiol. 2001;37:1478–1492. https://pubmed.ncbi.nlm.nih.gov/11300468/ （本文は入手できず）
- [S32] Ali ZA, et al. ILUMIEN III: OPTIMIZE PCI. Lancet. 2016;388:2618–2628. https://pubmed.ncbi.nlm.nih.gov/27806900/ （2026-12-03 に本文の Procedures・Results を確認。付録は未確認）
- [S33] ILUMIEN IV: OPTIMAL PCI. Clinical Investigation Plan（2022-10-06）6.5.3.4〜6.5.3.5. https://cdn.clinicaltrials.gov/large-docs/77/NCT03507777/Prot_000.pdf （2026-12-03 追記）
