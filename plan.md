# Tessera — Project Architecture & Roadmap (Electron + TypeScript + React)

**Goal:** Build a standalone, keyboard-first Git desktop client modeled after JetBrains' Git integration—starting with a **bare-bones, clean functional UI** to validate every Git workflow, structured cleanly so a **Figma design pass** can be applied later without rewriting application logic.

---

## 1. High-Level Architecture

Tessera uses a **100% TypeScript** architecture powered by **Electron + `electron-vite` + `pnpm`**, isolating all heavy Git I/O, parsing, diffing, and file watching inside an **Electron Utility Process** so neither the UI nor the Main process ever freezes.

```mermaid
flowchart TB
    subgraph Renderer["Renderer Process (React 19 + TypeScript + Vite)"]
        UI["Bare-Bones Functional Shell (Headless Primitives + Theme Tokens)"]
        Commit["Changelists & Checkbox Commit Tree"]
        Log["Virtualized Commit Graph (TanStack Virtual + Canvas/SVG Rails)"]
        Diff["Diff Viewer (CodeMirror 6 — Side-by-Side & Unified)"]
        Store["Zustand Stores (Multi-Repo Tabs, Filters, Selections)"]
        UI --> Store
        Commit --> Store
        Log --> Store
        Diff --> Store
    end

    Preload["Preload Bridge (contextIsolation: true, Typed window.tessera API)"]

    subgraph Main["Main Process (Electron)"]
        Win["Window Manager (Main Window + Pop-out Diff Windows)"]
        IPC["Typed IPC Router (Shared TS Contracts)"]
        Prefs["App Settings, Recent Repos & Changelist Metadata Store"]
    end

    subgraph Worker["Git Engine (Electron Utility Process — Node.js)"]
        Runner["Git CLI Runner (spawn, Cancellation, Console Stream)"]
        Parsers["Streaming Parsers (status v2, log, diff, blame)"]
        Graph["Commit Graph Lane Layout Engine"]
        Patch["Synthetic Patch Builder (Partial Hunk/Line Commits) + Word Diff"]
        Watch["Debounced FS Watcher (chokidar)"]
    end

    CLI["System git Binary (Hooks, SSH/GPG, LFS, Credential Helpers)"]

    Store <--> Preload
    Preload <--> IPC
    IPC <--> Win
    IPC <--> Prefs
    IPC <--> Worker
    Runner <--> CLI
```

### Core Design Principles
1. **System `git` CLI as the source of truth:** Following JetBrains' own `git4idea` strategy, all Git operations execute the user's `git` binary via plumbing flags (`--porcelain=v2 -z`, `git diff`, `git log`, `git apply --cached`). This guarantees full compatibility with SSH agents, GPG signing, Git Credential Manager, Git LFS, hooks, worktrees, and `.gitconfig`.
2. **Off-main-thread Git engine:** Spawning `git`, streaming commit histories, calculating graph lanes, and watching files run inside Electron's `utilityProcess` (Node.js background process) so the React UI stays responsive even on large repositories.
3. **Zero-drift shared TypeScript types:** All IPC commands, events, Git DTOs, and Changelist models live in `src/shared/` and are shared directly across Main, Worker, Preload, and Renderer.
4. **Figma-ready UI separation:** Early phases keep styling intentionally minimal and utilitarian using headless components (Radix UI) and semantic CSS tokens, with all business logic isolated in Zustand stores and custom hooks. When the Figma design is ready, we reskin and lay out the components cleanly without touching Git logic.
5. **Full transparency via Git Console:** Every `git` command Tessera runs (arguments, exit code, duration, stdout/stderr) streams live into a built-in **Git Console** panel.

---

## 2. Technology Stack

