# Sortlume visual identity

## Product character

**Sortlume is a calm, precise, local-first file organizer.**

The interface should feel like a dependable desktop tool, not a marketing dashboard. It should communicate three things at a glance:

1. **Clarity:** show files, destinations, and consequences without decoration getting in the way.
2. **Control:** scanning is read-only; the user reviews and approves moves.
3. **Local by design:** the product works on the user's device and keeps the workflow understandable.

Voice: direct, reassuring, quietly confident. Prefer short verbs and concrete descriptions. Avoid hype, fake personalization, excessive all-caps labels, and repeated privacy slogans.

## Signature

- Wordmark: lowercase `sortlume`, set in the system UI font with a slightly tight letter spacing.
- Descriptor: `LOCAL FILE ORGANIZER`.
- Symbol: a framed set of sorted file-lines with a small completion tick. It represents organizing with deliberate approval, not generic sparkle or AI magic.
- Use the mark on the app shell and future product surfaces. Do not substitute generic sparkle artwork.

## Color tokens

| Token | Value | Role |
|---|---|---|
| Background | `#10140F` | Main window |
| Sidebar | `#131912` | Navigation rail |
| Surface | `#171D16` | Panels and cards |
| Raised surface | `#1D251B` | Folder picker and elevated controls |
| Border | `#2B3528` | Dividers and outlines |
| Primary text | `#EDF1E7` | Headings and important content |
| Secondary text | `#A5B09C` | Supporting copy |
| Muted text | `#9AA591` | Metadata |
| Sortlume lime | `#C9E39A` | Primary actions and brand signal |
| Focus | `#D7EDAA` | Keyboard focus |

Lime is a signal, not a background color. Reserve it for the brand mark, primary actions, selected navigation, safe-move emphasis, and small status indicators. Avoid introducing unrelated accent colors.

## Typography

Use the native system stack: `system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`.

- Page titles: 32px, semibold, tight tracking.
- Section titles: 16px, semibold.
- Body: 12–13px with comfortable line-height.
- Controls: 10–12px; never shrink essential instructions to tiny microcopy.
- Metadata: 9–10px, muted, tabular numerals for counts and sizes.

Avoid mixing in decorative serif type. Let hierarchy come from weight, spacing, and contrast.

## Shape and spacing

- Controls: 8px radius.
- Panels: 11px radius.
- Pills: full radius, used only for compact status.
- Use an 8px rhythm for control gaps and a 16–24px rhythm for panel spacing.
- Borders should define structure; avoid heavy shadows and glass effects.

## Interaction

- Keep hover and focus states visible and consistent.
- Keyboard focus uses a 2px lime-tinted outline with offset.
- Motion is brief (about 160ms) and respects `prefers-reduced-motion`.
- Primary buttons represent an explicit user decision.
- Never imply that monitoring automatically moves files.

## Desktop conventions

Use the Tauri UI reference for desktop-minded details: restrained shell, clear navigation, compact controls, accessible focus, and predictable interactions. Do not import its starter dashboard or copy another product's brand. The official Tauri website's measured design is a separate light, blue-accented web identity; Sortlume deliberately keeps its own forest palette and uses only the useful system-font, spacing, and restrained-radius principles.

## Do / don't

- Do make the file list and review workflow the visual center.
- Do keep local processing and approval visible but concise.
- Do use the same component language across Overview, Rules, and History.
- Don't use decorative hero art, fake user avatars, floating chips, or dashboard stat cards.
- Don't add dependencies just to reproduce shadcn components.
- Don't change file-operation safety behavior as part of visual work.
