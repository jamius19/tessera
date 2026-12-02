/*
* Author: Jamius Siam
* Since: 03/12/2026
*/

import type {
  WorkerInbound,
  WorkerMethods,
  WorkerOutbound
} from '@shared/ipc'

export type Handlers = {
  [K in keyof WorkerMethods]: (
    params: WorkerMethods[K]['params'],
    signal: AbortSignal
  ) => Promise<WorkerMethods[K]['result']>
}

/** The part of `process.parentPort` the router needs. */
export type RouterPort = {
  postMessage(message: WorkerOutbound): void
  on(event: 'message', listener: (event: { data: unknown }) => void): unknown
}

function isInbound(message: unknown): message is WorkerInbound {
  if (typeof message !== 'object' || message === null) {
    return false
  }

  const { type, id } = message as Record<string, unknown>

  return (type === 'req' || type === 'cancel') && typeof id === 'number'
}

/**
 * Routes `req` messages to handlers and answers with `res` messages.
 * A failing handler becomes an error response. It never crashes the worker.
 */
export function createRouter(
  handlers: Handlers,
  port: RouterPort
): { emit(name: string, payload: unknown): void } {
  const controllers = new Map<number, AbortController>()

  async function run(id: number, method: string, params: unknown): Promise<void> {
    if (!Object.hasOwn(handlers, method)) {
      port.postMessage({ type: 'res', id, ok: false, error: `Unknown method: ${method}` })
      return
    }

    const handler = handlers[method as keyof Handlers] as (
      params: unknown,
      signal: AbortSignal
    ) => Promise<unknown>
    const controller = new AbortController()

    controllers.set(id, controller)

    try {
      const value = await handler(params, controller.signal)

      port.postMessage({ type: 'res', id, ok: true, value })
    } catch (error) {
      port.postMessage({
        type: 'res',
        id,
        ok: false,
        error: error instanceof Error ? error.message : String(error)
      })
    } finally {
      controllers.delete(id)
    }
  }

  port.on('message', ({ data }) => {
    if (!isInbound(data)) {
      console.error('Worker received an unknown message', data)
      return
    }

    if (data.type === 'cancel') {
      controllers.get(data.id)?.abort()
    } else {
      void run(data.id, data.method, data.params)
    }
  })

  return {
    emit: (name, payload) => port.postMessage({ type: 'event', name, payload })
  }
}
