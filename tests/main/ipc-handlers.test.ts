/*
* Author: Jamius Siam
* Since: 03/12/2026
*/

import { describe, expect, it, vi } from 'vitest'
import type { GitResolution } from '@shared/git-types'
import type { WorkerClient } from '../../src/main/worker-client'
import type { AppSettings, Storage } from '../../src/main/storage'

const handle = vi.hoisted(() => vi.fn())

vi.mock('electron', () => ({ ipcMain: { handle } }))

import { createCommandHandlers, registerIpc } from '../../src/main/ipc-handlers'

const BUNDLED = 'C:\\app\\resources\\git\\cmd\\git.exe'

const okCustom: GitResolution = { ok: true, exe: 'C:\\g\\git.exe', version: '2.47.0', source: 'custom' }
const failed: GitResolution = {
  ok: false,
  minVersion: '2.35.0',
  attempts: [{ source: 'custom', path: 'C:\\notepad.exe', problem: 'Not a git executable' }]
}

function memoryStorage(gitPath: string | null = null): Storage & { updates: number } {
  let settings: AppSettings = {
    gitPath,
    recentRepos: [],
    session: { openTabs: [], activeTab: null }
  }
  const storage = {
    updates: 0,
    get: () => settings,
    update: async (change: (s: AppSettings) => AppSettings) => {
      storage.updates++
      settings = change(settings)
    }
  }

  return storage
}

function fakeWorker(result: GitResolution): WorkerClient & { call: ReturnType<typeof vi.fn> } {
  return {
    call: vi.fn(async () => result),
    onEvent: () => () => undefined,
    setReplay: vi.fn()
  } as never
}

describe('git.resolve', () => {
  it('asks the worker with the saved path and the bundled path', async () => {
    const worker = fakeWorker(okCustom)
    const handlers = createCommandHandlers({
      worker,
      storage: memoryStorage('C:\\saved\\git.exe'),
      bundledGitPath: BUNDLED,
      pickGitExecutable: async () => null
    })

    await expect(handlers['git.resolve']()).resolves.toEqual(okCustom)
    expect(worker.call).toHaveBeenCalledWith('git.resolve', {
      customPath: 'C:\\saved\\git.exe',
      bundledPath: BUNDLED
    })
    expect(worker.setReplay).toHaveBeenCalledWith('git.resolve', {
      customPath: 'C:\\saved\\git.exe',
      bundledPath: BUNDLED
    })
  })
})

describe('git.chooseExe', () => {
  it('persists a valid pick', async () => {
    const storage = memoryStorage()
    const worker = fakeWorker(okCustom)
    const handlers = createCommandHandlers({
      worker,
      storage,
      bundledGitPath: null,
      pickGitExecutable: async () => 'C:\\g\\git.exe'
    })

    await expect(handlers['git.chooseExe']()).resolves.toEqual(okCustom)
    expect(worker.call).toHaveBeenCalledWith('git.resolve', {
      customPath: 'C:\\g\\git.exe',
      bundledPath: null
    })
    expect(storage.get().gitPath).toBe('C:\\g\\git.exe')
    expect(worker.setReplay).toHaveBeenLastCalledWith('git.resolve', {
      customPath: 'C:\\g\\git.exe',
      bundledPath: null
    })
  })

  it('does not persist an invalid pick and returns the attempts', async () => {
    const storage = memoryStorage('C:\\saved\\git.exe')
    const worker = fakeWorker(failed)
    const handlers = createCommandHandlers({
      worker,
      storage,
      bundledGitPath: null,
      pickGitExecutable: async () => 'C:\\notepad.exe'
    })

    await expect(handlers['git.chooseExe']()).resolves.toEqual(failed)
    expect(storage.updates).toBe(0)
    expect(storage.get().gitPath).toBe('C:\\saved\\git.exe')
    // A new worker must get the saved path, not the unsaved pick.
    expect(worker.setReplay).toHaveBeenLastCalledWith('git.resolve', {
      customPath: 'C:\\saved\\git.exe',
      bundledPath: null
    })
  })

  it('does not persist a pick when another source won', async () => {
    const storage = memoryStorage()
    const system: GitResolution = { ok: true, exe: 'git', version: '2.47.0', source: 'system' }
    const handlers = createCommandHandlers({
      worker: fakeWorker(system),
      storage,
      bundledGitPath: null,
      pickGitExecutable: async () => 'C:\\notepad.exe'
    })

    await handlers['git.chooseExe']()

    expect(storage.updates).toBe(0)
  })

  it('returns null and does nothing when the dialog is canceled', async () => {
    const storage = memoryStorage()
    const worker = fakeWorker(okCustom)
    const handlers = createCommandHandlers({
      worker,
      storage,
      bundledGitPath: null,
      pickGitExecutable: async () => null
    })

    await expect(handlers['git.chooseExe']()).resolves.toBeNull()
    expect(worker.call).not.toHaveBeenCalled()
    expect(storage.updates).toBe(0)
  })
})

describe('registerIpc', () => {
  const APP_URL = 'file:///C:/app/out/renderer/index.html'
  const mainFrame = { url: APP_URL }

  function setup(): ReturnType<typeof fakeWorker> {
    const worker = fakeWorker(okCustom)
    const handlers = createCommandHandlers({
      worker,
      storage: memoryStorage(),
      bundledGitPath: null,
      pickGitExecutable: async () => null
    })

    handle.mockClear()
    registerIpc(handlers, APP_URL)

    return worker
  }

  async function invokeResolve(event: unknown): Promise<unknown> {
    const resolve = handle.mock.calls.find(([channel]) => channel === 'git.resolve')?.[1]

    return resolve(event, undefined)
  }

  it('registers one handler per channel', () => {
    setup()

    expect(handle.mock.calls.map(([channel]) => channel).sort()).toEqual(['git.chooseExe', 'git.resolve'])
  })

  it('calls the handler for the top frame of the app page', async () => {
    const worker = setup()

    await expect(
      invokeResolve({ senderFrame: mainFrame, sender: { mainFrame } })
    ).resolves.toEqual(okCustom)
    expect(worker.call).toHaveBeenCalledTimes(1)
  })

  it('rejects a frame with a foreign URL', async () => {
    const worker = setup()
    const frame = { url: 'https://evil.example/' }

    await expect(
      invokeResolve({ senderFrame: frame, sender: { mainFrame: frame } })
    ).rejects.toThrow('untrusted frame')
    expect(worker.call).not.toHaveBeenCalled()
  })

  it('rejects a subframe, even with the app URL', async () => {
    const worker = setup()
    const subframe = { url: APP_URL }

    await expect(
      invokeResolve({ senderFrame: subframe, sender: { mainFrame } })
    ).rejects.toThrow('untrusted frame')
    expect(worker.call).not.toHaveBeenCalled()
  })

  it('rejects a null sender frame', async () => {
    const worker = setup()

    await expect(
      invokeResolve({ senderFrame: null, sender: { mainFrame } })
    ).rejects.toThrow('untrusted frame')
    expect(worker.call).not.toHaveBeenCalled()
  })
})
