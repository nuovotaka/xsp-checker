//! デモ取引を Obsidian vault のノート（1取引1ノート）に保存する。
//! 形式は vault の「デモ取引の記録仕様（投資DB）」と既存ノートに合わせる。

use crate::db::Order;
use anyhow::{ensure, Context, Result};
use chrono::{Datelike, NaiveDate, Weekday};
use serde::Deserialize;
use std::fs::OpenOptions;
use std::io::Write;
use std::path::{Path, PathBuf};

/// ホームフォルダから見たノートの保存先
pub const NOTE_DIR: &str = "github/obsidian-invest/invest/020_セカンドブレイン/投資";

#[derive(Debug, Deserialize)]
pub struct Check {
    pub label: String,
    pub status: String,
    pub detail: String,
}

/// 取引の識別子。DBを作り直しても重ならないよう記録時刻を含める
fn marker(kind: &str, order: &Order) -> String {
    let time: String = order.created_at.chars().filter(char::is_ascii_digit).collect();
    format!("記録マーカー: XSPC-{kind}-{}-{time}", order.id)
}

fn is_spread(order: &Order) -> bool {
    order.spread_type == "spread" || order.long_strike > 0.0
}

fn side(order: &Order) -> &'static str {
    if order.option_type == "call" { "コール" } else { "プット" }
}

fn expiry_kind(expiry: &str) -> &'static str {
    match NaiveDate::parse_from_str(expiry, "%Y-%m-%d") {
        Ok(d) if d.weekday() == Weekday::Fri && (15..=21).contains(&d.day()) => "月満期",
        _ => "週満期",
    }
}

fn strike_text(order: &Order) -> String {
    if is_spread(order) {
        format!("{}/{}", order.short_strike, order.long_strike)
    } else {
        order.short_strike.to_string()
    }
}

fn entry_note(order: &Order, checks: &[Check]) -> String {
    let spread = is_spread(order);
    let price = order.actual_credit.unwrap_or(order.credit);
    let date = order.entry_date_jst.get(..10).unwrap_or(&order.entry_date_jst);
    let trade = if spread { "スプレッド" } else { "シングル" };

    let mut note = format!(
        "---\nbase: \"[[投資.base]]\"\n状態: Entry\n種別: オプション\n確認日: {date}\n取引タイプ: {trade}\n\
         満期: {}\nプレミアム／クレジット: {price:.2}\nコール／プット: {}\n$ストライク: \"{}\"\n$損益:\n\
         デモ／実トレード: デモ\n---\n\n",
        order.expiry, side(order), strike_text(order),
    );
    let title = if spread {
        "XSP ブルプットスプレッド（1枚、デモ）".to_string()
    } else {
        format!("XSP シングル（{}買い・1枚、デモ）", side(order))
    };
    note += &format!("{title}のエントリー記録。XSPエントリールールチェックから自動追加。\n\n");

    note += &format!("## 判定結果\n\n- 総合判定: {}\n", order.verdict);
    if !checks.is_empty() {
        let count = |s: &str| checks.iter().filter(|c| c.status == s).count();
        note += &format!(
            "- 項目別チェック: 合格 {}／注意 {}／不合格 {}／未判定 {}（全{}項目）\n",
            count("ok"), count("warn"), count("ng"), count("pending"), checks.len(),
        );
        for c in checks {
            let mark = match c.status.as_str() {
                "ok" => "✓",
                "warn" => "⚠",
                "ng" => "✗",
                _ => "—",
            };
            note += &format!("  - {mark} {}：{}\n", c.label, c.detail);
        }
    }

    if !spread {
        let line = order.support_price.or(order.resistance_price);
        let name = if order.option_type == "call" { "戻り高値" } else { "押し安値" };
        note += &format!(
            "\n## ライン価格\n\n- ライン価格（{name}の実体）: {}\n",
            line.map_or("未入力".to_string(), |v| format!("{v:.2}")),
        );
    }

    let ema = match order.sp500_vs_20ema.as_deref() {
        Some("above") => "終値が20EMAの上",
        Some("below") => "終値が20EMAの下",
        _ => "未確認",
    };
    let vix = if order.vix > 0.0 { format!("{:.2}", order.vix) } else { "未入力".to_string() };
    note += &format!("\n## 相場環境\n\n- S&P500と20EMA（日足）: {ema}\n- VIX: {vix}\n");

    note += &format!(
        "\n## 補足\n\n- エントリー日時: {}（日本時間。満期 {}・{}）\n- エントリー日時（米国東部時間）: {}\n",
        order.entry_date_jst, order.expiry, expiry_kind(&order.expiry), order.entry_date_est,
    );
    if spread {
        note += &format!(
            "- ショート|デルタ|: {:.2}\n- 最大損失: ${:.0}\n- 手仕舞い: 利確50%・損切りなし・21DTE決済\n",
            order.delta, order.max_loss,
        );
    } else {
        note += &format!(
            "- 最大損失: ${:.0}（プレミアム×100）\n- 手仕舞い: 3分足20EMAを終値で逆向きに抜けたら次の足\n",
            order.max_loss,
        );
    }
    if let Some(memo) = &order.memo {
        note += &format!("- メモ: {memo}\n");
    }
    note + &format!("\n{}\n", marker("ENTRY", order))
}

