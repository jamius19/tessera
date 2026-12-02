/*
* Author: Jamius Siam
* Since: 03/12/2026
*/

import { isAbsolute } from 'node:path'
import { BrowserWindow, ipcMain, type IpcMainInvokeEvent } from 'electron'
import type { ConsoleEvent } from '@shared/git-types'
import type { Commands } from '@shared/ipc'
import type { Storage } from './storage'
import type { WorkerClient } from './worker-client'

/** Who sent the request. Dialogs open on top of this window. */
export type HandlerContext = {
  window: BrowserWindow | null
}

export type CommandHandlers = {
  [K in keyof Commands]: (
    req: Commands[K]['req'],
    context: HandlerContext
  ) => Promise<Commands[K]['res']>
}

export type HandlerDeps = {
  worker: WorkerClient
  storage: Storage
  /** Bundled git path, or `null` on platforms without a bundled git. */
  bundledGitPath: string | null
  /** Native file dialog. `null` means canceled. */
  pickGitExecutable: (window: BrowserWindow | null) => Promise<string | null>
  /** Native folder dialog. `null` means canceled. */
  pickFolder: (window: BrowserWindow | null) => Promise<string | null>
}

/** The renderer is not trusted to send well-formed requests. */
function absolutePath(req: unknown, field: string): string {
  const value = typeof req === 'object' && req !== null
    ? (req as Record<string, unknown>)[field]
    : undefined

  if (typeof value !== 'string' || value === '' || !isAbsolute(value)) {
    throw new Error(`Invalid request: "${field}" must be an absolute path`)
  }

  return value
}

export function createCommandHandlers(deps: HandlerDeps): CommandHandlers {
  const { worker, storage, bundledGitPath, pickGitExecutable, pickFolder } = deps

  function resolve(customPath: string | null) {
    return worker.call('git.resolve', { customPath, bundledPath: bundledGitPath })
  }

  // A new worker must get the saved setting, not an unsaved pick.
  function rememberForRespawn(): void {
    worker.setReplay(
      'git.resolve',
      {
        customPath: storage.get().gitPath,
        bundledPath: bundledGitPath
      }
    )
  }

  return {
    'git.resolve': async () => {
      const resolution = await resolve(storage.get().gitPath)

      rememberForRespawn()

      return resolution
    },

    'git.chooseExe': async (_req, { window }) => {
      const picked = await pickGitExecutable(window)

      if (picked === null) {
        return null
      }

      const resolution = await resolve(picked)

      // Save only a pick that works by itself. A bad pick must not be kept.
      if (resolution.ok && resolution.source === 'custom') {
        await storage.update((settings) => ({ ...settings, gitPath: picked }))
      }

      rememberForRespawn()

      return resolution
    },

    'repo.pick': (_req, { window }) => pickFolder(window),

    'repo.open': async (req) =>
      worker.call('repo.open', { path: absolutePath(req, 'path') }),

    'repo.branchStatus': async (req) =>
      worker.call('repo.branchStatus', { cwd: absolutePath(req, 'cwd') })
  }
}

function sendToWindows(channel: string, payload: unknown): void {
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed()) {
      window.webContents.send(channel, payload)
    }
  }
}

/**
 * Sends worker console events to every window. When the worker exits, a
 * command that never ended gets a synthetic `end`, so no row stays "running".
 */
export function forwardConsoleEvents(worker: WorkerClient): void {
  // Commands that have started and not ended: id to start time.
  const open = new Map<string, number>()

  worker.onEvent('git.console', (payload) => {
    const event = payload as ConsoleEvent

    if (event.kind === 'start') {
      open.set(event.id, event.startedAt)
    } else if (event.kind === 'end') {
      open.delete(event.id)
    }

    sendToWindows('git.console', payload)
  })

  worker.onEvent('worker.exit', () => {
    for (const [id, startedAt] of open) {
      const end: ConsoleEvent = {
        kind: 'end',
        id,
        exitCode: null,
        durationMs: Date.now() - startedAt,
        stdout: '',
        stderr: '',
        truncated: false,
        canceled: false,
        error: 'Git worker exited'
      }

      sendToWindows('git.console', end)
    }

    open.clear()
  })
}

/**
 * Only the top frame of our own page may call commands. `appUrl` is a prefix
 * (dev server URL or the `file:` URL of index.html): `URL.origin` is `"null"` for `file:`.
 */
function assertTrustedSender(event: IpcMainInvokeEvent, appUrl: string): void {
  const frame = event.senderFrame

  if (frame === null || frame !== event.sender.mainFrame || !frame.url.startsWith(appUrl)) {
    throw new Error('Blocked IPC call from an untrusted frame')
  }
}

export function registerIpc(handlers: CommandHandlers, appUrl: string): void {
  for (const channel of Object.keys(handlers) as (keyof Commands)[]) {
    ipcMain.handle(
      channel,
      (event, req) => {
        assertTrustedSender(event, appUrl)

        return handlers[channel](
          req,
          { window: BrowserWindow.fromWebContents(event.sender) }
        )
      }
    )
  }
}
