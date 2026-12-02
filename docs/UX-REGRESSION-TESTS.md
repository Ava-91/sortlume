# UX implementation plan and regression checklist

This milestone improves the existing Sortlume MVP without changing the Rust file-operation safety model or adding background/automatic moves.

## Scope and implementation order

### 1. Functional workspace
- Replace the large decorative welcome panel with a compact workspace heading and folder controls.
- Show useful scan counts and folder metadata instead of oversized dashboard cards.
- Keep the selected folder path available as secondary information.

Acceptance:
- A user can choose/change a folder, rescan, and see the scanned file count and total size.
- The workspace communicates that scanning is read-only.
- No decorative hero art or placeholder file chips consume the primary workspace area.

### 2. Safer bulk selection
- Show which scanned files match a saved organizing rule.
- Disable selection for unmatched extensions and label them as staying in place.
- Add Select visible eligible, Invert visible, and Clear selection actions.
- Keep selection scoped to currently visible eligible files for bulk actions; filtering must not silently clear selections elsewhere.
- Remove selected paths when a scan no longer contains them or when a rule change makes them ineligible.

Acceptance:
- Select visible eligible selects only visible files with a matching rule.
- Invert visible changes only visible eligible rows.
- Clear selection clears every selected path.
- Unmatched files cannot be selected through the row checkbox or bulk actions.
- Newly discovered files remain unselected after monitoring refresh.

### 3. Explicit move review
- Make the review stage a separate, readable step.
- Show filename, size, full source path, and full destination path.
- Allow each safe move to be unchecked before approval.
- Keep destination conflicts visible but disabled.
- Confirm only the checked, conflict-free moves.

Acceptance:
- The safe-move count changes immediately when a review checkbox changes.
- Conflicts cannot be checked.
- The confirmation prompt count equals the checked, conflict-free move count.
- Closing the review or rescanning never moves files.
- Existing backend path validation and no-overwrite checks remain unchanged.

### 4. Rules editor
- Show a clear unsaved-changes state.
- Add Discard to restore the last saved rule set.
- Keep priority available but visually secondary.
- Validate unsafe/empty names, duplicate category names, malformed extensions, duplicate extensions across categories, and out-of-range priorities before saving.
- Show validation messages inline and disable Save while invalid.

Acceptance:
- Editing a rule marks the editor as unsaved.
- Discard restores the last loaded/saved rules.
- Duplicate extensions across categories are reported before the backend call.
- Invalid rules cannot be saved from the UI.
- Saving rules never moves files.

### 5. History and monitoring feedback
- Add history search across filename and paths.
- Add Moved / Undone status filtering.
- Display full source/destination paths with truncation that preserves the full value on hover.
- Keep watcher state and last-change information visible.
- Watcher-triggered scans refresh the list quietly rather than replacing the monitoring status with a generic success notice.

Acceptance:
- Search and status filters can be combined.
- Empty results explain whether the history is empty or the filters found no matches.
- Undo remains available only for operations with status Moved.
- Monitoring refreshes the file list but does not select or move new files.
- Turning monitoring off stops subsequent refreshes.

## Regression checklist

Use a disposable test folder with copies of files. Do not start with a real Downloads folder.

### Workspace and selection
- [ ] Choose a folder and confirm the path, file count, total size, and matched-file count are shown.
- [ ] Confirm scanning itself does not move, rename, or delete files.
- [ ] Select visible eligible files; confirm unmatched files remain disabled.
- [ ] Apply a search filter, select visible eligible files, then change the filter; confirm earlier selections remain selected.
- [ ] Invert visible selection and confirm only visible eligible rows change.
- [ ] Clear selection and confirm the selected count becomes zero.
- [ ] Rescan after removing a selected file; confirm its stale path is removed from selection.
- [ ] Change a rule so a selected extension becomes unmatched; confirm that file is removed from selection.

### Review and apply
- [ ] Preview selected files and confirm full source and destination paths are shown.
- [ ] Uncheck one safe move; confirm the approval count decreases by one.
- [ ] Create a same-named destination file before preview; confirm the collision is shown and disabled.
- [ ] Confirm the final prompt count equals the checked safe-move count.
- [ ] Cancel the final confirmation; confirm no files move.
- [ ] Approve the remaining moves; confirm only approved files move and each is journaled.
- [ ] Confirm no destination file is overwritten.

### Rules
- [ ] Change a category name and confirm Unsaved changes appears.
- [ ] Discard changes and confirm the saved category name returns.
- [ ] Add a valid category and confirm it remains a draft until saved.
- [ ] Enter a duplicate category name, duplicate extension, invalid extension, unsafe name, and priority outside 0–1000; confirm Save is disabled and the issue is explained.
- [ ] Save valid rules and confirm the file preview updates without moving any files.

### History and monitoring
- [ ] Search history by filename, source path, and destination path.
- [ ] Filter by Moved and Undone; combine each filter with a search.
- [ ] Undo a moved item and confirm its status changes to Undone.
- [ ] Start monitoring and create a new file; confirm it appears unselected and no file moves.
- [ ] Confirm the monitoring status remains visible after a watcher refresh.
- [ ] Stop monitoring and confirm later changes do not refresh the list.

## Release gates
- [ ] Frontend TypeScript check passes.
- [ ] Frontend production build passes.
- [ ] Rust check, Clippy, and tests pass on Windows.
- [ ] Manual checks above pass in the Tauri desktop app.
- [ ] Review the generated Windows installer separately; CI success alone is not a substitute for desktop acceptance testing.
