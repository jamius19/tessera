/*
* Author: Jamius Siam
* Since: 03/12/2026
*/

import type { BranchStatus } from '@shared/git-types'
import { useAppStore } from '@renderer/stores/app-store'
import { useConsoleStore } from '@renderer/stores/console-store'
import { useReposStore } from '@renderer/stores/repos-store'

function branchText(status: BranchStatus): string {
  if (status.detached) {
    return `HEAD detached at ${(status.oid ?? '').slice(0, 7)}`
  }

  if (status.oid === null) {
    return `${status.branch} (no commits)`
  }

  if (status.upstream === null) {
    return `${status.branch} (no upstream)`
  }

  if (status.ahead === null || status.behind === null) {
    return `${status.branch} (upstream gone)`
  }

  return `${status.branch} ↑${status.ahead} ↓${status.behind}`
}

export default function StatusBar(): React.JSX.Element {
  const path = useReposStore((state) => state.activeTab)
  const tab = useReposStore(
    (state) => state.activeTab === null ? undefined : state.status[state.activeTab]
  )
  const git = useAppStore((state) => state.git)
  const open = useConsoleStore((state) => state.open)
  const toggle = useConsoleStore((state) => state.toggle)
  const running = useConsoleStore(
    (state) => state.entries.filter((entry) => entry.status === 'running').length
  )

  const value = tab?.value ?? null
  const error = tab?.error ?? null
  let left: string

  if (path === null) {
    left = 'No repository'
  } else if (value) {
    // After a failed refresh this is the last good status.
    left = branchText(value)
  } else {
    left = tab?.loading !== false ? 'Loading…' : 'Status unavailable'
  }

  return (
    <footer className="flex items-center justify-between border-t border-border bg-surface-raised px-3 py-1 text-xs text-fg-muted">
      <span
        className={error !== null ? 'text-danger' : undefined}
        title={error ?? undefined}
      >
        {left}
      </span>
      <span className="flex items-center gap-3">
        <button
          type="button"
          aria-pressed={open}
          className={open ? 'text-fg' : 'hover:text-fg'}
          onClick={toggle}
        >
          Console{running > 0 ? ` (${running})` : ''}
        </button>
        {git?.ok && <span>git {git.version}</span>}
      </span>
    </footer>
  )
}
