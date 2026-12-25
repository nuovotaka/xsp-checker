# XSPエントリールールチェック

XSPプットスプレッド（幅$5・1枚・同時保有1本）の採用済みルールに照らして判定するElectronデスクトップアプリです。

## 起動方法

```bash
npm install
npm run dev
```

初回起動時にVIX（Yahoo Finance）と恐怖貪欲指数（CNN）を自動取得します。

## 機能

- **エントリーチェックタブ**: DTE・デルタ・VIX・クレジット目標・最大損失・FOMC回避・S&P500 vs 20EMAを自動判定。エントリー可／注意／見送りを表示。
- **注文履歴タブ**: デモ／実トレードを切り替えて管理。月次損益・連敗カウント・停止判定。CSVエクスポート機能付き。
- **ルール・参考タブ**: 採用済みルール一覧・FOMC回避日一覧・実践上の注意点。

## ルール定数の変更方法

`src/types.ts` の `RULES` と `FOMC_DATES` を直接編集してから `npm run build` で再ビルドします。

## データ保存先

注文履歴は `data/xsp.json`（開発時）または `~/Library/Application Support/xsp-checker/data/xsp.json`（配布アプリ時）に保存されます。

## macOS .app のビルド

```bash
npm run build:app
```

`release/` フォルダに `.dmg` が生成されます。

## 技術構成

- **フロントエンド**: React 19 + Tailwind CSS 4 + Vite 6
- **デスクトップ**: Electron 33
- **データ**: JSONファイル（ネイティブモジュール不要）
- **外部データ**: VIX → Yahoo Finance API / 恐怖貪欲指数 → CNN API
