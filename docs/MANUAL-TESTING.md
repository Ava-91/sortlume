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

## Scan and move preview

1. Scan the fixture. The six ordinary top-level files should be visible; the incomplete download and nested file should not be scanned.
2. Confirm no file is selected automatically after the scan.
3. Select the recognized files and preview. The unknown file should stay in place and the five known types should be proposed for moves.
4. Before approving, create a same-named file in one of the proposed destination folders. Preview again; that item must be shown as a conflict and must not overwrite the existing file.
5. Approve the remaining moves. Confirm each recognized file is in its category folder and the conflicting / unknown file remains in place.
6. Open Activity history. Confirm every completed move has a journal entry.
7. Undo one move. Confirm the file returns to its original location and its history status changes to `undone`.
8. Put another file at the original location before attempting a second undo. Undo must refuse rather than overwrite it.
9. Close and reopen the app. Confirm the SQLite history and saved rules remain available.

## Custom rules

1. Open Organization rules and change the Documents category name to `School`.
2. Save the rules, rescan the fixture, select `report.pdf`, and preview. Its destination should now be the `School` folder.
3. Try assigning `pdf` to a second category. Saving must be rejected because an extension can only belong to one category.
4. Try a category name containing a slash, a trailing space, or a Windows reserved device name such as `CON`. Saving must be rejected.
5. Remove a category and save. Its previous extension types should remain in the folder until a valid new category is configured; they must never be silently moved while editing rules.

## Folder monitoring

1. Select the disposable fixture folder and turn on Monitor folder.
2. Create a new `incoming.pdf` file in that folder.
3. Wait for the preview to refresh. The new file should appear unselected.
4. Confirm no files move automatically.
5. Turn monitoring off and confirm later changes no longer refresh the preview.
6. Change to a different folder while monitoring is enabled. Confirm the previous watcher is stopped.

## Release gate

- [ ] Frontend typecheck and production build pass.
- [ ] Rust tests and clippy pass on Windows.
- [ ] Manual checks above pass on Windows 10/11.
- [ ] Verify no files are overwritten and no unapproved moves occur.
- [ ] Test with copies and backups before using real folders.
