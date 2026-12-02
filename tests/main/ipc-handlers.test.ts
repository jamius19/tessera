/*
* Author: Jamius Siam
* Since: 03/12/2026
*/

import { describe, expect, it, vi } from 'vitest'
import type { GitResolution } from '@shared/git-types'
import type { WorkerClient } from '../../src/main/worker-client'
import type { AppSettings, Storage } from '../../src/main/storage'

const electron = vi.hoisted(() => ({
  handle: vi.fn(),
  fromWebContents: vi.fn(() => null as unknown),
  getAllWindows: vi.fn(() => [] as unknown[])
}))
const { handle } = electron

vi.mock('electron', () => ({
  ipcMain: { handle: electron.handle },
  BrowserWindow: {
    fromWebContents: electron.fromWebContents,
    getAllWindows: electron.getAllWindows
  }
}))

import {
  createCommandHandlers,
  forwardConsoleEvents,
  registerIpc
} from '../../src/main/ipc-handlers'

const NO_WINDOW = { window: null }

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
      pickGitExecutable: async () => null,
      pickFolder: async () => null
    })

    await expect(handlers['git.resolve'](undefined, NO_WINDOW)).resolves.toEqual(okCustom)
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
      pickGitExecutable: async () => 'C:\\g\\git.exe',
      pickFolder: async () => null
    })

    await expect(handlers['git.chooseExe'](undefined, NO_WINDOW)).resolves.toEqual(okCustom)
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
      pickGitExecutable: async () => 'C:\\notepad.exe',
      pickFolder: async () => null
    })

    await expect(handlers['git.chooseExe'](undefined, NO_WINDOW)).resolves.toEqual(failed)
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
      pickGitExecutable: async () => 'C:\\notepad.exe',
      pickFolder: async () => null
    })

    await handlers['git.chooseExe'](undefined, NO_WINDOW)

    expect(storage.updates).toBe(0)
  })

  it('returns null and does nothing when the dialog is canceled', async () => {
    const storage = memoryStorage()
    const worker = fakeWorker(okCustom)
    const handlers = createCommandHandlers({
      worker,
      storage,
      bundledGitPath: null,
      pickGitExecutable: async () => null,
      pickFolder: async () => null
    })

    await expect(handlers['git.chooseExe'](undefined, NO_WINDOW)).resolves.toBeNull()
    expect(worker.call).not.toHaveBeenCalled()
    expect(storage.updates).toBe(0)
  })
})

describe('repo commands', () => {
  const REPO = 'C:\\work\\repo'

  function setup(options: { pickFolder?: () => Promise<string | null> } = {}) {
    const worker = fakeWorker(okCustom)
    const handlers = createCommandHandlers({
      worker,
      storage: memoryStorage(),
      bundledGitPath: null,
      pickGitExecutable: async () => null,
      pickFolder: options.pickFolder ?? (async () => null)
    })

    return { worker, handlers }
  }

  it('repo.open forwards the path to the worker', async () => {
    const { worker, handlers } = setup()

    await handlers['repo.open']({ path: REPO }, NO_WINDOW)

    expect(worker.call).toHaveBeenCalledWith('repo.open', { path: REPO })
  })

  it('repo.branchStatus forwards the cwd to the worker', async () => {
    const { worker, handlers } = setup()

    await handlers['repo.branchStatus']({ cwd: REPO }, NO_WINDOW)

    expect(worker.call).toHaveBeenCalledWith('repo.branchStatus', { cwd: REPO })
  })

  it.each([
    ['undefined', undefined],
    ['null', null],
    ['no path', {}],
    ['empty path', { path: '' }],
    ['relative path', { path: 'repo' }],
    ['non-string path', { path: 5 }]
  ])('repo.open rejects a bad request (%s)', async (_name, req) => {
    const { worker, handlers } = setup()

    await expect(handlers['repo.open'](req as never, NO_WINDOW)).rejects.toThrow('absolute path')
    expect(worker.call).not.toHaveBeenCalled()
  })

  it.each([
    ['undefined', undefined],
    ['a path field instead of cwd', { path: REPO }],
    ['relative cwd', { cwd: '..' }]
  ])('repo.branchStatus rejects a bad request (%s)', async (_name, req) => {
    const { worker, handlers } = setup()

    await expect(handlers['repo.branchStatus'](req as never, NO_WINDOW)).rejects.toThrow('absolute path')
    expect(worker.call).not.toHaveBeenCalled()
  })

  it('repo.pick opens the folder dialog on the sender window', async () => {
    const pickFolder = vi.fn(async () => REPO)
    const { handlers } = setup({ pickFolder })
    const window = { id: 1 } as never

    await expect(handlers['repo.pick'](undefined, { window })).resolves.toBe(REPO)
    expect(pickFolder).toHaveBeenCalledWith(window)
  })

  it('repo.pick returns null when the dialog is canceled', async () => {
    const { handlers } = setup()

    await expect(handlers['repo.pick'](undefined, NO_WINDOW)).resolves.toBeNull()
  })

  it('git.chooseExe opens the file dialog on the sender window', async () => {
    const pickGitExecutable = vi.fn(async () => null)
    const handlers = createCommandHandlers({
      worker: fakeWorker(okCustom),
      storage: memoryStorage(),
      bundledGitPath: null,
      pickGitExecutable,
      pickFolder: async () => null
    })
    const window = { id: 2 } as never

    await handlers['git.chooseExe'](undefined, { window })

    expect(pickGitExecutable).toHaveBeenCalledWith(window)
  })
})

