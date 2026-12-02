/*
* Author: Jamius Siam
* Since: 03/12/2026
*/

import { stat } from 'node:fs/promises'
import { isAbsolute } from 'node:path'
import type { SessionLoadResult, SessionSnapshot } from '@shared/session'
import type { AppSettings } from './storage'

export type IsDirectory = (path: string) => Promise<boolean>

export const isDirectoryOnDisk: IsDirectory = (path) =>
  stat(path).then(
    (info) => info.isDirectory(),
    () => false
  )

/**
 * Saved session without the folders that are gone. If the saved active tab is
 * gone, the last remaining tab is active. A saved `null` (Welcome page) stays.
 */
export async function loadSession(
  settings: AppSettings,
  isDirectory: IsDirectory
): Promise<SessionLoadResult> {
  const { openTabs, activeTab } = settings.session
  const [tabFlags, recentFlags] = await Promise.all([
    Promise.all(openTabs.map(isDirectory)),
    Promise.all(settings.recentRepos.map(isDirectory))
  ])
  const tabs = openTabs.filter((_path, index) => tabFlags[index])
  const skipped = openTabs.filter((_path, index) => !tabFlags[index])
  const recents = settings.recentRepos.filter((_path, index) => recentFlags[index])

  let active: string | null = null

  if (activeTab !== null) {
    active = tabs.includes(activeTab) ? activeTab : (tabs[tabs.length - 1] ?? null)
  }

  return { tabs, activeTab: active, recents, skipped }
}

/** The renderer is not trusted to send well-formed requests. */
export function parseSnapshot(req: unknown): SessionSnapshot {
  const body = typeof req === 'object' && req !== null ? req : {}
  const { openTabs, activeTab } = body as Record<string, unknown>

  const validTabs = Array.isArray(openTabs)
    && openTabs.every((tab) => typeof tab === 'string' && isAbsolute(tab))

  if (!validTabs) {
    throw new Error('Invalid request: "openTabs" must be an array of absolute paths')
  }

  if (activeTab !== null && (typeof activeTab !== 'string' || !openTabs.includes(activeTab))) {
    throw new Error('Invalid request: "activeTab" must be null or one of "openTabs"')
  }

  return { openTabs, activeTab }
}

export function sameList(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((item, index) => item === b[index])
}
