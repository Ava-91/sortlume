# Manual test plan

Run these checks with a disposable folder containing copies of files. Do not start with your real Downloads folder.

## Fixture

Create a temporary folder with:
- `report.pdf`
- `photo.jpg`
- `clip.mp4`
- `song.mp3`
- `bundle.zip`
- `unknown.xyz`
- `unfinished.pdf.crdownload`
- A subfolder containing another PDF

## Expected behavior

1. Scan the fixture. The five recognized files and the unknown file should be visible; the incomplete download and nested file should not be scanned.
2. Select all visible files and preview. Only the five recognized file types should be proposed for moves.
3. Before approving, create a destination folder and a same-named file inside it. Preview again; the conflicting item must be marked and must not overwrite that file.
4. Approve the remaining moves. Confirm each recognized file is in its category folder and the unknown file remains in place.
5. Open Activity history. Confirm every completed move has a journal entry.
6. Undo one move. Confirm the file returns to its original location and its history status changes to `undone`.
7. Put a new file at the original location before attempting another undo. Undo must refuse rather than overwrite it.
8. Close and reopen the app. Confirm the SQLite history remains available.

## Release gate

- [ ] Frontend typecheck and production build pass.
- [ ] Rust tests pass on Windows.
- [ ] Manual checks above pass on Windows 10/11.
- [ ] Verify no files are overwritten and no unapproved moves occur.
- [ ] Test with copies and backups before using real folders.
