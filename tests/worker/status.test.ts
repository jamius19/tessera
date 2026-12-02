/*
* Author: Jamius Siam
* Since: 03/12/2026
*/

import { describe, expect, it } from 'vitest'
import type { GitRunner } from '../../src/worker/git-runner'
import { getBranchStatus, parseBranchStatus } from '../../src/worker/status'

const OID = 'a1b2c3d4e5f60718293a4b5c6d7e8f9012345678'

/** Joins records the way `status -z` does: each one ends with NUL. */
function records(...lines: string[]): string {
  return lines.map((line) => `${line}\0`).join('')
}

describe('parseBranchStatus', () => {
  it('reads a branch with an upstream, ahead and behind', () => {
    const status = parseBranchStatus(records(
      `# branch.oid ${OID}`,
      '# branch.head main',
      '# branch.upstream origin/main',
      '# branch.ab +2 -1'
    ))

    expect(status).toEqual({
      branch: 'main',
      detached: false,
      oid: OID,
      upstream: 'origin/main',
      ahead: 2,
      behind: 1
    })
  })

  it('reads zero ahead and behind', () => {
    const status = parseBranchStatus(records(
      `# branch.oid ${OID}`,
      '# branch.head main',
      '# branch.upstream origin/main',
      '# branch.ab +0 -0'
    ))

    expect(status).toMatchObject({ ahead: 0, behind: 0 })
  })

  it('has no ahead and behind without an upstream', () => {
    const status = parseBranchStatus(records(
      `# branch.oid ${OID}`,
      '# branch.head feature/x'
    ))

    expect(status).toEqual({
      branch: 'feature/x',
      detached: false,
      oid: OID,
      upstream: null,
      ahead: null,
      behind: null
    })
  })

  it('has no ahead and behind when the upstream is gone', () => {
    const status = parseBranchStatus(records(
      `# branch.oid ${OID}`,
      '# branch.head main',
      '# branch.upstream origin/main'
    ))

    expect(status).toMatchObject({ upstream: 'origin/main', ahead: null, behind: null })
  })

  it('reads a detached HEAD', () => {
    const status = parseBranchStatus(records(
      `# branch.oid ${OID}`,
      '# branch.head (detached)'
    ))

    expect(status).toEqual({
      branch: null,
      detached: true,
      oid: OID,
      upstream: null,
      ahead: null,
      behind: null
    })
  })

  it('reads an unborn branch', () => {
    const status = parseBranchStatus(records(
      '# branch.oid (initial)',
      '# branch.head main'
    ))

    expect(status).toMatchObject({ branch: 'main', oid: null, detached: false })
  })

  it('ignores unknown # headers', () => {
    const status = parseBranchStatus(records(
      '# future.header some value',
      `# branch.oid ${OID}`,
      '# branch.head main',
      '# another',
      '# branch.upstream origin/main',
      '# branch.ab +1 -0'
    ))

    expect(status).toMatchObject({ branch: 'main', upstream: 'origin/main', ahead: 1, behind: 0 })
  })

  it('stops at the first entry record', () => {
    const status = parseBranchStatus(records(
      `# branch.oid ${OID}`,
      '# branch.head main',
      '1 .M N... 100644 100644 100644 aaaa bbbb file.txt',
      '# branch.upstream should-not-be-read',
      '# branch.ab +9 -9'
    ))

    expect(status).toMatchObject({ branch: 'main', upstream: null, ahead: null, behind: null })
  })

  it('returns an empty status for empty input', () => {
    expect(parseBranchStatus('')).toEqual({
      branch: null,
      detached: false,
      oid: null,
      upstream: null,
      ahead: null,
      behind: null
    })
  })
})

describe('getBranchStatus', () => {
  it('throws when git timed out', async () => {
    const runner: GitRunner = {
      run: async () => ({
        exitCode: null,
        stdout: '',
        stderr: '',
        durationMs: 60_000,
        canceled: true
      })
    }

    await expect(getBranchStatus(runner, 'C:\\repo')).rejects.toThrow('git status timed out')
  })
})
