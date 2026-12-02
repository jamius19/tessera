/*
* Author: Jamius Siam
* Since: 03/12/2026
*/

import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import RepoView from '@renderer/components/shell/RepoView'

// jsdom has no layout, so only the labels and the structure are checked here.
// Dragging the separators is checked in the built app.
describe('RepoView', () => {
  it.each(['Commit', 'Diff', 'Log'])('renders the %s pane with the placeholder', (title) => {
    render(<RepoView />)

    const pane = screen.getByLabelText(title)

    expect(within(pane).getByRole('heading', { name: title })).toBeTruthy()
    expect(within(pane).getByText('Empty')).toBeTruthy()
  })

  it('renders one separator between each pair of panes', () => {
    render(<RepoView />)

    expect(screen.getAllByRole('separator')).toHaveLength(2)
  })
})
