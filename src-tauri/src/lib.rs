use notify::{RecommendedWatcher, RecursiveMode, Watcher};
use rusqlite::Connection;
use std::{path::{Path, PathBuf}, sync::Mutex};
use tauri::{AppHandle, Emitter, Manager, State};

pub struct AppState {
    pub db: Mutex<Connection>,
}

pub struct WatcherState {
    watcher: Mutex<Option<RecommendedWatcher>>,
}

fn database_path(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_data_dir().map_err(|error| error.to_string())?;
    std::fs::create_dir_all(&dir).map_err(|error| error.to_string())?;
    Ok(dir.join("sortlume.sqlite3"))
}

#[tauri::command]
fn start_folder_watch(
    path: String,
    app: AppHandle,
    state: State<'_, WatcherState>,
) -> Result<(), String> {
    let root = Path::new(&path)
        .canonicalize()
        .map_err(|error| format!("Cannot open folder for monitoring: {error}"))?;
    if !root.is_dir() {
        return Err("Monitoring requires a folder.".into());
    }

    let app_handle = app.clone();
    let mut watcher = RecommendedWatcher::new(
        move |event: notify::Result<notify::Event>| {
            if event.is_ok() {
                let _ = app_handle.emit("folder-changed", ());
            }
        },
        notify::Config::default(),
    )
    .map_err(|error| format!("Could not start folder monitoring: {error}"))?;

    watcher
        .watch(&root, RecursiveMode::NonRecursive)
        .map_err(|error| format!("Could not watch selected folder: {error}"))?;

    let mut current = state
        .watcher
        .lock()
        .map_err(|_| "Folder monitor lock is unavailable")?;
    *current = Some(watcher);
    Ok(())
}

#[tauri::command]
fn stop_folder_watch(state: State<'_, WatcherState>) -> Result<(), String> {
    let mut current = state
        .watcher
        .lock()
        .map_err(|_| "Folder monitor lock is unavailable")?;
    *current = None;
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let path = database_path(app.handle()).map_err(std::io::Error::other)?;
            let db = Connection::open(path)?;
            db.execute_batch(
                "PRAGMA journal_mode=WAL;
                 PRAGMA foreign_keys=ON;
                 CREATE TABLE IF NOT EXISTS operations (
                   id INTEGER PRIMARY KEY AUTOINCREMENT,
                   source TEXT NOT NULL,
                   destination TEXT NOT NULL,
                   file_name TEXT NOT NULL,
                   status TEXT NOT NULL DEFAULT 'moved',
                   created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
                 );
                 CREATE TABLE IF NOT EXISTS organizing_rules (
                   id INTEGER PRIMARY KEY AUTOINCREMENT,
                   name TEXT NOT NULL UNIQUE,
                   extensions TEXT NOT NULL,
                   priority INTEGER NOT NULL DEFAULT 0
                 );",
            )?;
            app.manage(AppState { db: Mutex::new(db) });
            app.manage(WatcherState {
                watcher: Mutex::new(None),
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::scan_directory,
            commands::preview_organize,
            commands::apply_moves,
            commands::get_history,
            commands::undo_operation,
            commands::list_organizing_rules,
            commands::save_organizing_rules,
            start_folder_watch,
            stop_folder_watch
        ])
        .run(tauri::generate_context!())
        .expect("error while running Sortlume");
}

mod commands;
