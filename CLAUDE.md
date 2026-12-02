# Tessera

Keyboard-first Git desktop client. Electron + electron-vite + React 19 + Tailwind v4 + Zustand + Vitest. Roadmap: `plan.md`. Phase 1 work plan: `PHASE1-PLAN.md` (local only, git-excluded).

## Commands (use pnpm)
- `pnpm dev` - electron-vite dev server + Electron.
- `pnpm build` - typecheck, then `electron-vite build` into `out/{main,preload,renderer}`.
- `pnpm typecheck` - `tsc --noEmit` for `tsconfig.node.json` and `tsconfig.web.json`.
- `pnpm test` - `vitest run` (two projects: `node`, `web`). `pnpm test:watch` for watch mode.
- `pnpm preview` - run the built app through electron-vite.
- `pnpm install` runs `postinstall: install-electron`. Electron 45 has no install script of its own, so this downloads the binary. Do not remove it.

## Layout
```
src/shared/     types and constants shared by all processes (no runtime deps)
src/main/       Electron main process: app lifecycle, windows (security hardening)
src/preload/    contextBridge bridge (`window.tessera`); empty stub until M2
src/worker/     utilityProcess git engine (added in M2)
src/renderer/   index.html + src/ (React app; styles/theme.css holds Tailwind tokens)
tests/          main/ worker/ shared/ (node project), renderer/ (jsdom project)
out/            build output (ignored)
```
Aliases: `@shared` (all targets), `@renderer` (renderer only). Defined in `electron.vite.config.ts`, both tsconfigs and `vitest.config.mts`.

## Conventions
- Every `.ts/.tsx/.css` file starts with the Author/Since header (not json/yaml/html/md).
- Long calls: one argument per line. TS is `strict` + `noUnusedLocals` + `noUnusedParameters`.
- Output is CJS (no `"type": "module"`): the sandboxed preload needs CJS.
- Everything is a `devDependency` (electron-vite bundles it; `dependencies` stay empty).
- UI is dark only. Colors come from semantic tokens in `styles/theme.css` (`bg-surface`, `text-fg-muted`, ...). No raw colors in components.
- Errors: expected outcomes are values (discriminated unions). Unexpected failures throw; renderer stores catch and show a banner.
- Tests: explicit `import { ... } from 'vitest'`, no globals. Tests that use git repos isolate them from user config (`GIT_CONFIG_GLOBAL` = empty temp file, `GIT_CONFIG_NOSYSTEM=1`, fixed author/committer env, `commit.gpgsign=false`).

## Git rules
- NEVER push. Ask the user to push.
- Branch: `feature/phase-1-foundation`. One local commit per milestone, only after the user approves it (`feat(mN): ...`).
- `PHASE1-PLAN.md` and `REVIEW.md` are in `.git/info/exclude`: never commit them.
- Never overwrite or rename `plan.md` (Windows is case-insensitive: `PLAN.md` is the same file).

## Run the built app with clean state
After `pnpm build`, with `ELECTRON_RENDERER_URL` unset:
```
node_modules\electron\dist\electron.exe . --user-data-dir=<tmp-dir>
```

## Verification notes
- UI cannot be checked by unit tests. Use computer-use screenshots, or CDP: add `--remote-debugging-port=9222`, then read `http://127.0.0.1:9222/json`, connect to the page `webSocketDebuggerUrl`, and use `Runtime.evaluate`, `Runtime.consoleAPICalled` and `Page.captureScreenshot`.
- Dev mode: `pnpm dev --remoteDebuggingPort 9222`.
