/*
* Author: Jamius Siam
* Since: 03/12/2026
*/

import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { TesseraApi } from '@shared/ipc'

const electron = vi.hoisted(() => ({
  contextBridge: { exposeInMainWorld: vi.fn() },
  ipcRenderer: {
    invoke: vi.fn(async () => 'result'),
    on: vi.fn(),
    removeListener: vi.fn()
  }
}))

vi.mock('electron', () => electron)

/** The unknown channels these tests send are not valid keys on purpose. */
type LooseApi = {
  invoke(channel: string): Promise<unknown>
  on(event: string, listener: () => void): () => void
}

let name: string
let api: TesseraApi
let loose: LooseApi

beforeAll(async () => {
  await import('../../src/preload/index')

  const call = electron.contextBridge.exposeInMainWorld.mock.calls[0] as unknown as [string, TesseraApi]

  name = call[0]
  api = call[1]
  loose = api as unknown as LooseApi
})

beforeEach(() => {
  electron.ipcRenderer.invoke.mockClear()
  electron.ipcRenderer.on.mockClear()
})

describe('preload', () => {
  it('exposes the bridge as window.tessera', () => {
    expect(name).toBe('tessera')
  })

  it('forwards a known command', async () => {
    await expect(api.invoke('git.resolve')).resolves.toBe('result')
    expect(electron.ipcRenderer.invoke).toHaveBeenCalledWith('git.resolve')
  })

  it('forwards the arguments of a repo command', async () => {
    await api.invoke('repo.open', { path: 'C:/repo' })

    expect(electron.ipcRenderer.invoke).toHaveBeenCalledWith('repo.open', { path: 'C:/repo' })
  })

  it('delivers git.console payloads without the Electron event and unsubscribes', () => {
    const listener = vi.fn()
    const off = api.on('git.console', listener)
    const wrapped = electron.ipcRenderer.on.mock.calls[0] as unknown as [string, (event: unknown, payload: unknown) => void]

    expect(wrapped[0]).toBe('git.console')

    wrapped[1]({ sender: 'internal' }, { kind: 'start' })
    expect(listener).toHaveBeenCalledWith({ kind: 'start' })

    off()
    expect(electron.ipcRenderer.removeListener).toHaveBeenCalledWith('git.console', wrapped[1])
  })

  it.each(['app.quit', 'toString', '__proto__', 'constructor'])('blocks the unknown channel %s', (channel) => {
    expect(() => loose.invoke(channel)).toThrow('Blocked IPC channel')
    expect(electron.ipcRenderer.invoke).not.toHaveBeenCalled()
  })

  it('blocks an unknown event', () => {
    expect(() => loose.on('anything', () => undefined)).toThrow('Blocked IPC channel')
    expect(electron.ipcRenderer.on).not.toHaveBeenCalled()
  })
})
