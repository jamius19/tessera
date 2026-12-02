# Tessera

Keyboard-first Git desktop client. Electron + electron-vite + React 19 + Tailwind v4 + Zustand + react-resizable-panels 4 + Vitest. Roadmap: `plan.md`. Phase 1 work plan: `PHASE1-PLAN.md` (local only, git-excluded). Phase 1 (M1-M5) scope: git detection, typed IPC + git worker, git runner + console, repo tabs + session restore, empty resizable Commit/Diff/Log panes. The panes hold no real content yet (Phase 2+).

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
src/main/       Electron main process: app lifecycle, windows (security hardening), ipc-handlers, storage (settings.json), session (restore filter, request check), worker-client
src/preload/    contextBridge bridge: `window.tessera` = generic `invoke(channel, req)` / `on(event, cb)`
src/worker/     utilityProcess git engine, own bundle (`index.ts` -> `router.ts` -> `git-resolver.ts`, `git-runner.ts`, `status.ts` (branch headers only), `repo.ts` (open))
src/renderer/   index.html + src/ (React app; `components/{shell,console}`, `stores/`, `lib/`; styles/theme.css holds Tailwind tokens)
tests/          main/ worker/ shared/ (node project), renderer/ (jsdom project); `tests/worker/helpers/tmp-repo.ts` makes isolated temp git repos
out/            build output (ignored)
```
Aliases: `@shared` (all targets), `@renderer` (renderer only). Defined in `electron.vite.config.ts`, both tsconfigs and `vitest.config.mts`.

## IPC and worker
- Contracts live in `src/shared/ipc.ts`: `Commands` (renderer -> main, key = IPC channel), `Events` (main -> renderer), `WorkerMethods` + `WorkerInbound/Outbound` (main <-> worker, id-based req/res over `postMessage`). To add a command: add it to `Commands`, list it in `COMMAND_CHANNELS` (and an event in `EVENT_CHANNELS`) in the same file, add a handler in `createCommandHandlers` (`src/main/ipc-handlers.ts`). The preload throws on any channel not in those lists, and `registerIpc` rejects calls that do not come from the top frame of the app page (`senderFrame` checked against `appUrl`). To add a worker method: add it to `WorkerMethods` and `src/worker/index.ts`.
- Main starts the worker lazily on the first call (`utilityProcess.fork`, bundled through `../worker/index?modulePath`). If the worker exits, pending calls reject and the next call forks a new one; main then replays the last `git.resolve` request first.
- Dev: electron-vite does not re-fork the worker on rebuild. Restart `pnpm dev` after editing `src/worker`.
- Settings: `userData/settings.json` = `{ gitPath: string | null, recentRepos: string[] (max 20), session: { openTabs: string[], activeTab: string | null } }`. Wrong-typed fields get defaults. A corrupt file (bad JSON or a root that is not an object; a leading BOM is stripped) is moved to `settings.json.bak` and defaults are used.
- Git resolution order: saved custom path (`gitPath`) -> `git` on PATH -> bundled `resources/git/cmd/git.exe` (win32 only, not shipped yet). The system exe is the bare `git` (PATH lookup, no absolute path). Every candidate, also a file the user picks, is run with `--version` (5 s timeout) and must report at least the minimum version. A pick is saved only when it wins as `custom`. Minimum version: `MIN_GIT_VERSION` in `src/shared/app-info.ts`. If none is valid the renderer shows a blocking `GitErrorScreen` (Retry, "Choose git executable…").
- Quit: `before-quit` (in `src/main/index.ts`) calls `preventDefault`, awaits `storage.flush()` (the write queue, never rejects), then `app.exit()`, so a settings write started just before quit is on disk. `app.exit()` skips `will-quit`.
- `WorkerClient.call()` waits for the replayed `git.resolve` of a re-forked worker to finish before it sends. The worker keeps one module-level runner for the resolved exe; `repo.*` methods throw "Git is not resolved yet" before that.
- Command handlers get `{ window }` (the sender's `BrowserWindow`) as 2nd argument, for dialogs. Path requests (`repo.open`, `repo.branchStatus`) are validated: non-empty absolute string, else the handler throws. `session.save` is validated by `parseSnapshot` (absolute paths, `activeTab` null or in `openTabs`). `forwardConsoleEvents` sends worker `git.console` events to all windows.
- Kill the worker to test recovery: find the `--utility-sub-type=node.mojom.NodeService` electron process and stop it, then call any command.

## Git runner and console (M3)
- `createGitRunner({ exe, onConsole })`: `spawn` with `shell:false`, `windowsHide`, env `GIT_TERMINAL_PROMPT=0` + `GIT_OPTIONAL_LOCKS=0`, argv always starts with `-c core.quotepath=false`. A non-zero exit is a result; a spawn failure rejects. Each run emits `git.console` `start` + `end` (each stream cut to 64 KiB in the event only). Abort kills the process tree (`taskkill /T /F` on win32). The runner is the only place that spawns repo git commands.
- `repo.open` resolves a folder to the repo top-level (`rev-parse --show-toplevel` + `realpath`). Status bar data = `git status --porcelain=v2 -z --branch --untracked-files=no`, parsed by `parseBranchStatus` (branch headers only).
- Renderer: `repos-store` holds the tabs (see "Tabs and session (M4)"). `console-store` keeps 500 entries and listens to `git.console` from app start. Use `errorMessage()` (`lib/errors.ts`) for every caught IPC error: it strips Electron's "Error invoking remote method" prefix.
- `status` and `rev-parse` use a 60 s timeout (`timeoutMs`, `QUICK_TIMEOUT_MS`); a timeout gives `canceled: true` (`getBranchStatus` throws, `openRepo` returns "git timed out"). Worker handlers do not get the abort signal yet, so cancel has no caller. When the worker exits, main (`forwardConsoleEvents`) sends a synthetic console `end` (`error: 'Git worker exited'`) for every open command, so no row stays "running".
- `isolateGitEnv` (tests) mutates `process.env`: call it in `beforeAll`, before any git spawn. It also sets `GIT_CEILING_DIRECTORIES` and clears `GIT_DIR`, `GIT_WORK_TREE`, `GIT_INDEX_FILE`, `GIT_COMMON_DIR`.
- The native folder dialog cannot be driven by CDP. To check the UI by hand, temporarily make `pickFolder` in `src/main/index.ts` return a path read from an env var or file (then Ctrl+O through CDP opens it), then revert it and rebuild.
- Send keys with `Input.dispatchKeyEvent` (`rawKeyDown` + `keyUp`, `modifiers: 2` = Ctrl, `1` = Alt, `key`, `code`, `windowsVirtualKeyCode`). To quit cleanly: `window.close()` through `Runtime.evaluate`.

## Tabs and session (M4)
- `repos-store`: `tabs` (repo top-levels, tab order), `activeTab` (`null` = Welcome page), `status[path] = { value, loading, error }`, `recents`, `notices`, `restoreStarted`/`restored`. Actions: `restore`, `pickAndOpen`, `openRepo`, `closeTab`, `activate`, `refresh`, `dismissNotice`. The tab key is the path from `repo.open` (canonical), so a re-open with other casing or a subfolder only activates the tab (no duplicate, status kept: refresh does not clear `value`).
- One request token per tab (`requests` map): it marks "in flight" (extra refresh triggers are dropped) and is deleted when the tab closes, so a late response is ignored. Refresh triggers: open, `activate`, close of the active tab (new active neighbour), window focus (active tab only), restore (active tab only).
- A failed refresh keeps the last good `value`, sets the tab `error` and adds a notice only when the message differs from the tab's previous `error`. A dismissed banner is not raised again for the same message; a good refresh clears `error`. The status bar shows the last good status in red, with the error as tooltip.
- Closing the active tab activates the right neighbour, else the left, else Welcome. Every tab or active change sends `session.save` (one save per action, fire and forget; an IPC failure becomes a notice; a failed settings write is only logged in main, no banner).
- Startup: after git is resolved, `App` calls `restore()` once. `session.load` (main) drops missing folders from tabs (`skipped`) and recents; a saved `null` active tab stays Welcome; a missing active tab becomes the last remaining tab. Then `repo.open` runs for each tab, one by one in tab order (so the relative order of recents stays the same; the cap and gone folders can differ until restart). Tabs that fail are closed and named in one "Closed N tab(s)" notice. Until `restored` is true the Open/recents actions do nothing and the page shows "Restoring session…".
- `repo.open` (main) puts a successful path at the front of `recentRepos` (dedupe, max 20: `addRecent` in `src/shared/session.ts`, used by main and renderer) and removes the requested path on failure. Recents and `session.save` writes go through `saveOrLog`: a failed write is logged in main, never thrown to the renderer.
- `session.load` returns recents filtered by `fs.stat`, but main does not rewrite the file for that: a gone path stays in `settings.json` until a failed `repo.open` removes it.
- Shortcuts (`lib/shortcuts.ts`, `useShortcuts` in `App`): Ctrl+O = pick and open, Ctrl+W = close active tab (no-op on Welcome), Alt+F12 = toggle the Git Console (M5). All call `preventDefault`, also Ctrl+W on Welcome. Key repeat is ignored (still prevented), so holding Ctrl+W closes one tab. On non-Latin layouts (`event.key` is not a-z) the shortcut matches by `event.code` (`KeyW`, `KeyO`), because the menu accelerator uses the physical key. Electron's default menu binds Ctrl+W to "Close Window"; verified in the built app that `preventDefault` stops it, so no menu change is needed. Same check without the page handler closes the window, so the CDP path `Input.dispatchKeyEvent` does reach the menu accelerator.
- `Notices` shows the app-store `error` and the repos `notices` in one list inside a `max-h-40` scroll container (banners cannot take the pane area; nothing is dropped). `TabBar`: name label, path tooltip, `×`, middle-click closes, `+` = Welcome. `WelcomeView`: Open button + Recent list.

## Panes and console (M5)
- `App` = `TabBar` + `Notices` + `<Layout>{page}</Layout>` + `StatusBar`. The page is `WelcomeView` (no active tab) or `RepoView` (a repo tab); `GitErrorScreen` replaces everything when git is unusable. Its headline is "Could not check git" when there is no resolution at all (the check itself failed), else "Git <min> or newer is required".
- `react-resizable-panels` 4.27.0 (pinned): exports `Group`, `Panel`, `Separator` (not v3 `PanelGroup`). `orientation` prop; a bare number is pixels, a string like `"28%"` is percent. Panels and Separators must be direct DOM children of their `Group`. Defaults in %, minimums in px.
- `RepoView`: horizontal `Group` { Commit (28%, min 200 px) | right (72%, min 200 px) = vertical `Group` { Diff (60%, min 120 px) / Log (40%, min 120 px) } }. `Pane` = title bar + centered "Empty" placeholder (`aria-label` = title). The same `RepoView` instance serves every repo tab, so the pane sizes carry over between repo tabs, but reset after a visit to Welcome (RepoView unmounts).
- `Layout`: vertical `Group` { page (70%, min 260 px) / console (30%, min 100 px) }. The console `Panel` and its separator are mounted only while `console-store.open` is true. This is simpler than a collapsible panel (no sync between the panel state and the store); the library keeps the last size on reopen (not saved across restarts). The drawer is not collapsible by dragging; it stops at 100 px.
- Toggle the console with the status bar button or Alt+F12 (`event.key === 'F12'`, layout independent; key repeat ignored, `preventDefault` always). Neither Chromium nor the default Electron menu binds Alt+F12 (checked with CDP key events only: it toggles the console, the window stays open and no menu appears; real-keyboard check on Windows still open: if Alt+F12 focuses the menu bar, use `Menu.setApplicationMenu(null)` in prod).
- `PaneSeparator`: 1 px line (`w-px` or `h-px`) in `bg-separator`; the library widens the grab area (`resizeTargetMinimumSize`, 10 px for a mouse). The library sets `data-separator` to `inactive`, `hover`, `active` or `focus`; hover, active and focus use `bg-separator-active`. Tokens: `--color-separator`, `--color-separator-active` in `theme.css`.
- Pane sizes, console size and window bounds are not saved (not in Phase 1).
- jsdom has no layout: tests assert labels and structure only (`ResizeObserver` is stubbed in `tests/renderer/setup.ts`). Check dragging in the built app: send `Input.dispatchMouseEvent` (`mouseMoved`, `mousePressed`, several `mouseMoved` with `buttons: 1`, `mouseReleased`) at the separator's `getBoundingClientRect()`.
- The main process keeps one raw hex (`backgroundColor` in `windows.ts`, no flash before the page loads); the renderer has none outside `theme.css`.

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
