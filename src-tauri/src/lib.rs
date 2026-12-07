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

fn database_path(app: &AppHandle) -> std::io::Result<PathBuf> {
    let dir = app.path().app_data_dir().map_err(std::io::Error::other)?;
    std::fs::create_dir_all(&dir)?;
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
        move |event: notify::Result<notify::Event>| match event {
            Ok(_) => {
                let _ = app_handle.emit("folder-changed", ());
            }
            Err(error) => {
                let _ = app_handle.emit("folder-watch-error", error.to_string());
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
            let path = database_path(app.handle())?;
            let mut db = Connection::open(path)?;
            db.busy_timeout(std::time::Duration::from_secs(5))?;
            db.pragma_update(None, "journal_mode", "WAL")?;
            db.pragma_update(None, "synchronous", "FULL")?;
            db.pragma_update(None, "foreign_keys", "ON")?;
            storage::migrate_database(&mut db).map_err(std::io::Error::other)?;
            commands::recover_pending_operations(&db).map_err(std::io::Error::other)?;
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
mod storage;
