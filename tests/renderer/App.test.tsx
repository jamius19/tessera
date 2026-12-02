/*
* Author: Jamius Siam
* Since: 02/12/2026
*/

import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { APP_NAME } from '@shared/app-info'
import type { BranchStatus, GitResolution } from '@shared/git-types'
import App from '@renderer/App'
import { useAppStore } from '@renderer/stores/app-store'
import { useConsoleStore } from '@renderer/stores/console-store'
import { initialReposState, useReposStore } from '@renderer/stores/repos-store'

const ok: GitResolution = { ok: true, exe: 'git', version: '2.47.0.windows.2', source: 'system' }

const status: BranchStatus = {
  branch: 'main',
  detached: false,
  oid: 'abc1234',
  upstream: 'origin/main',
  ahead: 2,
  behind: 1
}

const REPO = 'C:\\repo'

function fakeTessera(
  handlers: Record<string, (req?: unknown) => Promise<unknown>>
): { invoke: ReturnType<typeof vi.fn> } {
  const all: typeof handlers = {
    'session.load': async () => ({ tabs: [], activeTab: null, recents: [], skipped: [] }),
    'session.save': async () => undefined,
    ...handlers
  }
  const fake = {
    invoke: vi.fn((channel: string, req?: unknown) => all[channel](req)),
    on: vi.fn(() => () => undefined)
  }

  window.tessera = fake as never

  return fake
}

/** The app is ready and the session is restored: the Welcome page shows. */
async function started(): Promise<void> {
  render(<App />)
  await screen.findByText('git 2.47.0.windows.2')
  await screen.findByLabelText('Recent repositories')
}

beforeEach(() => {
  useAppStore.setState({ status: 'loading', git: null, error: null, busy: false })
  useReposStore.setState({ ...initialReposState })
  useConsoleStore.setState({ entries: [], open: false })
})

