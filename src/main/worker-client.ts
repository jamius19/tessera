/*
* Author: Jamius Siam
* Since: 03/12/2026
*/

import type {
  WorkerInbound,
  WorkerMethods,
  WorkerOutbound
} from '@shared/ipc'

type Output = { on(event: 'data', listener: (chunk: Buffer) => void): unknown }

/** The part of Electron's `UtilityProcess` the client needs. Tests use a fake. */
export type WorkerChild = {
  stdout: Output | null
  stderr: Output | null
  postMessage(message: WorkerInbound): void
  on(event: 'message', listener: (message: WorkerOutbound) => void): unknown
  on(event: 'exit', listener: (code: number) => void): unknown
}

export type WorkerClient = {
  call<K extends keyof WorkerMethods>(
    method: K,
    params: WorkerMethods[K]['params'],
    signal?: AbortSignal
  ): Promise<WorkerMethods[K]['result']>
  onEvent(name: string, listener: (payload: unknown) => void): () => void
  /** Send this request first after every (re)fork, so a new worker gets the same state. */
  setReplay<K extends keyof WorkerMethods>(
    method: K,
    params: WorkerMethods[K]['params']
  ): void
}

type Pending = {
  resolve(value: unknown): void
  reject(error: Error): void
}

/**
 * Talks to the worker process. The worker forks on the first call. When it
 * exits, pending calls reject and the next call forks a new one.
 */
export function createWorkerClient(fork: () => WorkerChild): WorkerClient {
  const pending = new Map<number, Pending>()
  const listeners = new Map<string, Set<(payload: unknown) => void>>()
  let child: WorkerChild | null = null
  let nextId = 1
  let replay: { method: string; params: unknown } | null = null
  // Set while the replay of a new worker runs. Calls wait for it.
  let replaying: Promise<void> | null = null

  function send(
    target: WorkerChild,
    method: string,
    params: unknown,
    handlers: Pending
  ): number {
    const id = nextId++

    pending.set(id, handlers)
    target.postMessage({ type: 'req', id, method, params })

    return id
  }

  function start(): WorkerChild {
    const started = fork()

    child = started

    for (const [stream, log] of [
      [started.stdout, console.log],
      [started.stderr, console.error]
    ] as const) {
      stream?.on('data', (chunk) => log('[worker]', String(chunk).trimEnd()))
    }

    started.on('message', (message) => {
      if (message.type === 'event') {
        listeners.get(message.name)?.forEach((listener) => listener(message.payload))
        return
      }

      const entry = pending.get(message.id)

      pending.delete(message.id)

      if (message.ok) {
        entry?.resolve(message.value)
      } else {
        entry?.reject(new Error(message.error))
      }
    })

    started.on('exit', (code) => {
      console.error(`[worker] exited with code ${code}`)

      if (child === started) {
        child = null
      }

      for (const entry of pending.values()) {
        entry.reject(new Error(`Git worker exited with code ${code}`))
      }

      pending.clear()
      listeners.get('worker.exit')?.forEach((listener) => listener(code))
    })

    console.log('[worker] started')

    const saved = replay

    if (saved) {
      const gate = new Promise<void>((done) => {
        send(
          started,
          saved.method,
          saved.params,
          {
            resolve: () => done(),
            reject: (error) => {
              console.error('[worker] replay failed:', error.message)
              done()
            }
          }
        )
      })

      replaying = gate
      void gate.then(() => {
        if (replaying === gate) {
          replaying = null
        }
      })
    }

    return started
  }

  return {
    call(method, params, signal) {
      const target = child ?? start()
      const gate = replaying

      function dispatch(): Promise<never> {
        return new Promise((resolve, reject) => {
          // The worker may have exited while we waited for the replay.
          if (child !== target) {
            reject(new Error('Git worker exited'))
            return
          }

          const id = send(
            target,
            method,
            params,
            {
              resolve: (value) => resolve(value as never),
              reject
            }
          )

          const cancel = (): void => {
            if (pending.has(id)) {
              target.postMessage({ type: 'cancel', id })
            }
          }

          if (signal?.aborted) {
            cancel()
          } else {
            signal?.addEventListener('abort', cancel, { once: true })
          }
        })
      }

      return gate ? gate.then(dispatch) : dispatch()
    },

    onEvent(name, listener) {
      const set = listeners.get(name) ?? new Set()

      set.add(listener)
      listeners.set(name, set)

      return () => {
        set.delete(listener)
      }
    },

    setReplay(method, params) {
      replay = { method, params }
    }
  }
}
