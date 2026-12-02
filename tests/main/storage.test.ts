/*
* Author: Jamius Siam
* Since: 03/12/2026
*/

import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createStorage } from '../../src/main/storage'

let dir: string
let file: string

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'tessera-storage-'))
  file = join(dir, 'settings.json')
})

afterEach(() => {
  rmSync(dir, { recursive: true, force: true })
  vi.restoreAllMocks()
})

describe('createStorage', () => {
  it('returns defaults when the file is missing', () => {
    expect(createStorage(file).get()).toEqual({
      gitPath: null,
      recentRepos: [],
      session: { openTabs: [], activeTab: null }
    })
  })

  it('round trips an update through the file', async () => {
    const storage = createStorage(file)

    await storage.update((settings) => ({ ...settings, gitPath: 'C:\\git.exe' }))

    expect(storage.get().gitPath).toBe('C:\\git.exe')
    expect(createStorage(file).get().gitPath).toBe('C:\\git.exe')
  })

  it('fills defaults for a partial file and drops wrong types', () => {
    writeFileSync(file, JSON.stringify({ gitPath: 'C:\\nope\\git.exe', recentRepos: 5 }))

    expect(createStorage(file).get()).toEqual({
      gitPath: 'C:\\nope\\git.exe',
      recentRepos: [],
      session: { openTabs: [], activeTab: null }
    })
  })

  it('moves a corrupt file to .bak and uses defaults', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined)

    writeFileSync(file, '{ not json')

    expect(createStorage(file).get().gitPath).toBeNull()
    expect(existsSync(file)).toBe(false)
    expect(readFileSync(`${file}.bak`, 'utf8')).toBe('{ not json')
    expect(error).toHaveBeenCalled()
  })

  it('applies concurrent updates in order', async () => {
    const storage = createStorage(file)

    await Promise.all([
      storage.update((s) => ({ ...s, recentRepos: [...s.recentRepos, 'a'] })),
      storage.update((s) => ({ ...s, recentRepos: [...s.recentRepos, 'b'] })),
      storage.update((s) => ({ ...s, recentRepos: [...s.recentRepos, 'c'] }))
    ])

    expect(storage.get().recentRepos).toEqual(['a', 'b', 'c'])
    expect(JSON.parse(readFileSync(file, 'utf8')).recentRepos).toEqual(['a', 'b', 'c'])
  })

  it('flush waits for every pending write', async () => {
    const storage = createStorage(file)

    // Not awaited: the writes are still queued when flush starts.
    void storage.update((s) => ({ ...s, recentRepos: ['a'] }))
    void storage.update((s) => ({ ...s, recentRepos: ['a', 'b'] }))

    await storage.flush()

    expect(JSON.parse(readFileSync(file, 'utf8')).recentRepos).toEqual(['a', 'b'])
  })

  it('flush resolves also when a write failed', async () => {
    const storage = createStorage(join(dir, 'settings.json', 'inside-a-file.json'))

    writeFileSync(file, '{}')

    const failed = storage.update((s) => ({ ...s, gitPath: 'x' }))

    await expect(failed).rejects.toThrow()
    await expect(storage.flush()).resolves.toBeUndefined()
  })

  it('leaves no temp file behind', async () => {
    const storage = createStorage(file)

    await storage.update((s) => ({ ...s, gitPath: 'x' }))

    expect(existsSync(`${file}.tmp`)).toBe(false)
  })

  it('creates the folder when it is missing', async () => {
    const nested = join(dir, 'a', 'b', 'settings.json')

    await createStorage(nested).update((s) => ({ ...s, gitPath: 'x' }))

    expect(existsSync(nested)).toBe(true)
  })

  it('loads a file that starts with a BOM', () => {
    writeFileSync(file, String.fromCharCode(0xfeff) + JSON.stringify({ gitPath: 'C:\\git.exe' }))

    expect(createStorage(file).get().gitPath).toBe('C:\\git.exe')
    expect(existsSync(`${file}.bak`)).toBe(false)
  })

  it.each(['[]', 'null', '5'])('treats a root of %s as corrupt', (text) => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    writeFileSync(file, text)

    expect(createStorage(file).get().gitPath).toBeNull()
    expect(existsSync(file)).toBe(false)
    expect(readFileSync(`${file}.bak`, 'utf8')).toBe(text)
  })

  it('returns defaults and does not throw when the .bak move fails', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined)

    writeFileSync(file, '{ not json')
    // A non-empty folder at the .bak path makes the rename fail.
    mkdirSync(`${file}.bak`)
    writeFileSync(join(`${file}.bak`, 'keep'), 'x')

    expect(createStorage(file).get().gitPath).toBeNull()
    expect(error).toHaveBeenCalledTimes(2)
  })
})
