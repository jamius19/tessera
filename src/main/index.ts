/*
* Author: Jamius Siam
* Since: 02/12/2026
*/

import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { app, BrowserWindow, dialog, utilityProcess } from 'electron'
import workerPath from '../worker/index?modulePath'
import { createCommandHandlers, registerIpc } from './ipc-handlers'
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

async function pickGitExecutable(): Promise<string | null> {
  const options: Electron.OpenDialogOptions = {
    title: 'Choose git executable',
    properties: ['openFile'],
    filters: process.platform === 'win32'
      ? [{ name: 'Git', extensions: ['exe'] }]
      : []
  }
  const parent = BrowserWindow.getFocusedWindow()
  const result = parent
    ? await dialog.showOpenDialog(parent, options)
    : await dialog.showOpenDialog(options)

  return result.canceled ? null : (result.filePaths[0] ?? null)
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
      pickGitExecutable
    }),
    appUrl
  )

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
