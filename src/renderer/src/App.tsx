/*
* Author: Jamius Siam
* Since: 02/12/2026
*/

import { useEffect } from 'react'
import GitErrorScreen from '@renderer/components/shell/GitErrorScreen'
import Layout from '@renderer/components/shell/Layout'
import Notices from '@renderer/components/shell/Notices'
import RepoView from '@renderer/components/shell/RepoView'
import StatusBar from '@renderer/components/shell/StatusBar'
import TabBar from '@renderer/components/shell/TabBar'
import WelcomeView from '@renderer/components/shell/WelcomeView'
import { useShortcuts } from '@renderer/lib/shortcuts'
import { useAppStore } from '@renderer/stores/app-store'
import { useConsoleStore } from '@renderer/stores/console-store'
import { useReposStore } from '@renderer/stores/repos-store'

function Message({ text }: { text: string }): React.JSX.Element {
  return <div className="flex h-full items-center justify-center text-fg-muted">{text}</div>
}

export default function App(): React.JSX.Element {
  const status = useAppStore((state) => state.status)
  const activeTab = useReposStore((state) => state.activeTab)
  const restored = useReposStore((state) => state.restored)
  const ready = status === 'ready'

  useShortcuts()

  useEffect(() => {
    void useAppStore.getState().init()

    // Subscribe at start, so the history is complete while the drawer is closed.
    return useConsoleStore.getState().listen()
  }, [])

  // Once git is known, bring back the saved tabs.
  useEffect(() => {
    if (ready) {
      void useReposStore.getState().restore()
    }
  }, [ready])

  // D16: refresh the active tab on window focus.
  useEffect(() => {
    if (!ready) {
      return
    }

    const onFocus = (): void => {
      const { activeTab: current, refresh } = useReposStore.getState()

      if (current !== null) {
        void refresh(current)
      }
    }

    window.addEventListener('focus', onFocus)

    return () => window.removeEventListener('focus', onFocus)
  }, [ready])

  if (status === 'git-error') {
    return <GitErrorScreen />
  }

  let content: React.JSX.Element

  if (status === 'loading') {
    content = <Message text="Checking git…" />
  } else if (!restored) {
    content = <Message text="Restoring session…" />
  } else if (activeTab === null) {
    content = <WelcomeView />
  } else {
    content = <RepoView />
  }

  return (
    <div className="flex h-full flex-col">
      {ready && <TabBar />}
      <Notices />
      <main className="min-h-0 flex-1">
        <Layout>{content}</Layout>
      </main>
      {ready && <StatusBar />}
    </div>
  )
}
