use crate::AppState;
use chrono::Utc;
use rusqlite::Connection;
use serde::{Deserialize, Serialize};
use std::{
    collections::HashSet,
    fs,
    fs::{File, OpenOptions},
    io,
    path::{Path, PathBuf},
    sync::atomic::{AtomicU64, Ordering},
};
use tauri::State;

#[derive(Debug, Serialize)]
pub struct FileEntry {
    name: String,
    path: String,
    extension: String,
    size: u64,
    modified: i64,
}

#[derive(Debug, Serialize)]
pub struct ScanResult {
    folder: String,
    files: Vec<FileEntry>,
    total_size: u64,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct PlannedMove {
    root: String,
    source: String,
    destination: String,
    file_name: String,
    category: String,
    size: u64,
    conflict: bool,
}

#[derive(Debug, Serialize)]
pub struct Operation {
    id: i64,
    source: String,
    destination: String,
    file_name: String,
    status: String,
    created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OrganizingRule {
    pub name: String,
    pub extensions: Vec<String>,
    pub priority: i32,
}

fn default_rules() -> Vec<OrganizingRule> {
    vec![
        OrganizingRule { name: "Documents".into(), extensions: ["pdf", "doc", "docx", "txt", "md", "rtf", "odt"].into_iter().map(String::from).collect(), priority: 10 },
        OrganizingRule { name: "Images".into(), extensions: ["jpg", "jpeg", "png", "gif", "webp", "svg", "heic", "bmp", "tif", "tiff"].into_iter().map(String::from).collect(), priority: 20 },
        OrganizingRule { name: "Videos".into(), extensions: ["mp4", "mov", "mkv", "avi", "webm", "wmv"].into_iter().map(String::from).collect(), priority: 30 },
        OrganizingRule { name: "Audio".into(), extensions: ["mp3", "wav", "flac", "m4a", "ogg", "aac"].into_iter().map(String::from).collect(), priority: 40 },
        OrganizingRule { name: "Archives".into(), extensions: ["zip", "rar", "7z", "tar", "gz", "bz2"].into_iter().map(String::from).collect(), priority: 50 },
        OrganizingRule { name: "Applications".into(), extensions: ["exe", "msi", "msix"].into_iter().map(String::from).collect(), priority: 60 },
    ]
}

fn validate_rules(rules: &[OrganizingRule]) -> Result<(), String> {
    if rules.is_empty() {
        return Err("Keep at least one organizing category.".into());
    }
    if rules.len() > 40 {
        return Err("You can create up to 40 organizing categories.".into());
    }

    let reserved_names = [
        "CON", "PRN", "AUX", "NUL", "COM1", "COM2", "COM3", "COM4", "COM5", "COM6", "COM7", "COM8",
        "COM9", "LPT1", "LPT2", "LPT3", "LPT4", "LPT5", "LPT6", "LPT7", "LPT8", "LPT9",
    ];
    let mut names = HashSet::new();
    let mut extensions_across_categories = HashSet::new();

    for rule in rules {
        if !(0..=1000).contains(&rule.priority) {
            return Err("Rule priority must be between 0 and 1000.".into());
        }
        let name = rule.name.trim();
        if name.is_empty()
            || name.len() > 32
            || name != rule.name.as_str()
            || name.eq_ignore_ascii_case("Other")
            || reserved_names.iter().any(|reserved| name.eq_ignore_ascii_case(reserved))
            || !name
                .chars()
                .all(|character| character.is_ascii_alphanumeric() || matches!(character, ' ' | '-' | '_'))
        {
            return Err(
                "Category names must use 1–32 safe letters, numbers, spaces, hyphens, or underscores. Other and Windows device names are reserved."
                    .into(),
            );
        }

        if !names.insert(name.to_ascii_lowercase()) {
            return Err(format!("Duplicate category name: {name}"));
        }
        if rule.extensions.is_empty() || rule.extensions.len() > 80 {
            return Err(format!("Category {name} needs between 1 and 80 extensions."));
        }

        let mut rule_extensions = HashSet::new();
        for extension in &rule.extensions {
            let normalized = extension
                .trim()
                .trim_start_matches('.')
                .to_ascii_lowercase();
            if normalized.is_empty()
                || normalized.len() > 12
                || !normalized.chars().all(|character| character.is_ascii_alphanumeric())
            {
                return Err(format!("Invalid extension in category {name}: {extension}"));
            }
            if !rule_extensions.insert(normalized.clone()) {
                return Err(format!("The extension .{normalized} appears more than once in category {name}."));
            }
            if !extensions_across_categories.insert(normalized.clone()) {
                return Err(format!(
                    "The extension .{normalized} is assigned to more than one category."
                ));
            }
        }
    }

    Ok(())
}

fn ensure_default_rules(db: &Connection) -> Result<(), String> {
    let count: i64 = db
        .query_row("SELECT COUNT(*) FROM organizing_rules", [], |row| row.get(0))
        .map_err(|error| error.to_string())?;
    if count > 0 {
        return Ok(());
    }

    for rule in default_rules() {
        let encoded = serde_json::to_string(&rule.extensions).map_err(|error| error.to_string())?;
        db.execute(
            "INSERT INTO organizing_rules (name, extensions, priority) VALUES (?1, ?2, ?3)",
            rusqlite::params![rule.name, encoded, rule.priority],
        )
        .map_err(|error| error.to_string())?;
    }
    Ok(())
}

fn read_rules_from_db(db: &Connection) -> Result<Vec<OrganizingRule>, String> {
    let mut statement = db
        .prepare("SELECT name, extensions, priority FROM organizing_rules ORDER BY priority, id")
        .map_err(|error| error.to_string())?;
    let rows = statement
        .query_map([], |row| {
            let encoded: String = row.get(1)?;
            let extensions = serde_json::from_str::<Vec<String>>(&encoded).map_err(|error| {
                rusqlite::Error::FromSqlConversionFailure(
                    1,
                    rusqlite::types::Type::Text,
                    Box::new(error),
                )
            })?;
            Ok(OrganizingRule {
                name: row.get(0)?,
                extensions,
                priority: row.get(2)?,
            })
        })
        .map_err(|error| error.to_string())?;

    rows.collect::<Result<Vec<_>, _>>().map_err(|error| error.to_string())
}

#[tauri::command]
pub fn list_organizing_rules(state: State<'_, AppState>) -> Result<Vec<OrganizingRule>, String> {
    let db = state.db.lock().map_err(|_| "Rules database is unavailable")?;
    ensure_default_rules(&db)?;
    read_rules_from_db(&db)
}

#[tauri::command]
pub fn save_organizing_rules(
    rules: Vec<OrganizingRule>,
    state: State<'_, AppState>,
) -> Result<Vec<OrganizingRule>, String> {
    validate_rules(&rules)?;
    let mut db = state.db.lock().map_err(|_| "Rules database is unavailable")?;
    let transaction = db.transaction().map_err(|error| error.to_string())?;
    transaction
        .execute("DELETE FROM organizing_rules", [])
        .map_err(|error| error.to_string())?;

    for rule in &rules {
        let extensions = rule
            .extensions
            .iter()
            .map(|extension| extension.trim().trim_start_matches('.').to_ascii_lowercase())
            .collect::<Vec<_>>();
        let encoded = serde_json::to_string(&extensions).map_err(|error| error.to_string())?;
        transaction
            .execute(
                "INSERT INTO organizing_rules (name, extensions, priority) VALUES (?1, ?2, ?3)",
                rusqlite::params![rule.name, encoded, rule.priority],
            )
            .map_err(|error| error.to_string())?;
    }

    transaction.commit().map_err(|error| error.to_string())?;
    read_rules_from_db(&db)
}

fn category_for<'a>(extension: &str, rules: &'a [OrganizingRule]) -> Option<&'a str> {
    rules
        .iter()
        .filter(|rule| {
            rule.extensions.iter().any(|candidate| {
                candidate
                    .trim()
                    .trim_start_matches('.')
                    .eq_ignore_ascii_case(extension)
            })
        })
        .min_by_key(|rule| rule.priority)
        .map(|rule| rule.name.as_str())
}

