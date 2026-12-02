/*
* Author: Jamius Siam
* Since: 03/12/2026
*/

import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'

const ISOLATED_ENV: Record<string, string> = {
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_AUTHOR_NAME: 'Test Author',
  GIT_AUTHOR_EMAIL: 'author@example.com',
  GIT_AUTHOR_DATE: '2026-01-01T00:00:00Z',
  GIT_COMMITTER_NAME: 'Test Committer',
  GIT_COMMITTER_EMAIL: 'committer@example.com',
  GIT_COMMITTER_DATE: '2026-01-01T00:00:00Z',
  GIT_CONFIG_COUNT: '2',
  GIT_CONFIG_KEY_0: 'commit.gpgsign',
  GIT_CONFIG_VALUE_0: 'false',
  GIT_CONFIG_KEY_1: 'init.defaultBranch',
  GIT_CONFIG_VALUE_1: 'main'
}

/** Variables that would point git at another repository. They are removed. */
const REPO_ENV_KEYS = ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_COMMON_DIR']

export type TmpDir = {
  /** Real path (no 8.3 names or links), so tests can compare it with git output. */
  dir: string
  cleanup(): void
}

export function makeTmpDir(): TmpDir {
  const dir = realpathSync.native(mkdtempSync(join(tmpdir(), 'tessera-test-')))

  return {
    dir,
    cleanup: () => rmSync(dir, { recursive: true, force: true })
  }
}

/**
 * Hides the user's git config and repository from this process and its
 * children (the runner inherits `process.env`). It changes `process.env`: call
 * it in `beforeAll`, before any git spawn. Returns a function that restores the
 * old values.
 */
export function isolateGitEnv(tmp: TmpDir): () => void {
  const emptyConfig = join(tmp.dir, 'empty.gitconfig')

  writeFileSync(emptyConfig, '')

  // Git must not search above the temp folder for a repository.
  const next = {
    ...ISOLATED_ENV,
    GIT_CONFIG_GLOBAL: emptyConfig,
    GIT_CEILING_DIRECTORIES: dirname(tmp.dir)
  }
  const saved = new Map<string, string | undefined>()

  for (const [key, value] of Object.entries(next)) {
    saved.set(key, process.env[key])
    process.env[key] = value
  }

  for (const key of REPO_ENV_KEYS) {
    saved.set(key, process.env[key])
    delete process.env[key]
  }

  return () => {
    for (const [key, value] of saved) {
      if (value === undefined) {
        delete process.env[key]
      } else {
        process.env[key] = value
      }
    }
  }
}

/** Runs real git synchronously and returns trimmed stdout. Call `isolateGitEnv` first. */
export function git(cwd: string, ...args: string[]): string {
  return execFileSync(
    'git',
    args,
    {
      cwd,
      encoding: 'utf8',
      // Keep git's progress text out of the test output.
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true
    }
  ).trim()
}

/** `git init` on `main` in a new folder under `parent`. */
export function initRepo(parent: string, name: string): string {
  const dir = join(parent, name)

  mkdirSync(dir)
  git(dir, 'init')

  return dir
}

export function commitFile(
  repo: string,
  file = 'file.txt',
  content = file
): void {
  writeFileSync(join(repo, file), content)
  git(repo, 'add', file)
  git(repo, 'commit', '-m', `add ${file}`)
}
