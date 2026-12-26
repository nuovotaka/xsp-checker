use crate::db::{Db, ExitData, NewOrder, Order};
use crate::feargreed::{fetch_fear_greed, FearGreedResult};
use crate::vault::{self, Check};
use crate::vix::{fetch_vix, VixResult};
use serde_json::Value;
use std::sync::Mutex;
use tauri::{AppHandle, Manager, State};

pub struct AppState {
    pub db: Mutex<Db>,
    pub http: reqwest::Client,
}

// ---- 注文履歴 ----

#[tauri::command]
pub fn get_orders(state: State<AppState>) -> Result<Vec<Order>, String> {
    state
        .db
        .lock()
        .unwrap()
        .get_orders()
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn save_order(state: State<AppState>, order: Value) -> Result<Order, String> {
    let new_order: NewOrder =
        serde_json::from_value(order).map_err(|e| format!("入力データ変換失敗: {e}"))?;
    state
        .db
        .lock()
        .unwrap()
        .save_order(new_order)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn delete_order(state: State<AppState>, id: i64) -> Result<(), String> {
    state
        .db
        .lock()
        .unwrap()
        .delete_order(id)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn update_order_exit(
    state: State<AppState>,
    id: i64,
    exit_data: Value,
) -> Result<Order, String> {
    let exit: ExitData =
        serde_json::from_value(exit_data).map_err(|e| format!("返済データ変換失敗: {e}"))?;
    state
        .db
        .lock()
        .unwrap()
        .update_order_exit(id, exit)
        .map_err(|e| e.to_string())
}

// ---- CSV出力 ----

/// ダウンロードフォルダに保存し、保存先のパスを返す
#[tauri::command]
pub fn save_csv(app: AppHandle, file_name: String, content: String) -> Result<String, String> {
    let dir = app.path().download_dir().map_err(|e| e.to_string())?;
    crate::export::write_csv(&dir, &file_name, &content)
        .map(|path| path.display().to_string())
        .map_err(|e| format!("{e:#}"))
}

// ---- Obsidian 保存 ----

/// 記録済みの取引を vault のノートに反映する。実トレードは None
#[tauri::command]
pub fn sync_vault(
    app: AppHandle,
    state: State<AppState>,
    id: i64,
    checks: Vec<Check>,
    commission: f64,
) -> Result<Option<String>, String> {
    let order = state
        .db
        .lock()
        .unwrap()
        .get_order_by_id(id)
        .map_err(|e| format!("{e:#}"))?
        .ok_or("取引が見つかりません")?;
    let dir = app.path().home_dir().map_err(|e| e.to_string())?.join(vault::NOTE_DIR);
    vault::sync(&dir, &order, &checks, commission)
        .map(|path| path.map(|p| p.display().to_string()))
        .map_err(|e| format!("{e:#}"))
}

// ---- 外部データ取得 ----

#[tauri::command]
pub async fn fetch_vix_cmd(state: State<'_, AppState>) -> Result<VixResult, String> {
    Ok(fetch_vix(&state.http).await)
}

#[tauri::command]
pub async fn fetch_fear_greed_cmd(state: State<'_, AppState>) -> Result<FearGreedResult, String> {
    Ok(fetch_fear_greed(&state.http).await)
}