fn is_inside_root(root: &Path, candidate: &Path) -> bool {
    candidate.starts_with(root)
}

// Path::exists follows symlinks and reports false for dangling symlinks.
// For destination safety, any directory entry must count as an existing destination.
fn entry_exists(path: &Path) -> bool {
    path.symlink_metadata().is_ok()
}

static STAGING_SEQUENCE: AtomicU64 = AtomicU64::new(0);

#[cfg(windows)]
fn move_path_no_replace(source: &Path, destination: &Path) -> std::io::Result<()> {
    use std::os::windows::ffi::OsStrExt;
    use windows_sys::Win32::Foundation::GetLastError;
    use windows_sys::Win32::Storage::FileSystem::MoveFileW;

    let source_wide = source.as_os_str().encode_wide().chain(Some(0)).collect::<Vec<_>>();
    let destination_wide = destination.as_os_str().encode_wide().chain(Some(0)).collect::<Vec<_>>();
    let moved = unsafe { MoveFileW(source_wide.as_ptr(), destination_wide.as_ptr()) };
    if moved != 0 {
        Ok(())
    } else {
        let code = unsafe { GetLastError() };
        Err(std::io::Error::from_raw_os_error(code as i32))
    }
}

#[cfg(not(windows))]
fn move_path_no_replace(source: &Path, destination: &Path) -> std::io::Result<()> {
    fs::hard_link(source, destination)?;
    if let Err(error) = fs::remove_file(source) {
        return match fs::remove_file(destination) {
            Ok(()) => Err(error),
            Err(rollback_error) => Err(std::io::Error::other(format!(
                "source removal failed ({error}); destination rollback failed ({rollback_error})"
            ))),
        };
    }
    Ok(())
}

