/*
* Author: Jamius Siam
* Since: 03/12/2026
*/

import { act, fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import Layout from '@renderer/components/shell/Layout'
import StatusBar from '@renderer/components/shell/StatusBar'
import { useShortcuts } from '@renderer/lib/shortcuts'
import { useConsoleStore } from '@renderer/stores/console-store'

function Host(): React.JSX.Element {
  useShortcuts()

  return (
    <>
      <Layout>
        <p>page</p>
      </Layout>
      <StatusBar />
    </>
  )
}

function press(init: KeyboardEventInit): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { key: 'F12', cancelable: true, ...init })

  act(() => {
    window.dispatchEvent(event)
  })

  return event
}

function altF12(init: KeyboardEventInit = {}): KeyboardEvent {
  return press({ altKey: true, ...init })
}

beforeEach(() => {
  useConsoleStore.setState({ entries: [], open: false })
})

describe('Layout', () => {
  it('shows the page and no drawer while the console is closed', () => {
    render(<Host />)

    expect(screen.getByText('page')).toBeTruthy()
    expect(screen.queryByLabelText('Git Console')).toBeNull()
  })

  it('shows and hides the drawer with the status bar button', () => {
    render(<Host />)

    fireEvent.click(screen.getByRole('button', { name: /Console/ }))

    expect(screen.getByLabelText('Git Console')).toBeTruthy()
    expect(screen.getByText('page')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: /Console/ }))

    expect(screen.queryByLabelText('Git Console')).toBeNull()
  })

  it('shows and hides the drawer with Alt+F12', () => {
    render(<Host />)

    const first = altF12()

    expect(first.defaultPrevented).toBe(true)
    expect(screen.getByLabelText('Git Console')).toBeTruthy()

    altF12()

    expect(screen.queryByLabelText('Git Console')).toBeNull()
  })

  it('keeps the button state in step with Alt+F12', () => {
    render(<Host />)
    altF12()

    expect(screen.getByRole('button', { name: /Console/ }).getAttribute('aria-pressed')).toBe('true')
  })

  it('ignores a held Alt+F12', () => {
    render(<Host />)
    altF12({ repeat: true })

    expect(screen.queryByLabelText('Git Console')).toBeNull()
  })

  it.each([
    ['F12 alone', {}],
    ['Ctrl+Alt+F12', { altKey: true, ctrlKey: true }],
    ['Alt+Shift+F12', { altKey: true, shiftKey: true }]
  ])('ignores %s', (_name, init) => {
    render(<Host />)

    const event = press(init)

    expect(event.defaultPrevented).toBe(false)
    expect(screen.queryByLabelText('Git Console')).toBeNull()
  })
})
