/*
* Author: Jamius Siam
* Since: 03/12/2026
*/

import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { ConsoleEvent } from '@shared/git-types'
import { createGitRunner, type GitRunner } from '../../src/worker/git-runner'
import {
  commitFile,
  initRepo,
  isolateGitEnv,
  makeTmpDir,
  type TmpDir
} from './helpers/tmp-repo'

type EndEvent = Extract<ConsoleEvent, { kind: 'end' }>
type StartEvent = Extract<ConsoleEvent, { kind: 'start' }>

let tmp: TmpDir
let restoreEnv: () => void
let repo: string

function recordingRunner(exe = 'git'): { runner: GitRunner; events: ConsoleEvent[] } {
  const events: ConsoleEvent[] = []

  return {
    runner: createGitRunner({ exe, onConsole: (event) => events.push(event) }),
    events
  }
}

async function until(
  check: () => boolean,
  timeoutMs = 5000
): Promise<void> {
  const deadline = Date.now() + timeoutMs

  while (!check()) {
    if (Date.now() > deadline) {
      throw new Error('Timed out waiting for a condition')
    }

    await new Promise((resolve) => setTimeout(resolve, 25))
  }
}

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0)

    return true
  } catch {
    return false
  }
}

beforeAll(() => {
  tmp = makeTmpDir()
  restoreEnv = isolateGitEnv(tmp)
  repo = initRepo(tmp.dir, 'repo')
  commitFile(repo, 'héllo wörld.txt')
  commitFile(repo, 'big.txt', 'x'.repeat(100_000))
  commitFile(repo, 'huge.txt', 'y'.repeat(2 * 1024 * 1024))
})

afterAll(() => {
  restoreEnv()
  tmp.cleanup()
})