fn move_file_no_replace(source: &Path, destination: &Path) -> Result<(), String> {
    if entry_exists(destination) {
        return Err(format!("Destination already exists: {}", destination.display()));
    }

    // MoveFileW is an atomic, no-replace rename on Windows. On other platforms,
    // a hard-link/unlink pair atomically claims the destination name.
    match move_path_no_replace(source, destination) {
        Ok(()) => return Ok(()),
        Err(error) if error.kind() == std::io::ErrorKind::AlreadyExists => {
            return Err(format!("Destination already exists: {}", destination.display()));
        }
        #[cfg(windows)]
        Err(error) if error.raw_os_error() == Some(17) => {
            // Windows cannot rename across volumes; stage a complete copy beside
            // the destination and publish it with another no-replace MoveFileW.
        }
        #[cfg(not(windows))]
        Err(_) => {
            // Hard links can fail across volumes or on filesystems without support.
            // A staged file on the destination volume still permits an atomic claim.
        }
        #[cfg(windows)]
        Err(error) => return Err(format!("Could not move file without replacing a destination: {error}")),
    }

    let metadata = fs::metadata(source)
        .map_err(|error| format!("Could not inspect source file: {error}"))?;
    if metadata.permissions().readonly() {
        return Err("This file is read-only and is on a different volume. Change its permissions before moving it.".into());
    }
    let parent = destination.parent().ok_or("Destination has no parent folder")?;
    let mut staging_path = None;
    let mut staging_file = None;

    for _ in 0..32 {
        let sequence = STAGING_SEQUENCE.fetch_add(1, Ordering::Relaxed);
        let candidate = parent.join(format!(".sortlume-tmp-{}-{sequence}", std::process::id()));
        match OpenOptions::new().write(true).read(true).create_new(true).open(&candidate) {
            Ok(file) => {
                staging_path = Some(candidate);
                staging_file = Some(file);
                break;
            }
            Err(error) if error.kind() == std::io::ErrorKind::AlreadyExists => continue,
            Err(error) => return Err(format!("Could not create a safe staging file: {error}")),
        }
    }

    let staging_path = staging_path.ok_or("Could not reserve a unique staging filename")?;
    let mut staging_file = staging_file.ok_or("Could not open the staging file")?;
    let copy_result = (|| -> Result<(), String> {
        let mut input = File::open(source)
            .map_err(|error| format!("Could not open source file: {error}"))?;
        io::copy(&mut input, &mut staging_file)
            .map_err(|error| format!("Could not copy file contents: {error}"))?;
        staging_file.sync_all()
            .map_err(|error| format!("Could not flush staged file to disk: {error}"))?;
        Ok(())
    })();
    drop(staging_file);

    if let Err(error) = copy_result {
        let _ = fs::remove_file(&staging_path);
        return Err(error);
    }

    if let Err(error) = move_path_no_replace(&staging_path, destination) {
        let _ = fs::remove_file(&staging_path);
        if error.kind() == std::io::ErrorKind::AlreadyExists {
            return Err(format!("Destination appeared during the operation: {}", destination.display()));
        }
        return Err(format!(
            "The destination filesystem cannot safely publish a no-overwrite move: {error}"
        ));
    }

    if let Err(error) = fs::set_permissions(destination, metadata.permissions()) {
        let rollback = fs::remove_file(destination);
        return match rollback {
            Ok(()) => Err(format!("Could not preserve source permissions; the move was rolled back: {error}")),
            Err(rollback_error) => Err(format!(
                "Could not preserve permissions ({error}) or remove the staged destination ({}): {rollback_error}",
                destination.display()
            )),
        };
    }

    match fs::metadata(source) {
        Ok(current) => {
            let changed = current.len() != metadata.len()
                || current.modified().ok() != metadata.modified().ok();
            if changed {
                let rollback = fs::remove_file(destination);
                return match rollback {
                    Ok(()) => Err("The source file changed while Sortlume was preparing the cross-volume move. The staged copy was removed; rescan and try again.".into()),
                    Err(error) => Err(format!(
                        "The source changed during the move and the staged destination could not be removed ({}): {error}",
                        destination.display()
                    )),
                };
            }
        }
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
            // Another process removed the source after the copy completed. Keep
            // the complete destination copy rather than deleting the only copy.
            return Ok(());
        }
        Err(error) => {
            let rollback = fs::remove_file(destination);
            return match rollback {
                Ok(()) => Err(format!("Could not re-check the source before removal; the staged move was rolled back: {error}")),
                Err(rollback_error) => Err(format!(
                    "Could not re-check the source ({error}) or roll back the destination ({}): {rollback_error}",
                    destination.display()
                )),
            };
        }
    }

    if let Err(error) = fs::remove_file(source) {
        return match fs::remove_file(destination) {
            Ok(()) => Err(format!("Could not remove the original file; the move was rolled back: {error}")),
            Err(rollback_error) => Err(format!(
                "Could not remove the original file ({error}) or roll back the destination ({}): {rollback_error}",
                destination.display()
            )),
        };
    }

    Ok(())
}