/// frontmatter の該当行だけを書き換える
fn set_property(note: &str, key: &str, value: &str) -> Result<String> {
    let mut lines: Vec<String> = note.split('\n').map(str::to_string).collect();
    ensure!(lines.first().is_some_and(|l| l.trim_end() == "---"), "ノートのプロパティが見つかりません");
    let end = lines
        .iter()
        .skip(1)
        .position(|l| l.trim_end() == "---")
        .context("ノートのプロパティが閉じられていません")?
        + 1;
    let new = format!("{key}: {value}");
    match lines[1..end].iter().position(|l| l.starts_with(&format!("{key}:"))) {
        Some(i) => lines[i + 1] = new,
        None => lines.insert(end, new),
    }
    Ok(lines.join("\n"))
}

fn add_exit(note: &str, order: &Order, commission: f64) -> Result<String> {
    let (Some(date), Some(exit), Some(pnl)) = (&order.exit_date_jst, order.exit_price, order.pnl) else {
        anyhow::bail!("返済の記録がありません");
    };
    let entry = order.actual_credit.unwrap_or(order.credit);
    let net = pnl - commission;
    let (label, formula) = if is_spread(order) {
        ("買い戻し価格", format!("（受取クレジット ${entry:.2} − 買い戻し価格 ${exit:.2}）"))
    } else {
        ("売却価格", format!("（売却価格 ${exit:.2} − 支払いプレミアム ${entry:.2}）"))
    };
    let estimated = if order.commission.is_none() { "（未入力のため概算）" } else { "" };

    let updated = set_property(&set_property(note, "状態", "Exit")?, "$損益", &format!("{net:.2}"))?;
    Ok(format!(
        "{}\n\n---\n\n## 返済記録\n\n返済（エグジット）記録。XSPエントリールールチェックから自動追記。\n\n\
         - 返済日時: {date}（日本時間）\n- 返済の理由:\n- 返済メモ: {}\n- {label}: ${exit:.2}\n\
         - 手数料（往復）: ${commission:.2}{estimated}\n\
         - 実現損益（手数料込み）: ${net:.2} = {formula}×100 − 手数料 ${commission:.2}\n\n{}\n",
        updated.trim_end(),
        order.exit_memo.as_deref().unwrap_or(""),
        marker("EXIT", order),
    ))
}

/// この取引のエントリーノートを探す（ファイル名を変えても見つかる）
fn find_note(dir: &Path, order: &Order) -> Result<Option<(PathBuf, String)>> {
    let wanted = marker("ENTRY", order);
    for item in std::fs::read_dir(dir).context("保存先を読めません")? {
        let path = item?.path();
        if path.extension().is_some_and(|e| e == "md") {
            let Ok(text) = std::fs::read_to_string(&path) else { continue };
            if text.lines().any(|l| l.trim_end() == wanted) {
                return Ok(Some((path, text)));
            }
        }
    }
    Ok(None)
}

/// 同名のノートは上書きせず、連番を付ける
fn create_note(dir: &Path, order: &Order, content: &str) -> Result<PathBuf> {
    let kind = if is_spread(order) {
        "スプレッド・プット売り".to_string()
    } else {
        format!("シングル・{}買い", side(order))
    };
    let date = order.entry_date_jst.get(..10).unwrap_or("日付不明");
    let stem = format!("XSP デモエントリー（{kind}） {date}（満期 {}）", order.expiry);
    ensure!(!stem.contains(['/', '\\']), "ファイル名が不正です: {stem}");

    for n in 1..100 {
        let name = if n == 1 { format!("{stem}.md") } else { format!("{stem} ({n}).md") };
        let path = dir.join(name);
        match OpenOptions::new().write(true).create_new(true).open(&path) {
            Ok(mut file) => {
                file.write_all(content.as_bytes()).context("ノートの書き込みに失敗")?;
                return Ok(path);
            }
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => continue,
            Err(e) => return Err(e).context("ノートの作成に失敗"),
        }
    }
    anyhow::bail!("同名のノートが多すぎます: {stem}")
}