| Layer | Technology | Role |
| :--- | :--- | :--- |
| **Desktop Runtime** | **Electron** + **`electron-vite`** + **`pnpm`** | Native windowing, pop-out Diff windows, identical Chromium rendering across OSes, instant HMR |
| **Language** | **TypeScript** (strict mode everywhere) | Single language & shared types across Main, Worker, Preload, and Renderer |
| **UI Framework** | **React 19** + **Tailwind CSS v4** | Minimal functional UI first; trivial to restyle to match Figma later |
| **UI Primitives** | **Radix UI** + **`react-resizable-panels`** | Accessible context menus, popups, dialogs, tabs, and IDE-style resizable split panes |
| **Code & Diff Viewer** | **CodeMirror 6** (`@codemirror/merge`, language packs) | Syntax highlighting, side-by-side & unified diffs, word-level highlights, hunk/line checkboxes |
| **Virtualization & Graph** | **`@tanstack/react-virtual`** + **HTML5 Canvas / SVG** | Smooth scrolling across 100k+ commits and large file trees |
| **State Management** | **Zustand** | Multi-repo tabs, changelist checkbox state, log filters, console stream |
| **Backend Helpers** | **`chokidar`**, **`diff`** (Myers/word diff), **`electron-builder`** | Debounced FS watching, intra-line word highlights, native packaging (`.exe`/`.msi`/`.dmg`/`.AppImage`) |
| **Testing** | **Vitest** | Fast unit & real-temp-Git-repo integration tests for the Git worker + frontend store tests |

---

## 3. JetBrains Changelist & Checkbox Model

Because Git itself only tracks a Working Tree and an Index (staging area), Tessera implements JetBrains' Changelist workflow cleanly on top of standard Git without polluting the repository:

