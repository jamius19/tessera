/*
* Author: Jamius Siam
* Since: 03/12/2026
*/

import { create } from 'zustand'
import type { GitResolution } from '@shared/git-types'
import { errorMessage } from '@renderer/lib/errors'

export type AppStatus = 'loading' | 'ready' | 'git-error'

type AppState = {
  status: AppStatus
  git: GitResolution | null
  /** Unexpected failure (IPC or worker died). Expected failures are in `git`. */
  error: string | null
  /** A request is running. New requests are ignored until it ends. */
  busy: boolean
  init(): Promise<void>
  retry(): Promise<void>
  chooseExe(): Promise<void>
  dismissError(): void
}

export const useAppStore = create<AppState>((set, get) => {
  async function apply(request: () => Promise<GitResolution | null>): Promise<void> {
    if (get().busy) {
      return
    }

    set({ busy: true })

    try {
      const git = await request()

      // `null`: the user canceled the file dialog. Nothing changes.
      if (git) {
        set({ git, error: null, status: git.ok ? 'ready' : 'git-error' })
      }
    } catch (error) {
      set((state) => ({
        error: errorMessage(error),
        status: state.git?.ok ? 'ready' : 'git-error'
      }))
    } finally {
      set({ busy: false })
    }
  }

  return {
    status: 'loading',
    git: null,
    error: null,
    busy: false,

    init: () => {
      set({ status: 'loading', error: null })

      return apply(() => window.tessera.invoke('git.resolve'))
    },

    retry: () => apply(() => window.tessera.invoke('git.resolve')),

    chooseExe: () => apply(() => window.tessera.invoke('git.chooseExe')),

    dismissError: () => set({ error: null })
  }
})
