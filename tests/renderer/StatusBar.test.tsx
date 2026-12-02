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
import { initialReposState, useReposStore } from '@renderer/stores/repos-store'

const base: BranchStatus = {
  branch: 'main',
  detached: false,
  oid: 'a1b2c3d4e5f6',
  upstream: 'origin/main',
  ahead: 2,
  behind: 1
}

const REPO = 'C:\\repo'
const OTHER = 'C:\\other'

function show(
  value: BranchStatus | null,
  rest: { loading?: boolean; error?: string | null } = {}
): void {
  useReposStore.setState({
    tabs: [REPO],
    activeTab: REPO,
    status: { [REPO]: { value, loading: rest.loading ?? false, error: rest.error ?? null } }
  })
}

beforeEach(() => {
  useReposStore.setState({ ...initialReposState })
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
    show(null, { loading: true })
    render(<StatusBar />)

    expect(screen.getByText('Loading…')).toBeTruthy()
  })

  it('shows loading for a tab that has no status entry yet', () => {
    useReposStore.setState({ tabs: [REPO], activeTab: REPO })
    render(<StatusBar />)

    expect(screen.getByText('Loading…')).toBeTruthy()
  })

  it('shows that the status is unavailable after a failure', () => {
    show(null, { error: 'git timed out' })
    render(<StatusBar />)

    expect(screen.getByText('Status unavailable').getAttribute('title')).toBe('git timed out')
  })

  it('keeps the last good status after a failed refresh and marks it', () => {
    show(base, { error: 'git timed out' })
    render(<StatusBar />)

    const text = screen.getByText('main ↑2 ↓1')

    expect(text.getAttribute('title')).toBe('git timed out')
    expect(text.className).toContain('text-danger')
  })

  it('follows the active tab', () => {
    useReposStore.setState({
      tabs: [REPO, OTHER],
      activeTab: OTHER,
      status: {
        [REPO]: { value: base, loading: false, error: null },
        [OTHER]: { value: { ...base, branch: 'dev' }, loading: false, error: null }
      }
    })
    render(<StatusBar />)

    expect(screen.getByText('dev ↑2 ↓1')).toBeTruthy()
  })

  it('shows "No repository" on the Welcome page even when tabs are open', () => {
    show(base)
    useReposStore.setState({ activeTab: null })
    render(<StatusBar />)

    expect(screen.getByText('No repository')).toBeTruthy()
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
