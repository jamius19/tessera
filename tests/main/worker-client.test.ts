/*
* Author: Jamius Siam
* Since: 03/12/2026
*/

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { WorkerInbound, WorkerOutbound } from '@shared/ipc'
import { createWorkerClient, type WorkerChild } from '../../src/main/worker-client'

type Req = Extract<WorkerInbound, { type: 'req' }>

type FakeChild = WorkerChild & {
  sent: WorkerInbound[]
  reply(message: WorkerOutbound): void
  exit(code: number): void
}

function fakeChild(): FakeChild {
  let onMessage: (message: WorkerOutbound) => void = () => undefined
  let onExit: (code: number) => void = () => undefined
  const sent: WorkerInbound[] = []

  return {
    stdout: null,
    stderr: null,
    sent,
    postMessage: (message) => {
      sent.push(message)
    },
    on: ((event: 'message' | 'exit', listener: never) => {
      if (event === 'message') {
        onMessage = listener
      } else {
        onExit = listener
      }
    }) as WorkerChild['on'],
    reply: (message) => onMessage(message),
    exit: (code) => onExit(code)
  }
}

/** Returns each child in turn and records the fork count. */
function forkSequence(children: FakeChild[]): { fork: () => FakeChild; count(): number } {
  let count = 0

  return {
    fork: () => children[count++],
    count: () => count
  }
}

const params = { customPath: null, bundledPath: null }

beforeEach(() => {
  vi.spyOn(console, 'log').mockImplementation(() => undefined)
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('createWorkerClient', () => {
  it('forks lazily on the first call only', () => {
    const forks = forkSequence([fakeChild()])
    const client = createWorkerClient(forks.fork)

    expect(forks.count()).toBe(0)

    void client.call('git.resolve', params)
    void client.call('git.resolve', params)

    expect(forks.count()).toBe(1)
  })

  it('matches concurrent responses to their calls', async () => {
    const child = fakeChild()
    const client = createWorkerClient(() => child)
    const first = client.call('git.resolve', params)
    const second = client.call('git.resolve', params)
    const [a, b] = child.sent as Req[]

    child.reply({ type: 'res', id: b.id, ok: true, value: 'second' })
    child.reply({ type: 'res', id: a.id, ok: true, value: 'first' })

    await expect(first).resolves.toBe('first')
    await expect(second).resolves.toBe('second')
    expect(a.id).not.toBe(b.id)
  })

  it('rejects a call when the worker answers with an error', async () => {
    const child = fakeChild()
    const client = createWorkerClient(() => child)
    const call = client.call('git.resolve', params)

    child.reply({ type: 'res', id: (child.sent[0] as Req).id, ok: false, error: 'boom' })

    await expect(call).rejects.toThrow('boom')
  })

  it('rejects pending calls on exit and forks again on the next call', async () => {
    const children = [fakeChild(), fakeChild()]
    const forks = forkSequence(children)
    const client = createWorkerClient(forks.fork)
    const pending = client.call('git.resolve', params)

    children[0].exit(1)

    await expect(pending).rejects.toThrow('Git worker exited with code 1')

    const next = client.call('git.resolve', params)

    expect(forks.count()).toBe(2)
    children[1].reply({ type: 'res', id: (children[1].sent[0] as Req).id, ok: true, value: 'ok' })
    await expect(next).resolves.toBe('ok')
  })

  it('tells the worker.exit listeners when the worker exits', async () => {
    const child = fakeChild()
    const client = createWorkerClient(() => child)
    const exits: unknown[] = []

    client.onEvent('worker.exit', (code) => exits.push(code))
    void client.call('git.resolve', params).catch(() => undefined)
    child.exit(7)

    expect(exits).toEqual([7])
  })

  it('replays the saved request to a new worker before the next call', async () => {
    const children = [fakeChild(), fakeChild()]
    const client = createWorkerClient(forkSequence(children).fork)
    const first = client.call('git.resolve', params)

    client.setReplay('git.resolve', { customPath: 'C:\\git.exe', bundledPath: null })
    children[0].exit(1)
    await expect(first).rejects.toThrow()

    const next = client.call('git.resolve', params)

    children[1].reply({ type: 'res', id: (children[1].sent[0] as Req).id, ok: true, value: 'replayed' })
    await Promise.resolve()
    children[1].reply({ type: 'res', id: (children[1].sent[1] as Req).id, ok: true, value: 'next' })

    await expect(next).resolves.toBe('next')
    expect(children[1].sent).toMatchObject([
      { type: 'req', method: 'git.resolve', params: { customPath: 'C:\\git.exe', bundledPath: null } },
      { type: 'req', method: 'git.resolve', params }
    ])
  })

  it('holds a call until the replay is answered', async () => {
    const children = [fakeChild(), fakeChild()]
    const client = createWorkerClient(forkSequence(children).fork)
    const first = client.call('git.resolve', params)

    client.setReplay('git.resolve', params)
    children[0].exit(1)
    await expect(first).rejects.toThrow()

    void client.call('git.resolve', params)
    await Promise.resolve()

    // Only the replay was sent. The call waits.
    expect(children[1].sent).toHaveLength(1)

    children[1].reply({ type: 'res', id: (children[1].sent[0] as Req).id, ok: true, value: null })
    await Promise.resolve()
    await Promise.resolve()

    expect(children[1].sent).toHaveLength(2)
  })

  it('sends the call anyway when the replay fails', async () => {
    const children = [fakeChild(), fakeChild()]
    const client = createWorkerClient(forkSequence(children).fork)
    const first = client.call('git.resolve', params)

    client.setReplay('git.resolve', params)
    children[0].exit(1)
    await expect(first).rejects.toThrow()

    void client.call('git.resolve', params)
    children[1].reply({ type: 'res', id: (children[1].sent[0] as Req).id, ok: false, error: 'bad' })
    await Promise.resolve()
    await Promise.resolve()

    expect(children[1].sent).toHaveLength(2)
  })

  it('rejects a held call when the worker exits during the replay', async () => {
    const children = [fakeChild(), fakeChild()]
    const client = createWorkerClient(forkSequence(children).fork)
    const first = client.call('git.resolve', params)

    client.setReplay('git.resolve', params)
    children[0].exit(1)
    await expect(first).rejects.toThrow()

    const held = client.call('git.resolve', params)

    children[1].exit(9)

    await expect(held).rejects.toThrow('Git worker exited')
  })

  it('forwards worker events to listeners until unsubscribed', () => {
    const child = fakeChild()
    const client = createWorkerClient(() => child)
    const listener = vi.fn()
    const off = client.onEvent('ping', listener)

    void client.call('git.resolve', params)
    child.reply({ type: 'event', name: 'ping', payload: 1 })
    child.reply({ type: 'event', name: 'other', payload: 2 })
    off()
    child.reply({ type: 'event', name: 'ping', payload: 3 })

    expect(listener).toHaveBeenCalledTimes(1)
    expect(listener).toHaveBeenCalledWith(1)
  })

  it('sends cancel when the signal aborts', () => {
    const child = fakeChild()
    const client = createWorkerClient(() => child)
    const controller = new AbortController()

    void client.call('git.resolve', params, controller.signal)
    controller.abort()

    expect(child.sent[1]).toEqual({ type: 'cancel', id: (child.sent[0] as Req).id })
  })
})
