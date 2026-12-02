/*
* Author: Jamius Siam
* Since: 03/12/2026
*/

import { mkdirSync, readFileSync, renameSync } from 'node:fs'
import { rename, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { MAX_RECENT_REPOS, type SessionSnapshot } from '@shared/session'

export type AppSettings = {
  gitPath: string | null
  recentRepos: string[]
  session: SessionSnapshot
}

export type Storage = {
  get(): AppSettings
  /** Applies `change` now (so `get()` sees it) and writes the file in order. */
  update(change: (settings: AppSettings) => AppSettings): Promise<void>
  /** Resolves when every write started so far has ended. Never rejects. */
  flush(): Promise<void>
}

function defaults(): AppSettings {
  return { gitPath: null, recentRepos: [], session: { openTabs: [], activeTab: null } }
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string')
}

/** Keeps the fields that have the right type. Everything else gets the default. */
function normalize(raw: unknown): AppSettings {
  const result = defaults()

  if (typeof raw !== 'object' || raw === null) {
    return result
  }

  const { gitPath, recentRepos, session } = raw as Record<string, unknown>

  if (typeof gitPath === 'string') {
    result.gitPath = gitPath
  }

  if (isStringArray(recentRepos)) {
    result.recentRepos = recentRepos.slice(0, MAX_RECENT_REPOS)
  }

  if (typeof session === 'object' && session !== null) {
    const { openTabs, activeTab } = session as Record<string, unknown>

    if (isStringArray(openTabs)) {
      result.session.openTabs = openTabs
    }

    if (typeof activeTab === 'string') {
      result.session.activeTab = activeTab
    }
  }

  return result
}

function load(filePath: string): AppSettings {
  let text: string

  try {
    text = readFileSync(filePath, 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      console.error(`Cannot read ${filePath}, using defaults`, error)
    }

    return defaults()
  }

  try {
    // Windows PowerShell 5 writes a BOM with `-Encoding UTF8`.
    const root: unknown = JSON.parse(text.replace(/^\uFEFF/, ''))

    if (typeof root !== 'object' || root === null || Array.isArray(root)) {
      throw new Error('Settings root is not an object')
    }

    return normalize(root)
  } catch (error) {
    console.error(`Corrupt settings file ${filePath}, moving to .bak, using defaults`, error)

    try {
      renameSync(filePath, `${filePath}.bak`)
    } catch (renameError) {
      console.error(`Cannot move ${filePath} to .bak`, renameError)
    }

    return defaults()
  }
}

export function createStorage(filePath: string): Storage {
  let settings = load(filePath)
  let queue: Promise<void> = Promise.resolve()

  async function write(snapshot: AppSettings): Promise<void> {
    mkdirSync(dirname(filePath), { recursive: true })

    const tempPath = `${filePath}.tmp`

    await writeFile(tempPath, JSON.stringify(snapshot, null, 2), 'utf8')
    await rename(tempPath, filePath)
  }

  return {
    get: () => settings,

    update(change) {
      settings = normalize(change(settings))

      const snapshot = settings
      const result = queue.then(() => write(snapshot))

      queue = result.catch(() => undefined)

      return result
    },

    flush: () => queue
  }
}