/// 取引の現在の状態をノートに反映する。実トレードは保存せず None を返す
pub fn sync(dir: &Path, order: &Order, checks: &[Check], commission: f64) -> Result<Option<PathBuf>> {
    if order.mode != "demo" {
        return Ok(None);
    }
    ensure!(dir.is_dir(), "保存先のフォルダがありません: {}", dir.display());
    let closed = order.exit_date_jst.is_some();

    let Some((path, note)) = find_note(dir, order)? else {
        // この機能より前の記録を返済した場合は、エントリーと返済をまとめて作る
        let mut note = entry_note(order, checks);
        if closed {
            note = add_exit(&note, order, commission)?;
        }
        return create_note(dir, order, &note).map(Some);
    };

    let done = marker("EXIT", order);
    if closed && !note.lines().any(|l| l.trim_end() == done) {
        let temp = path.with_extension("md.tmp");
        std::fs::write(&temp, add_exit(&note, order, commission)?).context("ノートの書き込みに失敗")?;
        std::fs::rename(&temp, &path).context("ノートの更新に失敗")?;
    }
    Ok(Some(path))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_dir(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("xsp-vault-{}-{name}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn order() -> Order {
        serde_json::from_value(serde_json::json!({
            "id": 3, "mode": "demo", "spread_type": "single", "option_type": "call",
            "entry_date_jst": "2026-12-26 23:48", "entry_date_est": "2026-12-26 09:48",
            "expiry": "2027-02-19", "short_strike": 723.0, "long_strike": 0.0, "delta": 0.0,
            "credit": 19.48, "vix": 20.38, "dte": 55, "max_loss": 1948.0, "verdict": "エントリー可",
            "resistance_price": 722.95, "created_at": "2026-12-26 14:48:00"
        }))
        .unwrap()
    }

    fn close(mut o: Order) -> Order {
        o.exit_date_jst = Some("2026-12-27 00:54".into());
        o.exit_price = Some(21.79);
        o.exit_memo = Some("20EMA".into());
        o.pnl = Some(231.0);
        o
    }

    #[test]
    fn creates_entry_then_appends_exit_once_keeping_user_edits() {
        let dir = temp_dir("flow");
        let checks = vec![Check { label: "トリガー".into(), status: "ok".into(), detail: "d".into() }];
        let path = sync(&dir, &order(), &checks, 4.36).unwrap().unwrap();
        let entry = std::fs::read_to_string(&path).unwrap();
        for part in ["状態: Entry", "$ストライク: \"723\"", "722.95", "合格 1／", "月満期"] {
            assert!(entry.contains(part), "{part}");
        }

        // Obsidianでの追記とファイル名変更
        let renamed = dir.join("自分の名前.md");
        std::fs::write(&path, entry + "\n手書きのメモ\n").unwrap();
        std::fs::rename(&path, &renamed).unwrap();

        let closed = close(order());
        assert_eq!(sync(&dir, &closed, &[], 4.36).unwrap().unwrap(), renamed);
        sync(&dir, &closed, &[], 4.36).unwrap();
        let text = std::fs::read_to_string(&renamed).unwrap();
        assert!(text.contains("状態: Exit") && text.contains("$損益: 226.64"));
        assert!(text.contains("手書きのメモ"));
        assert_eq!(text.matches("## 返済記録").count(), 1);
        assert_eq!(std::fs::read_dir(&dir).unwrap().count(), 1);
    }

    #[test]
    fn skips_live_never_overwrites_and_backfills() {
        let dir = temp_dir("edge");
        let mut live = order();
        live.mode = "live".into();
        assert!(sync(&dir, &live, &[], 4.36).unwrap().is_none());

        let first = sync(&dir, &order(), &[], 4.36).unwrap().unwrap();
        let mut other = order();
        other.id = 4;
        let second = sync(&dir, &close(other), &[], 4.36).unwrap().unwrap();
        assert_ne!(first, second);
        assert!(std::fs::read_to_string(second).unwrap().contains("## 返済記録"));
        assert!(std::fs::read_to_string(first).unwrap().contains("状態: Entry"));

        assert!(sync(&dir.join("none"), &order(), &[], 4.36).is_err());
    }
}
