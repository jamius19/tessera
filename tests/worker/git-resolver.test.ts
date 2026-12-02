/*
* Author: Jamius Siam
* Since: 03/12/2026
*/

import { describe, expect, it } from 'vitest'
import {
  compareVersion,
  parseGitVersion,
  probeGit,
  resolveGit,
  type Probe
} from '../../src/worker/git-resolver'

const MIN = '2.35.0'

function fakeProbe(outputs: Record<string, string | Error>): Probe {
  return async (exe) => {
    const output = outputs[exe]

    if (output === undefined) {
      throw new Error('File not found')
    }

    if (output instanceof Error) {
      throw output
    }

    return output
  }
}

describe('parseGitVersion', () => {
  it('parses a Windows build', () => {
    expect(parseGitVersion('git version 2.47.0.windows.2\n')).toEqual([2, 47, 0])
  })

  it('parses an Apple build', () => {
    expect(parseGitVersion('git version 2.39.3 (Apple Git-146)')).toEqual([2, 39, 3])
  })

  it('defaults a missing patch to 0', () => {
    expect(parseGitVersion('git version 2.40')).toEqual([2, 40, 0])
  })

  it('returns null for other output', () => {
    expect(parseGitVersion('hello world')).toBeNull()
    expect(parseGitVersion('')).toBeNull()
  })
})

describe('compareVersion', () => {
  it('orders versions', () => {
    expect(compareVersion([2, 35, 0], [2, 35, 0])).toBe(0)
    expect(compareVersion([2, 47, 0], [2, 35, 0])).toBeGreaterThan(0)
    expect(compareVersion([2, 34, 9], [2, 35, 0])).toBeLessThan(0)
    expect(compareVersion([3, 0, 0], [2, 99, 99])).toBeGreaterThan(0)
  })
})

describe('resolveGit', () => {
  it('prefers custom over system over bundled', async () => {
    const probe = fakeProbe({
      'C:\\my\\git.exe': 'git version 2.50.0',
      git: 'git version 2.47.0.windows.2',
      'C:\\bundled\\git.exe': 'git version 2.46.0'
    })

    await expect(
      resolveGit({
        customPath: 'C:\\my\\git.exe',
        bundledPath: 'C:\\bundled\\git.exe',
        minVersion: MIN,
        probe
      })
    ).resolves.toEqual({ ok: true, exe: 'C:\\my\\git.exe', version: '2.50.0', source: 'custom' })

    await expect(
      resolveGit({
        customPath: null,
        bundledPath: 'C:\\bundled\\git.exe',
        minVersion: MIN,
        probe
      })
    ).resolves.toEqual({ ok: true, exe: 'git', version: '2.47.0.windows.2', source: 'system' })
  })

  it('falls back to bundled when system fails', async () => {
    const probe = fakeProbe({ 'C:\\bundled\\git.exe': 'git version 2.46.0' })

    await expect(
      resolveGit({
        customPath: null,
        bundledPath: 'C:\\bundled\\git.exe',
        minVersion: MIN,
        probe
      })
    ).resolves.toMatchObject({ ok: true, source: 'bundled' })
  })

  it('falls through from an invalid custom path to system', async () => {
    const probe = fakeProbe({ git: 'git version 2.47.0' })

    await expect(
      resolveGit({
        customPath: 'C:\\nope\\git.exe',
        bundledPath: null,
        minVersion: MIN,
        probe
      })
    ).resolves.toMatchObject({ ok: true, source: 'system' })
  })

  it('rejects a version below the minimum with a reason', async () => {
    const probe = fakeProbe({ git: 'git version 2.34.1' })
    const result = await resolveGit({
      customPath: null,
      bundledPath: null,
      minVersion: MIN,
      probe
    })

    expect(result).toEqual({
      ok: false,
      minVersion: MIN,
      attempts: [{ source: 'system', path: 'git', problem: 'Version 2.34.1 is older than 2.35.0' }]
    })
  })

  it('rejects output that is not git', async () => {
    const probe = fakeProbe({ 'C:\\Windows\\notepad.exe': 'hello' })
    const result = await resolveGit({
      customPath: 'C:\\Windows\\notepad.exe',
      bundledPath: null,
      minVersion: MIN,
      probe
    })

    expect(result.ok).toBe(false)

    if (!result.ok) {
      expect(result.attempts[0]).toMatchObject({
        source: 'custom',
        problem: expect.stringContaining('Not a git')
      })
    }
  })

  it('lists every attempt in order when all fail', async () => {
    const probe = fakeProbe({ 'C:\\bundled\\git.exe': new Error('Timed out after 5000 ms') })
    const result = await resolveGit({
      customPath: 'C:\\nope\\git.exe',
      bundledPath: 'C:\\bundled\\git.exe',
      minVersion: MIN,
      probe
    })

    expect(result).toEqual({
      ok: false,
      minVersion: MIN,
      attempts: [
        { source: 'custom', path: 'C:\\nope\\git.exe', problem: 'File not found' },
        { source: 'system', path: 'git', problem: 'File not found' },
        { source: 'bundled', path: 'C:\\bundled\\git.exe', problem: 'Timed out after 5000 ms' }
      ]
    })
  })
})

describe('probeGit', () => {
  it('returns the version output of a real git', async () => {
    await expect(probeGit('git')).resolves.toMatch(/^git version \d+\.\d+/)
  })

  it('reports a missing file', async () => {
    await expect(probeGit('C:\\definitely\\missing\\git.exe')).rejects.toThrow('File not found')
  })

  it('reports a timeout', async () => {
    // Node needs more than 1 ms to start, so the probe is killed.
    await expect(probeGit(process.execPath, 1)).rejects.toThrow('Timed out after 1 ms')
  })
})
