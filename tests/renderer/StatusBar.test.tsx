/*
* Author: Jamius Siam
* Since: 03/12/2026
*/

import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import type { BranchStatus } from '@shared/git-types'
import StatusBar from '@renderer/components/shell/StatusBar'
import { useAppStore } from '@renderer/stores/app-store'
import { useConsoleStore } from '@renderer/stores/console-store'
import { useReposStore } from '@renderer/stores/repos-store'

const base: BranchStatus = {
  branch: 'main',
  detached: false,
  oid: 'a1b2c3d4e5f6',
  upstream: 'origin/main',
  ahead: 2,
  behind: 1
}

function show(status: BranchStatus): void {
  useReposStore.setState({ path: 'C:\\repo', status, loading: false })
}

beforeEach(() => {
  useReposStore.setState({ path: null, status: null, loading: false, lastError: null })
  useConsoleStore.setState({ entries: [], open: false })
  useAppStore.setState({
    status: 'ready',
    git: { ok: true, exe: 'git', version: '2.47.0.windows.2', source: 'system' }
  })
})

describe('StatusBar', () => {
  it('shows "No repository" without a repo', () => {
    render(<StatusBar />)

    expect(screen.getByText('No repository')).toBeTruthy()
  })

  it('shows loading while the first status is on its way', () => {
    useReposStore.setState({ path: 'C:\\repo', status: null, loading: true })
    render(<StatusBar />)

    expect(screen.getByText('Loading…')).toBeTruthy()
  })

  it('shows that the status is unavailable after a failure', () => {
    useReposStore.setState({ path: 'C:\\repo', status: null, loading: false })
    render(<StatusBar />)

    expect(screen.getByText('Status unavailable')).toBeTruthy()
  })

  it('shows branch with ahead and behind', () => {
    show(base)
    render(<StatusBar />)

    expect(screen.getByText('main ↑2 ↓1')).toBeTruthy()
  })

  it('shows zero ahead and behind', () => {
    show({ ...base, ahead: 0, behind: 0 })
    render(<StatusBar />)

    expect(screen.getByText('main ↑0 ↓0')).toBeTruthy()
  })

  it('shows no upstream', () => {
    show({ ...base, upstream: null, ahead: null, behind: null })
    render(<StatusBar />)

    expect(screen.getByText('main (no upstream)')).toBeTruthy()
  })

  it('shows upstream gone', () => {
    show({ ...base, ahead: null, behind: null })
    render(<StatusBar />)

    expect(screen.getByText('main (upstream gone)')).toBeTruthy()
  })

  it('shows a detached HEAD with a short id', () => {
    show({ ...base, branch: null, detached: true, upstream: null, ahead: null, behind: null })
    render(<StatusBar />)

    expect(screen.getByText('HEAD detached at a1b2c3d')).toBeTruthy()
  })

  it('shows an unborn branch', () => {
    show({ ...base, oid: null, upstream: null, ahead: null, behind: null })
    render(<StatusBar />)

    expect(screen.getByText('main (no commits)')).toBeTruthy()
  })

  it('shows the git version', () => {
    render(<StatusBar />)

    expect(screen.getByText('git 2.47.0.windows.2')).toBeTruthy()
  })

  it('toggles the console from the button', () => {
    render(<StatusBar />)

    const button = screen.getByRole('button', { name: /Console/ })

    expect(button.getAttribute('aria-pressed')).toBe('false')

    fireEvent.click(button)

    expect(useConsoleStore.getState().open).toBe(true)
    expect(button.getAttribute('aria-pressed')).toBe('true')
  })

  it('shows how many commands are running', () => {
    useConsoleStore.getState().apply({ kind: 'start', id: 'a', cwd: 'C:\\repo', args: [], startedAt: 1 })
    useConsoleStore.getState().apply({ kind: 'start', id: 'b', cwd: 'C:\\repo', args: [], startedAt: 2 })
    render(<StatusBar />)

    expect(screen.getByRole('button', { name: 'Console (2)' })).toBeTruthy()
  })
})
