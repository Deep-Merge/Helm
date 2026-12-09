//! Helm desktop shell: a frameless window around the React UI, plus the
//! Python API it starts and supervises (see `api.rs`).

mod api;

use std::sync::Arc;

use tauri::{Manager, RunEvent, State};
use tauri_plugin_window_state::StateFlags;
use tracing_subscriber::{EnvFilter, fmt};

use crate::api::{ApiManager, ApiStatus};

/// Where the UI finds the API: URL, per-launch token and current state.
#[tauri::command]
fn api_status(api: State<'_, Arc<ApiManager>>) -> ApiStatus {
    api.status()
}

/// Opens the folder with `api.log` in Explorer (Settings → Logs).
#[tauri::command]
fn open_log_dir(app: tauri::AppHandle) -> Result<(), String> {
    use tauri_plugin_opener::OpenerExt;
    let dir = app.path().app_log_dir().map_err(|e| e.to_string())?;
    app.opener().open_path(dir.display().to_string(), None::<&str>).map_err(|e| e.to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let filter = EnvFilter::try_from_default_env().unwrap_or_else(|_| EnvFilter::new("info"));
    fmt().with_env_filter(filter).with_target(false).init();
    tracing::info!(version = env!("CARGO_PKG_VERSION"), "starting Helm");

    let app = tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(
            tauri_plugin_window_state::Builder::default()
                .with_state_flags(StateFlags::SIZE | StateFlags::POSITION | StateFlags::MAXIMIZED)
                .build(),
        )
        .setup(|app| {
            let log_dir = app.path().app_log_dir()?;
            std::fs::create_dir_all(&log_dir)?;
            let api = ApiManager::new(&log_dir);
            api.start(app.handle().clone());
            app.manage(api);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![api_status, open_log_dir])
        .build(tauri::generate_context!())
        .expect("error while building Helm");

    app.run(|handle, event| {
        if let RunEvent::Exit = event {
            if let Some(api) = handle.try_state::<Arc<ApiManager>>() {
                api.stop();
            }
        }
    });
}
