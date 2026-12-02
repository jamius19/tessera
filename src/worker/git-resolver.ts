/*
* Author: Jamius Siam
* Since: 03/12/2026
*/

import { execFile } from 'node:child_process'
import type { GitAttempt, GitResolution, GitSource } from '@shared/git-types'

export type Probe = (exe: string) => Promise<string>

/** Runs `<exe> --version` and returns stdout. Rejects with a readable message. */
export function probeGit(
  exe: string,
  timeoutMs = 5000
): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(
      exe,
      ['--version'],
      { timeout: timeoutMs, windowsHide: true },
      (error, stdout) => {
        if (!error) {
          resolve(stdout)
        } else if (error.code === 'ENOENT') {
          reject(new Error('File not found'))
        } else if (error.killed) {
          reject(new Error(`Timed out after ${timeoutMs} ms`))
        } else {
          reject(error)
        }
      }
    )
  })
}

/** "git version 2.47.0.windows.2" -> [2, 47, 0]. `null` when the text is not git output. */
export function parseGitVersion(text: string): number[] | null {
  const match = /git version (\d+)\.(\d+)(?:\.(\d+))?/.exec(text)

  if (!match) {
    return null
  }

  return [Number(match[1]), Number(match[2]), Number(match[3] ?? 0)]
}

export function compareVersion(a: number[], b: number[]): number {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const diff = (a[i] ?? 0) - (b[i] ?? 0)

    if (diff !== 0) {
      return diff
    }
  }

  return 0
}

export type ResolveOptions = {
  customPath: string | null
  bundledPath: string | null
  /** "2.35.0" */
  minVersion: string
  probe: Probe
}

/** Tries custom, then system, then bundled git. The first valid one wins. */
export async function resolveGit(options: ResolveOptions): Promise<GitResolution> {
  const { customPath, bundledPath, minVersion, probe } = options
  const min = minVersion.split('.').map(Number)
  const candidates: { source: GitSource; path: string }[] = []

  if (customPath) {
    candidates.push({ source: 'custom', path: customPath })
  }

  candidates.push({ source: 'system', path: 'git' })

  if (bundledPath) {
    candidates.push({ source: 'bundled', path: bundledPath })
  }

  const attempts: GitAttempt[] = []

  for (const candidate of candidates) {
    let output: string

    try {
      output = await probe(candidate.path)
    } catch (error) {
      attempts.push({
        ...candidate,
        problem: error instanceof Error ? error.message : String(error)
      })
      continue
    }

    const parsed = parseGitVersion(output)

    if (!parsed) {
      attempts.push({
        ...candidate,
        problem: `Not a git executable (output: "${output.trim().slice(0, 80)}")`
      })
      continue
    }

    const version = (/git version (.+)/.exec(output)?.[1] ?? '').trim()

    if (compareVersion(parsed, min) < 0) {
      attempts.push({
        ...candidate,
        problem: `Version ${version} is older than ${minVersion}`
      })
      continue
    }

    return {
      ok: true,
      exe: candidate.path,
      version,
      source: candidate.source
    }
  }

  return { ok: false, minVersion, attempts }
}
