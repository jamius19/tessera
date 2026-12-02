/*
* Author: Jamius Siam
* Since: 03/12/2026
*/

import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createGitRunner, type GitRunner } from '../../src/worker/git-runner'
import { openRepo } from '../../src/worker/repo'
import { getBranchStatus } from '../../src/worker/status'
import {
  commitFile,
  git,
  initRepo,
  isolateGitEnv,
  makeTmpDir,
  type TmpDir
} from './helpers/tmp-repo'

let tmp: TmpDir
let restoreEnv: () => void
let runner: GitRunner

beforeAll(() => {
  tmp = makeTmpDir()
  restoreEnv = isolateGitEnv(tmp)
  runner = createGitRunner({ exe: 'git', onConsole: () => undefined })
})

afterAll(() => {
  restoreEnv()
  tmp.cleanup()
})

describe('openRepo', () => {
  it('reports a timeout, not a missing repository', async () => {
    const stub: GitRunner = {
      run: async () => ({
        exitCode: null,
        stdout: '',
        stderr: '',
        durationMs: 60_000,
        canceled: true
      })
    }

    await expect(openRepo(stub, tmp.dir)).resolves.toEqual({ ok: false, reason: 'git timed out' })
  })

  it('opens the repository root', async () => {
    const root = initRepo(tmp.dir, 'open-root')

    await expect(openRepo(runner, root)).resolves.toEqual({ ok: true, path: root })
  })

  it('returns the top-level when given a subfolder', async () => {
    const root = initRepo(tmp.dir, 'open-sub')
    const sub = join(root, 'a', 'b')

    mkdirSync(sub, { recursive: true })

    await expect(openRepo(runner, sub)).resolves.toEqual({ ok: true, path: root })
  })

  it('returns the real casing of the path', async () => {
    const root = initRepo(tmp.dir, 'Open-Casing')
    // Windows paths are case-insensitive. Elsewhere this is the same path.
    const variant = process.platform === 'win32' ? root.toLowerCase() : root

    await expect(openRepo(runner, variant)).resolves.toEqual({ ok: true, path: root })
  })

  it('fails with git text for a folder that is not a repository', async () => {
    const folder = join(tmp.dir, 'not-a-repo')

    mkdirSync(folder)

    const result = await openRepo(runner, folder)

    expect(result.ok).toBe(false)
    expect(result).toMatchObject({ reason: expect.stringMatching(/not a git repository/i) })
  })

  it('fails for a folder that does not exist', async () => {
    await expect(openRepo(runner, join(tmp.dir, 'missing'))).resolves.toEqual({
      ok: false,
      reason: 'Folder does not exist'
    })
  })

  it('fails for a path that is a file', async () => {
    const file = join(tmp.dir, 'a-file.txt')

    writeFileSync(file, 'x')

    await expect(openRepo(runner, file)).resolves.toEqual({ ok: false, reason: 'Not a folder' })
  })

  it('fails with git text for a bare repository', async () => {
    const bare = join(tmp.dir, 'bare.git')

    mkdirSync(bare)
    git(bare, 'init', '--bare')

    const result = await openRepo(runner, bare)

    expect(result.ok).toBe(false)
    expect(result).toMatchObject({ reason: expect.stringMatching(/work ?tree/i) })
  })
})

describe('getBranchStatus', () => {
  it('reports an unborn branch', async () => {
    const repo = initRepo(tmp.dir, 'status-unborn')

    await expect(getBranchStatus(runner, repo)).resolves.toEqual({
      branch: 'main',
      detached: false,
      oid: null,
      upstream: null,
      ahead: null,
      behind: null
    })
  })

  it('reports a branch with commits and no upstream', async () => {
    const repo = initRepo(tmp.dir, 'status-clean')

    commitFile(repo)

    await expect(getBranchStatus(runner, repo)).resolves.toEqual({
      branch: 'main',
      detached: false,
      oid: git(repo, 'rev-parse', 'HEAD'),
      upstream: null,
      ahead: null,
      behind: null
    })
  })

  it('ignores untracked files', async () => {
    const repo = initRepo(tmp.dir, 'status-untracked')

    commitFile(repo)
    writeFileSync(join(repo, 'untracked.txt'), 'x')

    await expect(getBranchStatus(runner, repo)).resolves.toMatchObject({ branch: 'main' })
  })

  /** A repo with `origin/main` as its upstream, and a second clone to push from. */
  function withRemote(name: string): { repo: string; other: string } {
    const remote = join(tmp.dir, `${name}-remote.git`)
    const repo = initRepo(tmp.dir, name)

    mkdirSync(remote)
    git(remote, 'init', '--bare')
    commitFile(repo)
    git(repo, 'remote', 'add', 'origin', remote)
    git(repo, 'push', '-u', 'origin', 'main')

    const other = join(tmp.dir, `${name}-other`)

    git(tmp.dir, 'clone', remote, other)

    return { repo, other }
  }

  it('reports ahead 1 and behind 1 against the upstream', async () => {
    const { repo, other } = withRemote('status-ab')

    commitFile(other, 'from-other.txt')
    git(other, 'push')
    git(repo, 'fetch')
    commitFile(repo, 'local.txt')

    await expect(getBranchStatus(runner, repo)).resolves.toMatchObject({
      branch: 'main',
      upstream: 'origin/main',
      ahead: 1,
      behind: 1
    })
  })

  it('reports ahead 0 and behind 0 when in sync', async () => {
    const { repo } = withRemote('status-sync')

    await expect(getBranchStatus(runner, repo)).resolves.toMatchObject({
      upstream: 'origin/main',
      ahead: 0,
      behind: 0
    })
  })

  it('reports a detached HEAD', async () => {
    const repo = initRepo(tmp.dir, 'status-detached')

    commitFile(repo)
    git(repo, 'checkout', '--detach')

    await expect(getBranchStatus(runner, repo)).resolves.toEqual({
      branch: null,
      detached: true,
      oid: git(repo, 'rev-parse', 'HEAD'),
      upstream: null,
      ahead: null,
      behind: null
    })
  })

  it('has no ahead and behind when the upstream branch is gone', async () => {
    const { repo } = withRemote('status-gone')

    git(repo, 'update-ref', '-d', 'refs/remotes/origin/main')

    await expect(getBranchStatus(runner, repo)).resolves.toMatchObject({
      branch: 'main',
      upstream: 'origin/main',
      ahead: null,
      behind: null
    })
  })

  it('throws with git text outside a repository', async () => {
    await expect(getBranchStatus(runner, tmp.dir)).rejects.toThrow(/not a git repository/i)
  })
})
