/*
* Author: Jamius Siam
* Since: 03/12/2026
*/

import { Group, Panel } from 'react-resizable-panels'
import Pane from './Pane'
import PaneSeparator from './PaneSeparator'

/** The panes of an open repository: Commit on the left, Diff above Log on the right. */
export default function RepoView(): React.JSX.Element {
  return (
    <Group orientation="horizontal">
      <Panel
        id="commit"
        defaultSize="28%"
        minSize={200}
      >
        <Pane title="Commit" />
      </Panel>
      <PaneSeparator orientation="horizontal" />
      <Panel
        id="right"
        defaultSize="72%"
        minSize={200}
      >
        <Group orientation="vertical">
          <Panel
            id="diff"
            defaultSize="60%"
            minSize={120}
          >
            <Pane title="Diff" />
          </Panel>
          <PaneSeparator orientation="vertical" />
          <Panel
            id="log"
            defaultSize="40%"
            minSize={120}
          >
            <Pane title="Log" />
          </Panel>
        </Group>
      </Panel>
    </Group>
  )
}
