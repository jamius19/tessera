/*
* Author: Jamius Siam
* Since: 03/12/2026
*/

export type GitSource = 'custom' | 'system' | 'bundled'

export type GitAttempt = {
  source: GitSource
  path: string
  problem: string
}

export type GitResolution =
  | {
      ok: true
      exe: string
      version: string
      source: GitSource
    }
  | {
      ok: false
      minVersion: string
      attempts: GitAttempt[]
    }

/** Parsed from the `# branch.*` headers of `git status --porcelain=v2 --branch`. */
export type BranchStatus = {
  /** `null` when HEAD is detached. */
  branch: string | null
  detached: boolean
  /** `null` for an unborn branch (no commits yet). */
  oid: string | null
  upstream: string | null
  /** `null` without an upstream, or when the upstream branch is gone. */
  ahead: number | null
  behind: number | null
}

export type OpenRepoResult =
  | { ok: true; path: string }
  | { ok: false; reason: string }

/** One git command seen by the runner. `end` carries the same `id` as its `start`. */
export type ConsoleEvent =
  | {
      kind: 'start'
      id: string
      cwd: string
      /** The full argv as run, including the flags the runner adds. */
      args: string[]
      /** Epoch ms. */
      startedAt: number
    }
  | {
      kind: 'end'
      id: string
      exitCode: number | null
      durationMs: number
      /** Each stream is cut to 64 KiB. `truncated` is true when either was cut. */
      stdout: string
      stderr: string
      truncated: boolean
      canceled: boolean
      /** Set when git could not start (missing exe, bad cwd). */
      error?: string
    }
