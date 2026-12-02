/*
* Author: Jamius Siam
* Since: 03/12/2026
*/

import { useEffect } from 'react'
import { useReposStore } from '@renderer/stores/repos-store'

/**
 * Global shortcuts. `preventDefault` stops the browser and the menu: Electron's
 * default menu binds Ctrl+W to "Close Window", and the window must stay open.
 */
export function useShortcuts(): void {
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent): void {
      if (!event.ctrlKey || event.shiftKey || event.altKey || event.metaKey) {
        return
      }

      // Held key: block the menu accelerator, but do not repeat the action.
      if (event.repeat) {
        event.preventDefault()

        return
      }

      const { activeTab, pickAndOpen, closeTab } = useReposStore.getState()

      // Latin layouts (also Dvorak) match by character. Other layouts (e.g. Russian)
      // fall back to the physical key, because the menu accelerator uses the physical key.
      const key = /^[a-z]$/i.test(event.key)
        ? event.key.toLowerCase()
        : event.code.replace(/^Key/, '').toLowerCase()

      switch (key) {
        case 'o':
          event.preventDefault()
          void pickAndOpen()
          break
        case 'w':
          // No-op on the Welcome page, but still blocked from closing the window.
          event.preventDefault()

          if (activeTab !== null) {
            closeTab(activeTab)
          }

          break
      }
    }

    window.addEventListener('keydown', onKeyDown)

    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])
}
