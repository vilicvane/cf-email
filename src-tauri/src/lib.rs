mod commands;
mod secrets;

use std::sync::Mutex;

use cf_email_core::{ConfigStore, SentHistoryStore};
use tauri::Manager;

use crate::secrets::TokenStore;

pub struct AppState {
    pub config_store: ConfigStore,
    pub history_store: SentHistoryStore,
    pub token_store: TokenStore,
    pub io_lock: Mutex<()>,
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_notification::init())
        .setup(|app| {
            let config_dir = app
                .path()
                .app_config_dir()
                .map_err(|e| format!("Failed to resolve app config dir: {e}"))?;

            let data_dir = app
                .path()
                .app_data_dir()
                .map_err(|e| format!("Failed to resolve app data dir: {e}"))?;

            let state = AppState {
                config_store: ConfigStore::new(&config_dir),
                history_store: SentHistoryStore::new(&data_dir),
                token_store: TokenStore::new(&config_dir),
                io_lock: Mutex::new(()),
            };

            app.manage(state);

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::get_bootstrap_state,
            commands::save_settings,
            commands::test_smtp_connection,
            commands::sync_cloudflare_account,
            commands::fetch_routed_emails,
            commands::build_reply_from_routed,
            commands::read_attachment_file,
            commands::send_email,
            commands::list_sent_history,
            commands::delete_sent_record,
        ])
        .run(tauri::generate_context!())
        .expect("error while running CF Email desktop application");
}
