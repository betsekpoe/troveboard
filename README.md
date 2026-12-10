# Troveboard

An offline-first moodboard for PC: an infinite canvas for collecting and arranging visual inspiration, with every file stored on your own computer. No accounts, no cloud.

> **Status:** early development. Nothing to download yet.

## What it will do (V1)

- **Collect** images, videos, PDFs, design files, notes, colours and links by dropping or pasting them onto the board.
- **Arrange** them on an infinite canvas with frames, groups, snapping and alignment.
- **Find** anything again by searching notes, file names, tags and links.
- **Keep it safe:** projects are plain folders on your disk, saved automatically and crash-safely.
- **Move it:** export images, or package a whole project to open on another PC.

## Development

Requires Node.js 22+ and Windows 10/11.

```sh
npm install
npm run dev        # run the app with hot reload
npm test           # unit tests (Vitest)
npm run test:e2e   # build, then end-to-end tests in Electron (Playwright)
npm run lint
npm run typecheck
npm run dist       # build the Windows installer into dist/
```

Stack: Electron, TypeScript, React and Vite (via electron-vite).

### Layout

```
src/main/       Electron main process: windows, files, everything that touches the disk
src/preload/    The small, typed bridge exposed to the window as window.troveboard
src/shared/     Types and constants used by both sides
src/renderer/   The UI (React). Never touches the disk directly
tests/unit/     Vitest
tests/e2e/      Playwright, driving the real Electron app
```

## Licence

[GPL-3.0](LICENSE). You may use, study, change and share Troveboard; if you distribute a changed version, it must also be released under the GPL-3.0.
