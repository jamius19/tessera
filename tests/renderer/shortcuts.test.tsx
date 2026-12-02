/*
* Author: Jamius Siam
* Since: 03/12/2026
*/

import { render } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useShortcuts } from '@renderer/lib/shortcuts'
import { useConsoleStore } from '@renderer/stores/console-store'
import { initialReposState, useReposStore } from '@renderer/stores/repos-store'

const A = 'C:\\work\\alpha'
const B = 'C:\\work\\beta'

function Host(): null {
  useShortcuts()

  return null
}

/** Sends a keydown to the window and returns it. */
function press(key: string, init: KeyboardEventInit = {}): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { key, cancelable: true, ...init })

  window.dispatchEvent(event)

  return event
}

let pickAndOpen: ReturnType<typeof vi.fn>
let closeTab: ReturnType<typeof vi.fn>

beforeEach(() => {
  pickAndOpen = vi.fn(async () => undefined)
  closeTab = vi.fn()
  useReposStore.setState({
    ...initialReposState,
    tabs: [A, B],
    activeTab: B,
    pickAndOpen: pickAndOpen as never,
    closeTab: closeTab as never
  })
})

describe('useShortcuts', () => {
  it('Ctrl+O starts the open flow and blocks the default', () => {
    render(<Host />)

    const event = press('o', { ctrlKey: true })

    expect(pickAndOpen).toHaveBeenCalledTimes(1)
    expect(event.defaultPrevented).toBe(true)
  })

  it('Ctrl+W closes the active tab and blocks the default (the window must stay open)', () => {
    render(<Host />)

    const event = press('w', { ctrlKey: true })

    expect(closeTab).toHaveBeenCalledWith(B)
    expect(event.defaultPrevented).toBe(true)
  })

  it('Ctrl+W on the Welcome page closes nothing, but still blocks the default', () => {
    useReposStore.setState({ activeTab: null })
    render(<Host />)

    const event = press('w', { ctrlKey: true })

    expect(closeTab).not.toHaveBeenCalled()
    expect(event.defaultPrevented).toBe(true)
  })

  it.each([
    ['w', 'Ctrl+W'],
    ['o', 'Ctrl+O']
  ])('ignores key repeat for %s, but still blocks the default', (key) => {
    render(<Host />)

    const event = press(key, { ctrlKey: true, repeat: true })

    expect(pickAndOpen).not.toHaveBeenCalled()
    expect(closeTab).not.toHaveBeenCalled()
    expect(event.defaultPrevented).toBe(true)
  })

  it('Ctrl+W works on a non-Latin layout (falls back to event.code)', () => {
    render(<Host />)

    const event = press('ц', { ctrlKey: true, code: 'KeyW' })

    expect(closeTab).toHaveBeenCalledWith(B)
    expect(event.defaultPrevented).toBe(true)
  })

  it('Ctrl+O works on a non-Latin layout (falls back to event.code)', () => {
    render(<Host />)

    const event = press('щ', { ctrlKey: true, code: 'KeyO' })

    expect(pickAndOpen).toHaveBeenCalledTimes(1)
    expect(event.defaultPrevented).toBe(true)
  })

  it('accepts an upper-case key (Caps Lock)', () => {
    render(<Host />)
    press('W', { ctrlKey: true })

    expect(closeTab).toHaveBeenCalledWith(B)
  })

  it.each([
    ['o without Ctrl', 'o', {}],
    ['w without Ctrl', 'w', {}],
    ['Ctrl+Shift+W', 'w', { ctrlKey: true, shiftKey: true }],
    ['Ctrl+Alt+O', 'o', { ctrlKey: true, altKey: true }],
    ['Ctrl+Q', 'q', { ctrlKey: true }],
    ['Ctrl+C', 'c', { ctrlKey: true }]
  ])('ignores %s', (_name, key, init) => {
    render(<Host />)

    const event = press(key, init)

    expect(pickAndOpen).not.toHaveBeenCalled()
    expect(closeTab).not.toHaveBeenCalled()
    expect(event.defaultPrevented).toBe(false)
  })

  it('Alt+F12 toggles the console and blocks the default', () => {
    useConsoleStore.setState({ open: false })
    render(<Host />)

    const event = press('F12', { altKey: true })

    expect(useConsoleStore.getState().open).toBe(true)
    expect(event.defaultPrevented).toBe(true)
    expect(pickAndOpen).not.toHaveBeenCalled()
  })

  it('stops listening after unmount', () => {
    const { unmount } = render(<Host />)

    unmount()
    press('w', { ctrlKey: true })

    expect(closeTab).not.toHaveBeenCalled()
  })
})
