/*
* Author: Jamius Siam
* Since: 03/12/2026
*/

export const MAX_RECENT_REPOS = 20

/** What the renderer saves: the open tabs and which one is shown. `null` = Welcome page. */
export type SessionSnapshot = {
  openTabs: string[]
  activeTab: string | null
}

/** What the renderer gets at startup. Missing folders are already removed. */
export type SessionLoadResult = {
  tabs: string[]
  activeTab: string | null
  recents: string[]
  /** Saved tabs whose folder is gone. The renderer shows a banner for them. */
  skipped: string[]
}

/** Moves `path` to the front, drops the duplicate, keeps at most `MAX_RECENT_REPOS`. */
export function addRecent(recents: readonly string[], path: string): string[] {
  return [path, ...recents.filter((recent) => recent !== path)].slice(0, MAX_RECENT_REPOS)
}

export function removeRecent(recents: readonly string[], path: string): string[] {
  return recents.filter((recent) => recent !== path)
}
