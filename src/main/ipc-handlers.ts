/*
* Author: Jamius Siam
* Since: 03/12/2026
*/

import { ipcMain, type IpcMainInvokeEvent } from 'electron'
import type { Commands } from '@shared/ipc'
import type { Storage } from './storage'
import type { WorkerClient } from './worker-client'

export type CommandHandlers = {
  [K in keyof Commands]: (req: Commands[K]['req']) => Promise<Commands[K]['res']>
}

export type HandlerDeps = {
  worker: WorkerClient
  storage: Storage
  /** Bundled git path, or `null` on platforms without a bundled git. */
  bundledGitPath: string | null
  /** Native file dialog. `null` means canceled. */
  pickGitExecutable: () => Promise<string | null>
}

export function createCommandHandlers(deps: HandlerDeps): CommandHandlers {
  const { worker, storage, bundledGitPath, pickGitExecutable } = deps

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

    'git.chooseExe': async () => {
      const picked = await pickGitExecutable()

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
    }
  }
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

        return handlers[channel](req)
      }
    )
  }
}
