/*
* Author: Jamius Siam
* Since: 03/12/2026
*/

type ErrorBannerProps = {
  message: string
  onDismiss(): void
}

export default function ErrorBanner({ message, onDismiss }: ErrorBannerProps): React.JSX.Element {
  return (
    <div
      role="alert"
      className="flex items-start gap-3 border-b border-border bg-surface-raised px-3 py-2 text-danger"
    >
      <span className="flex-1 whitespace-pre-wrap break-words">{message}</span>
      <button
        type="button"
        aria-label="Dismiss"
        className="text-fg-muted hover:text-fg"
        onClick={onDismiss}
      >
        ×
      </button>
    </div>
  )
}
