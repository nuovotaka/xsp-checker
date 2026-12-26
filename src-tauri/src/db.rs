use anyhow::{ensure, Context, Result};
use rusqlite::{Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use std::path::PathBuf;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Order {
    pub id: i64,
    pub mode: String,
    pub spread_type: String,
    pub option_type: String,
    pub entry_date_jst: String,
    pub entry_date_est: String,
    pub expiry: String,
    pub short_strike: f64,
    pub long_strike: f64,
    pub delta: f64,
    pub credit: f64,
    pub vix: f64,
    pub dte: i64,
    pub max_loss: f64,
    pub verdict: String,
    pub sp500_vs_20ema: Option<String>,
    pub short_bid: Option<f64>,
    pub short_ask: Option<f64>,
    pub long_bid: Option<f64>,
    pub long_ask: Option<f64>,
    pub actual_credit: Option<f64>,
    pub commission: Option<f64>,
    pub memo: Option<String>,
    pub exit_date_jst: Option<String>,
    pub exit_date_est: Option<String>,
    pub exit_price: Option<f64>,
    pub exit_memo: Option<String>,
    pub pnl: Option<f64>,
    pub created_at: String,
    pub support_price: Option<f64>,
    pub resistance_price: Option<f64>,
}

#[derive(Debug, Deserialize)]
pub struct NewOrder {
    pub mode: String,
    pub spread_type: String,
    pub option_type: String,
    pub entry_date_jst: String,
    pub entry_date_est: String,
    pub expiry: String,
    pub short_strike: f64,
    pub long_strike: f64,
    pub delta: f64,
    pub credit: f64,
    pub vix: f64,
    pub dte: i64,
    pub max_loss: f64,
    pub verdict: String,
    pub sp500_vs_20ema: Option<String>,
    pub short_bid: Option<f64>,
    pub short_ask: Option<f64>,
    pub long_bid: Option<f64>,
    pub long_ask: Option<f64>,
    pub actual_credit: Option<f64>,
    pub commission: Option<f64>,
    pub memo: Option<String>,
    pub support_price: Option<f64>,
    pub resistance_price: Option<f64>,
}

#[derive(Debug, Deserialize)]
pub struct ExitData {
    pub exit_date_jst: String,
    pub exit_date_est: String,
    pub exit_price: f64,
    pub exit_memo: Option<String>,
    pub pnl: f64,
}

/// 価格はドル単位で小数点以下2桁まで。正の有限値のみ受け付け、セントに丸めて返す
fn normalize_price(price: Option<f64>) -> Result<Option<f64>> {
    let Some(value) = price else { return Ok(None) };
    let cents = value * 100.0;
    ensure!(
        value.is_finite() && value > 0.0 && (cents - cents.round()).abs() < 1e-6,
        "ライン価格は0より大きく、小数点以下2桁までで入力してください: {value}"
    );
    Ok(Some(cents.round() / 100.0))
}

fn add_column_if_missing(conn: &Connection, name: &str, sql_type: &str) -> Result<()> {
    let exists: bool = conn
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM pragma_table_info('orders') WHERE name = ?1)",
            [name],
            |row| row.get(0),
        )
        .context("テーブル定義の確認失敗")?;
    if !exists {
        conn.execute_batch(&format!("ALTER TABLE orders ADD COLUMN {name} {sql_type};"))
            .with_context(|| format!("列の追加に失敗: {name}"))?;
    }
    Ok(())
}

pub struct Db {
    conn: Connection,
}

