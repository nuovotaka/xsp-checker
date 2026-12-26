# XSPエントリールールチェック

XSPオプションのエントリー前に採用ルールを確認し、取引を記録するmacOSアプリです（Tauri 2 + React + Rust）。
発注機能はありません。

## 対象の戦略

| 戦略 | 内容 |
|---|---|
| スプレッド | ブル・プット・スプレッド（プット売り）、幅$5、1枚 |
| シングル | コール買い／プット買い、1枚。スプレッド条件を満たさない相場で使う |

同時保有は両戦略の合算で1本です。月の損失上限（-$300）と3連敗ストップも合算で判定し、デモと実トレードは分けて扱います。

## 機能

### エントリーチェック

| 項目 | スプレッド | シングル |
|---|---|---|
| 相場環境 | 日足終値が20EMAの上、VIX 15〜20 | コールは20EMAの上、プットは下（VIX条件なし）。スプレッド条件の成立中は見送り |
| エントリー時DTE | 45〜65日 | 45〜65日 |
| ストライク | ショートの\|デルタ\| 0.25〜0.35 | ラインのすぐ外側の最初のストライク |
| FOMC | 25日前から新規休止 | 7日以内にあれば見送り |
| 1回の最大損失 | $450まで | 上限なし |
| その他 | 受取クレジット目標（幅の1/3）、週満期は建玉100以上・板幅4%以内 | 3分足トリガーの確認 |

- シングルでは、自分で判断したサポート／抵抗ライン価格（USD、小数点以下2桁まで）を記録できます。ラインの自動判定はしません。
- 判定が「見送り」でも記録はできます。
- VIXと恐怖貪欲指数は起動時に自動取得します。

### 注文履歴

- エントリーと返済の記録、削除
- 損益の計算
  - スプレッド: (受取クレジット − 買い戻し価格) × 100
  - シングル: (売却価格 − 支払いプレミアム) × 100
- 手数料を未入力にした場合の往復概算: スプレッド $8.92、シングル $4.36
- 月次損益、連敗数、停止状態の表示
- CSV出力（デモ／実トレードの表示中の記録。Macアプリは「ダウンロード」フォルダに保存し、同名のファイルは上書きしない）

### Obsidianへの保存（Macアプリ・デモのみ）

- 保存先: `~/github/obsidian-invest/invest/020_セカンドブレイン/投資/`（`src-tauri/src/vault.rs` の `NOTE_DIR`）
- エントリーで1取引1ノートを作成し、返済で同じノートを `Exit` にして返済記録と損益を追記します。
- ノートは本文の「記録マーカー」で特定するので、ファイル名は変更できます。マーカー行は消さないでください。
- アプリで記録を削除しても、ノートは残ります。
- 実トレードは保存しません。Gitのコミットとプッシュはアプリでは行いません。
- 保存に失敗しても、アプリ内の記録は残ります。

### ルール・参考

採用ルール、FOMCで避ける日、実践上の注意点を表示します。

## 必要な環境

- Apple SiliconのMac
- Node.js 22以降
- Rust 1.97（`rust-toolchain.toml` で指定）
- Xcode Command Line Tools

`src-tauri/.cargo/config.toml` は `rustc-wrapper.sh` を使います。このスクリプトのrustcの既定パスは作者の環境のものなので、別の環境では `REAL_RUSTC` を指定してください。

```bash
export REAL_RUSTC="$(rustup which rustc)"
```

## 開発

```bash
npm install
npm run dev       # Macアプリとして起動
npm run dev:web   # ブラウザーで起動（http://localhost:5173）
```

## テスト

```bash
npm test                        # 判定・損益・日付の計算
(cd src-tauri && cargo test)    # 保存とDB移行
npx tsc --noEmit -p .           # 型チェック
```

## dmgの作成

```bash
APPLE_SIGNING_IDENTITY=- CARGO_TARGET_DIR="$HOME/xsp-build" npx tauri build --bundles dmg
```

`~/xsp-build/release/bundle/dmg/` に作成されます。`src-tauri/target/` はGitの管理対象に入っているため、出力先を分けています。

署名は簡易署名（ad-hoc）で、Appleの公証は受けていません。別のMacで起動を止められた場合は、「システム設定 → プライバシーとセキュリティ」から許可してください。

## データ保存先

| 実行方法 | 保存先 |
|---|---|
| dmg・`.app` | `~/Library/Application Support/com.xsp.checker/xsp.db`（SQLite） |
| `npm run dev` | `~/Library/data/xsp.db`（SQLite） |
| `npm run dev:web` | ブラウザーのlocalStorage（`xsp_orders`） |

3つの保存先は同期されません。バックアップはアプリを終了してから、`xsp.db` で始まるファイル（`-wal`、`-shm` を含む）をまとめてコピーしてください。

以前の版のDBには、起動時に不足している列（`support_price`、`resistance_price`）を追加します。既存の記録は変わりません。

## ルールの変更

- 数値とFOMC日程: `src/types.ts` の `RULES` と `FOMC_DATES`
- 判定の内容: `src/logic.ts`
- 「ルール・参考」タブの文章: `src/components/RulesPanel.tsx`

変更後はテストを実行して、dmgを作り直してください。

## 外部データ

| データ | 取得元 |
|---|---|
| VIX | Yahoo Finance |
| 恐怖貪欲指数 | CNN Fear & Greed Index |

値に遅延があったり、取得に失敗したりすることがあります。発注前に証券会社の画面で確認してください。

## 既知の制限

- 3連敗で停止した後の「手動で再開」ボタンはありません。
- 建玉数は判定に使うだけで、保存しません。
- VIXの欄の出典表示は「CBOE VIX 日次データ」ですが、実際の取得元はYahoo Financeです。
- iOS版はありません。

## 主なファイル

```text
src/                 画面（React + TypeScript）
  logic.ts           判定・損益・日付の計算
  api.ts             保存、CSV出力、外部データ取得
  dialog.ts          アプリ内ダイアログ
  components/        各画面の部品
src-tauri/src/       Rust（db.rs がSQLiteの保存と移行、export.rs がCSV保存、vault.rs がObsidian保存）
tests/               logic.ts のテスト
```
