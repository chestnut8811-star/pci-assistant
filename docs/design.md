# 設計書: ステント先生（IVUS ステントサイジング）

（2026-12-03 に「PCIアシスタント」から改名。15章）

作成日: 2026-12-02 ／ **AI 下書き・臨床未監修**

- 対応する要件定義書: `docs/requirements.md`
- 臨床内容の正: `docs/clinical-spec.md`（以下「臨床仕様」。章番号は臨床仕様のもの）
- この設計書は臨床の規則・数値・文言を新しく決めない。臨床仕様に書かれていない点は「9. 臨床仕様の未決事項と暫定扱い」に **暫定** として分けて書き、実装はその暫定扱いに従う（確定したら該当箇所だけ直す）。
- 図モジュールの担当（Codex）は「7. 図モジュールの仕様」と臨床仕様 10 章だけ読めば実装できる。7 章はほかの章を参照しない。

---

## 1. 技術スタック

| 区分 | 採用 | 理由 |
|------|------|------|
| 言語 / フレームワーク | HTML / CSS / 素の JavaScript（classic script、グローバル名前空間 `window.PCI`）。フレームワーク・実行時の外部ライブラリなし | 単一 HTML をダブルクリック（file://）で動かすため。ES Modules は file:// で CORS ブロックされ白画面になるので使わない |
| フォント・通信 | システムフォントのみ。CDN・外部フォント・解析タグ・外部通信なし | 要件（外部へ一切通信しない） |
| データ保存 | localStorage（`pciAssistant.v1.settings` と `pciAssistant.v1.draft` の2キー） | 設定と入力途中の値だけを端末内に保存する |
| ビルド | 自前の Node スクリプト `scripts/build.js`（npm の依存なし）。src の CSS/JS を1つの HTML に埋め込み、外部参照が残れば失敗させる | 要件 |
| テスト | Node 標準テストランナー。`/usr/local/bin/node --test "tests/*.test.js"`（v24.14.0 で確認） | npm install しない。node_modules を作らない |
| PWA | `manifest.webmanifest`・アイコン（ビルド時に Node で生成）・`sw.js`（ネットワーク優先）を dist に出す。HTTPS / localhost のときだけ働く | file:// では登録しない |
| 対象ブラウザ | iPhone Safari・Android Chrome の現行版、PC の Chrome / Edge / Safari。構文は ES2018 まで（`import` / `export` / トップレベル `await` は使わない） | |

テストコマンドの注意: 方針にあった `/usr/local/bin/node --test tests/` は Node v24.14.0 では `tests` を1つのモジュールとして読もうとして失敗する（`Cannot find module .../tests`、実機で確認）。この設計書ではすべて `"tests/*.test.js"` の形で書く。

---

## 2. ディレクトリ構成とビルド

```
ステント先生/
├── assets/icon-source.png        アプリアイコンの元画像（利用者の画像。2026-12-03 追加）
├── docs/                         要件・臨床仕様・設計（この文書）・調査資料
├── src/
│   ├── index.html                画面の骨組み。<link href="css/app.css"> と <script src="js/*.js"> を持つ（開発中はこのまま file:// で開ける）
│   ├── css/app.css
│   ├── js/
│   │   ├── data.js               PCI.data      臨床の定数・製品プリセット・注意文テンプレート・規則と出典ラベル（純粋）
│   │   ├── knowledge.js          PCI.knowledge 知識画面の文面と出典一覧（純粋なデータ）
│   │   ├── calc.js               PCI.calc      計算（純粋）
│   │   ├── diagram.js            PCI.diagram   SVG 生成（純粋。Codex が実装）
│   │   ├── store.js              PCI.store     保存・読み込みと検証
│   │   └── ui.js                 PCI.ui        DOM 操作・画面制御（唯一 DOM に触れる）
│   └── pwa/
│       ├── manifest.webmanifest
│       └── sw.js                 最後のタスクで追加
├── scripts/
│   ├── build.js                  ビルド＋外部参照の検査
│   ├── make-icons.js             PNG アイコンを元画像から Node 標準（zlib）だけで作る
│   └── serve.js                  dist を localhost で配信する確認用サーバ（Node 標準の http）
├── tests/
│   ├── data.test.js  knowledge.test.js  calc.test.js  diagram.test.js
│   ├── store.test.js  build.test.js  dist.test.js  sw.test.js
└── dist/                         ビルド成果物（手で編集しない）
    ├── index.html                ★最終成果物。これ1つで file:// で動く
    ├── manifest.webmanifest
    ├── sw.js
    └── icons/ icon-192.png  icon-512.png  apple-touch-icon.png  icon-maskable-512.png
```

### 2.1 モジュールの書き方（全 JS 共通）

```js
(function (root) {
  'use strict';
  var isNode = typeof module !== 'undefined' && module.exports;
  var data = isNode ? require('./data.js') : root.PCI.data;   // 依存があるモジュールだけ
  var api = { /* 公開する関数・定数 */ };
  if (typeof window !== 'undefined') { window.PCI = window.PCI || {}; window.PCI.calc = api; }   // ブラウザ: window.PCI.<名前>
  if (typeof module !== 'undefined' && module.exports) module.exports = api;                     // Node: require できる
})(typeof window !== 'undefined' ? window : this);
```

- `data.js` `knowledge.js` `calc.js` `diagram.js` は `document` / `window` / `localStorage` / 時刻 / 乱数に触れない。同じ入力に同じ結果を返す。
- `src/index.html` での読み込み順: `data.js` → `knowledge.js` → `calc.js` → `diagram.js` → `store.js` → `ui.js`。
- 依存関係: `calc` → `data`、`store` → `data`、`ui` → 全部。`diagram` と `knowledge` はどこにも依存しない。

### 2.2 ビルドの流れ（`/usr/local/bin/node scripts/build.js`）

1. `src/index.html` を読む。
2. ローカルの `<link rel="stylesheet" href="css/…">` を `<style>…</style>` に、`<script src="js/…"></script>` を `<script>…</script>` に、書かれた順のまま置き換える（classic script のまま。`type="module"` を付けない）。
3. 埋め込む中身のエスケープ: JS は `</script` → `<\/script`（大文字小文字を区別しない）と `<!--` → `<\!--`、CSS は `</style` → `<\/style`。
4. ビルド ID を作る: 埋め込んだ CSS と JS を連結した文字列の SHA-256 の先頭8桁（時刻は使わない。同じソースなら同じ dist になる）。HTML 中の `__PCI_BUILD_ID__` をビルド ID に置き換える。
5. `dist/index.html` を書き出す。
6. `src/pwa/manifest.webmanifest` を dist にコピーし、`scripts/make-icons.js` で `dist/icons/` に4つの PNG を生成する。
7. `src/pwa/sw.js` があれば、中の `__PCI_CACHE_VERSION__` を `<data.js の APP_VERSION>-<ビルド ID>` に置き換えて `dist/sw.js` に出す。なければ `PWA: sw.js なし` と標準出力に出して続ける（最後のタスクまではこの状態。`tests/sw.test.js` が存在を検査するので、入れ忘れはテストで落ちる）。
8. 検査（2.3）を実行し、違反が1つでもあれば違反の一覧を出して終了コード 1 で終わる。

アイコンは、単色の水色 `#7fdcff` を背景に、ピンク `#ff5676` のふっくらした心臓を描く。心臓には濃いピンク `#e93563` の影を1段付け、白 `#ffffff` のツヤを入れる。コーラル `#ff8c9d` で上部の血管と心臓表面の冠動脈を描き、白いカテーテルが大動脈側から冠動脈に沿って縞を2本入れた黄色 `#ffd650` の帯（ステント）へつながる。濃い紫 `#2e2248` の輪郭線は通常版の画像幅の 2.4%。縁は4倍の解像度で描いて滑らかにし、透過なしの 8 ビット RGB PNG を生成する。

| ファイル | 寸法 | 用途 |
|---|---|---|
| `icon-192.png` | 192×192 | manifest の通常アイコン（`any`）、HTML のアイコン参照 |
| `icon-512.png` | 512×512 | manifest の通常アイコン（`any`） |
| `apple-touch-icon.png` | 180×180 | iOS のホーム画面用（HTML から参照） |
| `icon-maskable-512.png` | 512×512 | Android のアダプティブアイコン用（`maskable`） |

通常版の図柄は中心から画像幅の 45% を半径とする円内に収める。maskable 版は図柄を通常版の 90% に縮小し、中心から画像幅の 40% を半径とする安全領域の外側を地色で塗る。4つのアイコンは Service Worker の事前キャッシュの対象とする。

`scripts/build.js` は `module.exports = { build, verifyHtml, verifyDist }` も公開する（テストから一時フォルダへビルドするため）。`build({ srcDir, outDir })` は `{ ok, buildId, violations: [{ rule, detail }] }` を返す。`srcDir/js/data.js` がなければ版は `'0.0.0'`、`data.js`・`knowledge.js` がなければ V6 の「表示専用 URL の集合」は SVG の名前空間だけとして扱う（小さなテスト用 src でも動くようにする）。

### 2.3 外部参照ゼロの検査（`verifyHtml` / `verifyDist`）

`dist/index.html` に対して次をすべて検査する。1件でも違反すればビルド失敗。

| # | 検査 | 合格の条件 |
|---|------|-----------|
| V1 | 静的な HTML の属性（`<script>`・`<style>` の中身を除いたタグ部分）の `src` `href` `srcset` `action` `formaction` `poster` `data` `xlink:href` `ping` `background` `manifest`（属性名の完全一致。`data-field` のような `data-…` は対象外） | 値が `#` で始まるか、許可リスト `manifest.webmanifest` / `icons/apple-touch-icon.png` / `icons/icon-192.png` と完全一致 |
| V2 | 禁止要素 | `<iframe` `<object` `<embed` `<base` `<frame` `<meta http-equiv="refresh"` がない。`<script` に `src` も `type="module"` もない |
| V3 | スクリプトの中身の禁止語（単語の境界つきで探す。`refetch(` などは対象外） | `fetch(` `XMLHttpRequest` `WebSocket` `EventSource` `sendBeacon` `importScripts` `import(` がない。`createElement(` の引数が `script` `img` `iframe` `link` `object` `embed` `audio` `video` `source` でない。属性の形の `src="` `src='` `srcset="` `srcset='`（`\"` で書いた形を含む）がない。`href=` は `href="#` の形だけ |
| V4 | Service Worker の登録 | `serviceWorker.register(` は 0 回か、あれば引数が文字列リテラル `'sw.js'` |
| V5 | `url(` と `@import`（ファイル全体） | `url(` の直後は `#` か `data:` だけ。`@import` がない |
| V6 | URL の文字列（ファイル全体から `https?://[^\s"'<>\\)]+` で拾う） | すべてが「表示専用 URL の集合」に入っている。集合 = SVG の名前空間 `http://www.w3.org/2000/svg` ＋ `PCI.knowledge.SOURCES[].urls` ＋ `PCI.data.PRODUCTS[].sources[].url` ＋ `PCI.data.NC_SOURCE.url`（検査時に src のモジュールを require して作る） |
| V7 | 置き換え漏れ | `__PCI_BUILD_ID__` が残っていない |

`verifyDist(outDir)` は加えて、manifest が JSON として読めて `start_url` と `scope` が `./`、アイコン4つが存在すること、`sw.js` があるなら `importScripts` と `https?://` と `__PCI_CACHE_VERSION__` を含まないことを検査する。

出典の URL は画面に **文字として** 出す（`<a href>` にしない）。V6 を機械的に通すため、`data.js` と `knowledge.js` の URL は連結せず完全な文字列リテラルで書く。

---

## 3. データモデル

### 3.1 入力状態 `InputState`（保存する形。値は入力された文字列のまま）

