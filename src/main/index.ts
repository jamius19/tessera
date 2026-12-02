/*
* Author: Jamius Siam
* Since: 02/12/2026
*/

import { app, BrowserWindow } from 'electron'
import { createMainWindow } from './windows'

app.whenReady().then(() => {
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
