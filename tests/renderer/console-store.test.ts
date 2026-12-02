/*
* Author: Jamius Siam
* Since: 03/12/2026
*/

import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ConsoleEvent } from '@shared/git-types'
import { MAX_ENTRIES, useConsoleStore } from '@renderer/stores/console-store'

function start(id: string, args: string[] = ['status']): ConsoleEvent {
  return { kind: 'start', id, cwd: 'C:\\repo', args, startedAt: 1000 }
}

function end(id: string, extra: Partial<Extract<ConsoleEvent, { kind: 'end' }>> = {}): ConsoleEvent {
  return {
    kind: 'end',
    id,
    exitCode: 0,
    durationMs: 12,
    stdout: 'out',
    stderr: '',
    truncated: false,
    canceled: false,
    ...extra
  }
}

beforeEach(() => {
  useConsoleStore.setState({ entries: [], open: false })
})

describe('console-store', () => {
  it('adds a running entry on start', () => {
    useConsoleStore.getState().apply(start('a'))

    expect(useConsoleStore.getState().entries).toMatchObject([
      { id: 'a', status: 'running', args: ['status'], cwd: 'C:\\repo', startedAt: 1000 }
    ])
  })

  it('completes the matching entry on end', () => {
    const { apply } = useConsoleStore.getState()

    apply(start('a'))
    apply(start('b'))
    apply(end('a', { exitCode: 128, stderr: 'fatal', durationMs: 7 }))

    const [a, b] = useConsoleStore.getState().entries

    expect(a).toMatchObject({ status: 'done', exitCode: 128, stderr: 'fatal', durationMs: 7 })
    expect(b).toMatchObject({ status: 'running' })
  })

  it('keeps the error text of a command that could not start', () => {
    const { apply } = useConsoleStore.getState()

    apply(start('a'))
    apply(end('a', { exitCode: null, error: 'spawn git ENOENT' }))

    expect(useConsoleStore.getState().entries[0]).toMatchObject({
      status: 'done',
      exitCode: null,
      error: 'spawn git ENOENT'
    })
  })

  it('ignores an end whose start is not in the buffer', () => {
    useConsoleStore.getState().apply(end('ghost'))

    expect(useConsoleStore.getState().entries).toEqual([])
  })

  it('keeps only the newest entries', () => {
    const { apply } = useConsoleStore.getState()

    for (let i = 0; i < MAX_ENTRIES + 5; i++) {
      apply(start(`id-${i}`))
    }

    const { entries } = useConsoleStore.getState()

    expect(entries).toHaveLength(MAX_ENTRIES)
    expect(entries[0].id).toBe('id-5')
    expect(entries.at(-1)?.id).toBe(`id-${MAX_ENTRIES + 4}`)
  })

  it('clear empties the entries but keeps the drawer state', () => {
    useConsoleStore.setState({ open: true })
    useConsoleStore.getState().apply(start('a'))
    useConsoleStore.getState().clear()

    expect(useConsoleStore.getState()).toMatchObject({ entries: [], open: true })
  })

  it('toggle flips the open flag', () => {
    useConsoleStore.getState().toggle()
    expect(useConsoleStore.getState().open).toBe(true)

    useConsoleStore.getState().toggle()
    expect(useConsoleStore.getState().open).toBe(false)
  })

  it('listen subscribes to git.console and returns the unsubscribe function', () => {
    const off = vi.fn()
    const on = vi.fn(() => off)

    window.tessera = { invoke: vi.fn(), on } as never

    const unsubscribe = useConsoleStore.getState().listen()
    const [channel, listener] = on.mock.calls[0] as unknown as [string, (event: ConsoleEvent) => void]

    expect(channel).toBe('git.console')

    listener(start('a'))
    expect(useConsoleStore.getState().entries).toHaveLength(1)

    unsubscribe()
    expect(off).toHaveBeenCalled()
  })
})