```js
{
  vessel: '' | 'RCA' | 'LMT' | 'LAD' | 'LCx',
  segment: '' | '1' … '15',            // vessel に対応する番号だけ（1.1）。vessel を変えて範囲外になったら '' に戻す
  sites: {
    prox: { lumen: { area: '', min: '', max: '' }, eem: { area: '', min: '', max: '' } },
    mla:  { lumen: {…}, eem: {…} },
    dist: { lumen: {…}, eem: {…} }
  },
  lesionLength: '',                    // 病変長 L (mm)
  mlaPosition: ''                      // 遠位参照部から MLA 部位までの距離 (mm)
}
```

- 欄のキー（`fieldKey`）: `'<site>.<boundary>.<item>'`（site = `prox|mla|dist`、boundary = `lumen|eem`、item = `area|min|max`）と `'lesionLength'` `'mlaPosition'`。全部で 20 欄。
- 個人を特定できる欄（氏名・ID・生年月日・日付）は持たない。

### 3.2 設定 `Settings`

```js
{
  productId: 'generic' | 'xience-skypoint' | 'synergy-xd' | 'synergy-megatron'
           | 'resolute-onyx' | 'ultimaster-nagomi' | 'orsiro-mission' | 'custom',   // 既定 'generic'
  sizingRule: 'eem' | 'lumen',         // 既定 'eem'
  marginMm: 0 … 10 の整数,              // 既定 0
  custom: null | Product               // 7.8 の検証を通ったカスタム製品。なければ null
}
```

### 3.3 製品 `Product`（プリセット・汎用・カスタム共通の形）

```js
{
  id: 'xience-skypoint',
  kind: 'generic' | 'preset' | 'custom',
  name: 'XIENCE Skypoint',             // 画面表示名（7章の見出しどおり）
  maker: 'アボット' | … | null,
  sizes: [ { d: 2.25, lengths: [8, 12, 15, 18, 23, 28, 33, 38], limit: 3.75 }, … ],   // 径の昇順。limit は拡張限界 mm、不明は null
  confidence: '確定' | '中' | '施設設定' | null,   // 7章の「確度」の語をそのまま。括弧書きは confidenceNote に
  confidenceNote: string | null,
  sources: [ { label: '添文 381005_30200BZX00320000_A_01_05（2024年1月 第4版）', url: 'https://www.pmda.go.jp/…' | null }, … ],
  notes: [ '48 mm は XIENCE Skypoint 48（別製品）。' ]
}
```

- 汎用: `sizes` は 6 径で `lengths: []`・`limit: null`。カスタム: 長さは全径共通なので各 `sizes[].lengths` に同じ配列を入れる。
- プリセット6製品の径・長さ・拡張限界・出典・確度・注記は臨床仕様 7.2〜7.7 の表を一字一句写す。PMDA の URL は `docs/research/02_デバイス情報.md` の 7 節にある完全な URL を使う。

### 3.4 保存（`PCI.store`）

| キー | 中身 | 保存のタイミング |
|---|---|---|
| `pciAssistant.v1.settings` | `Settings` の JSON | 設定を変えた直後（即時）。カスタム製品は「保存」ボタンで検証を通ったときだけ |
| `pciAssistant.v1.draft` | `InputState` の JSON | 入力のたびに 300 ms のデバウンスで保存。`visibilitychange`（hidden）と `pagehide` で未保存分を即時保存。「新規入力」でキーごと削除 |

読み込み時の検証（壊れた値・古い値・手で書き換えた値で落ちないこと）:

- JSON として読めない、オブジェクトでない → 既定値を使う（例外を外に出さない）。
- `sanitizeSettings`: `productId` が一覧にない → `'generic'`。`sizingRule` が不正 → `'eem'`。`marginMm` が 0〜10 の整数でない → `0`。`custom` は `PCI.data.normalizeCustomProduct` に通し、通らなければ `null`（そのとき `productId === 'custom'` なら `'generic'` に戻す）。
- `sanitizeDraft`: 既知のキーだけを取り出す。各欄は文字列で 16 文字以内のものだけ採用し、それ以外は `''`。`vessel`・`segment` は 3.1 の値だけ（組み合わせが合わなければ `segment` を `''`）。数値として正しいかは見ない（計算モジュールが E4 を出す）。
- localStorage が使えない（プライベートブラウズ・容量超過・例外）ときは、保存せずにメモリ上だけで動かし、設定画面に「この端末では入力を保存できません」と出す。

### 3.5 計算結果 `Result`（`PCI.calc.compute` の戻り値。UI と図がそのまま使う）

数値はすべて「表示・判定に使う丸め済みの値」（径 mm は小数第2位、面積 mm² は小数第2位、% は小数第1位、長さ mm は入力どおり）。求まらない値は `null`。

```js
Result = {
  vessel: '' | 'RCA' | 'LMT' | 'LAD' | 'LCx',
  fields: { [fieldKey]: { status: 'empty' | 'ok' | 'error', value: number | null } },     // 欄ごとの解析結果。'error' = E4 か E5
  sites: { prox: SiteResult, mla: SiteResult, dist: SiteResult },
  reference: {
    meanRla: number | null,                         // 平均 RLA（両参照部の内腔面積があるとき）
    stenosis: { value: number | null,               // 面積狭窄率 %
                refKind: 'mean' | 'prox' | 'dist' | null,
                refLabel: '平均 RLA' | '近位参照部の内腔面積' | '遠位参照部の内腔面積' | null,
                refArea: number | null }
  },
  product: { id, kind, name },                      // 選択中の製品
  proposal: {
    diameter: DiameterProposal,
    length: LengthProposal,
    limit: number | null,                           // 提案径の拡張限界（不明・提案なしは null）
    headline: string | null                         // '3.00 × 18 mm' / '3.00 mm × 必要長 18 mm 以上' / '径 3.00 mm' / null
  },
  nc: NcResult,                                     // 4章
  targets: TargetsResult,                           // 9章
  products: ProductRow[],                           // 8章（プリセット6製品＋カスタムがあれば1行）
  messages: Message[],                              // 6章。並びはエラー→注意→情報、同じ重大度の中は ID 番号順→部位は近位・MLA・遠位の順
  notes: Note[],                                    // 常時表示の補足文（3.3・5章）
  diagram: DiagramModel                             // 7章の入力モデルそのもの
}

SiteResult = {
  key: 'prox' | 'mla' | 'dist',
  label: '近位参照部' | 'MLA 部位' | '遠位参照部',
  invalid: boolean,                                 // E1 か E2 がある（図は「入力エラー」と出す）
  lumen: BoundaryResult, eem: BoundaryResult,
  plaqueMediaArea: number | null,                   // EEM 面積 − 内腔面積
  pb: number | null                                 // plaque burden %
}

BoundaryResult = {
  area: number | null, min: number | null, max: number | null,   // 使える入力値（エラーの欄は null）
  meanDiameter: number | null,                      // 2.2 の平均径
  method: 'minmax' | 'single' | 'area' | null,
  methodLabel: '径（最小・最大の平均）' | '径（1方向）' | '面積から換算（要確認）' | null
}

DiameterProposal = {
  status: 'ok' | 'none',
  value: number | null,                             // 提案径 mm
  ruleRequested: 'eem' | 'lumen',
  ruleUsed: 'eem' | 'lumen' | null,                 // EEM がなく内腔に切り替えたら 'lumen'（I2）
  ruleLabel: 'EEM 基準' | '内腔基準' | null,
  basisValue: number | null,                        // 使った遠位参照部の平均径
  roundDir: 'down' | 'up' | null,
  capped: boolean,                                  // ラインナップの最大径で頭打ち
  roundUpDelta: number | null,                      // 内腔基準の切り上げ幅（提案径 − 平均内腔径）
  text: string | null,                              // 例 '3.00 mm（遠位参照部の平均 EEM 径 3.21 mm を切り下げ）'
  reasonNone: string | null,                        // 例 '遠位参照部の内腔または EEM を入力してください'
  candidates: number[],                             // 使った径のリスト
  source: SourceInfo
}

LengthProposal = {
  status: 'ok' | 'required-only' | 'no-fit' | 'none',   // 'required-only' = 汎用、または径が未確定
  lesionLength: number | null, marginMm: number,
  required: number | null,                          // 必要長 = L + マージン
  value: number | null,                             // 選んだ長さ（status 'ok' のときだけ）
  surplus: number | null,                           // 選んだ長さ − 必要長
  maxAvailable: number | null,                      // この径の最長（W7 用）
  text: string | null,                              // 例 '18 mm' / '必要長 18 mm 以上'
  source: SourceInfo
}

NcResult = {
  list: number[],                                   // NC バルーン径のリスト
  dist: NcSide, prox: NcSide,
  proxText: string | null,                          // '近位部は 4.00 mm の NC バルーンでの後拡張を検討（参考）' / '近位部の目安はステント径以下' / null
  limitCheck: 'ok' | 'exceed' | 'unknown' | 'na',   // 近位部の目安と提案径の拡張限界の照合（'na' = 照合できない）
  source: SourceInfo                                // label '参考（OCT 試験 ILUMIEN IV の方法を準用）'、confidence '中'
}
NcSide = { value: number | null, ruleUsed: 'eem' | 'lumen' | null, basisValue: number | null, capped: boolean }

TargetsResult = {
  mode: 'nonLM' | 'LM',
  primary: null | {                                 // 9.1。LM のときは null
    relative: { value: number | null, text: string },   // '> 4.80 mm²' / '両参照部の内腔面積が必要'
    absolute: { value: 5.5, text: '> 5.5 mm²' },
    target: { value: number, basis: 'relative' | 'absolute', text: string } | null,   // '目標 MSA > 5.5 mm²'
    source: SourceInfo
  },
  others: [ { id: 'ultimate' | 'optivus' | 'ivus-xpl' | 'cvit-2025', name, criteria: string,
              value: number | null, valueText: string | null, source: SourceInfo } ],   // 9.2
  lm: null | [ { name, valueText, source: SourceInfo, note: string | null } ]            // 9.3。LM のときだけ
}

ProductRow = {
  id, name, selected: boolean,
  diameter: number | null, diameterStatus: 'ok' | 'capped' | 'none',
  length: number | null, lengthStatus: 'ok' | 'no-fit' | 'none', maxLength: number | null,
  limit: number | null,
  ncCheck: 'ok' | 'exceed' | 'unknown' | 'na',
  ncCheckLabel: '○' | '超過' | '不明' | '—'
}

Message = {
  id: 'E1' … 'E5' | 'W1' … 'W10' | 'I1' … 'I3',
  key: string,                                      // 一意キー。例 'W3:prox'、'E4:dist.eem.min'
  severity: 'error' | 'warning' | 'info',
  text: string,                                     // 6章の文言に実際の値を埋めたもの
  site: 'prox' | 'mla' | 'dist' | null,
  field: fieldKey | null,                           // 欄の下に出すもの（E3・E4・E5・W1）
  refs: string[]                                    // 例 ['S4','S5','S10','S18']
}

Note = { id: 'proximal-practice' | 'lm-exception' | 'length-measure' | 'length-motion', text: string, refs: string[] }

SourceInfo = { label: string, refs: string[], confidence: '高' | '中' | '低' | null, note: string | null }
// label は画面に出す出典名（例 'EAPCI 2018 Box 3、ILUMIEN IV（OCT 試験）'）。confidence が '中' '低' のときは必ず画面に出す（11章）
```

---

## 4. モジュールの公開 API

### 4.1 `PCI.data`（src/js/data.js）— 臨床の定数と文言の置き場

臨床仕様の数値・文言を **写す** 場所。計算ロジックは持たない。

