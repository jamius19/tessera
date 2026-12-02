/*
* Author: Jamius Siam
* Since: 03/12/2026
*/

import { baseName } from '@renderer/lib/paths'
import { useReposStore } from '@renderer/stores/repos-store'

export default function TabBar(): React.JSX.Element {
  const tabs = useReposStore((state) => state.tabs)
  const activeTab = useReposStore((state) => state.activeTab)
  const activate = useReposStore((state) => state.activate)
  const closeTab = useReposStore((state) => state.closeTab)

  return (
    <div
      role="tablist"
      className="flex items-stretch border-b border-border bg-surface-raised"
    >
      <div className="flex min-w-0 items-stretch overflow-x-auto">
        {tabs.map((path) => {
          const active = path === activeTab
          const name = baseName(path)

          return (
            <div
              key={path}
              role="presentation"
              className={`flex items-center border-r border-border border-b-2 ${active ? 'border-b-accent bg-surface text-fg' : 'border-b-transparent text-fg-muted hover:text-fg'}`}
              // Middle button closes. Stop autoscroll on press.
              onMouseDown={(event) => {
                if (event.button === 1) {
                  event.preventDefault()
                }
              }}
              onAuxClick={(event) => {
                if (event.button === 1) {
                  closeTab(path)
                }
              }}
            >
              <button
                type="button"
                role="tab"
                aria-selected={active}
                title={path}
                className="max-w-56 truncate py-1.5 pr-1 pl-3"
                onClick={() => activate(path)}
              >
                {name}
              </button>
              <button
                type="button"
                aria-label={`Close ${name}`}
                className="px-2 py-1.5 text-fg-muted hover:text-fg"
                onClick={() => closeTab(path)}
              >
                ×
              </button>
            </div>
          )
        })}
      </div>
      <button
        type="button"
        aria-label="New tab"
        title="Welcome"
        className="shrink-0 px-3 py-1.5 text-fg-muted hover:text-fg"
        onClick={() => activate(null)}
      >
        +
      </button>
    </div>
  )
}