describe('forwardConsoleEvents', () => {
  it('sends worker console events to every live window', () => {
    let listener: (payload: unknown) => void = () => undefined
    const worker = {
      ...fakeWorker(okCustom),
      onEvent: (name: string, l: (payload: unknown) => void) => {
        if (name === 'git.console') {
          listener = l
        }

        return () => undefined
      }
    }
    const live = { isDestroyed: () => false, webContents: { send: vi.fn() } }
    const dead = { isDestroyed: () => true, webContents: { send: vi.fn() } }

    electron.getAllWindows.mockReturnValue([live, dead])
    forwardConsoleEvents(worker as never)
    listener({ kind: 'start' })

    expect(live.webContents.send).toHaveBeenCalledWith('git.console', { kind: 'start' })
    expect(dead.webContents.send).not.toHaveBeenCalled()
  })

  describe('worker exit', () => {
    const start = { kind: 'start', id: 'a', cwd: 'C:\\r', args: ['status'], startedAt: Date.now() - 50 }
    const end = {
      kind: 'end',
      id: 'a',
      exitCode: 0,
      durationMs: 5,
      stdout: '',
      stderr: '',
      truncated: false,
      canceled: false
    }

    function setup(): { emit(name: string, payload: unknown): void; send: ReturnType<typeof vi.fn> } {
      const listeners = new Map<string, (payload: unknown) => void>()
      const worker = {
        ...fakeWorker(okCustom),
        onEvent: (name: string, l: (payload: unknown) => void) => {
          listeners.set(name, l)

          return () => undefined
        }
      }
      const send = vi.fn()

      electron.getAllWindows.mockReturnValue([{ isDestroyed: () => false, webContents: { send } }])
      forwardConsoleEvents(worker as never)

      return { emit: (name, payload) => listeners.get(name)?.(payload), send }
    }

    it('ends a command that was still running', () => {
      const { emit, send } = setup()

      emit('git.console', start)
      send.mockClear()
      emit('worker.exit', 1)

      expect(send).toHaveBeenCalledTimes(1)
      expect(send).toHaveBeenCalledWith(
        'git.console',
        expect.objectContaining({
          kind: 'end',
          id: 'a',
          exitCode: null,
          stdout: '',
          stderr: '',
          truncated: false,
          canceled: false,
          error: 'Git worker exited'
        })
      )
      expect(send.mock.calls[0][1].durationMs).toBeGreaterThanOrEqual(50)

      send.mockClear()
      emit('worker.exit', 1)

      expect(send).not.toHaveBeenCalled()
    })

    it('sends nothing for a command that already ended', () => {
      const { emit, send } = setup()

      emit('git.console', start)
      emit('git.console', end)
      send.mockClear()
      emit('worker.exit', 1)

      expect(send).not.toHaveBeenCalled()
    })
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
      pickGitExecutable: async () => null,
      pickFolder: async () => null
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

    expect(handle.mock.calls.map(([channel]) => channel).sort()).toEqual([
      'git.chooseExe',
      'git.resolve',
      'repo.branchStatus',
      'repo.open',
      'repo.pick'
    ])
  })

  it('calls the handler for the top frame of the app page', async () => {
    const worker = setup()

    await expect(
      invokeResolve({ senderFrame: mainFrame, sender: { mainFrame } })
    ).resolves.toEqual(okCustom)
    expect(worker.call).toHaveBeenCalledTimes(1)
  })

  it('gives the handler the window of the sender', async () => {
    const window = { id: 3 }
    const pickFolder = vi.fn(async () => null)
    const handlers = createCommandHandlers({
      worker: fakeWorker(okCustom),
      storage: memoryStorage(),
      bundledGitPath: null,
      pickGitExecutable: async () => null,
      pickFolder
    })
    const sender = { mainFrame }

    handle.mockClear()
    registerIpc(handlers, APP_URL)
    electron.fromWebContents.mockReturnValue(window)

    const pick = handle.mock.calls.find(([channel]) => channel === 'repo.pick')?.[1]

    await pick({ senderFrame: mainFrame, sender }, undefined)

    expect(electron.fromWebContents).toHaveBeenCalledWith(sender)
    expect(pickFolder).toHaveBeenCalledWith(window)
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
