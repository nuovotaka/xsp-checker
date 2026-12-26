mod commands;
mod db;
mod export;
mod vault;
mod feargreed;
mod vix;

use commands::{
    delete_order, fetch_fear_greed_cmd, fetch_vix_cmd, get_orders, save_order,
    save_csv, sync_vault, update_order_exit, AppState,
};
use db::Db;
use std::sync::Mutex;
use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .setup(|app| {
            // データディレクトリ: パッケージ版は app_data_dir、開発時は実行ファイルの2階層上
            let data_path = if cfg!(debug_assertions) {
                app.path()
                    .app_data_dir()
                    .unwrap_or_else(|_| std::path::PathBuf::from("."))
                    .join("../../data/xsp.db")
            } else {
                app.path()
                    .app_data_dir()
                    .expect("app_data_dir が取得できません")
                    .join("xsp.db")
            };

            let db = Db::open(data_path).expect("DB初期化失敗");
            let http = reqwest::Client::builder()
                .timeout(std::time::Duration::from_secs(15))
                .build()
                .expect("HTTP clientの初期化失敗");

            app.manage(AppState {
                db: Mutex::new(db),
                http,
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_orders,
            save_order,
            delete_order,
            update_order_exit,
            save_csv,
            sync_vault,
            fetch_vix_cmd,
            fetch_fear_greed_cmd,
        ])
        .run(tauri::generate_context!())
        .expect("Tauriアプリの起動に失敗しました");
}
