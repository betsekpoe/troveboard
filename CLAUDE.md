# Troveboard — code guide

Electron + TypeScript + React + Vite (electron-vite). Offline-first moodboard for Windows.

## Rules

1. **Never lose the user's work.** Saves write to a temp file and rename it over the old one. Never edit, move or delete a linked original file.
2. **Offline means offline.** No remote scripts, fonts, styles or telemetry. The network is touched only when the user drops or pastes something from the web.
3. **The window never touches the disk.** Disk, hashing, thumbnails and fetching live in `src/main/`, reached through the typed API in `src/shared/api.ts` and `src/preload/`. Keep that API small.
4. **Design tokens only.** Colours, type and shape come from `src/renderer/src/styles/tokens.css` (dark default, light via `prefers-color-scheme`). No hard-coded colours in components.
5. **Test what could hurt.** Saving, importing and undo get tests before a feature is done.

## Checks

Run `npm run typecheck && npm run lint && npm test` before finishing a change; run `npm run test:e2e` when the window, preload or main process changes.

## Product docs

Product docs, designs and decisions are kept in a separate private repo. When working inside it (this folder is its `app/`), read `../CLAUDE.md` and `../docs/` before making product decisions.