fn requires_manual_recovery(message: &str) -> bool {
    let message = message.to_ascii_lowercase();
    message.contains("rollback failed")
        || message.contains("could not be rolled back")
        || message.contains("or roll back the destination")
        || message.contains("or remove the staged destination")
        || message.contains("could not be removed")
}

fn journaled_move(
    state: &AppState,
    source: &Path,
    destination: &Path,
    file_name: &str,
) -> Result<(), String> {
    let operation_id = {
        let db = state.db.lock().map_err(|_| "History database is unavailable")?;
        db.execute(
            "INSERT INTO operations (source,destination,file_name,status,created_at) VALUES (?1,?2,?3,'pending',?4)",
            rusqlite::params![
                source.to_string_lossy().to_string(),
                destination.to_string_lossy().to_string(),
                file_name,
                Utc::now().to_rfc3339()
            ],
        )
        .map_err(|error| format!("Could not prepare operation history before moving the file: {error}"))?;
        db.last_insert_rowid()
    };

    if let Err(error) = move_file_no_replace(source, destination) {
        let status = if requires_manual_recovery(&error) { "needs_attention" } else { "failed" };
        if let Ok(db) = state.db.lock() {
            let _ = db.execute("UPDATE operations SET status=?1 WHERE id=?2", rusqlite::params![status, operation_id]);
        }
        return Err(format!("Could not safely move {file_name}: {error}"));
    }

    let db = state.db.lock().map_err(|_| {
        "File was moved, but the history database is unavailable. Sortlume will reconcile this pending operation when it next starts.".to_string()
    })?;
    db.execute("UPDATE operations SET status='moved' WHERE id=?1", [operation_id])
        .map_err(|error| format!(
            "{file_name} was moved successfully, but its history status could not be finalized ({error}). Sortlume will reconcile this pending operation when it next starts."
        ))?;

    Ok(())
}

pub(crate) fn recover_pending_operations(db: &Connection) -> Result<(), String> {
    let pending = {
        let mut statement = db
            .prepare("SELECT id, source, destination, status FROM operations WHERE status IN ('pending', 'undo_pending')")
            .map_err(|error| format!("Could not inspect pending file operations: {error}"))?;
        let rows = statement
            .query_map([], |row| {
                Ok((
                    row.get::<_, i64>(0)?,
                    row.get::<_, String>(1)?,
                    row.get::<_, String>(2)?,
                    row.get::<_, String>(3)?,
                ))
            })
            .map_err(|error| format!("Could not read pending file operations: {error}"))?;
        rows.collect::<Result<Vec<_>, _>>()
            .map_err(|error| format!("Could not decode pending file operations: {error}"))?
    };

    for (id, source, destination, previous_status) in pending {
        let source_exists = entry_exists(Path::new(&source));
        let destination_exists = entry_exists(Path::new(&destination));
        let recovered_status = match (previous_status.as_str(), source_exists, destination_exists) {
            ("pending", true, false) => "failed",
            ("pending", false, true) => "moved",
            ("undo_pending", true, false) => "undone",
            ("undo_pending", false, true) => "moved",
            _ => "needs_attention",
        };
        db.execute(
            "UPDATE operations SET status=?1 WHERE id=?2",
            rusqlite::params![recovered_status, id],
        )
        .map_err(|error| format!("Could not reconcile operation {id}: {error}"))?;
    }

    Ok(())
}

fn is_hidden_or_system(metadata: &fs::Metadata) -> bool {
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        const FILE_ATTRIBUTE_HIDDEN: u32 = 0x2;
        const FILE_ATTRIBUTE_SYSTEM: u32 = 0x4;
        let attributes = metadata.file_attributes();
        attributes & (FILE_ATTRIBUTE_HIDDEN | FILE_ATTRIBUTE_SYSTEM) != 0
    }

    #[cfg(not(windows))]
    {
        let _ = metadata;
        false
    }
}

fn canonical_folder(path: &str) -> Result<PathBuf, String> {
    let root = Path::new(path)
        .canonicalize()
        .map_err(|error| format!("Cannot open selected folder: {error}"))?;
    if !root.is_dir() {
        return Err("The selected path is not a folder.".into());
    }
    Ok(root)
}

#[tauri::command]
pub fn scan_directory(path: String) -> Result<ScanResult, String> {
    let root = canonical_folder(&path)?;
    let entries = fs::read_dir(&root).map_err(|error| format!("Cannot read folder: {error}"))?;
    let mut files = Vec::new();
    let mut total_size = 0u64;

    for entry in entries {
        let entry = entry.map_err(|error| error.to_string())?;
        let path = entry.path();
        if !entry.file_type().map_err(|error| error.to_string())?.is_file() {
            continue;
        }

        let metadata = match fs::metadata(&path) {
            Ok(metadata) => metadata,
            Err(_) => continue,
        };
        if is_hidden_or_system(&metadata) {
            continue;
        }
        let name = path
            .file_name()
            .and_then(|value| value.to_str())
            .unwrap_or("")
            .to_string();
        let lower_name = name.to_ascii_lowercase();
        if name.is_empty()
            || name.starts_with('.')
            || lower_name == "desktop.ini"
            || [".crdownload", ".part", ".tmp", ".download"]
                .iter()
                .any(|suffix| lower_name.ends_with(suffix))
        {
            continue;
        }

        let extension = path
            .extension()
            .and_then(|value| value.to_str())
            .unwrap_or("")
            .to_ascii_lowercase();
        let size = metadata.len();
        total_size = total_size.saturating_add(size);
        let modified = metadata
            .modified()
            .ok()
            .and_then(|time| time.duration_since(std::time::UNIX_EPOCH).ok())
            .map(|duration| duration.as_secs() as i64)
            .unwrap_or(0);

        files.push(FileEntry {
            name,
            path: path.to_string_lossy().to_string(),
            extension,
            size,
            modified,
        });
    }

    files.sort_by_key(|file| file.name.to_lowercase());
    Ok(ScanResult {
        folder: root.to_string_lossy().to_string(),
        files,
        total_size,
    })
}

