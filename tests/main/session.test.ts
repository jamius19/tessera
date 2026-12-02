/*
* Author: Jamius Siam
* Since: 03/12/2026
*/

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { addRecent, MAX_RECENT_REPOS, removeRecent } from '@shared/session'
import {
  isDirectoryOnDisk,
  loadSession,
  parseSnapshot,
  sameList
} from '../../src/main/session'
import type { AppSettings } from '../../src/main/storage'

const A = 'C:\\repos\\a'
const B = 'C:\\repos\\b'
const C = 'C:\\repos\\c'

function settings(
  openTabs: string[],
  activeTab: string | null,
  recentRepos: string[] = []
): AppSettings {
  return { gitPath: null, recentRepos, session: { openTabs, activeTab } }
}

/** Only these folders "exist". */
function existing(...paths: string[]): (path: string) => Promise<boolean> {
  return async (path) => paths.includes(path)
}

describe('loadSession', () => {
  it('returns the saved tabs and the active tab', async () => {
    await expect(
      loadSession(settings([A, B, C], B, [C, A]), existing(A, B, C))
    ).resolves.toEqual({ tabs: [A, B, C], activeTab: B, recents: [C, A], skipped: [] })
  })

  it('drops tabs and recents whose folder is gone and lists the dropped tabs', async () => {
    await expect(
      loadSession(settings([A, B, C], A, [C, B, A]), existing(A, C))
    ).resolves.toEqual({ tabs: [A, C], activeTab: A, recents: [C, A], skipped: [B] })
  })

  it('uses the last remaining tab when the active tab is gone', async () => {
    const result = await loadSession(settings([A, B, C], B), existing(A, C))

    expect(result.activeTab).toBe(C)
  })

  it('has no active tab when every tab is gone', async () => {
    const result = await loadSession(settings([A, B], A), existing())

    expect(result).toMatchObject({ tabs: [], activeTab: null, skipped: [A, B] })
  })

  it('keeps the Welcome page (null) as it was saved', async () => {
    const result = await loadSession(settings([A, B], null), existing(A, B))

    expect(result).toMatchObject({ tabs: [A, B], activeTab: null })
  })

  it('returns empty lists for default settings', async () => {
    await expect(
      loadSession(settings([], null), existing())
    ).resolves.toEqual({ tabs: [], activeTab: null, recents: [], skipped: [] })
  })
})

describe('isDirectoryOnDisk', () => {
  const root = mkdtempSync(join(tmpdir(), 'tessera-session-'))
  const folder = join(root, 'folder')
  const file = join(root, 'file.txt')

  mkdirSync(folder)
  writeFileSync(file, 'x')

  afterAll(() => rmSync(root, { recursive: true, force: true }))

  it('is true for a folder', async () => {
    await expect(isDirectoryOnDisk(folder)).resolves.toBe(true)
  })

  it('is false for a file and for a missing path', async () => {
    await expect(isDirectoryOnDisk(file)).resolves.toBe(false)
    await expect(isDirectoryOnDisk(join(root, 'missing'))).resolves.toBe(false)
  })
})

describe('recents', () => {
  it('moves a path to the front', () => {
    expect(addRecent([A, B, C], C)).toEqual([C, A, B])
  })

  it('adds a new path at the front without a duplicate', () => {
    expect(addRecent([A], B)).toEqual([B, A])
    expect(addRecent([A, B], A)).toEqual([A, B])
  })

  it('keeps at most 20 entries and drops the oldest', () => {
    const many = Array.from({ length: MAX_RECENT_REPOS }, (_value, index) => `C:\\r${index}`)
    const result = addRecent(many, 'C:\\new')

    expect(result).toHaveLength(MAX_RECENT_REPOS)
    expect(result[0]).toBe('C:\\new')
    expect(result).not.toContain(`C:\\r${MAX_RECENT_REPOS - 1}`)
  })

  it('removes a path', () => {
    expect(removeRecent([A, B], A)).toEqual([B])
    expect(removeRecent([A], C)).toEqual([A])
  })

  it('compares lists', () => {
    expect(sameList([A, B], [A, B])).toBe(true)
    expect(sameList([A, B], [B, A])).toBe(false)
    expect(sameList([A], [A, B])).toBe(false)
  })
})

describe('parseSnapshot', () => {
  it('accepts tabs with an active tab or null', () => {
    expect(parseSnapshot({ openTabs: [A, B], activeTab: B })).toEqual({ openTabs: [A, B], activeTab: B })
    expect(parseSnapshot({ openTabs: [], activeTab: null })).toEqual({ openTabs: [], activeTab: null })
  })

  it.each([
    ['undefined', undefined],
    ['no tabs', { activeTab: null }],
    ['tabs not an array', { openTabs: 'x', activeTab: null }],
    ['relative tab', { openTabs: ['repo'], activeTab: null }],
    ['non-string tab', { openTabs: [5], activeTab: null }],
    ['active tab missing', { openTabs: [A] }],
    ['active tab not a string', { openTabs: [A], activeTab: 5 }],
    ['active tab not open', { openTabs: [A], activeTab: B }]
  ])('rejects a bad snapshot (%s)', (_name, req) => {
    expect(() => parseSnapshot(req)).toThrow('Invalid request')
  })
})
