# Sortlume

A lightweight, privacy-first Windows desktop file organizer. Sortlume scans a folder, proposes predictable file-type organization, and moves files only after explicit approval.

> **Early development — v0.1.0.** The current build is an MVP foundation, not a finished replacement for every planned feature. Test with disposable files before using it on important folders.

## What works in this milestone

- Select a local folder and scan its top-level files.
- Group recognized file types into Documents, Images, Videos, Audio, and Archives.
- Preview proposed moves before approving them.
- Skip destination collisions; never overwrite existing files.
- Keep a local SQLite operation journal and offer guarded undo.
- Exclude hidden files and common incomplete-download suffixes from scans.
- Process files locally without accounts, telemetry, cloud services, or AI classification.

Files with unrecognized extensions are left where they are. Subfolders are not recursively scanned in this first milestone.

## Stack

- Tauri 2 + Rust
- React + TypeScript + Vite
- SQLite via rusqlite

## Development

Requirements: Node.js 22+, npm, Rust stable, Windows MSVC C++ build tools, and WebView2.

```powershell
npm install
npm run tauri:dev
```

Frontend checks:

```powershell
npm run typecheck
npm run build
```

Rust checks:

```powershell
cd src-tauri
cargo fmt --all -- --check
cargo test
```

## Safety model

- Scanning is read-only.
- No file moves happen until you press **Approve & move files**.
- Existing destination files are never intentionally overwritten.
- Only recognized categories are eligible for moves.
- The backend revalidates the selected root, source, category, and destination before moving.
- Undo is refused if the moved file is missing or the original location is occupied.
- The operation journal is stored in the app's local application-data directory.

Start with a disposable test folder and keep backups of important files. A process crash or external program modifying files can still interrupt an operation; this is early software.

## Roadmap

- Editable extension / filename / regex rules and rule priorities.
- Folder monitoring with debounce and incomplete-download detection.
- Tray controls, startup options, notifications, and per-folder pause modes.
- Recursive scanning, duplicate handling, richer history filters, and recovery UX.
- Windows installer testing and automated end-to-end desktop tests.

## License

MIT. See [LICENSE](LICENSE).