describe('App', () => {
  it('renders the app name on the Welcome page and the detected git', async () => {
    fakeTessera({ 'git.resolve': async () => ok })
    await started()

    expect(screen.getByText(APP_NAME)).toBeTruthy()
    expect(screen.getAllByText('No repository').length).toBeGreaterThan(0)
  })

  it('blocks the window with the error screen when git is missing', async () => {
    const tessera = fakeTessera({ 'git.resolve': async () => ({ ok: false, minVersion: '2.35.0', attempts: [] }) })

    render(<App />)

    expect(await screen.findByText('Git 2.35.0 or newer is required')).toBeTruthy()
    expect(screen.queryByText('No repository')).toBeNull()
    expect(tessera.invoke).not.toHaveBeenCalledWith('session.load')
  })

  it('subscribes to console events at start, even with the drawer closed', async () => {
    const tessera = fakeTessera({ 'git.resolve': async () => ok })

    await started()

    expect(window.tessera.on).toHaveBeenCalledWith('git.console', expect.any(Function))
    expect(tessera.invoke).toHaveBeenCalledWith('git.resolve')
    expect(screen.queryByLabelText('Git Console')).toBeNull()
  })

  it('restores the saved tabs and shows the active one', async () => {
    fakeTessera({
      'git.resolve': async () => ok,
      'session.load': async () => ({
        tabs: ['C:\\one', 'C:\\two'],
        activeTab: 'C:\\two',
        recents: [],
        skipped: []
      }),
      'repo.open': async (req) => ({ ok: true, path: (req as { path: string }).path }),
      'repo.branchStatus': async () => status
    })
    render(<App />)

    expect(await screen.findByText('main ↑2 ↓1')).toBeTruthy()
    expect(screen.getByRole('tab', { name: 'one' }).getAttribute('aria-selected')).toBe('false')
    expect(screen.getByRole('tab', { name: 'two' }).getAttribute('aria-selected')).toBe('true')
  })

  it('shows a banner for a saved tab that could not be restored', async () => {
    fakeTessera({
      'git.resolve': async () => ok,
      'session.load': async () => ({ tabs: [], activeTab: null, recents: [], skipped: ['C:\\gone'] })
    })
    render(<App />)

    expect((await screen.findByRole('alert')).textContent).toContain('Closed 1 tab:\nC:\\gone (folder not found)')
  })

  it('opens a repository from the Welcome button and shows its branch', async () => {
    fakeTessera({
      'git.resolve': async () => ok,
      'repo.pick': async () => REPO,
      'repo.open': async () => ({ ok: true, path: REPO }),
      'repo.branchStatus': async () => status
    })
    await started()

    fireEvent.click(screen.getByRole('button', { name: 'Open Repository…' }))

    expect(await screen.findByText('main ↑2 ↓1')).toBeTruthy()
    expect(screen.getByRole('tab', { name: 'repo' })).toBeTruthy()
    expect(screen.getByLabelText('Commit')).toBeTruthy()
  })

  it('shows an open failure in a banner that can be dismissed', async () => {
    fakeTessera({
      'git.resolve': async () => ok,
      'repo.pick': async () => 'C:\\nope',
      'repo.open': async () => ({ ok: false, reason: 'fatal: not a git repository' })
    })
    await started()

    fireEvent.click(screen.getByRole('button', { name: 'Open Repository…' }))

    expect((await screen.findByRole('alert')).textContent).toContain('fatal: not a git repository')

    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }))

    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('shows the app-store error in the banner', async () => {
    fakeTessera({ 'git.resolve': async () => ok })
    await started()

    useAppStore.setState({ error: 'Git worker exited with code 1' })

    expect((await screen.findByRole('alert')).textContent).toContain('Git worker exited with code 1')
  })

  it('refreshes the active tab when the window gets focus', async () => {
    const tessera = fakeTessera({
      'git.resolve': async () => ok,
      'repo.branchStatus': async () => ({ ...status, upstream: null, ahead: null, behind: null })
    })

    await started()
    useReposStore.setState({ tabs: [REPO], activeTab: REPO })

    fireEvent.focus(window)

    expect(await screen.findByText('main (no upstream)')).toBeTruthy()
    expect(tessera.invoke).toHaveBeenCalledWith('repo.branchStatus', { cwd: REPO })
  })

  it('does not refresh on focus when the Welcome page shows', async () => {
    const tessera = fakeTessera({ 'git.resolve': async () => ok })

    await started()
    fireEvent.focus(window)

    expect(tessera.invoke).not.toHaveBeenCalledWith('repo.branchStatus', expect.anything())
  })

  it('Ctrl+O starts the open flow and Ctrl+W closes the active tab', async () => {
    const tessera = fakeTessera({
      'git.resolve': async () => ok,
      'repo.pick': async () => REPO,
      'repo.open': async () => ({ ok: true, path: REPO }),
      'repo.branchStatus': async () => status
    })

    await started()

    const open = new KeyboardEvent('keydown', { key: 'o', ctrlKey: true, cancelable: true })

    window.dispatchEvent(open)

    expect(open.defaultPrevented).toBe(true)
    expect(await screen.findByRole('tab', { name: 'repo' })).toBeTruthy()
    expect(tessera.invoke).toHaveBeenCalledWith('repo.pick')

    const close = new KeyboardEvent('keydown', { key: 'w', ctrlKey: true, cancelable: true })

    window.dispatchEvent(close)

    expect(close.defaultPrevented).toBe(true)
    await vi.waitFor(() => expect(screen.queryByRole('tab', { name: 'repo' })).toBeNull())

    expect(screen.getByLabelText('Recent repositories')).toBeTruthy()
  })

  it('shows the console drawer when the status bar button is clicked', async () => {
    fakeTessera({ 'git.resolve': async () => ok })
    await started()

    fireEvent.click(screen.getByRole('button', { name: /Console/ }))

    expect(screen.getByLabelText('Git Console')).toBeTruthy()
  })
})