#[tauri::command]
pub fn preview_organize(
    path: String,
    selected_paths: Vec<String>,
    state: State<'_, AppState>,
) -> Result<Vec<PlannedMove>, String> {
    let root = canonical_folder(&path)?;
    let rules = {
        let db = state.db.lock().map_err(|_| "Rules database is unavailable")?;
        ensure_default_rules(&db)?;
        read_rules_from_db(&db)?
    };

    let mut plan = Vec::new();
    for raw_path in selected_paths {
        let source = PathBuf::from(&raw_path)
            .canonicalize()
            .map_err(|error| format!("A selected file is no longer available. Rescan the folder and try again: {error}"))?;
        if !is_inside_root(&root, &source) || !source.is_file() || source.parent() != Some(root.as_path()) {
            return Err("A selected file is no longer directly inside the chosen folder. Rescan before previewing.".into());
        }

        let file_name = match source.file_name().and_then(|value| value.to_str()) {
            Some(name) => name.to_string(),
            None => continue,
        };
        let extension = source.extension().and_then(|value| value.to_str()).unwrap_or("");
        let category = category_for(extension, &rules)
            .ok_or("A selected file no longer matches an enabled organizing rule. Review your selection and rules.")?
            .to_string();
        let destination = root.join(&category).join(&file_name);
        let conflict = entry_exists(&destination);

        plan.push(PlannedMove {
            root: root.to_string_lossy().to_string(),
            source: source.to_string_lossy().to_string(),
            destination: destination.to_string_lossy().to_string(),
            file_name,
            category,
            size: fs::metadata(&source).map(|metadata| metadata.len()).unwrap_or(0),
            conflict,
        });
    }
    Ok(plan)
}

#[tauri::command]
pub fn apply_moves(moves: Vec<PlannedMove>, state: State<'_, AppState>) -> Result<usize, String> {
    let rules = {
        let db = state.db.lock().map_err(|_| "Rules database is unavailable")?;
        ensure_default_rules(&db)?;
        read_rules_from_db(&db)?
    };

    let mut validated = Vec::new();
    let mut destinations = HashSet::new();
    for item in moves {
        if item.conflict {
            continue;
        }
        let root = canonical_folder(&item.root)?;
        let source = PathBuf::from(&item.source)
            .canonicalize()
            .map_err(|error| format!("Source is no longer available: {error}"))?;
        if !source.is_file() || source.parent() != Some(root.as_path()) {
            return Err("The source is no longer directly inside the selected folder.".into());
        }

        let file_name = source
            .file_name()
            .and_then(|value| value.to_str())
            .ok_or("The source filename is not valid UTF-8")?;
        let extension = source.extension().and_then(|value| value.to_str()).unwrap_or("");
        let category = category_for(extension, &rules)
            .ok_or("The file extension no longer matches an enabled organizing rule")?;
        if category != item.category.as_str() || file_name != item.file_name.as_str() {
            return Err("The proposed move no longer matches the current organizing rules.".into());
        }

        let expected_destination = root.join(category).join(file_name);
        if Path::new(&item.destination) != expected_destination.as_path() {
            return Err("The proposed destination failed safety validation.".into());
        }
        if !destinations.insert(expected_destination.clone()) {
            return Err("The selected files contain duplicate destinations.".into());
        }
        if entry_exists(&expected_destination) {
            return Err(format!(
                "Destination already exists; it was not overwritten: {}",
                expected_destination.display()
            ));
        }

        validated.push((root, source, expected_destination, item.file_name));
    }

    let mut completed = 0usize;
    for (root, source, proposed_destination, file_name) in validated {
        let parent = proposed_destination
            .parent()
            .ok_or("Destination has no parent folder")?;
        fs::create_dir_all(parent).map_err(|error| format!("Cannot create destination folder: {error}"))?;
        let canonical_parent = parent
            .canonicalize()
            .map_err(|error| format!("Cannot validate destination folder: {error}"))?;
        if !canonical_parent.starts_with(&root) {
            return Err("The destination folder resolves outside the selected folder.".into());
        }
        let destination = canonical_parent.join(
            proposed_destination
                .file_name()
                .ok_or("Destination has no filename")?,
        );
        if entry_exists(&destination) {
            return Err(format!(
                "Destination appeared during the operation; it was not overwritten: {}",
                destination.display()
            ));
        }

        if let Err(error) = journaled_move(&state, &source, &destination, &file_name) {
            return Err(if completed > 0 {
                format!("Moved {completed} file(s) before stopping. {error}")
            } else {
                error
            });
        }

        completed += 1;
    }

    Ok(completed)
}