impl Db {
    pub fn open(path: PathBuf) -> Result<Self> {
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent).context("データディレクトリの作成に失敗")?;
        }
        let conn = Connection::open(&path)
            .with_context(|| format!("DB接続失敗: {}", path.display()))?;

        conn.execute_batch("PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;")
            .context("PRAGMA設定失敗")?;

        conn.execute_batch(
            "CREATE TABLE IF NOT EXISTS orders (
                id              INTEGER PRIMARY KEY AUTOINCREMENT,
                mode            TEXT    NOT NULL DEFAULT 'demo',
                spread_type     TEXT    NOT NULL DEFAULT 'single',
                option_type     TEXT    NOT NULL DEFAULT 'put',
                entry_date_jst  TEXT    NOT NULL,
                entry_date_est  TEXT    NOT NULL,
                expiry          TEXT    NOT NULL,
                short_strike    REAL    NOT NULL,
                long_strike     REAL    NOT NULL,
                delta           REAL    NOT NULL,
                credit          REAL    NOT NULL,
                vix             REAL    NOT NULL,
                dte             INTEGER NOT NULL,
                max_loss        REAL    NOT NULL,
                verdict         TEXT    NOT NULL,
                sp500_vs_20ema  TEXT,
                short_bid       REAL,
                short_ask       REAL,
                long_bid        REAL,
                long_ask        REAL,
                actual_credit   REAL,
                commission      REAL,
                memo            TEXT,
                exit_date_jst   TEXT,
                exit_date_est   TEXT,
                exit_price      REAL,
                exit_memo       TEXT,
                pnl             REAL,
                created_at      TEXT    NOT NULL DEFAULT (datetime('now'))
            );",
        )
        .context("テーブル作成失敗")?;

        // 後から追加した列。新規DB・既存DBとも末尾に NULL 可の列として追加する
        add_column_if_missing(&conn, "support_price", "REAL")?;
        add_column_if_missing(&conn, "resistance_price", "REAL")?;

        Ok(Self { conn })
    }

    pub fn get_orders(&self) -> Result<Vec<Order>> {
        let mut stmt = self
            .conn
            .prepare("SELECT * FROM orders ORDER BY id DESC")
            .context("クエリ準備失敗")?;

        let orders = stmt
            .query_map([], |row| {
                Ok(Order {
                    id: row.get(0)?,
                    mode: row.get(1)?,
                    spread_type: row.get(2)?,
                    option_type: row.get(3)?,
                    entry_date_jst: row.get(4)?,
                    entry_date_est: row.get(5)?,
                    expiry: row.get(6)?,
                    short_strike: row.get(7)?,
                    long_strike: row.get(8)?,
                    delta: row.get(9)?,
                    credit: row.get(10)?,
                    vix: row.get(11)?,
                    dte: row.get(12)?,
                    max_loss: row.get(13)?,
                    verdict: row.get(14)?,
                    sp500_vs_20ema: row.get(15)?,
                    short_bid: row.get(16)?,
                    short_ask: row.get(17)?,
                    long_bid: row.get(18)?,
                    long_ask: row.get(19)?,
                    actual_credit: row.get(20)?,
                    commission: row.get(21)?,
                    memo: row.get(22)?,
                    exit_date_jst: row.get(23)?,
                    exit_date_est: row.get(24)?,
                    exit_price: row.get(25)?,
                    exit_memo: row.get(26)?,
                    pnl: row.get(27)?,
                    created_at: row.get(28)?,
                    support_price: row.get("support_price")?,
                    resistance_price: row.get("resistance_price")?,
                })
            })
            .context("クエリ実行失敗")?
            .collect::<Result<Vec<_>, _>>()
            .context("行の読み込み失敗")?;

        Ok(orders)
    }

    pub fn save_order(&self, order: NewOrder) -> Result<Order> {
        // 取引方向に該当するラインだけを保存する
        let (support_price, resistance_price) = match (order.spread_type.as_str(), order.option_type.as_str()) {
            ("spread", _) => (None, None),
            (_, "call") => (None, normalize_price(order.resistance_price)?),
            _ => (normalize_price(order.support_price)?, None),
        };

        self.conn.execute(
            "INSERT INTO orders (
                mode, spread_type, option_type,
                entry_date_jst, entry_date_est, expiry,
                short_strike, long_strike, delta, credit, vix, dte, max_loss, verdict,
                sp500_vs_20ema, short_bid, short_ask, long_bid, long_ask,
                actual_credit, commission, memo,
                support_price, resistance_price
            ) VALUES (
                ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14,
                ?15, ?16, ?17, ?18, ?19, ?20, ?21, ?22, ?23, ?24
            )",
            rusqlite::params![
                order.mode, order.spread_type, order.option_type,
                order.entry_date_jst, order.entry_date_est, order.expiry,
                order.short_strike, order.long_strike, order.delta,
                order.credit, order.vix, order.dte, order.max_loss, order.verdict,
                order.sp500_vs_20ema, order.short_bid, order.short_ask,
                order.long_bid, order.long_ask,
                order.actual_credit, order.commission, order.memo,
                support_price, resistance_price,
            ],
        )
        .context("INSERT失敗")?;

        let id = self.conn.last_insert_rowid();
        self.get_order_by_id(id)?.context("INSERT後の取得失敗")
    }

    pub fn delete_order(&self, id: i64) -> Result<()> {
        self.conn
            .execute("DELETE FROM orders WHERE id = ?1", [id])
            .context("DELETE失敗")?;
        Ok(())
    }

    pub fn update_order_exit(&self, id: i64, exit: ExitData) -> Result<Order> {
        self.conn.execute(
            "UPDATE orders SET
                exit_date_jst = ?1, exit_date_est = ?2,
                exit_price = ?3, exit_memo = ?4, pnl = ?5
             WHERE id = ?6",
            rusqlite::params![
                exit.exit_date_jst, exit.exit_date_est,
                exit.exit_price, exit.exit_memo, exit.pnl,
                id,
            ],
        )
        .context("UPDATE失敗")?;

        self.get_order_by_id(id)?.context("UPDATE後の取得失敗")
    }

    pub fn get_order_by_id(&self, id: i64) -> Result<Option<Order>> {
        self.conn
            .query_row("SELECT * FROM orders WHERE id = ?1", [id], |row| {
                Ok(Order {
                    id: row.get(0)?,
                    mode: row.get(1)?,
                    spread_type: row.get(2)?,
                    option_type: row.get(3)?,
                    entry_date_jst: row.get(4)?,
                    entry_date_est: row.get(5)?,
                    expiry: row.get(6)?,
                    short_strike: row.get(7)?,
                    long_strike: row.get(8)?,
                    delta: row.get(9)?,
                    credit: row.get(10)?,
                    vix: row.get(11)?,
                    dte: row.get(12)?,
                    max_loss: row.get(13)?,
                    verdict: row.get(14)?,
                    sp500_vs_20ema: row.get(15)?,
                    short_bid: row.get(16)?,
                    short_ask: row.get(17)?,
                    long_bid: row.get(18)?,
                    long_ask: row.get(19)?,
                    actual_credit: row.get(20)?,
                    commission: row.get(21)?,
                    memo: row.get(22)?,
                    exit_date_jst: row.get(23)?,
                    exit_date_est: row.get(24)?,
                    exit_price: row.get(25)?,
                    exit_memo: row.get(26)?,
                    pnl: row.get(27)?,
                    created_at: row.get(28)?,
                    support_price: row.get("support_price")?,
                    resistance_price: row.get("resistance_price")?,
                })
            })
            .optional()
            .context("SELECT失敗")
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn temp_db(name: &str) -> PathBuf {
        let path = std::env::temp_dir().join(format!("xsp-test-{}-{name}.db", std::process::id()));
        let _ = std::fs::remove_file(&path);
        path
    }

    fn new_order(option_type: &str, extra: serde_json::Value) -> NewOrder {
        let mut v = json!({
            "mode": "demo", "spread_type": "single", "option_type": option_type,
            "entry_date_jst": "2026-12-26 23:00", "entry_date_est": "2026-12-26 09:00",
            "expiry": "2027-02-19", "short_strike": 700.0, "long_strike": 695.0,
            "delta": 0.28, "credit": 1.7, "vix": 17.0, "dte": 55, "max_loss": 330.0,
            "verdict": "ok", "memo": "keep"
        });
        for (k, val) in extra.as_object().unwrap() {
            v[k] = val.clone();
        }
        serde_json::from_value(v).unwrap()
    }

    fn exit() -> ExitData {
        ExitData {
            exit_date_jst: "2027-01-05 23:00".into(),
            exit_date_est: "".into(),
            exit_price: 0.8,
            exit_memo: None,
            pnl: 90.0,
        }
    }

    #[test]
    fn saves_line_price_and_keeps_it_after_exit_and_reopen() {
        let path = temp_db("save");
        let db = Db::open(path.clone()).unwrap();
        let put = db.save_order(new_order("put", json!({"support_price": 512.37}))).unwrap();
        let call = db.save_order(new_order("call", json!({"resistance_price": 0.29}))).unwrap();
        assert_eq!((put.support_price, put.resistance_price), (Some(512.37), None));
        assert_eq!((call.support_price, call.resistance_price), (None, Some(0.29)));

        let closed = db.update_order_exit(put.id, exit()).unwrap();
        assert_eq!(closed.support_price, Some(512.37));
        drop(db);

        let orders = Db::open(path).unwrap().get_orders().unwrap();
        assert_eq!(orders[0].resistance_price, Some(0.29));
        assert_eq!(orders[1].support_price, Some(512.37));
    }

    #[test]
    fn line_price_is_optional_and_follows_direction() {
        let db = Db::open(temp_db("optional")).unwrap();
        let none = db.save_order(new_order("put", json!({}))).unwrap();
        assert_eq!((none.support_price, none.resistance_price), (None, None));

        let both = json!({"support_price": 500.0, "resistance_price": 600.0});
        let call = db.save_order(new_order("call", both)).unwrap();
        assert_eq!((call.support_price, call.resistance_price), (None, Some(600.0)));

        let spread = json!({"spread_type": "spread", "support_price": 500.0});
        let spread = db.save_order(new_order("put", spread)).unwrap();
        assert_eq!((spread.support_price, spread.resistance_price), (None, None));
    }

    #[test]
    fn rejects_invalid_line_price() {
        let db = Db::open(temp_db("invalid")).unwrap();
        for bad in [0.0, -1.0, 512.375] {
            assert!(db.save_order(new_order("put", json!({"support_price": bad}))).is_err(), "{bad}");
        }
        assert!(db.get_orders().unwrap().is_empty());
    }

    #[test]
    fn migrates_existing_db_without_losing_records() {
        let path = temp_db("migrate");
        let conn = Connection::open(&path).unwrap();
        // 変更前のアプリが作成するスキーマ
        conn.execute_batch(
            "CREATE TABLE orders (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                mode TEXT NOT NULL DEFAULT 'demo', spread_type TEXT NOT NULL DEFAULT 'single',
                option_type TEXT NOT NULL DEFAULT 'put', entry_date_jst TEXT NOT NULL,
                entry_date_est TEXT NOT NULL, expiry TEXT NOT NULL, short_strike REAL NOT NULL,
                long_strike REAL NOT NULL, delta REAL NOT NULL, credit REAL NOT NULL, vix REAL NOT NULL,
                dte INTEGER NOT NULL, max_loss REAL NOT NULL, verdict TEXT NOT NULL, sp500_vs_20ema TEXT,
                short_bid REAL, short_ask REAL, long_bid REAL, long_ask REAL, actual_credit REAL,
                commission REAL, memo TEXT, exit_date_jst TEXT, exit_date_est TEXT, exit_price REAL,
                exit_memo TEXT, pnl REAL, created_at TEXT NOT NULL DEFAULT (datetime('now'))
            );
            INSERT INTO orders (entry_date_jst, entry_date_est, expiry, short_strike, long_strike,
                delta, credit, vix, dte, max_loss, verdict, memo, pnl, created_at)
            VALUES ('j', 'e', '2027-02-19', 700, 695, 0.28, 1.7, 17, 55, 330, 'ok', 'old', 12.5, 'c');",
        )
        .unwrap();
        drop(conn);

        // 2回開いても移行が失敗しないこと
        drop(Db::open(path.clone()).unwrap());
        let db = Db::open(path).unwrap();
        let old = &db.get_orders().unwrap()[0];
        assert_eq!(old.memo.as_deref(), Some("old"));
        assert_eq!((old.pnl, old.created_at.as_str()), (Some(12.5), "c"));
        assert_eq!((old.support_price, old.resistance_price), (None, None));

        let saved = db.save_order(new_order("put", json!({"support_price": 690.5}))).unwrap();
        assert_eq!(saved.support_price, Some(690.5));
    }
}
