/*
* Author: Jamius Siam
* Since: 03/12/2026
*/

import { create } from 'zustand'
import type { BranchStatus } from '@shared/git-types'
import { errorMessage } from '@renderer/lib/errors'

// Temporary single-repo store. M4 replaces it with tabs.
type ReposState = {
  /** Repository top-level, or `null` when no repository is open. */
  path: string | null
  status: BranchStatus | null
  /** A status request runs. */
  loading: boolean
  /** Last failure to show in the banner. Cleared by the user or by the next successful open. */
  lastError: string | null
  pickAndOpen(): Promise<void>
  open(path: string): Promise<void>
  refresh(): Promise<void>
  dismissError(): void
}

export const useReposStore = create<ReposState>((set, get) => {
  // Counts open requests. Only the latest one may change the store.
  let openSeq = 0
  // Changes when another repo becomes the open one. A status from the old repo is dropped.
  let generation = 0
  // The generation that has a status request running. Extra triggers are dropped.
  let inFlight: number | null = null

  return {
    path: null,
    status: null,
    loading: false,
    lastError: null,

    pickAndOpen: async () => {
      try {
        const picked = await window.tessera.invoke('repo.pick')

        // `null`: the user canceled the folder dialog. Nothing changes.
        if (picked !== null) {
          await get().open(picked)
        }
      } catch (error) {
        set({ lastError: errorMessage(error) })
      }
    },

    open: async (path) => {
      const mine = ++openSeq

      try {
        const result = await window.tessera.invoke('repo.open', { path })

        if (mine !== openSeq) {
          return
        }

        if (!result.ok) {
          set({ lastError: `Could not open ${path}: ${result.reason}` })
          return
        }

        generation++
        set({
          path: result.path,
          status: null,
          lastError: null
        })
      } catch (error) {
        if (mine === openSeq) {
          set({ lastError: errorMessage(error) })
        }

        return
      }

      await get().refresh()
    },

    refresh: async () => {
      const { path } = get()
      const mine = generation

      if (path === null || inFlight === mine) {
        return
      }

      inFlight = mine
      set({ loading: true })

      try {
        const status = await window.tessera.invoke('repo.branchStatus', { cwd: path })

        if (mine === generation) {
          set({ status })
        }
      } catch (error) {
        if (mine === generation) {
          set({ status: null, lastError: errorMessage(error) })
        }
      } finally {
        if (inFlight === mine) {
          inFlight = null
          set({ loading: false })
        }
      }
    },

    dismissError: () => set({ lastError: null })
  }
})
