/*
* Author: Jamius Siam
* Since: 03/12/2026
*/

import { useLayoutEffect, useRef, useState } from 'react'
import { useConsoleStore, type ConsoleEntry } from '@renderer/stores/console-store'

function repoName(cwd: string): string {
  return cwd.split(/[\\/]/).filter(Boolean).pop() ?? cwd
}

/** The command as typed in a shell: an argument with a space gets quotes. */
function commandLine(args: string[]): string {
  const quoted = args.map((arg) => (/[\s"]/.test(arg) ? JSON.stringify(arg) : arg))

  return `git ${quoted.join(' ')}`
}

function time(epochMs: number): string {
  return new Date(epochMs).toLocaleTimeString([], { hour12: false })
}

function exitText(entry: ConsoleEntry): string {
  if (entry.status === 'running') {
    return 'running…'
  }

  if (entry.canceled) {
    return 'canceled'
  }

  return entry.exitCode === null ? 'error' : String(entry.exitCode)
}

function failed(entry: ConsoleEntry): boolean {
  return entry.status === 'done' && !entry.canceled && entry.exitCode !== 0
}

type RowProps = {
  entry: ConsoleEntry
  expanded: boolean
  onToggle(): void
}

function Row({ entry, expanded, onToggle }: RowProps): React.JSX.Element {
  const hasOutput = entry.stdout !== '' || entry.stderr !== '' || entry.error !== undefined

  return (
    <li className="border-b border-border">
      <button
        type="button"
        aria-expanded={expanded}
        className="flex w-full items-baseline gap-3 px-3 py-0.5 text-left hover:bg-surface-raised"
        onClick={onToggle}
      >
        <span className="text-fg-muted">{time(entry.startedAt)}</span>
        <span className="text-fg-muted">{repoName(entry.cwd)}</span>
        <span className="flex-1 truncate">{commandLine(entry.args)}</span>
        <span className={failed(entry) ? 'text-danger' : 'text-fg-muted'}>{exitText(entry)}</span>
        <span className="w-16 text-right text-fg-muted">
          {entry.status === 'done' ? `${entry.durationMs} ms` : ''}
        </span>
      </button>
      {expanded && (
        <div className="space-y-1 px-3 pb-2">
          {!hasOutput && <div className="text-fg-muted">No output</div>}
          {entry.stdout !== '' && <pre className="whitespace-pre-wrap break-all">{entry.stdout}</pre>}
          {entry.stderr !== '' && (
            <pre className="whitespace-pre-wrap break-all text-danger">{entry.stderr}</pre>
          )}
          {entry.error !== undefined && (
            <pre className="whitespace-pre-wrap break-all text-danger">{entry.error}</pre>
          )}
          {entry.truncated && <div className="text-fg-muted">Output cut at 64 KiB</div>}
        </div>
      )}
    </li>
  )
}

export default function ConsoleDrawer(): React.JSX.Element {
  const entries = useConsoleStore((state) => state.entries)
  const clear = useConsoleStore((state) => state.clear)
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set())
  const scroller = useRef<HTMLDivElement>(null)
  // True until the user scrolls up. Then new rows do not move the view.
  const follow = useRef(true)

  useLayoutEffect(() => {
    const element = scroller.current

    if (element && follow.current) {
      element.scrollTop = element.scrollHeight
    }
  }, [entries])

  function toggle(id: string): void {
    setExpanded((current) => {
      const next = new Set(current)

      if (!next.delete(id)) {
        next.add(id)
      }

      return next
    })
  }

  return (
    <section
      aria-label="Git Console"
      className="flex h-60 shrink-0 flex-col border-t border-border bg-surface font-mono text-xs"
    >
      <div className="flex items-center justify-between border-b border-border bg-surface-raised px-3 py-1 text-fg-muted">
        <span>Git Console</span>
        <button
          type="button"
          className="hover:text-fg"
          onClick={clear}
        >
          Clear
        </button>
      </div>
      <div
        ref={scroller}
        className="flex-1 overflow-y-auto"
        onScroll={(event) => {
          const { scrollTop, scrollHeight, clientHeight } = event.currentTarget

          follow.current = scrollHeight - scrollTop - clientHeight < 8
        }}
      >
        {entries.length === 0
          ? <div className="px-3 py-2 text-fg-muted">No git commands yet</div>
          : (
              <ul>
                {entries.map((entry) => (
                  <Row
                    key={entry.id}
                    entry={entry}
                    expanded={expanded.has(entry.id)}
                    onToggle={() => toggle(entry.id)}
                  />
                ))}
              </ul>
            )}
      </div>
    </section>
  )
}
