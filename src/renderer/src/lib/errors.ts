/*
* Author: Jamius Siam
* Since: 03/12/2026
*/

/** Electron wraps errors from `ipcRenderer.invoke` in this prefix. */
const REMOTE_PREFIX = /^Error invoking remote method '[^']*': (?:Error: )?/

/** Text for a banner: the message of an unexpected failure, without Electron's prefix. */
export function errorMessage(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error)

  return text.replace(REMOTE_PREFIX, '')
}
