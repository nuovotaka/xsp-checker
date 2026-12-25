use anyhow::{Context, Result};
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
}

#[derive(Debug, Deserialize)]
pub struct ExitData {
    pub exit_date_jst: String,
    pub exit_date_est: String,
    pub exit_price: f64,
    pub exit_memo: Option<String>,
    pub pnl: f64,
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
                })
            })
            .context("クエリ実行失敗")?
            .collect::<Result<Vec<_>, _>>()
            .context("行の読み込み失敗")?;

        Ok(orders)
    }

    pub fn save_order(&self, order: NewOrder) -> Result<Order> {
        self.conn.execute(
            "INSERT INTO orders (
                mode, spread_type, option_type,
                entry_date_jst, entry_date_est, expiry,
                short_strike, long_strike, delta, credit, vix, dte, max_loss, verdict,
                sp500_vs_20ema, short_bid, short_ask, long_bid, long_ask,
                actual_credit, commission, memo
            ) VALUES (
                ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14,
                ?15, ?16, ?17, ?18, ?19, ?20, ?21, ?22
            )",
            rusqlite::params![
                order.mode, order.spread_type, order.option_type,
                order.entry_date_jst, order.entry_date_est, order.expiry,
                order.short_strike, order.long_strike, order.delta,
                order.credit, order.vix, order.dte, order.max_loss, order.verdict,
                order.sp500_vs_20ema, order.short_bid, order.short_ask,
                order.long_bid, order.long_ask,
                order.actual_credit, order.commission, order.memo,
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

    fn get_order_by_id(&self, id: i64) -> Result<Option<Order>> {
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
                })
            })
            .optional()
            .context("SELECT失敗")
    }
}