| 名前 | 内容 |
|---|---|
| `APP_VERSION` | `'1.0.0'` |
| `DISCLAIMER` / `DRAFT_NOTICE` | `'計算補助・教育用です。最終判断は術者が行ってください。'` / `'AI 下書き・臨床未監修'` |
| `SITE_LABELS` `BOUNDARY_LABELS` `ITEM_LABELS` | `{prox:'近位参照部', mla:'MLA 部位', dist:'遠位参照部'}`、`{lumen:'内腔', eem:'EEM'}`、`{area:'面積', min:'最小径', max:'最大径'}` |
| `VESSELS` | `[{id:'RCA',segments:['1','2','3','4']},{id:'LMT',segments:['5']},{id:'LAD',segments:['6'…'10']},{id:'LCx',segments:['11'…'15']}]`（1.1） |
| `GENERIC_DIAMETERS` | `[2.25, 2.5, 2.75, 3, 3.5, 4]`（7.1） |
| `NC_DIAMETERS` / `NC_SOURCE` | `[2, 2.25, …, 4, 4.5, 5, 5.5, 6]`（4章）と、その出典（NC TREK NEO の国内製品ページのコンプライアンスチャートと添文番号・版、製品ページの URL。`02_デバイス情報.md` 5節・7節。2026-12-04 に NC イマージから変更。16章） |
| `LIMITS` | 入力チェックと判定の閾値: 径 1.0〜7.0、面積 0.5〜40、L 150（W1）、PB 50（W3）、切り上げ幅 0.25（W4）、MSA 5.5・0.8（9.1）、0.9（ULTIMATE）、28（OPTIVUS）、マージン上限 10 |
| `PRODUCTS` | プリセット6製品の `Product`（7.2〜7.7、この順） |
| `GENERIC_PRODUCT` | 汎用の `Product` |
| `MESSAGES` | `{ E1: { severity, template, refs }, … I3 }`。`template` は6章の文言で、値の入る所を `{site}` `{boundary}` `{item}` `{x}` `{y}` `{d}` `{product}` `{min}` `{max}` `{side}` の形にしたもの |
| `RULES` | 規則ごとの表示名と出典（`SourceInfo`）: `diameterEem` `diameterLumen`（3章）、`nc`（4章）、`length`（5章） |
| `NOTES` | 補足文（3.3 の2文、5章の2文）と `refs` |
| `HELP` | 入力欄のヘルプ文（1.2 の3文、1.3 の2文） |
| `TARGETS` | 9.1・9.2・9.3 の基準名・内容の文面・出典・確度 |
| `getProduct(id, custom)` | `Product` を返す。`'generic'` は汎用、`'custom'` は `custom`（なければ `null`）、不明な id は `null` |
| `listProducts(custom)` | 8章の表に並べる製品（プリセット6＋カスタムがあれば末尾に1つ） |
| `normalizeCustomProduct(raw)` | 7.8 の検証。`raw = { name, diameters, lengths, limits }`（`diameters`・`lengths` は「2.25, 2.5 3.0」のような文字列か数値配列、`limits` は `{ '<径>': 値 }`）。戻り値は `{ ok: true, product: Product }` か `{ ok: false, errors: [{ field: 'name'|'diameters'|'lengths'|'limits', text }] }`。規則: 径・長さは正の数、径 1.0〜7.0 mm、長さ 1〜150 mm、重複を除いて昇順、拡張限界は入力したものだけ「その径以上」（未満は拒否）。確度は `'施設設定'`。名前は前後の空白を除いて 1〜30 文字、径・長さはそれぞれ1つ以上（暫定 Q14） |

### 4.2 `PCI.knowledge`（src/js/knowledge.js）

| 名前 | 内容 |
|---|---|
| `SECTIONS` | 臨床仕様 12.1〜12.9 の9節。`[{ id: '12.1', title: 'このアプリの考え方', items: [{ lead: string|null, text: string }] }]`。`lead` は太字の見出し語（例「EEM 基準（本アプリの既定）」）で、元の文は `lead + ': ' + text`（`lead` がなければ `text`）で復元できること。本文は一字一句そのまま、`[S4]` `[D]` の印も残す |
| `SOURCES` | 13章の 21 件（S1 S4 S5 S6 S8 S10 S11 S12 S13 S14 S15 S16 S17 S18 S22 S23 S25 S28 S29 S30 S33。S33 は 2026-12-04 追加）。`[{ id: 'S1', short: string, citation: string, urls: string[], note: string|null }]`。`citation`・`urls`・注記（「原文は入手できず」等）は `docs/research/01_IVUSサイジング基準.md` の出典一覧から写す |

`short`（結果画面などで使う短い出典名）: S1 CVIT 2025 IVUS コンセンサス／S4 EAPCI 2018／S5 EAPCI・EBC LM コンセンサス 2026／S6 ILUMIEN IV（デザイン論文）／S8 EBC 第16回コンセンサス／S10 ULTIMATE／S11 IVUS-ACS／S12 OPTIVUS-Complex PCI／S13 RENOVATE-COMPLEX-PCI／S14 Kim 2024（JACC Asia）／S15 Lee 2022（JAHA）／S16 Kang 2011／S17 Kang 2013／S18 Morino 2010／S22 CVIT ACS 2026／S23 JCS/JSCVS 2018／S25 ESC 2024 CCS／S28 IVUS-CHIP／S29 OPTIMAL／S30 DKCRUSH VIII／S33 ILUMIEN IV（試験計画書）。

### 4.3 `PCI.calc`（src/js/calc.js）

| 関数 | 引数 → 戻り値 |
|---|---|
| `compute(input, settings)` | `InputState`（欄は文字列でも数値でもよい）と `Settings` → `Result`。どんな入力でも例外を投げない（欠けたキーは空欄扱い、不正な設定は既定値扱い） |
| `parseField(raw)` | 文字列・数値 → `{ status: 'empty' | 'ok' | 'invalid' | 'negative', hundredths: number | null }` |
| `fmt.diameter(n)` `fmt.area(n)` `fmt.percent(n)` `fmt.length(n)` | 表示用の文字列。径・面積は小数第2位固定（`'3.00'`）、% は小数第1位固定（`'52.0'`）、長さは末尾の 0 を省く（`'18'` `'18.1'`）。`null` は `'—'` |

#### 数値の扱い（2.1 の実装方法）

- 内部では径・面積・長さを **0.01 単位の整数**、% を **0.1 単位の整数** で持ち、比較と丸めを整数で行う（浮動小数点の誤差で境界が狂わないようにする）。`Result` に入れるときに `整数 / 100`（% は `/ 10`）へ戻す。
- `parseField`: 全角の数字・小数点・マイナス・空白を半角に直し、空白を除く。カンマが1つで小数点がなければ小数点に読み替える（「3,2」→ 3.2）。`^-?(\d+\.?\d*|\.\d+)$` に合わなければ `invalid`。文字列のまま整数部と小数部に分けて 0.01 単位の整数にする（小数第3位以下があれば 0.5 切り上げで丸める。暫定 Q1）。負は `negative`。
- E4: IVUS の値と病変長は `invalid`・`negative`・丸め後 0 のとき。MLA 位置は `invalid` のとき（0 は有効、負は E5）。
- 平均径（最小・最大の両方）: `floor((min + max + 1) / 2)`（0.01 単位の整数どうし。例 324 と 325 → 325 = 3.25 mm）。
- 等価円径: `floor(2 × √(A/π) × 100 + 0.5 + 1e-9)`（例 A = 7.07 → 300 = 3.00 mm）。
- PB: `divRoundHalfUp((EEM − 内腔) × 1000, EEM)`、面積狭窄率（平均 RLA）: `divRoundHalfUp((近位 + 遠位 − 2 × MLA) × 1000, 近位 + 遠位)`。`divRoundHalfUp(n, d) = floor((2n + d) / (2d))`。
- 平均 RLA・相対目標（×0.8）・遠位 RLA × 0.9 は、丸める前の値で次の計算と大小比較を行い、表示のときだけ小数第2位に丸める（暫定 Q4）。

#### 計算の順序

1. 20 欄を `parseField` → `fields`。E4・W1 を出す。
2. 境界ごと: E3（最小径 > 最大径）を判定し、平均径を 2.2 の優先順位で求める。面積から換算したら I1。
3. 部位ごと: E1（内腔面積 > EEM 面積）、E2（内腔の平均径 > EEM の平均径。どちらも `method` が `minmax` か `single` のときだけ比べる）。PB とプラーク＋中膜面積。
4. 部位をまたぐ値: 平均 RLA、面積狭窄率（片方の参照部だけならその値を使い `refKind` に入れる）、W2、W3、W10、E5。
5. 製品を決める（`settings.productId`。`null` なら汎用）→ 径の提案（3章。W8・W4・W5・I2）→ 長さ（5章。W7）→ NC 目安（4章）→ 拡張限界との照合（W6・I3）→ W9。
6. 拡張目標（9章）、製品別の候補（8章。各製品の径リストで 5. と同じ関数を使う）、補足文、`diagram`。

#### エラーがあるときに止める範囲（暫定 Q2）

| エラー | 使えなくなる値 | 止まる計算 |
|---|---|---|
| E4（欄） | その欄。径の欄なら同じ境界の平均径、面積の欄ならその面積 | その値を使う計算すべて（ほかの欄へ代用しない） |
| E3（境界） | その境界の平均径（面積からの換算にも切り替えない） | 同上 |
| E1（部位） | その部位の内腔面積・EEM 面積 | その部位の PB・プラーク＋中膜面積・面積からの等価円径、その面積を使う平均 RLA・面積狭窄率・拡張目標 |
| E2（部位） | その部位の内腔・EEM の平均径 | 遠位なら径の提案と遠位の NC 目安、近位なら近位の NC 目安、W10 |
| E5 | MLA 位置 | 図の MLA 位置（未入力と同じ扱いにする） |

- 遠位参照部の EEM が「空欄」のときだけ内腔基準に切り替える（I2）。エラーで使えないときは切り替えず、径の提案を止める。
- E1・E2 のある部位は `SiteResult.invalid = true`。

#### `diagram` の作り方

- `sites.<site>`: `lumenD`・`eemD` は `meanDiameter`、`lumenArea`・`eemArea` は使える面積、`pb`、`invalid`。
- `lesionLengthMm`: 病変長（エラー・未入力は `null`）。
- `mlaRatio`: `(L − MLA 位置) / L`（近位参照部を 0、遠位参照部を 1 とした位置）。L か MLA 位置がない・エラーのときは `null`（図が 0.5 として描く）。
- `stent`: 径の提案がなければ `null`。あれば `{ diameterMm, lengthMm, label }`。
  - 長さを選べた: `lengthMm` = 選んだ長さ、`label` = `'3.00 × 18 mm'`
  - 必要長だけ（汎用）: `lengthMm` = 必要長、`label` = `'3.00 mm × 必要長 18 mm 以上'`（暫定 Q5）
  - 長さなし（L 未入力・W7）: `lengthMm` = `null`、`label` = `'径 3.00 mm'`
- `proposal.headline` は `stent.label` と同じ文字列。

### 4.4 `PCI.diagram`（src/js/diagram.js）

7章を参照。`renderLongitudinal(model, opts)`、`renderCrossSection(model, siteKey, opts)`、`escapeText(value)`、`VERSION`。

### 4.5 `PCI.store`（src/js/store.js）

| 名前 | 内容 |
|---|---|
| `KEYS` | `{ settings: 'pciAssistant.v1.settings', draft: 'pciAssistant.v1.draft' }` |
| `defaultSettings()` / `defaultDraft()` | 既定値の新しいオブジェクト |
| `sanitizeSettings(any)` / `sanitizeDraft(any)` | 3.4 の検証。必ず正しい形のオブジェクトを返す（純粋関数） |
| `create(storage)` | `storage`（`localStorage` か、テスト用の同じ形のオブジェクトか、`null`）を受け取り、`{ available, loadSettings(), saveSettings(s), loadDraft(), saveDraft(d), clearDraft() }` を返す。`save*`・`clearDraft` は成功したら `true`。例外を外に出さない |

### 4.6 `PCI.ui`（src/js/ui.js）

`init()` だけを公開し、`DOMContentLoaded` で呼ぶ。動的な文字列（カスタム製品名を含む）はすべてエスケープしてから HTML に入れる。Service Worker の登録もここで行う: `location.protocol` が `https:`、またはホスト名が `localhost` / `127.0.0.1` のときだけ `navigator.serviceWorker.register('sw.js')` を呼び、失敗は握りつぶす。file:// では呼ばない。

---

## 5. 主要な処理フロー

