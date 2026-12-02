/*
* Author: Jamius Siam
* Since: 03/12/2026
*/

import { create } from 'zustand'
import type { ConsoleEvent } from '@shared/git-types'

export const MAX_ENTRIES = 500

export type ConsoleEntry = {
  id: string
  cwd: string
  args: string[]
  startedAt: number
  /** `running` until the `end` event arrives. */
  status: 'running' | 'done'
  exitCode: number | null
  durationMs: number
  stdout: string
  stderr: string
  truncated: boolean
  canceled: boolean
  error?: string
}

type ConsoleState = {
  /** Oldest first. At most `MAX_ENTRIES`. */
  entries: ConsoleEntry[]
  open: boolean
  apply(event: ConsoleEvent): void
  clear(): void
  toggle(): void
  /** Starts listening to `git.console`. Call once at app start. Returns the unsubscribe function. */
  listen(): () => void
}

export const useConsoleStore = create<ConsoleState>((set) => ({
  entries: [],
  open: false,

  apply: (event) =>
    set((state) => {
      if (event.kind === 'start') {
        const entry: ConsoleEntry = {
          id: event.id,
          cwd: event.cwd,
          args: event.args,
          startedAt: event.startedAt,
          status: 'running',
          exitCode: null,
          durationMs: 0,
          stdout: '',
          stderr: '',
          truncated: false,
          canceled: false
        }

        return { entries: [...state.entries, entry].slice(-MAX_ENTRIES) }
      }

      // An `end` for an entry that left the buffer has nothing to update.
      const { kind: _kind, id: _id, ...result } = event

      return {
        entries: state.entries.map((entry) =>
          entry.id === event.id ? { ...entry, ...result, status: 'done' } : entry
        )
      }
    }),

  clear: () => set({ entries: [] }),

  toggle: () => set((state) => ({ open: !state.open })),

  listen: () => window.tessera.on('git.console', (event) => useConsoleStore.getState().apply(event))
}))
