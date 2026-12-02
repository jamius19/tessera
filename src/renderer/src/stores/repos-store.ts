/*
* Author: Jamius Siam
* Since: 03/12/2026
*/

import { create } from 'zustand'
import type { BranchStatus, OpenRepoResult } from '@shared/git-types'
import { addRecent, removeRecent } from '@shared/session'
import { errorMessage } from '@renderer/lib/errors'

export type TabStatus = {
  /** Last good status. A failed refresh keeps it. */
  value: BranchStatus | null
  /** A status request runs. */
  loading: boolean
  /** Message of the last failed refresh. `null` after a good one. */
  error: string | null
}

export type Notice = {
  id: number
  message: string
}

type ReposState = {
  /** Repository top-levels in tab order. */
  tabs: string[]
  /** `null` = Welcome page. */
  activeTab: string | null
  status: Record<string, TabStatus>
  /** Most recent first. */
  recents: string[]
  /** Dismissible banners. */
  notices: Notice[]
  /** `restore()` has started. It runs once. */
  restoreStarted: boolean
  /** `restore()` has ended. Until then, no tab can be opened. */
  restored: boolean
  restore(): Promise<void>
  pickAndOpen(): Promise<void>
  openRepo(path: string): Promise<void>
  closeTab(path: string): void
  /** `null` shows the Welcome page. */
  activate(path: string | null): void
  refresh(path: string): Promise<void>
  dismissNotice(id: number): void
}

export const initialReposState = {
  tabs: [],
  activeTab: null,
  status: {},
  recents: [],
  notices: [],
  restoreStarted: false,
  restored: false
} satisfies Partial<ReposState>

export const useReposStore = create<ReposState>((set, get) => {
  let nextNoticeId = 1
  // One token per tab with a status request running. It is both the "in flight"
  // mark (extra triggers are dropped) and the stale check (closing the tab deletes it).
  const requests = new Map<string, object>()

  function notify(message: string): void {
    set((state) => ({ notices: [...state.notices, { id: nextNoticeId++, message }] }))
  }

  /** Fire and forget: a failed save must not break the action that caused it. */
  function save(): void {
    const { tabs, activeTab } = get()

    window.tessera
      .invoke(
        'session.save',
        { openTabs: tabs, activeTab }
      )
      .catch((error: unknown) => {
        notify(`Could not save the session: ${errorMessage(error)}`)
      })
  }

  return {
    ...initialReposState,

    restore: async () => {
      if (get().restoreStarted) {
        return
      }

      set({ restoreStarted: true })

      try {
        const session = await window.tessera.invoke('session.load')
        const closed = session.skipped.map((path) => `${path} (folder not found)`)
        const tabs: string[] = []
        let activeTab: string | null = null
        let recents = session.recents

        // One by one, in tab order: main puts each opened repo at the front of its
        // recents, so the order of recents stays the same here and there.
        for (const path of session.tabs) {
          let result: OpenRepoResult

          try {
            result = await window.tessera.invoke('repo.open', { path })
          } catch (error) {
            result = { ok: false, reason: errorMessage(error) }
          }

          if (!result.ok) {
            closed.push(`${path} (${result.reason})`)
            recents = removeRecent(recents, path)
            continue
          }

          recents = addRecent(recents, result.path)

          if (!tabs.includes(result.path)) {
            tabs.push(result.path)
          }

          if (path === session.activeTab) {
            activeTab = result.path
          }
        }

        // The saved active tab failed: use the last tab. A saved `null` stays the Welcome page.
        if (activeTab === null && session.activeTab !== null) {
          activeTab = tabs[tabs.length - 1] ?? null
        }

        set({ tabs, activeTab, recents })

        if (closed.length > 0) {
          const noun = closed.length === 1 ? 'tab' : 'tabs'
          const names = closed.join('\n')

          notify(`Closed ${closed.length} ${noun}:\n${names}`)
        }

        // The tabs can differ from the saved ones now.
        if (closed.length > 0 || tabs.some((tab, index) => tab !== session.tabs[index])) {
          save()
        }

        if (activeTab !== null) {
          void get().refresh(activeTab)
        }
      } catch (error) {
        notify(`Could not restore the session: ${errorMessage(error)}`)
      } finally {
        set({ restored: true })
      }
    },

    pickAndOpen: async () => {
      if (!get().restored) {
        return
      }

      try {
        const picked = await window.tessera.invoke('repo.pick')

        // `null`: the user canceled the folder dialog. Nothing changes.
        if (picked !== null) {
          await get().openRepo(picked)
        }
      } catch (error) {
        notify(errorMessage(error))
      }
    },

    openRepo: async (path) => {
      if (!get().restored) {
        return
      }

      try {
        const result = await window.tessera.invoke('repo.open', { path })

        if (!result.ok) {
          set((state) => ({ recents: removeRecent(state.recents, path) }))
          notify(`Could not open ${path}: ${result.reason}`)
          return
        }

        const { tabs } = get()

        // Already open: only activate. The tab keeps its status.
        if (tabs.includes(result.path)) {
          set((state) => ({ recents: addRecent(state.recents, result.path) }))
          get().activate(result.path)
          return
        }

        set((state) => ({
          tabs: [...state.tabs, result.path],
          activeTab: result.path,
          recents: addRecent(state.recents, result.path)
        }))
        save()
        void get().refresh(result.path)
      } catch (error) {
        notify(errorMessage(error))
      }
    },

    closeTab: (path) => {
      const { tabs, activeTab, status } = get()
      const index = tabs.indexOf(path)

      if (index === -1) {
        return
      }

      const remaining = tabs.filter((tab) => tab !== path)
      // Right neighbour, else left, else the Welcome page.
      const next = activeTab === path
        ? (remaining[index] ?? remaining[index - 1] ?? null)
        : activeTab
      const { [path]: _closed, ...otherStatus } = status

      requests.delete(path)
      set({ tabs: remaining, activeTab: next, status: otherStatus })
      save()

      if (next !== null && next !== activeTab) {
        void get().refresh(next)
      }
    },

    activate: (path) => {
      const { tabs, activeTab } = get()

      if (path !== null && !tabs.includes(path)) {
        return
      }

      if (path !== activeTab) {
        set({ activeTab: path })
        save()
      }

      if (path !== null) {
        void get().refresh(path)
      }
    },

    refresh: async (path) => {
      if (!get().tabs.includes(path) || requests.has(path)) {
        return
      }

      const token = {}

      requests.set(path, token)
      set((state) => ({
        status: {
          ...state.status,
          [path]: { ...(state.status[path] ?? { value: null, error: null }), loading: true }
        }
      }))

      let value: BranchStatus | null = null
      let failure: string | null = null

      try {
        value = await window.tessera.invoke('repo.branchStatus', { cwd: path })
      } catch (error) {
        failure = errorMessage(error)
      }

      // The tab was closed while the request ran.
      if (requests.get(path) !== token) {
        return
      }

      requests.delete(path)

      const previous = get().status[path]

      set((state) => ({
        status: {
          ...state.status,
          [path]: {
            value: value ?? previous?.value ?? null,
            loading: false,
            error: failure
          }
        }
      }))

      // Banner only when the message is new for this tab. A dismissed banner
      // does not come back for the same message at the next focus.
      if (failure !== null && failure !== previous?.error) {
        notify(`Could not refresh ${path}: ${failure}`)
      }
    },

    dismissNotice: (id) => {
      set((state) => ({ notices: state.notices.filter((notice) => notice.id !== id) }))
    }
  }
})
