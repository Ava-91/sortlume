use rusqlite::Connection;
use std::{path::PathBuf, sync::Mutex};
use tauri::Manager;

pub struct AppState { pub db: Mutex<Connection> }

fn database_path(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir.join("sortlume.sqlite3"))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let path = database_path(app.handle())?;
            let db = Connection::open(path)?;
            db.execute_batch("PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;
                CREATE TABLE IF NOT EXISTS operations (
                  id INTEGER PRIMARY KEY AUTOINCREMENT,
                  source TEXT NOT NULL, destination TEXT NOT NULL, file_name TEXT NOT NULL,
                  status TEXT NOT NULL DEFAULT 'moved', created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
                );")?;
            app.manage(AppState { db: Mutex::new(db) });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::scan_directory, commands::preview_organize,
            commands::apply_moves, commands::get_history, commands::undo_operation
        ])
        .run(tauri::generate_context!())
        .expect("error while running Sortlume");
}

mod commands;