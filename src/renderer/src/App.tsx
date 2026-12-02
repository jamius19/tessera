/*
* Author: Jamius Siam
* Since: 02/12/2026
*/

import { APP_NAME } from '@shared/app-info'

export default function App(): React.JSX.Element {
  return (
    <div className="flex h-full flex-col">
      <header className="border-b border-border bg-surface-raised px-3 py-2 text-sm font-semibold">
        {APP_NAME}
      </header>
      <main className="flex flex-1 items-center justify-center text-fg-muted">
        No repository
      </main>
    </div>
  )
}
