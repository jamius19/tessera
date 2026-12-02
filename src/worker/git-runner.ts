/*
* Author: Jamius Siam
* Since: 03/12/2026
*/

import { spawn, type ChildProcess } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import type { ConsoleEvent } from '@shared/git-types'

export type GitResult = {
  /** `null` when git was canceled or killed by a signal. */
  exitCode: number | null
  stdout: string
  stderr: string
  durationMs: number
  canceled: boolean
}

export type RunOptions = {
  cwd: string
  signal?: AbortSignal
  stdin?: string
  /** Kills the command after this time. The result is `canceled`. */
  timeoutMs?: number
}

export type GitRunner = {
  /** A non-zero exit is a result, not a throw. A spawn failure rejects. */
  run(args: string[], options: RunOptions): Promise<GitResult>
}

export type GitRunnerOptions = {
  /** Absolute path, or a bare name such as `git` that Node looks up on PATH. */
  exe: string
  onConsole(event: ConsoleEvent): void
}

/** Cap for each stream in a console event. The result itself is complete. */
const EVENT_LIMIT_BYTES = 64 * 1024

/** Timeout for the short commands (`status`, `rev-parse`). */
export const QUICK_TIMEOUT_MS = 60_000

const INJECTED_ARGS = ['-c', 'core.quotepath=false']

function clip(buffer: Buffer): { text: string; truncated: boolean } {
  if (buffer.length <= EVENT_LIMIT_BYTES) {
    return { text: buffer.toString('utf8'), truncated: false }
  }

  // The cut may split a character. Drop the replacement character it leaves.
  const text = buffer.subarray(0, EVENT_LIMIT_BYTES).toString('utf8').replace(/\uFFFD$/, '')

  return { text, truncated: true }
}

/** Kills the child and its children. `child.kill()` alone leaves grandchildren on Windows. */
function killTree(child: ChildProcess): void {
  if (process.platform === 'win32' && child.pid !== undefined) {
    const taskkill = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'taskkill.exe')

    spawn(
      taskkill,
      ['/pid', String(child.pid), '/T', '/F'],
      {
        windowsHide: true,
        stdio: 'ignore'
      }
    ).on('error', () => child.kill())
  } else {
    child.kill()
  }
}

export function createGitRunner(options: GitRunnerOptions): GitRunner {
  const { exe, onConsole } = options

  return {
    run(args, { cwd, signal, stdin, timeoutMs }) {
      if (signal?.aborted) {
        return Promise.resolve({
          exitCode: null,
          stdout: '',
          stderr: '',
          durationMs: 0,
          canceled: true
        })
      }

      const argv = [...INJECTED_ARGS, ...args]
      const id = randomUUID()
      const startedAt = Date.now()
      const t0 = performance.now()

      onConsole({ kind: 'start', id, cwd, args: argv, startedAt })

      return new Promise((resolve, reject) => {
        const stdout: Buffer[] = []
        const stderr: Buffer[] = []
        let child: ChildProcess | null = null
        let canceled = false
        let settled = false
        let timer: NodeJS.Timeout | undefined

        function onAbort(): void {
          canceled = true

          if (child) {
            killTree(child)
          }
        }

        function finish(exitCode: number | null, error?: Error): void {
          if (settled) {
            return
          }

          settled = true
          clearTimeout(timer)
          signal?.removeEventListener('abort', onAbort)

          const durationMs = Math.round(performance.now() - t0)
          const out = Buffer.concat(stdout)
          const err = Buffer.concat(stderr)
          const code = canceled ? null : exitCode
          const clippedOut = clip(out)
          const clippedErr = clip(err)

          onConsole({
            kind: 'end',
            id,
            exitCode: code,
            durationMs,
            stdout: clippedOut.text,
            stderr: clippedErr.text,
            truncated: clippedOut.truncated || clippedErr.truncated,
            canceled,
            ...(error && { error: error.message })
          })

          if (error) {
            reject(error)
          } else {
            resolve({
              exitCode: code,
              stdout: out.toString('utf8'),
              stderr: err.toString('utf8'),
              durationMs,
              canceled
            })
          }
        }

        try {
          child = spawn(
            exe,
            argv,
            {
              cwd,
              env: {
                ...process.env,
                GIT_TERMINAL_PROMPT: '0',
                GIT_OPTIONAL_LOCKS: '0'
              },
              shell: false,
              windowsHide: true,
              stdio: [stdin === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe']
            }
          )
        } catch (error) {
          // `spawn` can throw at once (for example a NUL in `cwd`). `start` was already sent.
          finish(null, error instanceof Error ? error : new Error(String(error)))
          return
        }

        child.stdout?.on('data', (chunk: Buffer) => stdout.push(chunk))
        child.stderr?.on('data', (chunk: Buffer) => stderr.push(chunk))
        child.on('error', (error) => finish(null, error))
        child.on('close', (code) => finish(code))

        if (stdin !== undefined && child.stdin) {
          // The child may exit before it reads everything. That is not an error here.
          child.stdin.on('error', () => undefined)
          child.stdin.end(stdin)
        }

        signal?.addEventListener('abort', onAbort, { once: true })

        if (timeoutMs !== undefined) {
          timer = setTimeout(onAbort, timeoutMs)
        }
      })
    }
  }
}