* **Local Metadata:** Each repository's Changelists (names, descriptions, active default changelist, file-to-changelist assignments) are persisted in Tessera's app-data folder (`userData`), never inside the repo.
* **Automatic Assignment:** Newly modified or untracked files automatically appear in the **Active Changelist** (default: `"Changes"`). Users can create, rename, delete, or drag/move files between changelists (and set any changelist as active).
* **Checkbox Selection (File, Hunk & Line Level):**
  * Checking or unchecking a file, hunk, or individual changed line updates the commit selection without constantly mutating Git's index during browsing.
  * On **Commit**, Tessera safely snapshots any pre-existing index state, stages **only** the checked files/hunks/lines (building exact unified patches for partial files and applying via `git apply --cached`), executes `git commit`, and leaves all unchecked changes untouched in the working tree.
  * *(Optional power-user toggle later: standard Git Staging Area mode, matching IntelliJ's "Enable staging area" setting.)*

---

## 4. Proposed Workspace Layout

```text
k:\projects\tessera\
├── package.json                    # pnpm scripts, deps, electron-builder config
├── electron.vite.config.ts         # Unified Vite config for main / preload / renderer
├── tsconfig.json
├── src/
│   ├── shared/                     # Zero-dependency types & IPC channel contracts
│   │   ├── ipc.ts                  # Typed command & event maps
│   │   ├── git-types.ts            # Repo, Status, Commit, GraphRow, DiffHunk
│   │   └── changelist-types.ts     # Changelist & selection state DTOs
│   ├── main/                       # Electron Main process
│   │   ├── index.ts                # App lifecycle & window creation
│   │   ├── windows.ts              # Main window + pop-out Diff windows
│   │   ├── ipc-handlers.ts         # Routes Renderer <-> Git Worker & native dialogs
│   │   └── storage.ts              # Persistent settings, recent repos, changelist store
│   ├── preload/
│   │   └── index.ts                # Typed contextBridge (`window.tessera`)
│   ├── worker/                     # Electron Utility Process (all Git heavy lifting)
│   │   ├── index.ts                # Worker message router
│   │   ├── git-runner.ts           # Async `git` spawn, cancellation, console streaming
│   │   ├── status.ts               # `git status --porcelain=v2 -z` parser
│   │   ├── log.ts                  # Batched streaming `git log` & filter args builder
│   │   ├── graph.ts                # Commit-graph lane & edge geometry calculator
│   │   ├── diff.ts                 # Unified diff parser, word diff, synthetic patch builder
│   │   ├── commit.ts               # Changelist/checkbox commit orchestration & amend
│   │   ├── branches.ts             # Branches, tags, remotes, checkout, merge, rebase
│   │   ├── stash.ts                # Stash & Shelf patch operations
│   │   └── watcher.ts              # Debounced `chokidar` watcher (.git + working tree)
│   └── renderer/                   # React 19 + TypeScript UI
│       ├── main.tsx
│       ├── App.tsx
│       ├── styles/                 # Minimal base tokens (easy swap for Figma tokens later)
│       ├── stores/                 # Zustand stores (repos, changelists, log, branches, console)
│       └── components/
│           ├── shell/              # Repo tabs, resizable panes, top toolbar, status bar
│           ├── commit/             # Changelist tree with checkboxes, commit box, amend
│           ├── log/                # Filter bar, virtualized table, Canvas graph, commit details
│           ├── diff/               # CodeMirror 6 diff viewer & hunk/line checkboxes
│           ├── branches/           # JetBrains-style fuzzy Branches popup
│           └── console/            # Live Git command log viewer
└── tests/
    ├── worker/                     # Real temporary Git repo integration tests (Vitest)
    └── renderer/                   # Store & UI behavior tests (Vitest)
```

---

## 5. Phased Implementation Roadmap

### Phase 1 — Foundation, Electron Shell & Git Engine Core
* Scaffold `electron-vite` + React 19 + TypeScript + Tailwind v4 + `pnpm` workspace in `k:\projects\tessera`.
* Set up strict typed IPC (`src/shared/ipc.ts` + `preload`) and the background `utilityProcess` Git worker.
* Implement `git-runner.ts` (verifying system `git`, cancellation, NUL-safe flags, live **Git Console** event streaming).
* Build the bare-bones functional shell: open/switch repositories (multi-repo tabs + recent list), resizable panels, status bar (current branch + ahead/behind), and Git Console drawer.

### Phase 2 — JetBrains Changelists, Checkbox Commit & Diff Viewer
* Implement `git status --porcelain=v2 -z` parsing and debounced `chokidar` watching so external file edits refresh immediately.
* Build the **Changelists & Checkbox Commit** panel: grouped/flat file tree, create/rename/delete/switch active changelist, move files between changelists, checkbox selection, Rollback, Commit & Amend, and commit message history.
* Build the **CodeMirror 6 Diff Viewer** (Side-by-Side & Unified) with syntax highlighting, intra-line word diffs, ignore-whitespace toggle, and **hunk/line-level checkboxes** powered by synthetic patch staging on commit.

### Phase 3 — Git Log, Commit Graph & Multi-Facet Filtering
* Implement batched streaming `git log` and the deterministic **commit-graph lane layout engine** in the worker (handling branches, merges, octopus merges, orphan roots, and ref pills).
* Build the virtualized **Git Log** table (`@tanstack/react-virtual`) with Canvas/SVG branch lanes, JetBrains-style filter bar (**Branch**, **User**, **Date**, **Paths**, **Text/Regex**), Commit Details changed-files tree, inline diff preview, and multi-commit selection diff.

### Phase 4 — Branches, Remotes & Stashes / Shelves
* Build the JetBrains-style fuzzy **Branches Popup** (`Ctrl+Shift+B`): Local & Remote branches, Tags, Checkout, New Branch, Merge into Current, Rebase Current onto Selected, Cherry-pick, Compare with Current, Rename, and Delete.
* Add **Fetch / Pull / Push** with live progress streaming, upstream tracking, force-with-lease protection, and clean error reporting.
* Basic conflict state handling during Merge / Rebase / Cherry-pick (surfacing conflicted files with Accept Ours / Accept Theirs / Abort / Continue / Open Externally actions—keeping full 3-way merge out of scope for now).
* **Read-only Conflict Diff Viewer:** For each conflicted file, show the conflict as a diff so the user can see what clashes. The user resolves the file manually (in the editor of their choice), then clicks **Mark Resolved** (`git add`) and **Continue**.
  * Views: **Ours ↔ Theirs** side-by-side, and **Base ↔ Ours** / **Base ↔ Theirs**, built from index stages `:1:` (base), `:2:` (ours), `:3:` (theirs) via `git show`.
  * A **Working File** view that shows the current file with `<<<<<<<` / `=======` / `>>>>>>>` conflict markers highlighted.
  * Labels show the real source of each side (branch name or commit hash + subject), because during a rebase Git swaps the meaning of "ours" (the branch being rebased onto) and "theirs" (the commit being replayed).
  * Auto-refresh from the FS watcher, so the viewer updates after the user edits and saves the file externally.
* Add **Stash** & JetBrains-style **Shelf** (named patch bundles) with full diff previews, apply/unshelve, and drop.

### Phase 5 — Power Features, Figma UI Implementation & Packaging
* **Interactive Rebase (IntelliJ IDEA parity)** via a `GIT_SEQUENCE_EDITOR` / `GIT_EDITOR` Node shim:
  * Entry points: Git Log context menu **"Interactively Rebase from Here…"** and the Branches popup (**Rebase onto…** with an "interactive" option).
  * Rebase dialog: a table of commits (oldest → newest) with per-commit actions **Pick**, **Reword** (inline message editor), **Edit** (stop to amend), **Squash** / **Fixup** (with combined-message editor), and **Drop**.
  * Reorder commits by drag-and-drop or keyboard (`Alt+↑` / `Alt+↓`); multi-select to squash several commits at once; **Reset** to undo dialog changes; per-commit details and diff preview.
  * Rebase-in-progress banner with **Continue**, **Skip**, and **Abort**; on **Edit** stops, allow amending the commit before **Continue**.
  * On conflict, the rebase pauses and opens the **Read-only Conflict Diff Viewer** (Phase 4). The user resolves manually, marks files resolved, then continues.
* **File History** (with `--follow`) and **Annotate / Git Blame** gutter view.
* **Worktrees & Submodules** management + keyboard-first **Command Palette**.
* **Figma Design Pass:** Apply your finalized Figma design system (colors, typography, icons, spacing, custom titlebar, dark/light themes) onto the already-tested functional components.
* Native installer builds via `electron-builder` (`.exe`/`.msi`, `.dmg`, `.AppImage`).

---

## 6. Deferred / Future Exploration

> [!NOTE]
> **3-Way Merge Conflict Resolver:** Intentionally excluded from Phases 1–5 so its exact UX and implementation approach can be designed separately later. Until then, conflicted files are clearly surfaced with quick actions (**Accept Ours**, **Accept Theirs**, **Mark Resolved**, **Abort**, and **Open in External Editor**), plus the **Read-only Conflict Diff Viewer** so users can see the conflict while they resolve it manually.

---

## 7. Key Technical Risks & Mitigations

| Risk | Mitigation |
| :--- | :--- |
| **UI jank on large repos (100k+ commits)** | Run all Git spawning, log parsing, and graph layout inside Electron's `utilityProcess`; stream commits in batches (first 500 immediately); virtualize every list and tree. |
| **Partial hunk/line commit edge cases (CRLF/LF, EOF)** | Unit- and integration-test `diff.ts` and `commit.ts` against real ephemeral Git repos covering CRLF/LF, no-newline-at-EOF, adjacent hunks, and preserving pre-existing staged changes. |
| **Auth / SSH / GPG prompts hanging silently** | Pass `GIT_TERMINAL_PROMPT=0` for background commands; inherit system OpenSSH / Git Credential Manager cleanly and surface actionable auth/error banners in the UI. |
| **Windows path & Unicode filename quoting** | Always pass `-z` and `-c core.quotepath=false` to Git plumbing commands so spaces and non-ASCII filenames parse losslessly. |

---

## 8. Verification Strategy
* **Worker Integration Tests (`pnpm test` via Vitest):** Spin up real temporary Git repos (`fs.mkdtemp` + `git init`) to test status parsing, changelist partial-hunk commits, graph topologies, conflict status detection, stashes, and interactive rebase scripts.
* **Renderer Unit Tests (Vitest):** Test Zustand stores, changelist selection propagation (folder ↔ file ↔ hunk/line checkboxes), and filter serialization.
* **Dogfooding:** Run Tessera live against `k:\projects\tessera` and a large multi-branch repo throughout development to validate every workflow end-to-end before the Figma pass.
