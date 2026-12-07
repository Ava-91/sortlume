# Sortlume

A lightweight, privacy-first Windows desktop file organizer. Sortlume scans a folder, proposes predictable file organization, and moves files only after explicit approval.

> **Early development — v0.1.0.** The current build is an MVP foundation, not a finished replacement for every planned feature. Test with disposable files before using it on important folders.

## What works in this milestone

- Select a local folder and scan its top-level files.
- Preview extension-based category suggestions before approving moves.
- Edit, add, remove, and prioritize local extension categories.
- Persist custom rules and operation history in a local SQLite database.
- Optionally monitor one selected folder while the app is open; changes refresh the preview only.
- Skip hidden files and common incomplete-download suffixes.
- Refuse destination collisions with an OS-level no-replace move on Windows; never intentionally overwrite an existing file.
- Stage cross-volume copies beside the destination and publish them with a no-replace operation before removing the source.
- Journal moves before touching files and reconcile interrupted operations at startup; ambiguous cases are marked for review rather than guessed.
- Undo recorded moves when the original location is still available.
- Process files locally without accounts, telemetry, cloud services, or AI classification.

Files with unrecognized extensions are left where they are. Subfolders are not recursively scanned. Monitoring is observational: newly detected files are not selected or moved automatically.

## Stack

- Tauri 2 + Rust
- React + TypeScript + Vite (exact direct dependency versions and a committed npm lockfile; use `npm ci`)
- SQLite via rusqlite
- notify for opt-in folder monitoring

## Development

Requirements: Node.js 22.16.0 with npm 10.9.2, Rust stable, Windows MSVC C++ build tools, and WebView2.

    npm ci
    npm run tauri:dev

Build a Windows installer:

    npm run tauri:build

Frontend checks:

    npm ci
    npm run test
    npm run typecheck
    npm run build

Rust checks:

    cd src-tauri
    cargo test
    cargo clippy -- -D warnings

## Safety model

- Scanning is read-only and non-recursive.
- New files are unselected after a scan or monitoring refresh.
- No file moves happen until you select files, review the plan, and confirm the move.
- Existing destination files are never intentionally overwritten.
- The backend revalidates the selected root, source, current rule, and destination before moving.
- Category names and extensions are validated server-side; an extension can belong to only one category.
- Undo is refused if the moved file is missing or the original location is occupied.
- The operation journal and rules are stored in the app's local application-data directory.
- SQLite schema changes are versioned and transactional; the database uses WAL mode, full synchronous commits, and a bounded busy timeout.
- Interrupted `pending` and `undo_pending` operations are reconciled at startup. If both paths exist or neither path exists, history marks the operation `needs_attention` and does not delete either file.
- Read-only files on a different volume are refused with an explanation rather than moved using a weaker overwrite-prone fallback.
- Folder monitoring runs only while the app is open and does not trigger automatic file moves.

Start with a disposable test folder and keep backups of important files. Windows same-volume moves use the native no-replace rename operation. Cross-volume moves publish a fully copied staging file without replacing a destination, then remove the source; a crash between those steps can leave both copies, which startup recovery flags for review. Filesystem hardware failure and external programs changing files remain outside Sortlume's control.

## Roadmap

- [x] Editable extension categories and rule priority.
- [x] Opt-in folder monitoring that refreshes the preview only.
- [ ] Filename / regex conditions and compound rules.
- [ ] Download-completion stability checks and configurable debounce.
- [ ] Tray controls, startup options, notifications, and per-folder pause modes.
- [ ] Recursive scanning, duplicate handling, richer history filters, and recovery UX.
- [ ] Versioned SQLite schema migration and interrupted-operation recovery (pending CI verification).
- [ ] Windows same-volume no-replace moves and staged cross-volume publication (pending CI verification).
- [ ] CI smoke test for Windows install, version upgrade, app launch, and preservation of app data (workflow added; run pending).
- [x] Committed npm and Cargo lockfiles with locked CI builds.
- [ ] Full interactive desktop end-to-end tests on clean Windows machines.

## License

MIT. See [LICENSE](LICENSE).