describe('git runner', () => {
  it('runs git and returns its output', async () => {
    const { runner } = recordingRunner()
    const result = await runner.run(['--version'], { cwd: repo })

    expect(result.exitCode).toBe(0)
    expect(result.stdout).toMatch(/^git version \d+\.\d+/)
    expect(result.canceled).toBe(false)
  })

  it('returns a non-zero exit as a result', async () => {
    const { runner } = recordingRunner()
    const result = await runner.run(['rev-parse', '--show-toplevel'], { cwd: tmp.dir })

    expect(result.exitCode).toBe(128)
    expect(result.stderr).toMatch(/not a git repository/i)
  })

  it('emits start, then end, with the full argv, exit code and duration', async () => {
    const { runner, events } = recordingRunner()

    await runner.run(['rev-parse', '--git-dir'], { cwd: repo })

    expect(events).toHaveLength(2)

    const [start, end] = events as [StartEvent, EndEvent]

    expect(start).toMatchObject({
      kind: 'start',
      cwd: repo,
      args: ['-c', 'core.quotepath=false', 'rev-parse', '--git-dir']
    })
    expect(start.startedAt).toBeGreaterThan(0)
    expect(end).toMatchObject({
      kind: 'end',
      id: start.id,
      exitCode: 0,
      stdout: '.git\n',
      truncated: false,
      canceled: false
    })
    expect(end.durationMs).toBeGreaterThanOrEqual(0)
    expect(end.error).toBeUndefined()
  })

  it('gives each command its own id', async () => {
    const { runner, events } = recordingRunner()

    await Promise.all([
      runner.run(['--version'], { cwd: repo }),
      runner.run(['--version'], { cwd: repo })
    ])

    expect(new Set(events.map((event) => event.id)).size).toBe(2)
  })

  it('does not quote non-ASCII names (core.quotepath=false)', async () => {
    const { runner } = recordingRunner()
    const result = await runner.run(['ls-files'], { cwd: repo })

    expect(result.stdout.split('\n')).toContain('héllo wörld.txt')
  })

  it('round-trips a non-ASCII name with a space through ls-files -z', async () => {
    const { runner } = recordingRunner()
    const result = await runner.run(['ls-files', '-z'], { cwd: repo })

    expect(result.stdout.split('\0')).toContain('héllo wörld.txt')
  })

  it('sends stdin to git', async () => {
    const { runner } = recordingRunner()
    const result = await runner.run(
      ['hash-object', '--stdin'],
      { cwd: repo, stdin: 'hello\n' }
    )

    // Well-known id of the blob "hello\n".
    expect(result.stdout.trim()).toBe('ce013625030ba8dba906f756967f9e9ca394464a')
  })

  it('sets the prompt and lock environment', async () => {
    const { runner } = recordingRunner()
    const result = await runner.run(
      [
        '-c',
        'alias.env=!printf %s "$GIT_TERMINAL_PROMPT-$GIT_OPTIONAL_LOCKS"',
        'env'
      ],
      { cwd: repo }
    )

    expect(result.stdout).toBe('0-0')
  })

  it('cuts each stream in the console event at 64 KiB but not in the result', async () => {
    const { runner, events } = recordingRunner()
    const result = await runner.run(['cat-file', '-p', 'HEAD:big.txt'], { cwd: repo })
    const end = events[1] as EndEvent

    expect(result.stdout).toHaveLength(100_000)
    expect(end.stdout).toHaveLength(64 * 1024)
    expect(end.truncated).toBe(true)
  })

  it('collects more than 1 MB of stdout', async () => {
    const { runner } = recordingRunner()
    const result = await runner.run(['cat-file', '-p', 'HEAD:huge.txt'], { cwd: repo })

    expect(result.exitCode).toBe(0)
    expect(result.stdout).toHaveLength(2 * 1024 * 1024)
  })

  it('rejects when the exe does not exist and still emits end with an error', async () => {
    const { runner, events } = recordingRunner(join(tmp.dir, 'nope', 'git.exe'))

    await expect(runner.run(['--version'], { cwd: repo })).rejects.toThrow(/ENOENT/)
    expect(events.map((event) => event.kind)).toEqual(['start', 'end'])
    expect((events[1] as EndEvent).error).toMatch(/ENOENT/)
  })

  it('rejects when a bare exe name is not on PATH', async () => {
    const { runner, events } = recordingRunner('tessera-no-such-git')

    await expect(runner.run(['--version'], { cwd: repo })).rejects.toThrow(/ENOENT/)
    expect((events[1] as EndEvent).error).toMatch(/ENOENT/)
  })

  it('rejects when the cwd does not exist and still emits end with an error', async () => {
    const { runner, events } = recordingRunner()

    await expect(
      runner.run(['--version'], { cwd: join(tmp.dir, 'missing') })
    ).rejects.toThrow()
    expect(events.map((event) => event.kind)).toEqual(['start', 'end'])
    expect((events[1] as EndEvent).error).toBeDefined()
  })

  it('does not run a git executable planted in the cwd', async () => {
    const planted = join(tmp.dir, 'planted')

    mkdirSync(planted)

    if (process.platform === 'win32') {
      // node.exe fails on git's arguments, so a run of it is easy to see.
      copyFileSync(process.execPath, join(planted, 'git.exe'))
    } else {
      writeFileSync(join(planted, 'git'), '#!/bin/sh\necho planted\n', { mode: 0o755 })
    }

    const { runner } = recordingRunner()
    const result = await runner.run(['--version'], { cwd: planted })

    expect(result.exitCode).toBe(0)
    expect(result.stdout).toMatch(/^git version \d+\.\d+/)
  })

  it('returns canceled at once for a signal that is already aborted', async () => {
    const { runner, events } = recordingRunner()
    const result = await runner.run(
      ['--version'],
      { cwd: repo, signal: AbortSignal.abort() }
    )

    expect(result).toMatchObject({ exitCode: null, canceled: true, stdout: '' })
    expect(events).toEqual([])
  })

  it('kills a running command and its children when the signal aborts', async () => {
    const pidFile = join(tmp.dir, 'hang.pid')
    const previous = process.env.TESSERA_PIDFILE

    process.env.TESSERA_PIDFILE = pidFile

    try {
      const { runner, events } = recordingRunner()
      const controller = new AbortController()
      const script = 'require("fs").writeFileSync(process.env.TESSERA_PIDFILE,String(process.pid));setTimeout(()=>{},30000)'
      const running = runner.run(
        ['-c', `alias.hang=!node -e '${script}'`, 'hang'],
        { cwd: repo, signal: controller.signal }
      )

      // The grandchild (node, started by git through sh) has started when it wrote its pid.
      await until(() => existsSync(pidFile) && readFileSync(pidFile, 'utf8') !== '')

      const grandchild = Number(readFileSync(pidFile, 'utf8'))
      const t0 = Date.now()

      controller.abort()

      const result = await running

      expect(result.canceled).toBe(true)
      expect(result.exitCode).toBeNull()
      expect(Date.now() - t0).toBeLessThan(5000)
      expect(events[1]).toMatchObject({ canceled: true, exitCode: null })

      await until(() => !alive(grandchild))
    } finally {
      if (previous === undefined) {
        delete process.env.TESSERA_PIDFILE
      } else {
        process.env.TESSERA_PIDFILE = previous
      }
    }
  }, 15_000)

  it('kills a command and its children when the timeout passes', async () => {
    const pidFile = join(tmp.dir, 'timeout.pid')
    const previous = process.env.TESSERA_PIDFILE

    process.env.TESSERA_PIDFILE = pidFile

    try {
      const { runner, events } = recordingRunner()
      const script = 'require("fs").writeFileSync(process.env.TESSERA_PIDFILE,String(process.pid));setTimeout(()=>{},30000)'
      const result = await runner.run(
        ['-c', `alias.hang=!node -e '${script}'`, 'hang'],
        {
          cwd: repo,
          timeoutMs: 2000
        }
      )

      expect(result).toMatchObject({ canceled: true, exitCode: null })
      expect(events[1]).toMatchObject({ kind: 'end', canceled: true, exitCode: null })

      await until(() => existsSync(pidFile) && readFileSync(pidFile, 'utf8') !== '')
      await until(() => !alive(Number(readFileSync(pidFile, 'utf8'))))
    } finally {
      if (previous === undefined) {
        delete process.env.TESSERA_PIDFILE
      } else {
        process.env.TESSERA_PIDFILE = previous
      }
    }
  }, 15_000)

  it('ends the console row when spawn throws at once', async () => {
    const { runner, events } = recordingRunner()

    await expect(runner.run(['--version'], { cwd: 'C:/a\0b' })).rejects.toThrow()

    expect(events).toHaveLength(2)
    expect(events[0]).toMatchObject({ kind: 'start' })
    expect(events[1]).toMatchObject({ kind: 'end', exitCode: null })
    expect((events[1] as EndEvent).error).toEqual(expect.any(String))
  })
})
