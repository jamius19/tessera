/*
* Author: Jamius Siam
* Since: 03/12/2026
*/

import { beforeEach, describe, expect, it, vi } from 'vitest'

type Listener = (...args: never[]) => unknown

const created = vi.hoisted(() => ({
  options: undefined as Record<string, unknown> | undefined,
  openHandler: undefined as (() => { action: string }) | undefined,
  webContentsListeners: new Map<string, Listener>()
}))

vi.mock('electron', () => ({
  BrowserWindow: class {
    webContents = {
      setWindowOpenHandler: (handler: () => { action: string }) => {
        created.openHandler = handler
      },
      on: (event: string, listener: Listener) => {
        created.webContentsListeners.set(event, listener)
      }
    }

    constructor(options: Record<string, unknown>) {
      created.options = options
    }

    once(): void {}
    loadURL(): Promise<void> {
      return Promise.resolve()
    }
    loadFile(): Promise<void> {
      return Promise.resolve()
    }
  }
}))

import { createMainWindow } from '../../src/main/windows'

beforeEach(() => {
  created.options = undefined
  created.openHandler = undefined
  created.webContentsListeners.clear()
  createMainWindow()
})

describe('createMainWindow security settings', () => {
  it('isolates the renderer', () => {
    expect(created.options?.webPreferences).toMatchObject({
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false
    })
  })

  it('denies window.open', () => {
    expect(created.openHandler?.()).toEqual({ action: 'deny' })
  })

  it('blocks navigation', () => {
    const preventDefault = vi.fn()

    ;(created.webContentsListeners.get('will-navigate') as Listener)({ preventDefault } as never)

    expect(preventDefault).toHaveBeenCalled()
  })
})
