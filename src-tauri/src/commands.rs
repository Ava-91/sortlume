use crate::AppState;
use chrono::Utc;
use serde::{Deserialize, Serialize};
use std::{fs, path::{Path, PathBuf}};
use tauri::State;

#[derive(Debug, Serialize)]
pub struct FileEntry { name: String, path: String, extension: String, size: u64, modified: i64 }
#[derive(Debug, Serialize)]
pub struct ScanResult { folder: String, files: Vec<FileEntry>, total_size: u64 }
#[derive(Debug, Serialize, Deserialize)]
pub struct PlannedMove { root: String, source: String, destination: String, file_name: String, category: String, size: u64, conflict: bool }
#[derive(Debug, Serialize)]
pub struct Operation { id: i64, source: String, destination: String, file_name: String, status: String, created_at: String }

fn category_for(ext: &str) -> &'static str {
    match ext.to_ascii_lowercase().as_str() {
        "pdf"|"doc"|"docx"|"txt"|"md"|"rtf"|"odt"|"xls"|"xlsx"|"ppt"|"pptx"|"csv" => "Documents",
        "jpg"|"jpeg"|"png"|"gif"|"webp"|"svg"|"heic"|"bmp"|"tif"|"tiff" => "Images",
        "mp4"|"mov"|"mkv"|"avi"|"webm"|"wmv" => "Videos",
        "mp3"|"wav"|"flac"|"m4a"|"ogg"|"aac" => "Audio",
        "zip"|"rar"|"7z"|"tar"|"gz"|"bz2" => "Archives",
        _ => "Other",
    }
}

fn is_inside_root(root: &Path, candidate: &Path) -> bool {
    candidate.starts_with(root)
}

#[tauri::command]
pub fn scan_directory(path: String) -> Result<ScanResult, String> {
    let root = PathBuf::from(&path);
    if !root.is_dir() { return Err("The selected path is not a folder.".into()); }
    let entries = fs::read_dir(&root).map_err(|e| format!("Cannot read folder: {e}"))?;
    let mut files = Vec::new(); let mut total_size = 0u64;
    for entry in entries.flatten() {
        let p = entry.path();
        if !p.is_file() { continue; }
        let meta = match fs::metadata(&p) { Ok(m) => m, Err(_) => continue };
        let name = p.file_name().and_then(|n| n.to_str()).unwrap_or("").to_string();
        if name.is_empty() || name.starts_with('.') || name.ends_with(".crdownload") || name.ends_with(".part") || name.ends_with(".tmp") || name.ends_with(".download") { continue; }
        let extension = p.extension().and_then(|e| e.to_str()).unwrap_or("").to_ascii_lowercase();
        let size = meta.len(); total_size = total_size.saturating_add(size);
        let modified = meta.modified().ok().and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok()).map(|d| d.as_secs() as i64).unwrap_or(0);
        files.push(FileEntry { name, path: p.to_string_lossy().to_string(), extension, size, modified });
    }
    files.sort_by(|a,b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    Ok(ScanResult { folder: root.to_string_lossy().to_string(), files, total_size })
}

#[tauri::command]
pub fn preview_organize(path: String, selected_paths: Vec<String>) -> Result<Vec<PlannedMove>, String> {
    let root = PathBuf::from(&path).canonicalize().map_err(|e| e.to_string())?;
    let mut plan = Vec::new();
    for raw in selected_paths {
        let source = PathBuf::from(&raw);
        let canonical = match source.canonicalize() { Ok(p) => p, Err(_) => continue };
        if !is_inside_root(&root, &canonical) || !canonical.is_file() { continue; }
        if canonical.parent() != Some(root.as_path()) { continue; }
        let file_name = match canonical.file_name().and_then(|n| n.to_str()) { Some(n) => n.to_string(), None => continue };
        let ext = canonical.extension().and_then(|e| e.to_str()).unwrap_or("");
        let category = category_for(ext);
        if category == "Other" { continue; }
        let destination_dir = root.join(category);
        let destination = destination_dir.join(&file_name);
        let conflict = destination.exists() || category == "Other";
        plan.push(PlannedMove { root: root.to_string_lossy().to_string(), source: canonical.to_string_lossy().to_string(), destination: destination.to_string_lossy().to_string(), file_name, category: category.to_string(), size: fs::metadata(&canonical).map(|m|m.len()).unwrap_or(0), conflict });
    }
    Ok(plan)
}

