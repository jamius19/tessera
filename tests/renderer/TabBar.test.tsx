/*
* Author: Jamius Siam
* Since: 03/12/2026
*/

import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import TabBar from '@renderer/components/shell/TabBar'
import { initialReposState, useReposStore } from '@renderer/stores/repos-store'

const A = 'C:\\work\\alpha'
const B = 'C:\\work\\beta'

beforeEach(() => {
  window.tessera = {
    invoke: vi.fn(async () => undefined),
    on: vi.fn()
  } as never
  useReposStore.setState({
    ...initialReposState,
    restored: true,
    tabs: [A, B],
    activeTab: A,
    status: {
      [A]: { value: null, loading: false, error: null },
      [B]: { value: null, loading: false, error: null }
    }
  })
})

describe('TabBar', () => {
  it('shows the folder name with the full path as tooltip', () => {
    render(<TabBar />)

    expect(screen.getByRole('tab', { name: 'alpha' }).getAttribute('title')).toBe(A)
    expect(screen.getByRole('tab', { name: 'beta' }).getAttribute('title')).toBe(B)
  })

  it('marks the active tab', () => {
    render(<TabBar />)

    expect(screen.getByRole('tab', { name: 'alpha' }).getAttribute('aria-selected')).toBe('true')
    expect(screen.getByRole('tab', { name: 'beta' }).getAttribute('aria-selected')).toBe('false')
  })

  it('activates a tab on click', () => {
    render(<TabBar />)
    fireEvent.click(screen.getByRole('tab', { name: 'beta' }))

    expect(useReposStore.getState().activeTab).toBe(B)
  })

  it('closes a tab with the close button', () => {
    render(<TabBar />)
    fireEvent.click(screen.getByRole('button', { name: 'Close alpha' }))

    expect(useReposStore.getState().tabs).toEqual([B])
    expect(useReposStore.getState().activeTab).toBe(B)
  })

  it('closes a tab with the middle button and not with the left button', () => {
    render(<TabBar />)

    const tab = screen.getByRole('tab', { name: 'beta' })

    fireEvent(tab, new MouseEvent('auxclick', { bubbles: true, button: 0 }))

    expect(useReposStore.getState().tabs).toEqual([A, B])

    fireEvent(tab, new MouseEvent('auxclick', { bubbles: true, button: 1 }))

    expect(useReposStore.getState().tabs).toEqual([A])
  })

  it('shows the Welcome page with the + button', () => {
    render(<TabBar />)
    fireEvent.click(screen.getByRole('button', { name: 'New tab' }))

    expect(useReposStore.getState().activeTab).toBeNull()
    expect(useReposStore.getState().tabs).toEqual([A, B])
  })

  it('shows only the + button without tabs', () => {
    useReposStore.setState({ tabs: [], activeTab: null })
    render(<TabBar />)

    expect(screen.queryAllByRole('tab')).toHaveLength(0)
    expect(screen.getByRole('button', { name: 'New tab' })).toBeTruthy()
  })
})
