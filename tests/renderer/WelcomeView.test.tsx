/*
* Author: Jamius Siam
* Since: 03/12/2026
*/

import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import WelcomeView from '@renderer/components/shell/WelcomeView'
import { initialReposState, useReposStore } from '@renderer/stores/repos-store'

const A = 'C:\\work\\alpha'
const B = 'C:\\work\\beta'

let invoke: ReturnType<typeof vi.fn>

beforeEach(() => {
  invoke = vi.fn(async (channel: string, req?: unknown) => {
    if (channel === 'repo.pick') {
      return A
    }

    if (channel === 'repo.open') {
      return { ok: true, path: (req as { path: string }).path }
    }

    if (channel === 'repo.branchStatus') {
      return { branch: 'main', detached: false, oid: 'abc', upstream: null, ahead: null, behind: null }
    }

    return undefined
  })
  window.tessera = { invoke, on: vi.fn() } as never
  useReposStore.setState({ ...initialReposState, restored: true })
})

describe('WelcomeView', () => {
  it('shows the recents in order with name and path', () => {
    useReposStore.setState({ recents: [B, A] })
    render(<WelcomeView />)

    const items = screen.getAllByRole('listitem')

    expect(items).toHaveLength(2)
    expect(items[0].textContent).toBe(`beta${B}`)
    expect(items[1].textContent).toBe(`alpha${A}`)
  })

  it('says so when there are no recents', () => {
    render(<WelcomeView />)

    expect(screen.getByText('No recent repositories')).toBeTruthy()
    expect(screen.queryAllByRole('listitem')).toHaveLength(0)
  })

  it('opens a recent repository on click', async () => {
    useReposStore.setState({ recents: [B, A] })
    render(<WelcomeView />)
    fireEvent.click(screen.getByRole('button', { name: /beta/ }))

    await vi.waitFor(() => expect(useReposStore.getState().tabs).toEqual([B]))

    expect(invoke).toHaveBeenCalledWith('repo.open', { path: B })
    expect(useReposStore.getState().activeTab).toBe(B)
  })

  it('activates the tab when the recent repository is already open', async () => {
    useReposStore.setState({ recents: [B, A], tabs: [A, B], activeTab: A })
    render(<WelcomeView />)
    fireEvent.click(screen.getByRole('button', { name: /beta/ }))

    await vi.waitFor(() => expect(useReposStore.getState().activeTab).toBe(B))

    expect(useReposStore.getState().tabs).toEqual([A, B])
  })

  it('starts the folder dialog with the Open button', async () => {
    render(<WelcomeView />)
    fireEvent.click(screen.getByRole('button', { name: 'Open Repository…' }))

    await vi.waitFor(() => expect(useReposStore.getState().tabs).toEqual([A]))

    expect(invoke).toHaveBeenCalledWith('repo.pick')
  })
})