#[tauri::command]
pub fn apply_moves(moves: Vec<PlannedMove>, state: State<'_, AppState>) -> Result<usize, String> {
    let mut completed = 0usize;
    for item in moves {
        if item.conflict { continue; }
        let source = PathBuf::from(&item.source);
        let destination = PathBuf::from(&item.destination);
        if !source.is_file() || destination.exists() { continue; }
        let root = PathBuf::from(&item.root).canonicalize().map_err(|e| format!("Invalid selected folder: {e}"))?;
        let source = source.canonicalize().map_err(|e| format!("Source is no longer available: {e}"))?;
        let expected_category = category_for(source.extension().and_then(|e|e.to_str()).unwrap_or(""));
        if expected_category == "Other" || expected_category != item.category { return Err("The proposed rule failed safety validation.".into()); }
        if source.parent() != Some(root.as_path()) { return Err("The source is no longer directly inside the selected folder.".into()); }
        let expected_dir = root.join(expected_category);
        let expected_destination = expected_dir.join(source.file_name().ok_or("Invalid source filename")?);
        if destination != expected_destination { return Err("The proposed destination failed safety validation.".into()); }
        fs::create_dir_all(&expected_dir).map_err(|e| format!("Cannot create destination folder: {e}"))?;
        // Re-check immediately before moving. Never replace an existing destination.
        if destination.exists() { continue; }
        fs::rename(&source, &destination).map_err(|e| format!("Could not move {}: {e}", item.file_name))?;
        let db = state.db.lock().map_err(|_| "History database is unavailable")?;
        if let Err(e) = db.execute("INSERT INTO operations (source,destination,file_name,status,created_at) VALUES (?1,?2,?3,'moved',?4)",
            rusqlite::params![item.source, item.destination, item.file_name, Utc::now().to_rfc3339()]) {
            // Keep the file safe even if journaling fails: attempt to roll back the move.
            let _ = fs::rename(&destination, &source);
            return Err(format!("Could not record operation; move was rolled back: {e}"));
        }
        completed += 1;
    }
    Ok(completed)
}

#[tauri::command]
pub fn get_history(state: State<'_, AppState>) -> Result<Vec<Operation>, String> {
    let db = state.db.lock().map_err(|_| "History database is unavailable")?;
    let mut stmt = db.prepare("SELECT id,source,destination,file_name,status,created_at FROM operations ORDER BY id DESC LIMIT 300").map_err(|e|e.to_string())?;
    let rows = stmt.query_map([], |r| Ok(Operation { id:r.get(0)?, source:r.get(1)?, destination:r.get(2)?, file_name:r.get(3)?, status:r.get(4)?, created_at:r.get(5)? })).map_err(|e|e.to_string())?;
    rows.collect::<Result<Vec<_>,_>>().map_err(|e|e.to_string())
}

#[tauri::command]
pub fn undo_operation(id: i64, state: State<'_, AppState>) -> Result<(), String> {
    let db = state.db.lock().map_err(|_| "History database is unavailable")?;
    let (source,destination,status):(String,String,String) = db.query_row(
        "SELECT source,destination,status FROM operations WHERE id=?1", [id], |r|Ok((r.get(0)?,r.get(1)?,r.get(2)?))
    ).map_err(|e|format!("Operation not found: {e}"))?;
    if status != "moved" { return Err("This operation has already been undone.".into()); }
    let src = PathBuf::from(&source); let dst = PathBuf::from(&destination);
    if !dst.is_file() { return Err("Undo is unavailable because the moved file is no longer at its recorded destination.".into()); }
    let recorded_name = src.file_name().ok_or("Invalid original filename")?;
    if dst.file_name() != Some(recorded_name) { return Err("The recorded paths failed filename validation.".into()); }
    if src.exists() { return Err("Undo is unavailable because a file now occupies the original location.".into()); }
    let original_parent = src.parent().ok_or("Invalid original path")?;
    let dest_parent = dst.parent().ok_or("Invalid destination path")?;
    if !dest_parent.starts_with(original_parent) { return Err("The recorded paths failed safety validation.".into()); }
    fs::rename(&dst,&src).map_err(|e|format!("Could not restore file: {e}"))?;
    db.execute("UPDATE operations SET status='undone' WHERE id=?1",[id]).map_err(|e|e.to_string())?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test] fn known_extensions_map_to_expected_folders() {
        assert_eq!(category_for("pdf"),"Documents"); assert_eq!(category_for("JPG"),"Images");
        assert_eq!(category_for("mp4"),"Videos"); assert_eq!(category_for("zip"),"Archives");
        assert_eq!(category_for("mp3"),"Audio"); assert_eq!(category_for("exe"),"Other");
    }
    #[test] fn root_containment_rejects_sibling_paths() {
        let root=Path::new("C:/Users/test/Downloads");
        assert!(is_inside_root(root, &root.join("file.pdf")));
        assert!(!is_inside_root(root, Path::new("C:/Users/test/Downloads-old/file.pdf")));
    }
}