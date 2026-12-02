/*
* Author: Jamius Siam
* Since: 02/12/2026
*/

import { useEffect } from 'react'
import { APP_NAME } from '@shared/app-info'
import ConsoleDrawer from '@renderer/components/console/ConsoleDrawer'
import ErrorBanner from '@renderer/components/shell/ErrorBanner'
import GitErrorScreen from '@renderer/components/shell/GitErrorScreen'
import StatusBar from '@renderer/components/shell/StatusBar'
import { useAppStore } from '@renderer/stores/app-store'
import { useConsoleStore } from '@renderer/stores/console-store'
import { useReposStore } from '@renderer/stores/repos-store'

// M3 layout is temporary. M5 replaces it with the pane shell.
export default function App(): React.JSX.Element {
  const status = useAppStore((state) => state.status)
  const appError = useAppStore((state) => state.error)
  const dismissAppError = useAppStore((state) => state.dismissError)
  const path = useReposStore((state) => state.path)
  const lastError = useReposStore((state) => state.lastError)
  const dismissLastError = useReposStore((state) => state.dismissError)
  const pickAndOpen = useReposStore((state) => state.pickAndOpen)
  const consoleOpen = useConsoleStore((state) => state.open)
  const ready = status === 'ready'

  useEffect(() => {
    void useAppStore.getState().init()

    // Subscribe at start, so the history is complete while the drawer is closed.
    return useConsoleStore.getState().listen()
  }, [])

  // D16: refresh on window focus.
  useEffect(() => {
    if (!ready) {
      return
    }

    const onFocus = (): void => void useReposStore.getState().refresh()

    window.addEventListener('focus', onFocus)

    return () => window.removeEventListener('focus', onFocus)
  }, [ready])

  if (status === 'git-error') {
    return <GitErrorScreen />
  }

  return (
    <div className="flex h-full flex-col">
      <header className="flex items-center gap-3 border-b border-border bg-surface-raised px-3 py-2">
        <span className="text-sm font-semibold">{APP_NAME}</span>
        <button
          type="button"
          className="rounded border border-border px-2 py-0.5 hover:border-accent disabled:opacity-50"
          disabled={!ready}
          onClick={() => void pickAndOpen()}
        >
          Open Repository…
        </button>
      </header>
      {appError && (
        <ErrorBanner
          message={appError}
          onDismiss={dismissAppError}
        />
      )}
      {lastError && (
        <ErrorBanner
          message={lastError}
          onDismiss={dismissLastError}
        />
      )}
      <main className="flex flex-1 items-center justify-center text-fg-muted">
        {status === 'loading' ? 'Checking git…' : (path ?? 'No repository')}
      </main>
      {consoleOpen && <ConsoleDrawer />}
      {ready && <StatusBar />}
    </div>
  )
}
