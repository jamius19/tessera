/*
* Author: Jamius Siam
* Since: 03/12/2026
*/

type PaneProps = {
  title: string
}

/** A titled pane. Placeholder: the body shows "Empty" until the real panels arrive. */
export default function Pane({ title }: PaneProps): React.JSX.Element {
  return (
    <section
      aria-label={title}
      className="flex h-full min-w-0 flex-col bg-surface"
    >
      <h2 className="border-b border-border bg-surface-raised px-3 py-1 text-xs font-semibold text-fg-muted">
        {title}
      </h2>
      <div className="flex min-h-0 flex-1 items-center justify-center text-fg-muted">Empty</div>
    </section>
  )
}
