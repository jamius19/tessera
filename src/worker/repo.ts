/*
* Author: Jamius Siam
* Since: 03/12/2026
*/

import { realpath, stat } from 'node:fs/promises'
import type { OpenRepoResult } from '@shared/git-types'
import { QUICK_TIMEOUT_MS, type GitRunner } from './git-runner'

/**
 * Resolves a picked folder to its repository top-level, with the true
 * (Windows) casing. That string is the repository's identity.
 */
export async function openRepo(
  runner: GitRunner,
  path: string
): Promise<OpenRepoResult> {
  try {
    if (!(await stat(path)).isDirectory()) {
      return { ok: false, reason: 'Not a folder' }
    }
  } catch {
    return { ok: false, reason: 'Folder does not exist' }
  }

  const result = await runner.run(
    ['rev-parse', '--show-toplevel'],
    {
      cwd: path,
      timeoutMs: QUICK_TIMEOUT_MS
    }
  )

  if (result.canceled) {
    return { ok: false, reason: 'git timed out' }
  }

  if (result.exitCode !== 0) {
    return { ok: false, reason: result.stderr.trim() || 'Not a git repository' }
  }

  const toplevel = result.stdout.replace(/\r?\n$/, '')

  // `fs.promises.realpath` is the native one (the real casing on Windows).
  return { ok: true, path: await realpath(toplevel) }
}