#[tauri::command]
pub fn get_history(state: State<'_, AppState>) -> Result<Vec<Operation>, String> {
    let db = state.db.lock().map_err(|_| "History database is unavailable")?;
    let mut statement = db
        .prepare("SELECT id,source,destination,file_name,status,created_at FROM operations ORDER BY id DESC LIMIT 300")
        .map_err(|error| error.to_string())?;
    let rows = statement
        .query_map([], |row| {
            Ok(Operation {
                id: row.get(0)?,
                source: row.get(1)?,
                destination: row.get(2)?,
                file_name: row.get(3)?,
                status: row.get(4)?,
                created_at: row.get(5)?,
            })
        })
        .map_err(|error| error.to_string())?;
    rows.collect::<Result<Vec<_>, _>>().map_err(|error| error.to_string())
}

#[tauri::command]
pub fn undo_operation(id: i64, state: State<'_, AppState>) -> Result<(), String> {
    let db = state.db.lock().map_err(|_| "History database is unavailable")?;
    let (source, destination, status): (String, String, String) = db
        .query_row(
            "SELECT source,destination,status FROM operations WHERE id=?1",
            [id],
            |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
        )
        .map_err(|error| format!("Operation not found: {error}"))?;

    if status != "moved" {
        return Err("This operation is not currently available to undo.".into());
    }
    let source_path = PathBuf::from(&source);
    let destination_path = PathBuf::from(&destination)
        .canonicalize()
        .map_err(|error| format!("Moved file is no longer available: {error}"))?;
    if !destination_path.is_file() {
        return Err("The moved item is not a regular file.".into());
    }
    if entry_exists(&source_path) {
        return Err("The original location already contains an entry; undo will not overwrite it.".into());
    }
    let original_parent = source_path.parent().ok_or("Invalid original path")?;
    let canonical_original_parent = original_parent
        .canonicalize()
        .map_err(|error| format!("Original folder is unavailable: {error}"))?;
    let destination_parent = destination_path.parent().ok_or("Invalid destination path")?;
    if !destination_parent.starts_with(&canonical_original_parent) {
        return Err("The recorded paths failed safety validation.".into());
    }

    let changed = db.execute(
        "UPDATE operations SET status='undo_pending' WHERE id=?1 AND status='moved'",
        [id],
    ).map_err(|error| format!("Could not prepare undo history: {error}"))?;
    if changed != 1 {
        return Err("This operation changed before undo could begin. Refresh history and try again.".into());
    }
    drop(db);

    if let Err(error) = move_file_no_replace(&destination_path, &source_path) {
        let status = if requires_manual_recovery(&error) { "needs_attention" } else { "moved" };
        if let Ok(db) = state.db.lock() {
            let _ = db.execute(
                "UPDATE operations SET status=?1 WHERE id=?2 AND status='undo_pending'",
                rusqlite::params![status, id],
            );
        }
        return Err(format!("Could not safely restore the file: {error}"));
    }

    let db = state.db.lock().map_err(|_| {
        "The file was restored, but its history could not be finalized. Sortlume will reconcile this pending undo when it next starts.".to_string()
    })?;
    db.execute(
        "UPDATE operations SET status='undone' WHERE id=?1 AND status='undo_pending'",
        [id],
    ).map_err(|error| format!(
        "The file was restored, but its history status could not be finalized ({error}). Sortlume will reconcile this pending undo when it next starts."
    ))?;

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn unique_test_directory(label: &str) -> PathBuf {
        use std::time::{SystemTime, UNIX_EPOCH};
        let unique = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .expect("system clock should be after Unix epoch")
            .as_nanos();
        let path = std::env::temp_dir().join(format!("sortlume-{label}-{}-{unique}", std::process::id()));
        fs::create_dir_all(&path).expect("temporary directory should be created");
        path
    }

    #[test]
    fn journaled_move_records_success_and_refused_conflicts() {
        use std::sync::Mutex;

        let directory = unique_test_directory("journal");
        let source = directory.join("source.txt");
        let destination = directory.join("organized.txt");
        let conflict_source = directory.join("conflict-source.txt");
        let conflict_destination = directory.join("existing.txt");
        fs::write(&source, b"journal this move").expect("source");
        fs::write(&conflict_source, b"leave this source").expect("conflict source");
        fs::write(&conflict_destination, b"never overwrite").expect("existing destination");

        let db = Connection::open_in_memory().expect("in-memory database");
        db.execute_batch(
            "CREATE TABLE operations (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                source TEXT NOT NULL,
                destination TEXT NOT NULL,
                file_name TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'moved',
                created_at TEXT NOT NULL
            );",
        ).expect("operation table");
        let state = AppState { db: Mutex::new(db) };

        journaled_move(&state, &source, &destination, "source.txt").expect("journaled move");
        let error = journaled_move(&state, &conflict_source, &conflict_destination, "conflict-source.txt")
            .expect_err("existing destination must be refused");
        assert!(error.contains("already exists"));
        assert!(!entry_exists(&source));
        assert_eq!(fs::read(&destination).expect("moved content"), b"journal this move");
        assert_eq!(fs::read(&conflict_source).expect("conflict source remains"), b"leave this source");
        assert_eq!(fs::read(&conflict_destination).expect("existing content"), b"never overwrite");

        let db = state.db.lock().expect("database lock");
        let statuses = db.prepare("SELECT status FROM operations ORDER BY id")
            .expect("status query")
            .query_map([], |row| row.get::<_, String>(0))
            .expect("status rows")
            .collect::<Result<Vec<_>, _>>()
            .expect("status values");
        assert_eq!(statuses, vec!["moved".to_string(), "failed".to_string()]);
        drop(db);
        fs::remove_dir_all(directory).expect("cleanup");
    }

    #[test]
    fn no_replace_move_preserves_content_and_removes_source() {
        let directory = unique_test_directory("move");
        let source = directory.join("source.txt");
        let destination = directory.join("destination.txt");
        fs::write(&source, b"Sortlume test content").expect("source file");
        move_file_no_replace(&source, &destination).expect("safe move");

        assert!(!entry_exists(&source));
        assert_eq!(fs::read(&destination).expect("destination content"), b"Sortlume test content");
        fs::remove_dir_all(directory).expect("cleanup");
    }

    #[test]
    fn concurrent_moves_cannot_replace_the_same_destination() {
        let directory = unique_test_directory("race");
        let source_a = directory.join("source-a.txt");
        let source_b = directory.join("source-b.txt");
        let destination = directory.join("shared-destination.txt");
        fs::write(&source_a, b"first").expect("first source");
        fs::write(&source_b, b"second").expect("second source");

        let destination_a = destination.clone();
        let thread_a = std::thread::spawn(move || move_file_no_replace(&source_a, &destination_a));
        let destination_b = destination.clone();
        let thread_b = std::thread::spawn(move || move_file_no_replace(&source_b, &destination_b));
        let result_a = thread_a.join().expect("first worker");
        let result_b = thread_b.join().expect("second worker");

        assert_ne!(result_a.is_ok(), result_b.is_ok(), "exactly one move must claim the destination");
        let contents = fs::read(&destination).expect("winning destination");
        assert!(contents == b"first" || contents == b"second");
        assert_ne!(entry_exists(&directory.join("source-a.txt")), entry_exists(&directory.join("source-b.txt")));
        fs::remove_dir_all(directory).expect("cleanup");
    }

    #[test]
    fn no_replace_move_never_overwrites_an_existing_destination() {
        let directory = unique_test_directory("conflict");
        let source = directory.join("source.txt");
        let destination = directory.join("destination.txt");
        fs::write(&source, b"source data").expect("source file");
        fs::write(&destination, b"keep this data").expect("existing destination");

        let error = move_file_no_replace(&source, &destination).expect_err("existing target must be refused");
        assert!(error.contains("already exists"));
        assert_eq!(fs::read(&source).expect("source remains"), b"source data");
        assert_eq!(fs::read(&destination).expect("destination remains"), b"keep this data");
        fs::remove_dir_all(directory).expect("cleanup");
    }

    #[test]
    fn startup_recovery_reconciles_pending_move_and_undo_states() {
        let directory = unique_test_directory("recovery");
        let source_failed = directory.join("source-failed");
        let destination_moved = directory.join("destination-moved");
        let source_undone = directory.join("source-undone");
        let destination_undo_pending = directory.join("destination-undo-pending");
        let source_ambiguous = directory.join("source-ambiguous");
        let destination_ambiguous = directory.join("destination-ambiguous");

        fs::write(&source_failed, b"still here").expect("failed source");
        fs::write(&destination_moved, b"moved").expect("moved destination");
        fs::write(&source_undone, b"restored").expect("undone source");
        fs::write(&destination_undo_pending, b"still organized").expect("undo-pending destination");
        fs::write(&source_ambiguous, b"both exist").expect("ambiguous source");
        fs::write(&destination_ambiguous, b"both exist").expect("ambiguous destination");

        let db = Connection::open_in_memory().expect("in-memory database");
        db.execute_batch(
            "CREATE TABLE operations (
                id INTEGER PRIMARY KEY,
                source TEXT NOT NULL,
                destination TEXT NOT NULL,
                status TEXT NOT NULL
            );",
        ).expect("operation table");

        let rows = [
            (1, source_failed.to_string_lossy().to_string(), directory.join("missing-a").to_string_lossy().to_string(), "pending"),
            (2, directory.join("missing-b").to_string_lossy().to_string(), destination_moved.to_string_lossy().to_string(), "pending"),
            (3, source_undone.to_string_lossy().to_string(), directory.join("missing-c").to_string_lossy().to_string(), "undo_pending"),
            (4, directory.join("missing-d").to_string_lossy().to_string(), destination_undo_pending.to_string_lossy().to_string(), "undo_pending"),
            (5, source_ambiguous.to_string_lossy().to_string(), destination_ambiguous.to_string_lossy().to_string(), "pending"),
        ];
        for (id, source, destination, status) in rows {
            db.execute(
                "INSERT INTO operations(id,source,destination,status) VALUES (?1,?2,?3,?4)",
                rusqlite::params![id, source, destination, status],
            ).expect("insert recovery fixture");
        }

        recover_pending_operations(&db).expect("recover pending operations");
        let statuses = [1, 2, 3, 4, 5].map(|id| {
            db.query_row("SELECT status FROM operations WHERE id=?1", [id], |row| row.get::<_, String>(0))
                .expect("recovered status")
        });
        assert_eq!(
            statuses.iter().map(String::as_str).collect::<Vec<_>>(),
            vec!["failed", "moved", "undone", "moved", "needs_attention"]
        );
        fs::remove_dir_all(directory).expect("cleanup");
    }

    #[test]
    fn known_extensions_map_to_expected_folders() {
        let rules = default_rules();
        assert_eq!(category_for("pdf", &rules), Some("Documents"));
        assert_eq!(category_for("JPG", &rules), Some("Images"));
        assert_eq!(category_for("mp4", &rules), Some("Videos"));
        assert_eq!(category_for("zip", &rules), Some("Archives"));
        assert_eq!(category_for("mp3", &rules), Some("Audio"));
        assert_eq!(category_for("exe", &rules), Some("Applications"));
        assert_eq!(category_for("unknown", &rules), None);
    }

    #[test]
    fn ambiguous_rules_are_rejected_and_priority_resolution_is_deterministic() {
        let rules = vec![
            OrganizingRule {
                name: "Documents".into(),
                extensions: vec!["pdf".into()],
                priority: 30,
            },
            OrganizingRule {
                name: "School".into(),
                extensions: vec!["PDF".into()],
                priority: 5,
            },
        ];
        assert!(validate_rules(&rules).is_err());
        assert_eq!(category_for("pdf", &rules), Some("School"));
    }

    #[test]
    fn rule_validation_rejects_unsafe_names_and_duplicate_extensions_in_one_rule() {
        let unsafe_rule = vec![OrganizingRule {
            name: "../outside".into(),
            extensions: vec!["pdf".into()],
            priority: 0,
        }];
        assert!(validate_rules(&unsafe_rule).is_err());

        let duplicate_in_same_rule = vec![OrganizingRule {
            name: "Documents".into(),
            extensions: vec!["pdf".into(), "PDF".into()],
            priority: 0,
        }];
        assert!(validate_rules(&duplicate_in_same_rule).is_err());
    }

    #[cfg(unix)]
    #[test]
    fn destination_check_detects_dangling_symlinks() {
        use std::os::unix::fs::symlink;
        use std::time::{SystemTime, UNIX_EPOCH};

        let unique = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .expect("system clock should be after Unix epoch")
            .as_nanos();
        let directory = std::env::temp_dir().join(format!("sortlume-symlink-test-{unique}"));
        fs::create_dir_all(&directory).expect("temporary directory should be created");
        let link = directory.join("dangling-link");
        symlink("missing-target", &link).expect("dangling symlink should be created");

        assert!(entry_exists(&link));
        assert!(!entry_exists(&directory.join("missing-entry")));

        fs::remove_dir_all(directory).expect("temporary directory should be removed");
    }

    #[test]
    fn root_containment_rejects_sibling_paths() {
        let root = Path::new("C:/Users/test/Downloads");
        assert!(is_inside_root(root, &root.join("file.pdf")));
        assert!(!is_inside_root(root, Path::new("C:/Users/test/Downloads-old/file.pdf")));
    }

    #[test]
    fn rule_validation_rejects_extensions_shared_between_categories() {
        let rules = vec![
            OrganizingRule {
                name: "Documents".into(),
                extensions: vec!["pdf".into()],
                priority: 10,
            },
            OrganizingRule {
                name: "School".into(),
                extensions: vec!["PDF".into()],
                priority: 5,
            },
        ];

        let error = validate_rules(&rules).expect_err("shared extensions must be rejected");
        assert!(error.contains(".pdf"));
        assert!(error.contains("more than one category"));
    }

    #[test]
    fn rule_validation_accepts_distinct_extensions_across_categories() {
        let rules = vec![
            OrganizingRule {
                name: "Documents".into(),
                extensions: vec!["pdf".into(), ".docx".into()],
                priority: 10,
            },
            OrganizingRule {
                name: "Images".into(),
                extensions: vec!["jpg".into(), "png".into()],
                priority: 20,
            },
        ];

        assert!(validate_rules(&rules).is_ok());
    }
}
