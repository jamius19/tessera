/*
* Author: Jamius Siam
* Since: 02/12/2026
*/

import { useEffect } from 'react'
import { APP_NAME } from '@shared/app-info'
import GitErrorScreen from '@renderer/components/shell/GitErrorScreen'
import { useAppStore } from '@renderer/stores/app-store'

export default function App(): React.JSX.Element {
  const status = useAppStore((state) => state.status)
  const git = useAppStore((state) => state.git)

  useEffect(() => {
    void useAppStore.getState().init()
  }, [])

  if (status === 'git-error') {
    return <GitErrorScreen />
  }

  return (
    <div className="flex h-full flex-col">
      <header className="border-b border-border bg-surface-raised px-3 py-2 text-sm font-semibold">
        {APP_NAME}
      </header>
      <main className="flex flex-1 items-center justify-center text-fg-muted">
        {status === 'loading' ? 'Checking git…' : 'No repository'}
      </main>
      {git?.ok && (
        <footer className="border-t border-border bg-surface-raised px-3 py-1 text-xs text-fg-muted">
          git {git.version} ({git.source})
        </footer>
      )}
    </div>
  )
}
