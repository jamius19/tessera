/*
* Author: Jamius Siam
* Since: 03/12/2026
*/

import { MIN_GIT_VERSION } from '@shared/app-info'
import { useAppStore } from '@renderer/stores/app-store'

const BUTTON = 'rounded border border-border bg-surface-raised px-3 py-1.5 hover:border-accent disabled:opacity-50'

export default function GitErrorScreen(): React.JSX.Element {
  const git = useAppStore((state) => state.git)
  const error = useAppStore((state) => state.error)
  const retry = useAppStore((state) => state.retry)
  const chooseExe = useAppStore((state) => state.chooseExe)
  const busy = useAppStore((state) => state.busy)
  const minVersion = git && !git.ok ? git.minVersion : MIN_GIT_VERSION
  const attempts = git && !git.ok ? git.attempts : []
  // No result at all: the check itself failed, git may be fine.
  const headline = git === null ? 'Could not check git' : `Git ${minVersion} or newer is required`

  return (
    <div className="flex h-full flex-col items-center justify-center gap-4 p-8">
      <h1 className="text-lg font-semibold">{headline}</h1>

      {error && (
        <p
          role="alert"
          className="text-danger"
        >
          {error}
        </p>
      )}

      {attempts.length > 0 && (
        <ul className="w-full max-w-2xl space-y-1 font-mono text-xs">
          {attempts.map((attempt) => (
            <li
              key={`${attempt.source}:${attempt.path}`}
              className="rounded border border-border bg-surface-raised px-3 py-2"
            >
              <span className="text-fg-muted">{attempt.source}</span>{' '}
              <span>{attempt.path}</span>
              <div className="text-danger">{attempt.problem}</div>
            </li>
          ))}
        </ul>
      )}

      <div className="flex gap-2">
        <button
          type="button"
          className={BUTTON}
          disabled={busy}
          onClick={() => void retry()}
        >
          Retry
        </button>
        <button
          type="button"
          className={BUTTON}
          disabled={busy}
          onClick={() => void chooseExe()}
        >
          Choose git executable…
        </button>
      </div>
    </div>
  )
}
