# ステント先生（IVUS ステントサイジング）

旧称「PCIアシスタント」（2026-12-03 に改名）。

**AI 下書き・臨床未監修。** 計算補助・教育用のツールです。最終判断は術者が行ってください。

IVUS で測った近位参照部・MLA 部位・遠位参照部の内腔と EEM、病変長を入力すると、ステントの径と長さの候補を根拠（出典・確度）つきで示し、長軸と断面の模式図を描きます。生成 AI は使わず、`docs/clinical-spec.md` の固定ルールで計算します。外部へは一切通信しません。

## 使い方

- **公開 URL（GitHub Pages）**: https://chestnut8811-star.github.io/pci-assistant/
  - スマホの Safari・Chrome で開きます。iPhone は Safari の共有ボタン →「ホーム画面に追加」、Android は Chrome のメニュー →「ホーム画面に追加」で、アプリのように起動できます。一度開けばオフラインでも開けます。
  - URL を知っていれば誰でも開けます（検索エンジンには載せない設定）。
- **PC で開く**: `dist/index.html` をダブルクリック。このファイル1つで動きます（通信なし）。
- **画面**（下部のタブ）
  - 入力: 症例情報（血管・セグメント）、病変の位置と長さ（見取り図・病変長）、3部位の内腔・EEM（面積／最小径／最大径）。部位ごとの断面図が入力に合わせて描かれ、選んでいる欄は図に紫色で示されます。見取り図の番号を押すと、その部位の入力へ移ります。下の帯に提案が常に出ます。
  - 結果: 提案ステント（径 × 長さ）と根拠、注意・情報、図、後拡張 NC バルーン径の目安、留置後の拡張目標、計測値と派生値、製品別の候補。
  - 知識: サイジングの考え方・計算式・ガイドラインと出典一覧。
  - 設定: 使う製品（汎用／6製品／カスタム）、径の決め方（EEM 基準／内腔基準）、ステント長のマージン、カスタム製品の登録。
- 入力値と設定は端末の中（localStorage）にだけ保存します。氏名・ID などの欄はありません。「新規入力」で入力だけを消せます。

## フォルダ構成

| パス | 内容 |
|---|---|
| `docs/requirements.md` | 要件定義書 |
| `docs/clinical-spec.md` | 臨床ロジック仕様書（計算式・閾値・文言・製品データの**正**） |
| `docs/design.md` | 設計書 |
| `docs/design-input-diagram.md` / `docs/mockups/` | 入力画面の図の設計と見本画面 |
| `docs/research/` | 調査資料（サイジング基準、デバイス情報。出典 URL つき） |
| `src/` | ソース（`index.html`、`css/app.css`、`js/*.js`、`pwa/`） |
| `scripts/build.js` | 1ファイル化と外部参照ゼロの検査（違反があればビルド失敗） |
| `assets/icon-source.png` | アプリアイコンの元画像（差し替えるときはこのファイルを置き換える。8 ビット RGB の正方形の PNG） |
| `scripts/make-icons.js` / `scripts/serve.js` | 元画像からアイコン4枚を作る / 確認用サーバ（localhost:8765） |
| `tests/` | Node 標準テスト |
| `dist/` | 配布物（ビルドで作る。手で編集しない） |

`src/js` の役割: `data.js`（臨床の数値・文言・製品）、`knowledge.js`（知識画面の文面と出典）、`calc.js`（計算）、`diagram.js`（SVG の図）、`store.js`（保存）、`ui.js`（画面制御）。

## ビルド・テスト・確認

Node は `/usr/local/bin/node` を使います（npm の依存はありません）。

```bash
/usr/local/bin/node scripts/build.js
```

```bash
/usr/local/bin/node --test "tests/*.test.js"
```

```bash
/usr/local/bin/node scripts/serve.js
```

- テストは引用符つきの `"tests/*.test.js"` で指定します（`tests/` だけだと Node v24 で失敗します）。
- `serve.js` は `http://localhost:8765/` で `dist/` を配信します。確認後は、ブラウザに残った localhost の Service Worker とキャッシュを削除してください。

## 臨床内容を変えるとき

1. `docs/clinical-spec.md` を直す（ここが正）。
2. `src/js/data.js`（数値・文言・製品）、`src/js/knowledge.js`（知識画面）、必要なら `src/js/calc.js`（規則）を直す。
3. テストを通す（`tests/data.test.js` と `tests/knowledge.test.js` は臨床仕様書の表・文面と機械的に突き合わせます）。
4. ビルドする。

## 公開するとき

- リポジトリ: https://github.com/chestnut8811-star/pci-assistant（ソースは `main`、公開する画面は `gh-pages`）
- 更新の手順（ソースを直したあと）:

```bash
git push origin main
```

```bash
/usr/local/bin/node scripts/deploy-pages.js
```

  - `deploy-pages.js` はテスト → ビルド（外部参照ゼロの検査つき）→ `dist/` の中身だけを `gh-pages` に送ります。どれかで失敗すると公開しません。反映まで1〜2分かかります。
  - 公開リポジトリなので、コミットのメールは GitHub の noreply アドレス（このリポジトリの `git config user.email`）にしてあります。noreply でないとスクリプトは止まります。
- ほかのサーバに置くときは、`dist/` の `index.html`・`manifest.webmanifest`・`sw.js`・`icons/` をそのまま同じ階層に置きます。
- Service Worker はネットワーク優先です。更新した版は次に開いたときに反映され、古いキャッシュは自動で消えます。
- 検索エンジンに載せない設定（`noindex`）が入っています。
- 製品のサイズ展開・拡張限界は調査時点（2026-12-02）の添付文書・メーカー資料によるもので、販売状況は変わります。施設の採用品は「カスタム製品」で登録できます。
