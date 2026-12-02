/*
* Author: Jamius Siam
* Since: 03/12/2026
*/

import { describe, expect, it, vi } from 'vitest'
import type { GitResolution } from '@shared/git-types'
import type { WorkerOutbound } from '@shared/ipc'
import { createRouter, type Handlers, type RouterPort } from '../../src/worker/router'

type FakePort = RouterPort & {
  sent: WorkerOutbound[]
  receive(data: unknown): void
}

function fakePort(): FakePort {
  let listener: (event: { data: unknown }) => void = () => undefined
  const sent: WorkerOutbound[] = []

  return {
    sent,
    postMessage: (message) => {
      sent.push(message)
    },
    on: (_event, l) => {
      listener = l
    },
    receive: (data) => listener({ data })
  }
}

/** These tests use only `git.resolve`. The other methods are not called. */
function only(handlers: Pick<Handlers, 'git.resolve'>): Handlers {
  return handlers as Handlers
}

const resolution: GitResolution = { ok: false, minVersion: '2.35.0', attempts: [] }
const params = { customPath: null, bundledPath: null }

async function settle(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0))
}

describe('createRouter', () => {
  it('answers a request with the handler result', async () => {
    const port = fakePort()

    createRouter(only({ 'git.resolve': async () => resolution }), port)
    port.receive({ type: 'req', id: 7, method: 'git.resolve', params })
    await settle()

    expect(port.sent).toEqual([{ type: 'res', id: 7, ok: true, value: resolution }])
  })

  it('passes params to the handler', async () => {
    const port = fakePort()
    const handler = vi.fn(async () => resolution)

    createRouter(only({ 'git.resolve': handler }), port)
    port.receive({ type: 'req', id: 1, method: 'git.resolve', params })
    await settle()

    expect(handler).toHaveBeenCalledWith(params, expect.any(AbortSignal))
  })

  it('turns a handler throw into an error response', async () => {
    const port = fakePort()

    createRouter(
      only({
        'git.resolve': async () => {
          throw new Error('boom')
        }
      }),
      port
    )
    port.receive({ type: 'req', id: 2, method: 'git.resolve', params })
    await settle()

    expect(port.sent).toEqual([{ type: 'res', id: 2, ok: false, error: 'boom' }])
  })

  it('answers an unknown method with an error', async () => {
    const port = fakePort()

    createRouter(only({ 'git.resolve': async () => resolution }), port)
    port.receive({ type: 'req', id: 3, method: 'nope', params: null })
    port.receive({ type: 'req', id: 4, method: 'toString', params: null })
    await settle()

    expect(port.sent).toEqual([
      { type: 'res', id: 3, ok: false, error: 'Unknown method: nope' },
      { type: 'res', id: 4, ok: false, error: 'Unknown method: toString' }
    ])
  })

  it('aborts the signal on cancel', async () => {
    const port = fakePort()
    let signal: AbortSignal | undefined
    const handlers = only({
      'git.resolve': (_params, s) => {
        signal = s

        return new Promise((_resolve, reject) => {
          s.addEventListener('abort', () => reject(new Error('aborted')))
        })
      }
    })

    createRouter(handlers, port)
    port.receive({ type: 'req', id: 5, method: 'git.resolve', params })
    await settle()
    expect(signal?.aborted).toBe(false)

    port.receive({ type: 'cancel', id: 5 })
    await settle()

    expect(signal?.aborted).toBe(true)
    expect(port.sent).toEqual([{ type: 'res', id: 5, ok: false, error: 'aborted' }])
  })

  it('ignores a malformed message without crashing', async () => {
    const port = fakePort()
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined)

    createRouter(only({ 'git.resolve': async () => resolution }), port)
    port.receive('garbage')
    port.receive({ type: 'req' })
    await settle()

    expect(port.sent).toEqual([])
    expect(error).toHaveBeenCalledTimes(2)
    error.mockRestore()
  })

  it('emits events', () => {
    const port = fakePort()
    const router = createRouter(only({ 'git.resolve': async () => resolution }), port)

    router.emit('ping', { n: 1 })

    expect(port.sent).toEqual([{ type: 'event', name: 'ping', payload: { n: 1 } }])
  })
})
