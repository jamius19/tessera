/*
* Author: Jamius Siam
* Since: 02/12/2026
*/

import { contextBridge, ipcRenderer } from 'electron'
import { COMMAND_CHANNELS, EVENT_CHANNELS, type TesseraApi } from '@shared/ipc'

const api: TesseraApi = {
  invoke: (channel, ...args) => {
    if (!Object.hasOwn(COMMAND_CHANNELS, channel)) {
      throw new Error(`Blocked IPC channel: ${channel}`)
    }

    return ipcRenderer.invoke(channel, ...args)
  },

  on: (event, listener) => {
    if (!Object.hasOwn(EVENT_CHANNELS, event)) {
      throw new Error(`Blocked IPC channel: ${event}`)
    }

    const wrapped = (
      _event: Electron.IpcRendererEvent,
      payload: unknown
    ): void => listener(payload as never)

    ipcRenderer.on(event, wrapped)

    return () => {
      ipcRenderer.removeListener(event, wrapped)
    }
  }
}

contextBridge.exposeInMainWorld('tessera', api)
