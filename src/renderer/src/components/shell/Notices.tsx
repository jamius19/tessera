/*
* Author: Jamius Siam
* Since: 03/12/2026
*/

import { useAppStore } from '@renderer/stores/app-store'
import { useReposStore } from '@renderer/stores/repos-store'
import ErrorBanner from './ErrorBanner'

/**
 * All dismissible banners: the app error and the repo notices.
 * The list scrolls, so banners cannot take the pane area.
 */
export default function Notices(): React.JSX.Element | null {
  const appError = useAppStore((state) => state.error)
  const dismissAppError = useAppStore((state) => state.dismissError)
  const notices = useReposStore((state) => state.notices)
  const dismissNotice = useReposStore((state) => state.dismissNotice)

  if (!appError && notices.length === 0) {
    return null
  }

  return (
    <div className="max-h-40 shrink-0 overflow-y-auto">
      {appError && (
        <ErrorBanner
          message={appError}
          onDismiss={dismissAppError}
        />
      )}
      {notices.map((notice) => (
        <ErrorBanner
          key={notice.id}
          message={notice.message}
          onDismiss={() => dismissNotice(notice.id)}
        />
      ))}
    </div>
  )
}