| 操作 | 処理 | 結果 |
|---|---|---|
| 起動 | `store.loadSettings()`・`loadDraft()` → 入力欄へ反映 → `calc.compute` → 全画面を描画 | 前回の入力と設定が戻る |
| 数値を入力（`input` イベント） | 状態を更新 → `compute` → 欄の下のエラー、部位カードの派生値、下部の提案の帯、結果画面（図を含む）を描き直す → 300 ms 後に保存 | 入力のたびに即時に再計算・再描画。入力欄そのものは作り直さない（フォーカスとカーソル位置を保つ） |
| 対象血管を変更 | セグメントの選択肢を差し替え（範囲外なら未選択に戻す）→ 再計算 | LMT なら W9 と LM の基準（9.3）に切り替わる |
| 製品・径の決め方・マージンを変更（結果画面か設定画面） | 設定を更新して即保存 → 再計算 | 提案・製品別の表・図が変わる |
| 「新規入力」 | 確認ダイアログ → 入力状態を既定値に戻し、下書きのキーを削除 → 再計算 | 入力がすべて消える。設定は残る |
| カスタム製品を保存 | `normalizeCustomProduct` → 通れば設定に入れて保存、通らなければ欄ごとにエラーを出して保存しない | |
| タブを切り替え | `location.hash`（`#input` `#result` `#knowledge` `#settings`）を変える → `hashchange` で表示を切り替え | ブラウザの戻るで前のタブに戻れる。file:// でも動く |

---

## 6. 画面 / インターフェース一覧

### 6.1 採用案: 下部タブ4つ＋入力画面に提案の帯

```
┌──────────────────────────────┐
│ ステント先生                    │ ← ヘッダ（全画面で常に表示）
│ 計算補助・教育用です。最終判断…   │    免責を1行で常時表示
├──────────────────────────────┤
│                              │
│   （画面の中身。ここだけ縦に     │ ← main（ここだけスクロール）
│     スクロールする）            │
│                              │
├──────────────────────────────┤
│ 提案 3.00 × 18 mm ・注意 2 ▶   │ ← 提案の帯（入力画面だけ。タップで結果へ）
├──────────────────────────────┤
│  入力 │ 結果 │ 知識 │ 設定      │ ← 下部タブ
└──────────────────────────────┘
```

理由: 片手操作で親指が届く位置にタブを置ける。入力しながら提案が常に見え（帯）、根拠・図・表は結果画面にまとめて入力画面を短く保てる。画面は4つだけで、遷移はタブの切り替えしかない。

レイアウトの決まり:

- 全体は `display: flex; flex-direction: column; height: 100dvh`（`100vh` をフォールバック）。ヘッダ・帯・タブは `position: fixed` を使わず、flex の並びで置く（iOS のホーム画面起動で固定バーが浮く不具合を避ける）。下端に `env(safe-area-inset-bottom)` の余白。
- 幅 360〜430 px で横スクロールなし。PC では中身を最大幅 560 px で中央寄せ。
- タップ領域は 48 px 以上。入力欄の文字は 18 px（16 px 未満にしない。iOS は 16 px 未満の入力欄でズームする）。本文 16 px、提案の数値は 28 px 前後。
- ライト表示のみ（`<meta name="color-scheme" content="light">`）。文字と背景のコントラスト比 4.5:1 以上。
- 重大度は色だけで分けない: 「エラー」「注意」「情報」の文字ラベルと記号を必ず付ける。
- 数値欄は `<input type="text" inputmode="decimal" autocomplete="off" data-field="<fieldKey>">`（`type="number"` は全角・カンマを受け取れないので使わない）。20 個の数値欄は `src/index.html` に静的に書く（JS で作り直さない。フォーカスが飛ばず、テストで数えられる）。
- `<html lang="ja">`、`<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">`、`<title>ステント先生</title>`。

### 6.2 入力画面（`#input`）

上から順に:

