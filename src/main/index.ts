/*
* Author: Jamius Siam
* Since: 02/12/2026
*/

import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { app, BrowserWindow, dialog, utilityProcess } from 'electron'
import workerPath from '../worker/index?modulePath'
import {
  createCommandHandlers,
  forwardConsoleEvents,
  registerIpc
} from './ipc-handlers'
import { createStorage } from './storage'
import { createMainWindow } from './windows'
import { createWorkerClient } from './worker-client'

function bundledGitPath(): string | null {
  if (process.platform !== 'win32') {
    return null
  }

  const resources = app.isPackaged
    ? process.resourcesPath
    : join(app.getAppPath(), 'resources')

  return join(resources, 'git', 'cmd', 'git.exe')
}

/** Shows a native dialog on top of `window`. `null` means canceled. */
async function pick(
  window: BrowserWindow | null,
  options: Electron.OpenDialogOptions
): Promise<string | null> {
  const result = window
    ? await dialog.showOpenDialog(window, options)
    : await dialog.showOpenDialog(options)

  return result.canceled ? null : (result.filePaths[0] ?? null)
}

function pickGitExecutable(window: BrowserWindow | null): Promise<string | null> {
  return pick(
    window,
    {
      title: 'Choose git executable',
      properties: ['openFile'],
      filters: process.platform === 'win32'
        ? [{ name: 'Git', extensions: ['exe'] }]
        : []
    }
  )
}

function pickFolder(window: BrowserWindow | null): Promise<string | null> {
  return pick(
    window,
    {
      title: 'Open repository',
      properties: ['openDirectory']
    }
  )
}

app.whenReady().then(() => {
  const storage = createStorage(join(app.getPath('userData'), 'settings.json'))
  const worker = createWorkerClient(() =>
    utilityProcess.fork(
      workerPath,
      [],
      {
        serviceName: 'tessera-git',
        stdio: 'pipe'
      }
    )
  )

  // Same page that `createMainWindow` loads.
  const appUrl = process.env.ELECTRON_RENDERER_URL
    ?? pathToFileURL(join(__dirname, '../renderer/index.html')).href

  registerIpc(
    createCommandHandlers({
      worker,
      storage,
      bundledGitPath: bundledGitPath(),
      pickGitExecutable,
      pickFolder
    }),
    appUrl
  )
  forwardConsoleEvents(worker)

  // Let pending settings writes end before the process exits.
  let flushing = false

  app.on('before-quit', (event) => {
    event.preventDefault()

    if (flushing) {
      return
    }

    flushing = true
    void storage.flush().finally(() => app.exit())
  })

  createMainWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow()
    }
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})
