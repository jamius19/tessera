/*
* Author: Jamius Siam
* Since: 03/12/2026
*/

import type { BranchStatus } from '@shared/git-types'
import { QUICK_TIMEOUT_MS, type GitRunner } from './git-runner'

/**
 * Reads only the `# branch.*` headers of `status --porcelain=v2 -z --branch`.
 * Unknown `#` headers are ignored. It stops at the first entry record.
 */
export function parseBranchStatus(stdout: string): BranchStatus {
  const status: BranchStatus = {
    branch: null,
    detached: false,
    oid: null,
    upstream: null,
    ahead: null,
    behind: null
  }

  for (const record of stdout.split('\0')) {
    if (record === '') {
      continue
    }

    if (!record.startsWith('# ')) {
      break
    }

    const space = record.indexOf(' ', 2)
    const key = space === -1 ? record.slice(2) : record.slice(2, space)
    const value = space === -1 ? '' : record.slice(space + 1)

    if (key === 'branch.oid') {
      status.oid = value === '(initial)' ? null : value
    } else if (key === 'branch.head') {
      status.detached = value === '(detached)'
      status.branch = status.detached ? null : value
    } else if (key === 'branch.upstream') {
      status.upstream = value
    } else if (key === 'branch.ab') {
      const match = /^\+(\d+) -(\d+)$/.exec(value)

      if (match) {
        status.ahead = Number(match[1])
        status.behind = Number(match[2])
      }
    }
  }

  return status
}

export async function getBranchStatus(
  runner: GitRunner,
  cwd: string
): Promise<BranchStatus> {
  const result = await runner.run(
    ['status', '--porcelain=v2', '-z', '--branch', '--untracked-files=no'],
    {
      cwd,
      timeoutMs: QUICK_TIMEOUT_MS
    }
  )

  if (result.canceled) {
    throw new Error('git status timed out')
  }

  if (result.exitCode !== 0) {
    throw new Error(result.stderr.trim() || `git status failed (exit ${result.exitCode})`)
  }

  return parseBranchStatus(result.stdout)
}
