/*
* Author: Jamius Siam
* Since: 03/12/2026
*/

import { APP_NAME } from '@shared/app-info'
import { baseName } from '@renderer/lib/paths'
import { useReposStore } from '@renderer/stores/repos-store'

export default function WelcomeView(): React.JSX.Element {
  const recents = useReposStore((state) => state.recents)
  const pickAndOpen = useReposStore((state) => state.pickAndOpen)
  const openRepo = useReposStore((state) => state.openRepo)

  return (
    <div className="flex h-full flex-col items-center gap-6 overflow-auto p-8">
      <h1 className="text-lg font-semibold">{APP_NAME}</h1>
      <button
        type="button"
        className="rounded border border-border bg-surface-raised px-3 py-1.5 hover:border-accent"
        onClick={() => void pickAndOpen()}
      >
        Open Repository…
      </button>

      <section
        aria-label="Recent repositories"
        className="w-full max-w-2xl"
      >
        <h2 className="mb-2 text-xs font-semibold text-fg-muted uppercase">Recent</h2>
        {recents.length === 0
          ? <p className="text-fg-muted">No recent repositories</p>
          : (
              <ul className="space-y-1">
                {recents.map((path) => (
                  <li key={path}>
                    <button
                      type="button"
                      className="flex w-full items-baseline gap-3 rounded border border-border bg-surface-raised px-3 py-2 text-left hover:border-accent"
                      onClick={() => void openRepo(path)}
                    >
                      <span className="font-semibold">{baseName(path)}</span>
                      <span className="truncate text-xs text-fg-muted">{path}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
      </section>
    </div>
  )
}