1. **症例情報**: 対象血管（未選択 / RCA / LMT / LAD / LCx）、セグメント（対象血管に応じた番号、任意）。
2. **IVUS 計測値**: 部位カードを「近位参照部 → MLA 部位 → 遠位参照部」の順に3枚。各カードは 内腔・EEM の2行 × 面積 (mm²)・最小径 (mm)・最大径 (mm) の3列。欄の下にその欄のエラー（E3・E4）と注意（W1）。カードの下端に派生値を1〜2行: 内腔径と EEM 径（`methodLabel` つき。面積から換算した値は「面積から換算（要確認）」と出る）、PB、プラーク＋中膜面積、その部位の E1・E2・W3・I1。
3. 折りたたみ「計測のヒント」: 1.2 のヘルプ3文。
4. **病変長**: 病変長 L (mm)、MLA 位置 (mm、任意。「未入力なら病変長の半分の位置に描きます」）。折りたたみで 1.3 のヘルプ2文。E5 は欄の下。
5. 「新規入力」ボタン。

提案の帯: `proposal.headline`（なければ `diameter.reasonNone`）と、エラー・注意の件数。タップで結果画面へ。

### 6.3 結果画面（`#result`）

1. **条件**: 製品の選択（汎用／6製品／カスタム）、径の決め方（EEM 基準／内腔基準の切り替え）。設定画面と同じ設定値を書き換える。
2. **提案**: 径 × 長さ（大きく）。`diameter.text`（どの規則で・どの値から・どう丸めたか）と出典名・確度。長さの `text` と必要長・マージン。補足「実用的には遠位参照で径を決め、中間〜近位は後拡張で合わせる」。LMT のときは 3.3 の例外の注記。
3. **注意・情報**: `messages` を重大度のラベルつきで並べる。
4. **図**: `<figure>` の中に長軸の SVG、その下に断面の SVG を3列（近位参照部・MLA 部位・遠位参照部）。`<figcaption>` に「模式図（縦横の縮尺は実寸と異なる）」。
5. **後拡張 NC バルーン径の目安**: 「参考（OCT 試験 ILUMIEN IV の方法を準用）」・確度 中 を見出しに。遠位部・近位部の目安、`proxText`、拡張限界との照合。
6. **留置後の拡張目標（参考）**: 非 LM は 9.1（相対・絶対・目標 MSA）。折りたたみ「ほかの基準」に 9.2。LMT は 9.3 の一覧。
7. **派生値**: 部位ごとの内腔径・EEM 径（求め方つき）・内腔面積・EEM 面積・プラーク＋中膜面積・PB、平均 RLA、面積狭窄率（どの参照を使ったかを必ず併記）。
8. **製品別の候補**（8章）: 製品ごとに1件（製品名／径 × 長さ／拡張限界／近位 NC 目安との照合 ○・超過・不明）。横に長い表にせず、製品名の行と値の行の2段で出す。選択中の製品は強調（枠＋「選択中」の文字）。
9. **長さの補足**: 5章の2文。

### 6.4 知識画面（`#knowledge`）

冒頭に「AI 下書き・臨床未監修」。`PCI.knowledge.SECTIONS` の9節を折りたたみで並べる（最初の節だけ開く）。本文中の `[S4]` などの印はそのまま出し、同じ画面の末尾の **出典一覧** と番号で対応させる。出典一覧は `SOURCES` の 21 件（番号・著者・誌名・年・URL。URL は文字として表示し、選択してコピーできる）と、製品の出典（7章の添付文書番号と版・PMDA の URL）、NC バルーン径のリストの出典。

### 6.5 設定画面（`#settings`）

冒頭に「AI 下書き・臨床未監修」。

1. ステント製品（結果画面と同じ設定）。選んだ製品の径ごとの長さ・拡張限界の表、出典、確度、注記。ほかの製品も折りたたみで見られる。
2. 径の決め方（EEM 基準／内腔基準）。
3. ステント長のマージン（0〜10 mm、1 mm 刻み）。説明: 両端に足すマージンの数値推奨は見つからなかったため施設で決める値であること（5章）。
4. カスタム製品: 名前、径のリスト、長さのリスト（全径共通）、径ごとの拡張限界（任意。径を入れると径ごとの欄が出る）。「保存」「削除」。確度は「施設設定」と表示。
5. ホーム画面への追加の手順（案内文のみ。http(s) で開いていて、まだホーム画面から起動していないときだけ表示）: iPhone は Safari の共有ボタン →「ホーム画面に追加」、Android は Chrome のメニュー →「ホーム画面に追加」。
6. 版の表示: `APP_VERSION` とビルド ID（置き換え前の `__PCI_BUILD_ID__` のままなら「開発版」と出す）。保存できない端末ではその旨。

---

## 7. 図モジュールの仕様（Codex 向け。この章と臨床仕様 10 章だけで実装できる）

### 7.1 作るもの

- `src/js/diagram.js`: 入力モデルから SVG の **文字列** を返す純粋な関数。長軸の模式図1枚と、断面（短軸）の模式図を部位ごとに1枚（計3枚）。
- `tests/diagram.test.js`: Node 標準テストランナーのテスト。
- 作る・変えるのはこの2ファイルだけ。ほかのファイルを読む必要はない（臨床面の要件は `docs/clinical-spec.md` の 10 章）。

制約:

- `document` `window` `localStorage`、時刻、乱数、ネットワーク、外部ライブラリを使わない。ほかのモジュールを `require` しない。同じ入力には同じ文字列を返す。入力のオブジェクトを書き換えない。
- ブラウザでは `<script>` で読み込む classic script、Node では `require` できる形にする。`import` / `export` は使わない（構文は ES2018 まで）。

```js
(function (root) {
  'use strict';
  var api = { renderLongitudinal: …, renderCrossSection: …, escapeText: …, VERSION: '1.0.0' };
  if (typeof window !== 'undefined') { window.PCI = window.PCI || {}; window.PCI.diagram = api; }
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : this);
```

- テストの実行: `/usr/local/bin/node --test tests/diagram.test.js`（既定の `node` は別物を指すことがあるので必ずこのパス。npm install はしない。node_modules を作らない）。

### 7.2 公開する関数

| 関数 | 引数 | 戻り値 |
|---|---|---|
| `renderLongitudinal(model, opts)` | `model`: 7.3、`opts`: `{ idPrefix?: string }`（省略可。既定 `'pci-long'`） | `<svg …>…</svg>` の文字列（長軸） |
| `renderCrossSection(model, siteKey, opts)` | `siteKey`: `'prox'` `'mla'` `'dist'`、`opts.idPrefix` の既定は `'pci-cs-' + siteKey` | `<svg …>…</svg>` の文字列（その部位の断面） |
| `escapeText(value)` | 任意の値 | 文字列にして `&` `<` `>` `"` `'` を `&amp;` `&lt;` `&gt;` `&quot;` `&#39;` に置き換えたもの |

- `model` が `null`・`undefined`・オブジェクト以外でも例外を投げず、全部「未入力」の図を返す。
- `siteKey` が上の3つ以外のときは `TypeError` を投げる。
- `idPrefix` が `^[A-Za-z][A-Za-z0-9_-]*$` に合わなければ既定値を使う。SVG の中の `id` はすべて `idPrefix + '-'` で始める（同じ HTML に4枚並べても重ならないように）。

### 7.3 入力モデル `DiagramModel`

```js
{
  sites: {
    prox: Site,     // 近位参照部
    mla:  Site,     // MLA 部位
    dist: Site      // 遠位参照部
  },
  lesionLengthMm: number | null,   // 病変長 L (mm)。遠位参照部から近位参照部までの長さ
  mlaRatio: number | null,         // MLA 部位の位置。近位参照部 = 0、遠位参照部 = 1。null なら 0.5（病変長の半分）
  stent: null | {
    diameterMm: number,            // 提案ステント径 (mm)
    lengthMm: number | null,       // 図に描くステントの長さ (mm)。null なら長軸に帯を描かない
    label: string                  // ステントのラベル本文。例 '3.00 × 18 mm'、'3.00 mm × 必要長 18 mm 以上'、'径 3.00 mm'
  }
}

Site = {
  lumenD: number | null,           // 内腔の平均径 (mm)
  eemD: number | null,             // EEM の平均径 (mm)
  lumenArea: number | null,        // 内腔面積 (mm²)
  eemArea: number | null,          // EEM 面積 (mm²)
  pb: number | null,               // plaque burden (%)
  invalid: boolean                 // true = 入力に矛盾がある部位。何も描かず「入力エラー」と出す
}
```

欠損値と不正値の扱い:

- 「値がある」とは `typeof v === 'number' && isFinite(v) && v > 0`。それ以外（`null`・`undefined`・`NaN`・`Infinity`・0 以下・文字列）は **値なし** として扱う。値なしを勝手な値で埋めない。
- `sites` や `sites.prox` などが欠けていたら、その部位は全部値なし。
- `invalid === true` の部位、または `lumenD` と `eemD` の両方があって `lumenD > eemD` の部位は **入力エラーの部位** とし、その部位の径・面積・PB をすべて値なしとして扱う。
- `mlaRatio` は値なし（数値でない）なら 0.5。数値なら 0〜1 に切り詰める（0 は有効）。
- `stent` は、オブジェクトで `diameterMm` に値があるときだけ有効。`lengthMm` が値なしなら「長さなし」。`label` が文字列でなければ空文字。
- 出力に `NaN` `undefined` `Infinity` `null` という文字が出てはいけない。

数値の書式（ラベル用）:

- 径 mm: 小数第2位固定（`toFixed(2)`。例 `3.00`）
- 面積 mm²: 小数第2位固定（例 `4.80`）
- PB %: 小数第1位固定（例 `52.0`）
- 病変長 mm: 小数第2位に丸めて末尾の 0 を省く（`String(Number(v.toFixed(2)))`。例 `18`、`18.1`）
- 座標・寸法の属性値: 小数第2位固定（`toFixed(2)`）

### 7.4 共通の決まり

- ルート要素: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="…" role="img" aria-label="…" data-diagram="…">`。`width` `height` 属性は付けない（大きさは CSS で決める）。
- 最初の子要素を `<title id="{idPrefix}-title">`、2番目を `<desc id="{idPrefix}-desc">` とし、ルートに `aria-labelledby="{idPrefix}-title {idPrefix}-desc"` も付ける。`aria-label` は `<title>` と同じ文字列。
- 3番目に背景 `<rect x="0" y="0" width="100%" height="100%" fill="#ffffff"/>`（ライト表示前提）。
- 文字: `font-family="system-ui, -apple-system, 'Hiragino Sans', 'Noto Sans JP', 'Yu Gothic UI', sans-serif"`。外部フォントは使わない。文字色 `#111827`。
- モデルから来た文字列（`stent.label`）と、数値から作った文字列は、必ず `escapeText` を通してから出力する。
- 使ってはいけないもの: `<script>`、`<foreignObject>`、`<image>`、`<use>`、`<a>`、`on…` 属性、`href`、`style` 属性の中の `url(`、外部 URL（`xmlns` の値だけは可）。模様は `<defs>` の `<pattern>` を `fill="url(#{idPrefix}-…)"` で参照する。地色のある模様（プラーク＋中膜）は、`<pattern>` の中に地色の四角を置いてから線を重ねる。
- 文字の大きさ: 部位名・値のラベル 12、注記と「未入力」11、凡例 10。凡例を含め、すべての文字が viewBox の中に収まること。
- テストと UI が要素を見つけられるよう、7.5・7.6 の表の `data-role` を必ず付ける。

色と区別（色だけに頼らない。白黒でも線種・模様・ラベルで区別できること）:

| 対象 | 色 | 色以外の区別 |
|---|---|---|
| EEM の外形 | 線 `#111827`、太さ 2、実線 | 最も太い実線。凡例「EEM」 |
| 内腔 | 塗り `#fdecec`、線 `#b91c1c`、太さ 1.5、実線 | 模様なしの淡い塗り。凡例「内腔」 |
| プラーク＋中膜（EEM と内腔の間） | 塗り `#f3d9a4` の上に斜線（45°、線 `#92400e`、太さ 1、間隔 6）の模様 `{idPrefix}-plaque` | 斜線の模様。凡例「プラーク＋中膜」 |
| ステント | 線 `#1d4ed8`、太さ 1.5 | 長軸: 交差する斜線（網目）の模様 `{idPrefix}-strut`（線 `#1d4ed8`、太さ 1、間隔 8）の帯。断面: 破線（`stroke-dasharray="5 3"`）の円。凡例「ステント」 |
| 部位の位置の線 | 線 `#6b7280`、太さ 1、破線（`stroke-dasharray="4 3"`） | 破線＋部位名のラベル |
| 寸法線 | 線 `#111827`、太さ 1、実線、両端に短い縦線 | ラベル「病変長 … mm」 |

縮尺の決め方（長軸・断面で共通）:

- `maxD` = 入力エラーでない3部位の `lumenD`・`eemD` と、有効な `stent.diameterMm` のうちの最大値。1つもなければ図形は描かない（ラベルと「未入力」だけ）。
- 径は `maxD` に対する比で描く。長軸の縦方向は `yScale = 100 / maxD`（単位は viewBox の長さ / mm）。断面は `rScale = 92 / maxD`。3枚の断面は同じ `rScale` を使う（部位どうしの大小が比べられるように）。
- 横方向（長軸の長さ）は実寸ではない。病変長にかかわらず近位参照部と遠位参照部の間を 240 の幅で描く。

### 7.5 長軸の模式図（`renderLongitudinal`）

- `viewBox="0 0 340 262"`、`data-diagram="longitudinal"`。左が近位、右が遠位。
- `<title>`: `長軸の模式図`。`<desc>`: 値のある項目を次の順で「、」でつなぐ: `近位参照部 EEM 径 4.10 mm・内腔径 3.40 mm`（ない側は省く。両方なければ `近位参照部 未入力`、入力エラーなら `近位参照部 入力エラー`）、MLA 部位、遠位参照部、`病変長 18 mm`（なければ `病変長 未入力`）、`提案ステント 3.00 × 18 mm`（あれば）、最後に `模式図（縦横の縮尺は実寸と異なる）`。

座標（viewBox の単位）:

| 名前 | 値 | 意味 |
|---|---|---|
| `X_LEFT` / `X_RIGHT` | 10 / 330 | 血管を描く左端・右端（参照部の外側に少し延ばした先） |
| `X_PROX` / `X_DIST` | 50 / 290 | 近位参照部・遠位参照部の位置 |
| `X_MLA` | `50 + mlaRatio × 240` を 62〜278 に切り詰めた値 | MLA 部位の位置 |
| `X_MID` | 170 | 病変の中央 |
| `Y_C` | 120 | 血管の中心線 |
| 径 d の半分の高さ | `h(d) = d × yScale / 2` | 上の輪郭は `Y_C − h`、下の輪郭は `Y_C + h` |
| `STUB` | 14 | 値が1部位しかないときに描く短い線の半分の長さ |

描く要素（この順に重ねる）:

| 順 | `data-role` | 内容 |
|---|---|---|
| 1 | `note` | 文字「模式図（縦横の縮尺は実寸と異なる）」。`x=10 y=14`、大きさ 11、色 `#374151` |
| 2 | `plaque` | プラーク＋中膜。EEM の輪郭と内腔の輪郭の **両方がある x の範囲** で、EEM の上下の輪郭に囲まれた多角形を斜線の模様で塗る（この上に 3 を重ねるので、内腔の外側だけが斜線に見える）。範囲がなければ出力しない |
| 3 | `lumen-fill` | 内腔。内腔の上下の輪郭に囲まれた多角形を `#fdecec` で塗る。内腔の輪郭がなければ出力しない |
| 4 | `eem-outline` | EEM の上の輪郭と下の輪郭（1つの `<path>` に2本の折れ線。`fill="none"`）。なければ出力しない |
| 5 | `lumen-outline` | 内腔の上下の輪郭（同じ形式）。なければ出力しない |
| 6 | `stent` | ステントの帯 `<rect>`。条件と位置は下 |
| 7 | `site-line`（`data-site="prox"` `"mla"` `"dist"` の3本。常に出力） | 各部位の x に、`y=56` から `y=180` までの縦の破線 |
| 8 | `site-label`（`data-site` つき3つ。常に出力） | 部位名のラベル（下） |
| 9 | `stent-label` | 文字 `ステント ` + `stent.label`。`x=170 y=194`、中央揃え、色 `#1d4ed8`。`stent` が有効なら帯を描かないときも出力する |
| 10 | `dimension` / `dimension-label` | 病変長の寸法線: `y=208` の `X_PROX`〜`X_DIST` の横線と、両端の縦線（`y=202`〜`214`）を `<g data-role="dimension">` にまとめる。ラベルは `x=170 y=226` 中央揃えで `病変長 18 mm`、値なしなら `病変長 未入力`。常に出力 |
| 11 | `legend` | 凡例（`y=250` 付近の1行）: EEM（太い実線の見本）・内腔（淡い塗りの見本）・プラーク＋中膜（斜線の見本）・ステント（網目の見本）。常に出力 |

輪郭の作り方（EEM と内腔で同じ手順。折れ線は直線でつなぐ。曲線にしない）:

1. 部位を `prox`（x = `X_PROX`）→ `mla`（x = `X_MLA`）→ `dist`（x = `X_DIST`）の順に見て、その径に値がある部位だけを点 `(x, h(径))` として並べる。
2. 点が2つ以上: 並べた順に直線でつなぐ（値のない途中の部位は飛ばす）。最初の点が `prox` なら、その前に `(X_LEFT, 同じ高さ)` を足して左へ水平に延ばす。最後の点が `dist` なら、後ろに `(X_RIGHT, 同じ高さ)` を足して右へ水平に延ばす。
3. 点が1つ: その部位の所だけ水平の短い線を描く。`prox` なら `X_LEFT`〜`X_PROX + STUB`、`dist` なら `X_DIST − STUB`〜`X_RIGHT`、`mla` なら `X_MLA − STUB`〜`X_MLA + STUB`。
4. 点が0: その輪郭は描かない。
5. 上の輪郭は `y = Y_C − 高さ`、下の輪郭は `y = Y_C + 高さ`。

プラーク＋中膜の範囲: EEM の輪郭の x の範囲と内腔の輪郭の x の範囲の重なり。重なりの中で、両方の折れ線の折れ点の x をすべて拾い、各 x での EEM の高さ（直線補間）を使って多角形を作る。

部位名のラベル:

- 近位参照部: `x=12 y=34`、左揃え。遠位参照部: `x=328 y=34`、右揃え。MLA 部位: `y=50`、中央揃えで `x = X_MLA` を 71〜269 に切り詰めた位置（線の位置は切り詰めない）。大きさ 12。
- 文言: 両方の径がある → `近位参照部` ／ EEM だけ値なし → `近位参照部: EEM 未入力` ／ 内腔だけ値なし → `近位参照部: 内腔 未入力` ／ 両方値なし → `近位参照部: 未入力` ／ 入力エラー → `近位参照部: 入力エラー`。MLA 部位・遠位参照部も同じ形（部位名は `MLA 部位`、`遠位参照部`）。

ステントの帯:

- 描く条件: `stent` が有効、`stent.lengthMm` に値がある、`lesionLengthMm` に値がある。
- 幅 `w = stent.lengthMm / lesionLengthMm × 240`（12 未満なら 12）。病変の中央に置く: `x1 = 170 − w/2`、`x2 = 170 + w/2`。つまり長さの余りは両端に半分ずつ出る。`x1 < X_LEFT` なら `X_LEFT`、`x2 > X_RIGHT` なら `X_RIGHT` に切り詰める。
- 縦は `Y_C − h(stent.diameterMm)` から `Y_C + h(stent.diameterMm)`。
- `<rect data-role="stent">` を網目の模様で塗り（`fill-opacity` 0.55 程度で下の血管が透けて見えること）、枠線 `#1d4ed8` 太さ 1.5。

### 7.6 断面の模式図（`renderCrossSection`）

- `viewBox="0 0 112 186"`、`data-diagram="cross"`、`data-site="{siteKey}"`。
- `<title>`: `近位参照部の断面の模式図`（部位名は `近位参照部` `MLA 部位` `遠位参照部`）。`<desc>`: `EEM 面積 13.20 mm²、内腔面積 9.00 mm²、PB 31.8%、提案ステント径 3.00 mm、模式図（縦横の縮尺は実寸と異なる）`（値のない項目は省く。入力エラーなら先頭に `入力エラー`）。
- 円の中心 `(56, 72)`。径 d の円の半径は `d / 2 × rScale`（`maxD` の円が半径 46）。EEM と内腔は同心円で描く（模式図）。

| `data-role` | 内容 | 出力する条件 |
|---|---|---|
| `title-label` | 部位名。`x=56 y=14`、中央揃え、大きさ 12、太字 | 常に |
| `eem-circle` | EEM の円。線 `#111827` 太さ 2。`lumenD` もあれば斜線の模様で塗る。なければ `fill="none"` | `eemD` に値がある |
| `lumen-circle` | 内腔の円。塗り `#fdecec`、線 `#b91c1c` 太さ 1.5（EEM の円の上に重ねる） | `lumenD` に値がある |
| `stent-circle` | ステント径の円。破線、線 `#1d4ed8` 太さ 1.5、`fill="none"` | `stent` が有効で、この部位に `eem-circle` か `lumen-circle` がある |
| `missing` | 文字。`x=56 y=76`、中央揃え、大きさ 11。EEM だけ値なし → `EEM 未入力` ／ 内腔だけ値なし → `内腔 未入力` ／ 両方値なし → `未入力` ／ 入力エラー → `入力エラー` | どちらかの径が値なし、または入力エラー |
| `label-pb` | `PB 52.0%`（値なしは `PB —`）。`x=56 y=134`、中央揃え、大きさ 12 | 常に |
| `label-lumen` | `内腔 4.80 mm²`（値なしは `内腔 — mm²`）。`y=150` | 常に |
| `label-eem` | `EEM 10.00 mm²`（値なしは `EEM — mm²`）。`y=166` | 常に |
| `label-stent` | 破線の短い見本（長さ 16）＋文字 `ステント 3.00 mm`。`y=182` | `stent` が有効 |

断面の SVG には「模式図（縦横の縮尺は実寸と異なる）」の文字を入れない（幅が足りない）。`<desc>` に入れ、画面側が図全体のキャプションとして同じ文を出す。

### 7.7 受け入れ条件

1. `/usr/local/bin/node --test tests/diagram.test.js` がすべて通る。
2. 4枚とも `<svg` で始まり `</svg>` で終わる整形式の文字列で、ブラウザの HTML にそのまま差し込んで表示できる。
3. 下の例のモデルで、7.5・7.6 の要素がすべて出力され、値のない部位・境界は描かれず「未入力」が出る。
4. 7.4 の「使ってはいけないもの」が出力に含まれない。
5. `document` などに触れず Node で動く。同じ入力で同じ文字列を返す。入力を書き換えない。
6. 色を消しても（白黒でも）EEM・内腔・プラーク＋中膜・ステントが線種・模様・ラベルで区別できる。

例のモデル（描画テスト用の値。臨床的な意味はない）:

```js
var FULL = {
  sites: {
    prox: { lumenD: 3.40, eemD: 4.10, lumenArea: 9.00, eemArea: 13.20, pb: 31.8, invalid: false },
    mla:  { lumenD: 1.60, eemD: 3.60, lumenArea: 2.00, eemArea: 10.20, pb: 80.4, invalid: false },
    dist: { lumenD: 2.70, eemD: 3.20, lumenArea: 5.70, eemArea: 8.00,  pb: 28.8, invalid: false }
  },
  lesionLengthMm: 18, mlaRatio: 0.5,
  stent: { diameterMm: 3.00, lengthMm: 18, label: '3.00 × 18 mm' }
};
```

この例で期待する値: `maxD = 4.10`、`yScale = 24.39`。近位参照部の EEM の高さ `h = 50.00`（輪郭の y は 70.00 と 170.00）、MLA 部位の内腔の高さ 19.51、`X_MLA = 170.00`。ステントの帯は `x = 50.00`、`width = 240.00`、`y = 83.41`、`height = 73.17`。`lengthMm: 23` に変えると `width = 306.67`、`x = 16.67`（中央は 170 のまま）。断面は `rScale = 22.44`、近位参照部の EEM の円の半径 46.00、内腔の円 38.15、ステントの円 33.66。

### 7.8 テストの観点（`tests/diagram.test.js` に入れる）

DOM がないので、文字列と正規表現、および簡単なタグの対応チェック（開始タグと終了タグをスタックで突き合わせる小さな関数をテスト内に書く）で検査する。

1. **形**: 4枚とも整形式（タグが対応、属性値が引用符で閉じている）。`viewBox`、`role="img"`、`aria-label`、`<title>`、`<desc>`、`data-diagram` がある。
2. **完全なモデル**: 7.5・7.6 の `data-role` がそろう。7.7 の期待値（`X_MLA`、ステントの `x` と `width`、円の半径）が一致する。ラベルに `病変長 18 mm`、`ステント 3.00 × 18 mm`、`PB 31.8%`、`内腔 9.00 mm²`、`EEM 13.20 mm²` がある。長軸に `模式図（縦横の縮尺は実寸と異なる）` がある。
3. **欠損**: 空のモデル（`{}`・`null`・`undefined`）で例外が出ず、`未入力` と `病変長 未入力` が出て、`eem-outline` `lumen-outline` `plaque` `stent` `eem-circle` `lumen-circle` が出ない。MLA 部位の EEM だけ値なし → 長軸の MLA のラベルが `MLA 部位: EEM 未入力`、断面（mla）に `EEM 未入力` があり `eem-circle` がない。1部位だけ値あり → 短い線（STUB）だけ描かれる。`plaque` は EEM と内腔の両方がある範囲にだけ出る。
4. **入力エラー**: `invalid: true` の部位、`lumenD > eemD` の部位は図形がなく `入力エラー` が出る。
5. **不正値**: `NaN`・`Infinity`・負・0・文字列・欠けたキーを値なしとして扱う。出力に `NaN` `undefined` `Infinity` `null` が含まれない。
6. **位置と縮尺**: `mlaRatio` 0.25 / 0.5 / 0.75 で MLA の線の x が 110 / 170 / 230。0 と 1 は 62 と 278 に切り詰め。`mlaRatio: null` は 170。ステントの長さを変えても帯の中央は 170。帯が左右の端（10〜330）を超えない。径が大きい部位ほど輪郭が中心線から遠い。3枚の断面が同じ縮尺（同じ径なら同じ半径）。
7. **ステント**: `stent: null` で `stent` `stent-label` `stent-circle` `label-stent` が出ない。`lengthMm: null` で帯は出ずラベルは出る。`lesionLengthMm: null` で帯は出ない。
8. **エスケープ**: `stent.label` に `<script>alert(1)</script>&"'` を入れても `<script` が出力に現れず、`&lt;script&gt;` になる。出力に `on…=` 属性・`href`・`<foreignObject`・`<image`・`<use` がなく、`http` で始まる URL は `http://www.w3.org/2000/svg` だけ。
9. **id**: `id` がすべて `idPrefix-` で始まる。既定の `idPrefix` で長軸と断面3枚を作ったとき、4枚の間で `id` が重ならない。不正な `idPrefix`（空白や `"` を含む）は既定値になる。
10. **純粋さ**: 同じ入力で2回呼ぶと同じ文字列。`Object.freeze` で凍結したモデル（入れ子も）を渡しても例外が出ない。`renderCrossSection(model, 'x')` は `TypeError`。

---

## 8. 要件との対応（抜けの確認）

| 要件（必須） | 実現する場所 |
|---|---|
| 症例情報の入力 | 入力画面 1。`InputState.vessel` `segment` |
| IVUS 計測値の入力（面積・径のどちらでも。換算値と分かる表示） | 入力画面 2。`BoundaryResult.methodLabel`「面積から換算（要確認）」、I1 |
| 病変長・MLA 位置 | 入力画面 4 |
| 派生値の自動計算 | `SiteResult`、`reference`。結果画面 7 |
| ステント径の提案（規則の切り替え・出典表示） | `proposal.diameter`。結果画面 1・2 |
| ステント長の提案 | `proposal.length` |
| 拡張目標の参考表示 | `targets`。結果画面 6 |
| 注意表示 | `messages`（E1〜E5、W1〜W10、I1〜I3）。テーパーが大きい場合は 4章の「近位部は X mm の NC バルーンでの後拡張を検討（参考）」と W10 で表す |
| 図 | `diagram` ＋ 7章。結果画面 4 |
| 根拠・知識画面 | 知識画面。`PCI.knowledge` |
| ラインナップ設定 | 設定画面 1・4。`Settings.productId` `custom` |
| 免責 | ヘッダに常時表示。知識・設定画面の冒頭に「AI 下書き・臨床未監修」 |
| 入力値の一時保持・新規入力 | `PCI.store`。入力画面 5 |

「あれば良い」の2件（結果のテキストコピー、ダークモード）は今回の設計に入れていない（図がライト表示前提のため。追加する場合の見積もりは報告の提案を参照）。

---

## 9. 臨床仕様の未決事項と暫定扱い

臨床仕様に書かれていない、または読み方が複数ある点。

**2026-12-02 指揮者が確認し確定した（臨床仕様 13.1）。** Q3・Q8(b)・Q9・Q11 は下の表の「確定」の内容に変更、それ以外は暫定扱いのとおり確定。実装はこの表に従う。

| # | 未決の点 | 扱い |
|---|---|---|
| Q1 | 小数第3位以下まで入力されたとき（入力の刻みは 0.01） | 入力値を小数第2位に四捨五入（0.5 切り上げ）してから使う |
| Q2 | エラー（E1〜E4）で「その計算を止める」範囲。遠位の EEM がエラーのとき内腔基準へ切り替えるか | 4.3 の表のとおり、矛盾した値を使う計算をすべて止める。切り替えは「空欄」のときだけ |
| Q3 | MLA の内腔面積が参照内腔面積以上のときの面積狭窄率（0 以下になる） | **確定**: 計算値が 0 % 以下なら値を出さず `stenosis.value = null`（画面は「—」）。`refKind`・`refLabel`・`refArea` は埋める。W2 の条件に当たれば W2 が出る |
| Q4 | 平均 RLA・×0.8・×0.9 の丸め方と表示桁。14章の例は「相対目標 > 4.80」「目標 MSA > 5.5 / > 6.8」で桁が混在 | 計算と比較は丸める前の値、表示は計算した面積を小数第2位（`> 6.80 mm²`）、資料の定数はそのまま（`> 5.5 mm²`）。テストは数値（6.8）で比べる |
| Q5 | 汎用（長さを選ばない）・W7 のときの図のステント。マージンの両端への配分 | 汎用は必要長の帯を描きラベルを「{径} mm × 必要長 {X} mm 以上」とする。W7・病変長なしは帯を描かず「径 {径} mm」。ステントは病変の中央に置く（マージンも余りも両端に半分ずつ） |
| Q6 | NC 目安で、参照径が NC のリスト（2.00〜6.00）の範囲外・頭打ち・切り上げ幅超過のとき | 3章と同じ選び方で値を出し（EEM がリスト最小未満・内腔がリスト最大超は「—」）、W4・W5・W8 に当たる注意は出さない |
| Q7 | I3（拡張限界は添付文書で確認）を出すタイミング | 径の提案があり、その径の拡張限界が不明のときに1件出す |
| Q8 | (a) 9.1 で平均 RLA が求まらないときの「目標 MSA」の行 (b) LMT のときの 9.2 (c) OPTIVUS で長さも必要長もないとき | (a) 相対の行に「両参照部の内腔面積が必要」、絶対の行だけ出し、まとめの行は出さない (b) **確定**: LMT のときは 9.2 を出さない（`targets.others = []`） (c) 2つの条件を文面で出し、値は計算しない |
| Q9 | 「内腔基準」を選んでいて、遠位の内腔がなく EEM だけあるとき | **確定**: EEM 基準へは切り替えず、提案なし。`reasonNone` は「内腔基準: 遠位参照部の内腔（径または面積）を入力してください」 |
| Q10 | W8 の頭打ちのときの文言（2つの文の関係） | 「遠位参照部の EEM 径 {x} mm がラインナップ（{min}〜{max} mm）の範囲外です。ラインナップの最大径 {max} mm で頭打ちです」と続けて1件で出す |
| Q11 | 5章（ステント長）の規則の確度が書かれていない（出典 [S6] は OCT 試験。同じ出典の4章は「中」） | **確定**: `RULES.length` の確度は「中」、`note` は「OCT 試験の方法を準用」。出典名は「ILUMIEN IV（OCT 試験）」 |
| Q12 | NC バルーン径のリストの出典（NC イマージの添文）を出典一覧に載せるか（13章は「7章の製品」だけ） | 載せる（番号・版・PMDA の URL は `02_デバイス情報.md` にある）。2026-12-04 に出典を NC TREK NEO に変更（16章） |
| Q13 | 入力エラー（E1・E2）の部位を図でどう出すか（10章は「未入力」だけ）。断面図の中の「模式図…」の文 | 図形を描かず「入力エラー」と出す。「模式図（縦横の縮尺は実寸と異なる）」は長軸の SVG の中と、図全体のキャプションに出す（断面の SVG は幅が足りないので `<desc>` に入れる） |
| Q14 | カスタム製品の名前・長さが空のとき | 名前（1〜30 文字）、径・長さとも1つ以上を必須にする |
| Q15 | W10・E2 の比較に、面積から換算した等価円径を含めるか | W10 は 2.2 の平均径（換算値を含む）で比べる。E2 は入力された径どうし（臨床仕様のとおり）だけ |

---

## 10. タスク分解

依存のないタスク（#1 #2 #4 #6）は並列に実装できる。対象ファイルはタスク間で重ならない。推論レベルは Fable に渡す値（low / medium / high / xhigh）、#4 は Codex の reasoning effort。差し戻したら1段上げる。

| # | タスク | 依存 | 対象ファイル | 受け入れ条件 | 検証コマンド | 実装担当 | 推論レベル |
|---|--------|------|--------------|--------------|--------------|----------|------------|
| 1 | 臨床データ（製品プリセット・NC 径・閾値・注意文テンプレート・規則と出典・補足文・拡張目標の文面） | なし | `src/js/data.js`、`tests/data.test.js` | 4.1 の名前がすべてある。製品6件が臨床仕様 7.2〜7.7 の表と一致（テスト: 製品ごとの径の数、XIENCE 2.25 に 48 がなく 2.50 にある、4.50 は 15・23 だけ、MEGATRON は 3.50〜5.00、Onyx の拡張限界は全径 `null`（2026-12-04 に添文の表4の値へ訂正。16章）、Nagomi 2.75 は 4.30、Orsiro 3.50 は 5.0、SYNERGY XD の 2.25 に 8 がなく 3.00 にある 等）。`MESSAGES` に E1〜E5・W1〜W10・I1〜I3 の 18 件。PMDA の URL がすべて `02_デバイス情報.md` に載っている文字列。`normalizeCustomProduct` が 7.8 の規則どおり（範囲外・拡張限界 < 径を拒否、重複除去・昇順）。DOM に触れない | `/usr/local/bin/node --test tests/data.test.js` | Fable | high |
| 2 | 知識画面の文面と出典一覧 | なし | `src/js/knowledge.js`、`tests/knowledge.test.js` | `SECTIONS` が 12.1〜12.9 の9節。テストが `docs/clinical-spec.md` の 12 章の各箇条書き（`- ` と `**` を除いた文）を読み、すべて `SECTIONS` に含まれることを確認する。`SOURCES` が 20 件（2026-12-04 に S33 を足して 21 件）で ID が 4.2 の一覧と一致、各 URL が `01_IVUSサイジング基準.md` に載っている文字列。本文中の `[S数字]` がすべて `SOURCES` にある | `/usr/local/bin/node --test tests/knowledge.test.js` | Fable | medium |
| 3 | 計算モジュール | #1 | `src/js/calc.js`、`tests/calc.test.js` | `compute` が 3.5 の形の `Result` を返す。**臨床仕様 14 章の計算例 17 件をすべてテストに入れ、通る**（例ごとに1テスト、番号をテスト名に入れる）。加えて境界値: EEM がリストの径と等しい／最小径未満（提案なし＋W8）／最大径超（頭打ち＋W8）、内腔が最大径超（提案なし＋W8）、切り上げ幅 0.25 は W4 なし・0.26 は W4、W5、拡張限界と等しい NC 目安は W6 なし、汎用と Onyx は I3（2026-12-04 から Onyx は W6 の照合。I3 は汎用とカスタムの未入力だけ。16章）、マージンつきの長さ、W2、PB 49.9 / 50.0 の W3、W9、W10、E1〜E5、I1、I2、片方の参照部だけの面積狭窄率、LMT で `primary` が `null`・`lm` が4件、OPTIVUS の 28 mm の分岐、製品別の行が6件（カスタムありで7件）。全角・カンマ小数・空白の解析。でたらめな入力（`null`、欠けたキー、オブジェクト）で例外が出ない。同じ入力で同じ結果。`result.diagram` が 7.3 の形 | `/usr/local/bin/node --test tests/calc.test.js` | Fable | xhigh |
| 4 | 図モジュール（長軸1枚＋断面3枚の SVG 生成） | なし | `src/js/diagram.js`、`tests/diagram.test.js` | 7.7 の受け入れ条件1〜6。7.8 の観点 1〜10 がテストにある | `/usr/local/bin/node --test tests/diagram.test.js` | Codex | high |
| 5 | 保存モジュール | #1 | `src/js/store.js`、`tests/store.test.js` | 4.5 の API。キーが `pciAssistant.v1.settings` / `pciAssistant.v1.draft`。保存→読み込みで同じ値。壊れた JSON・型違い・未知のキー・長すぎる文字列・不正なカスタム製品で既定値に戻り例外が出ない。`storage` が `null` や例外を投げる偽物でも動く（`available === false`）。`clearDraft` 後は既定の入力。設定は消えない | `/usr/local/bin/node --test tests/store.test.js` | Fable | high |
| 6 | ビルド・外部参照の検査・アイコン生成・manifest・確認用サーバ | なし | `scripts/build.js`、`scripts/make-icons.js`、`scripts/serve.js`、`src/pwa/manifest.webmanifest`、`tests/build.test.js` | 2.2 の流れと 2.3 の検査 V1〜V7。テストは一時フォルダ（`os.tmpdir()`）に小さな src を作って行う: 正常なら1ファイルにまとまり `<script src` と `<link rel="stylesheet"` が消える／埋め込んだ JS 中の `</script>` と CSS 中の `</style>` がエスケープされる／外部の `<script src="https://…">`・`<img src>`・`@import`・`url(http…)`・`fetch(`・許可リスト外の `href`・一覧にない URL 文字列がそれぞれ違反になる／許可リストの3つの参照と `serviceWorker.register('sw.js')` は通る／2回ビルドして同じ内容／`sw.js` がなくても成功し、あれば版が置き換わる。アイコン4つが正しい PNG（シグネチャ、寸法 192・512・180・512、8 ビット RGB）。maskable 版は安全領域の外が地色。manifest は `name`「PCIアシスタント」、`start_url` と `scope` が `./`、`display: standalone`、`lang: ja`。`serve.js` は `/` と `/index.html` に同じ内容を返し、`.webmanifest` に `application/manifest+json` を付ける。npm の依存なし | `/usr/local/bin/node --test tests/build.test.js` | Fable | high |
| 7 | 画面（骨組み・CSS・UI 制御） | #1 #2 #3 #4 #5 #6 | `src/index.html`、`src/css/app.css`、`src/js/ui.js`、`tests/dist.test.js` | 5章のフローと 6章の画面がすべて動く。`/usr/local/bin/node scripts/build.js` が成功し `dist/index.html` が file:// で動く（白画面にならず、コンソールにエラーなし）。`tests/dist.test.js`: 一時フォルダへの本番ビルドが検査を通る／免責文と「AI 下書き・臨床未監修」が含まれる／数値欄 20 個すべてに `inputmode="decimal"`／`type="module"` と `<a href="http` がない／`data.js` と `knowledge.js` の `refs` がすべて `SOURCES` にある。ブラウザ確認: 幅 360・390・430 px で横スクロールなし、14章の例 1・9・12・13 を入力して同じ結果と図が出る、再読み込みで入力が残る、「新規入力」で消える、カスタム製品名に `<b>` を入れても文字として出る | `/usr/local/bin/node scripts/build.js && /usr/local/bin/node --test "tests/*.test.js"` | Fable | high |
| 8 | Service Worker（最後） | #6 #7 | `src/pwa/sw.js`、`tests/sw.test.js` | ネットワーク優先・失敗したらキャッシュ。キャッシュ名は `pci-assistant-` ＋ 版（`__PCI_CACHE_VERSION__`）。同一オリジンの GET だけ扱う。`/`（末尾がスラッシュ）と `/index.html` とナビゲーション要求を同じ1つのエントリとして保存・返却する。`install` で入口・manifest・アイコンを取り込み `skipWaiting`、`activate` で名前の違う古い `pci-assistant-` キャッシュを消して `clients.claim`。テストは `vm` で `sw.js` を読み、偽の `self`・`caches`・`fetch` で検査: 通信成功時は新しい応答を返してキャッシュを更新／通信失敗時はキャッシュを返す／`/` で保存したものが `/index.html` でも返る／古いキャッシュが消える／他オリジン・POST は触らない。`dist/sw.js` に `__PCI_CACHE_VERSION__` が残らない。file:// では登録されない | `/usr/local/bin/node scripts/build.js && /usr/local/bin/node --test "tests/*.test.js"` | Fable | high |

---

## 11. 検証方法

- ビルド（外部参照ゼロの検査を含む。違反があれば終了コード 1）:
  `/usr/local/bin/node scripts/build.js`
- 型チェック / lint: なし（依存を入れない方針）。構文の確認は `/usr/local/bin/node --check src/js/<ファイル>.js`
- テスト（全部）: `/usr/local/bin/node --test "tests/*.test.js"`
  - `tests/` とだけ書くと Node v24 では失敗する。必ず引用符つきの `"tests/*.test.js"` で指定する。
  - 作業フォルダは iCloud 同期下なので、テストの一時ファイルは `os.tmpdir()` に作り、作業フォルダに残さない。node_modules を作らない。
- 外部参照ゼロの追加確認（ビルドの検査とは別の目で見る）:
  `grep -nE '(src|href)="(https?:)?//' dist/index.html`（何も出ないこと）、`grep -c '<script src' dist/index.html`（0）
- 起動確認（file://）:
  1. `dist/index.html` をダブルクリックで開く（Mac の Chrome と Safari）。白画面にならず、コンソールにエラーが出ない。
  2. 14章の例を入力する: 遠位参照部 EEM 最小 3.10・最大 3.30 → 提案 3.00 mm。製品を XIENCE Skypoint、病変長 18.1 → 23 mm。近位参照部 EEM 4.00・4.20 → 近位 NC 目安 4.00 mm と W6。
  3. 図が入力のたびに変わる。値を消した部位は「未入力」になる。
  4. 再読み込みで入力と設定が残る。「新規入力」で入力だけ消える。
  5. 開発者ツールのネットワーク欄に、`index.html` 以外の通信が出ない（manifest とアイコンの読み込み失敗は file:// では通信に当たらない）。
  6. 画面幅 360・390・430 px と PC 幅で横スクロールがない（`document.documentElement.scrollWidth <= clientWidth`）。
- 起動確認（PWA。タスク 8 の後）:
  1. `/usr/local/bin/node scripts/serve.js`（`http://localhost:8765/` で dist を配信）。
  2. Service Worker が登録され、キャッシュ名が `pci-assistant-<版>` の1つだけ。
  3. サーバを止めても `/` と `/index.html` のどちらも開ける。
  4. ソースを1文字変えてビルドし直し、サーバを戻して開く → 新しい版が出て、古いキャッシュが消える。
  5. 確認が終わったら、ブラウザの localhost の Service Worker とキャッシュを削除する（次の確認に古い版を残さない）。
- 臨床内容の確認: 計算例 17 件（テスト）に加え、`data.js` の製品表と `knowledge.js` の文面を臨床仕様 7章・12章と突き合わせる独立レビューを行う。

---

## 12. 検討した代替案

| 案 | 採用しなかった理由 |
|---|---|
| 1画面に入力と結果を縦に並べる（タブなし） | 入力 20 欄＋図＋表で縦に長くなりすぎ、片手で行き来しにくい。提案の帯＋結果タブのほうが入力中も提案が見える |
| 図を入力画面にも出す | 画面が長くなる。入力中は帯で提案だけ見せ、図は結果画面にまとめる |
| manifest の `<link>` と Service Worker の登録を、http(s) のときだけ JS で差し込む | iPhone の「ホーム画面に追加」が静的な `<link rel="apple-touch-icon">` を読む挙動に合わせ、静的な参照を許可リスト3件で管理するほうが確実で検査もしやすい |
| 出典の URL をタップできるリンクにする | タップで外部サイトへ移動する導線になる。「外部参照ゼロ」を機械的に検査しやすいよう、文字として表示するにとどめた |
| アイコンの PNG をリポジトリに置く | バイナリを手で管理することになる。Node 標準の zlib で毎回同じ PNG を生成するほうが再現できる |
| 計算結果とは別に、図用の変換を UI で行う | 図の入力モデルを計算モジュールが作って `Result.diagram` に入れれば、UI は渡すだけで済み、図モジュールの担当は入力モデルだけ知っていればよい |
| 数値を浮動小数点のまま丸める | 3.245 × 100 が 324.4999… になるなど境界で誤る。0.01 単位の整数で持つ |

---

## 13. 独立レビュー後の変更（2026-12-02）

独立レビュー2件（臨床内容・要件／不具合・セキュリティ・配布）の指摘を受けて、次のとおり変えた。臨床の規則・文言の正は `docs/clinical-spec.md`（6章の補足、3.3、4章、9.1、9.3、12.8、12.9、13.0、14章の例 18〜21）。

| 区分 | 変更 |
|---|---|
| 計算（calc.js） | W11（換算値を含む内腔 > EEM）、W12（径の計算に等価円径・1方向の径を使った）、I4（近位部の照合値 > 提案径）を追加。提案文を値の求め方で言い分け。内腔基準で最小径未満は W4 でなく W8。近位部の拡張限界の照合値は、NC 目安が求まらない・頭打ちのとき近位参照部の平均径そのもの（`nc.checkValue`・`nc.checkIsBasis`）。W6 のカスタム製品は末尾の括弧書きだけ「（施設設定）」に替える |
| 拡張目標（9.1） | `targets.primary.target`（大きい方の1行まとめ）を廃止。`absolute.caveat`（EAPCI 2018 本文の小血管の注記）と `absolute.aboveReference`（平均 RLA < 5.5 mm² のとき）を追加。出典の確度を「高」に |
| データ（data.js・knowledge.js） | 9.3 の LM 行を「DKCRUSH VIII（IVUS-ACS も同じ値）」・出典 [S5][S14] に訂正。出典ごとの確認の範囲 `SOURCES[].checked` を追加。SYNERGY XD の国内製品ページの URL を出典に追加。`[D 3節]` → `[D]` |
| 画面（ui.js・index.html） | 部位カードには I1 を出さない（「面積から換算」のバッジで示す。結果画面の一覧には出す）。W11・W12 は部位カードにも出す。E4 に欄の名前を付ける。「ほかの基準」の開閉を再計算で保つ。未保存のカスタム製品の削除に確認。保存に失敗したら入力画面と設定画面で知らせる。JavaScript が動かない環境向けの案内（起動時に隠す）。数値欄に `maxlength="16"`（保存できる長さと揃える） |
| Service Worker（sw.js） | ナビゲーションは元の要求のまま取りに行く（`/index.html` → `/` へ転送するホストで開けなくなる不具合を解消）。入口ページ以外へのナビゲーションは扱わない。入口ページを保存できない版はインストールを失敗させる（転送された応答は中身を作り直して保存）。5xx のときは手元の版を返す。キャッシュ名に置き場所を入れ（`pci-assistant-<置き場所>-<版>`）、同じ置き場所の古い版だけを消す |
| ビルド（build.js） | ビルド ID を、埋め込んだ CSS・JS だけでなく index.html・manifest・sw.js からも作る（どれを変えても Service Worker の版が上がる） |

既知のこと: file:// で開くと Chrome のコンソールに manifest の CORS エラーが1件出る（動作に影響なし。ホスティング時は出ない）。

### 13.1 2巡目のレビュー後の変更（2026-12-02）

- Service Worker: 入口ページは、ナビゲーションでも `index.html` を `cache: 'no-cache'` で取り直す（ブラウザの HTTP キャッシュが残っていても古い版を出さない）。転送を経た応答は中身だけの応答に作り直して返し、保存する。実ブラウザ（Chrome）で、転送・max-age=600・キャッシュ指定なし（推定キャッシュ）・2か所配置・版の更新・更新時 503・稼働中 503・オフラインの各場面を確認した。
- 情報 I4: 照合値が近位参照部の径そのもののときは「近位参照部の{境界}径 …」の文言にする（NC 目安と書かない）。NC カードと製品別の説明文も同じ書き分け。
- 注意 W12: 径を提案できたときだけ出す。
- 保存の失敗: 下書きと設定の失敗を別々に覚え、どちらかが失敗中なら警告を出す。失敗した下書きは次の機会に保存し直す。

## 14. 入力画面の図（2026-12-03）

利用者から受け取った別の試作アプリを参考に、入力画面に血管の図を入れた。設計・採否の理由・決めたことは `docs/design-input-diagram.md`、臨床面の決まりは臨床仕様 10.1、見本は `docs/mockups/input-diagram.html`。計算の規則は変えていない。

| 区分 | 変更 |
|---|---|
| 計算（calc.js） | `result.diagram.sites[部位]` に `lumenShape`・`eemShape`（境界ごとの面積・最小径・最大径。解析できた欄だけ、矛盾があっても入力のまま）と `inputError`（E1・E2・E3・W11、E4 の欄がある部位）を追加。`result.diagram.lesionLengthError` を追加 |
| 図（diagram.js 1.1.0） | `renderInputSection`（部位ごとの断面図）、`renderSiteMap`（見取り図）、`siteMapLayout`（番号のボタンの位置）、`renderGuide`（図の見方）を追加。結果タブの `renderLongitudinal`・`renderCrossSection` の出力は変えていない |
| 画面（index.html・app.css・ui.js） | 「病変の位置と長さ」カード（見取り図・番号のボタン・病変長・MLA 位置）を症例情報の下へ。「図の見方」を追加。部位カードに番号・役割のタグ・断面図を足し、派生値を図の右へ。入力中の欄を図に紫で示し「入力中: …」を出す。キーボードが出ているときは部位のカード全体が見える位置へ動かす（visualViewport） |
| 独立レビュー後 | はみ出しの注記（`inputSectionNote`）、カテーテルの目印を内腔の中心から外す、ステントの円を EEM の中心に、見取り図の ② を「MLA」・参照部から 50 以上・値のない部位は灰色・病変長の「入力を確認」、E4 の部位も「入力を確認」、`lesionLengthError` を追加。詳細は `docs/design-input-diagram.md` 10章 |

## 15. アプリ名とアイコン（2026-12-03）

- アプリ名を「PCIアシスタント」から「ステント先生」に変えた（manifest の `name`・`short_name`、`<title>`、`apple-mobile-web-app-title`、ヘッダ）。保存のキー（`pciAssistant.v1.*`）、Service Worker のキャッシュ名（`pci-assistant-`）、GitHub のリポジトリ名と公開 URL は変えていない（変えると保存した入力やホーム画面のアプリが引き継がれないため）。
- アイコンは利用者が用意した画像に替えた。元画像は `assets/icon-source.png`（1254×1254、8 ビット RGB。受け取った WebP を PNG にし、色の情報とメタデータのチャンクを除いた）。
- `scripts/make-icons.js` は元画像から4つの PNG を作る（Node 標準だけ。同じ入力なら同じ出力）。
  1. 角丸の外の黒い縁と角を消す。縁の幅と角丸の半径は画像から見つけ、にじみを避けて内側へ寄せた角丸の四角の外の画素を、その形の上のいちばん近い点の色で塗る（背景のグラデーションを外へ延ばす）。iOS・Android がそれぞれの形で角を切るので、全面を塗った正方形にする。
  2. 面積平均で 192・512・180 px に縮める。
  3. maskable 版（512 px）は、絵と文字の最も遠い点（中心から幅の 53.1%）が安全領域（半径 40%）に収まるよう 0.72 倍に縮め、まわりは背景を延ばす。
  4. PNG は行ごとにフィルタを選んで圧縮する（4枚で約 350 KB）。

## 16. 一次資料との照合による臨床内容の訂正（2026-12-04）

別アプリ「ステント先生ver.2」の裏取り（`../ステント先生ver.2/docs/clinical-review.md`）で添付文書・論文の原文を読み直し、`docs/research/` の2本を直した（2026-12-03）。その結果を臨床仕様とアプリに入れた。臨床の規則・文言の正は `docs/clinical-spec.md`（冒頭の訂正の一覧、3.2、4章、7.5、12.4、13章、13.0）。計算の規則（丸め・判定）は変えていない。

| 区分 | 変更 |
|---|---|
| データ（data.js） | Resolute Onyx の拡張限界を全径 `null` から添文の表4「拡張限度」の値に（2.25・2.50 → 3.50、2.75・3.00 → 4.00、3.50・4.00 → 5.00）。出典の表記を「表1・表4」、確度の注記「サイズ」を削除。`NC_SOURCE` を NC イマージの添文から NC TREK NEO（径の列は国内製品ページのコンプライアンスチャート、使用目的は添文 381005_22300BZX00272000_B_01_02）に。NC バルーン径のリストの値は同じ |
| 知識画面（knowledge.js） | 12.4 に、平均内腔径がステント径と等しいときの扱い（EAPCI 2018 は切り上げ幅 0 mm を含み、本アプリもその径。ILUMIEN IV の試験計画書は一つ大きい径）を追加。方法の並びに EAPCI 2018 の図にある「参照部の平均 mid-wall」を入れ、本文と図で mid-wall の指すものが違うことを添えた。出典 [S33]（ILUMIEN IV の試験計画書）を `SOURCES` に追加（21 件） |
| 画面に出る変化 | Onyx を選ぶと、情報 I3（拡張限界は添付文書で確認）の代わりに、近位部の照合値が拡張限界を超えたとき注意 W6 が出る。製品別の候補の表で Onyx の拡張限界が数値になり、照合が「不明」でなくなる。NC バルーン径のリストの出典名と URL が変わる。知識画面 12.4 と出典一覧（S33）が変わる |
| 理由 | Onyx: 添付文書の第5版に表4があり、国内製品ページの MSID とも一致した。NC: NC イマージは使用目的でステント留置時の後拡張を 2.0〜5.0 mm 径のモデルに限るため、5.50・6.00 mm を含むリストの出典として合わない。NC TREK NEO は同じ13径で、使用目的に径の制限がない |
| テスト | data.test.js（Onyx の拡張限界、NC の出典と径の列、出典 URL の数え方）、calc.test.js（Onyx の W6、I3 は汎用とカスタムの未入力だけ、製品別の行）、knowledge.test.js（S33 を含む 21 件） |
