/*
* Author: Jamius Siam
* Since: 03/12/2026
*/

import { Group, Panel } from 'react-resizable-panels'
import ConsoleDrawer from '@renderer/components/console/ConsoleDrawer'
import { useConsoleStore } from '@renderer/stores/console-store'
import PaneSeparator from './PaneSeparator'

type LayoutProps = {
  children: React.ReactNode
}

/**
 * Splits the window into the page (top) and the Git Console drawer (bottom).
 * The drawer panel exists only while the console is open, so a closed drawer takes no space.
 * The library keeps the size while the app runs; it is not saved across restarts.
 */
export default function Layout({ children }: LayoutProps): React.JSX.Element {
  const consoleOpen = useConsoleStore((state) => state.open)

  return (
    <Group orientation="vertical">
      <Panel
        id="content"
        defaultSize="70%"
        minSize={260}
      >
        {children}
      </Panel>
      {consoleOpen && <PaneSeparator orientation="vertical" />}
      {consoleOpen && (
        <Panel
          id="console"
          defaultSize="30%"
          minSize={100}
        >
          <ConsoleDrawer />
        </Panel>
      )}
    </Group>
  )
}
