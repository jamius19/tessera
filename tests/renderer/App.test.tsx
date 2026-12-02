/*
* Author: Jamius Siam
* Since: 02/12/2026
*/

import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { APP_NAME } from '@shared/app-info'
import type { GitResolution } from '@shared/git-types'
import App from '@renderer/App'
import { useAppStore } from '@renderer/stores/app-store'
import { useConsoleStore } from '@renderer/stores/console-store'
import { useReposStore } from '@renderer/stores/repos-store'

const ok: GitResolution = { ok: true, exe: 'git', version: '2.47.0.windows.2', source: 'system' }

function fakeTessera(
  handlers: Record<string, (req?: unknown) => Promise<unknown>>
): { invoke: ReturnType<typeof vi.fn> } {
  const fake = {
    invoke: vi.fn((channel: string, req?: unknown) => handlers[channel](req)),
    on: vi.fn(() => () => undefined)
  }

  window.tessera = fake as never

  return fake
}

beforeEach(() => {
  useAppStore.setState({ status: 'loading', git: null, error: null, busy: false })
  useReposStore.setState({ path: null, status: null, loading: false, lastError: null })
  useConsoleStore.setState({ entries: [], open: false })
})

describe('App', () => {
  it('renders the app name and the detected git', async () => {
    fakeTessera({ 'git.resolve': async () => ok })
    render(<App />)

    expect(screen.getByText(APP_NAME)).toBeTruthy()
    expect(await screen.findByText('git 2.47.0.windows.2')).toBeTruthy()
    expect(screen.getAllByText('No repository').length).toBeGreaterThan(0)
  })

  it('blocks the window with the error screen when git is missing', async () => {
    fakeTessera({ 'git.resolve': async () => ({ ok: false, minVersion: '2.35.0', attempts: [] }) })
    render(<App />)

    expect(await screen.findByText('Git 2.35.0 or newer is required')).toBeTruthy()
    expect(screen.queryByText('No repository')).toBeNull()
  })

  it('subscribes to console events at start, even with the drawer closed', async () => {
    const tessera = fakeTessera({ 'git.resolve': async () => ok })

    render(<App />)
    await screen.findByText('git 2.47.0.windows.2')

    expect(window.tessera.on).toHaveBeenCalledWith('git.console', expect.any(Function))
    expect(tessera.invoke).toHaveBeenCalledWith('git.resolve')
    expect(screen.queryByLabelText('Git Console')).toBeNull()
  })

  it('opens a repository from the button and shows its branch', async () => {
    fakeTessera({
      'git.resolve': async () => ok,
      'repo.pick': async () => 'C:\\repo',
      'repo.open': async () => ({ ok: true, path: 'C:\\repo' }),
      'repo.branchStatus': async () => ({
        branch: 'main',
        detached: false,
        oid: 'abc1234',
        upstream: 'origin/main',
        ahead: 2,
        behind: 1
      })
    })
    render(<App />)
    await screen.findByText('git 2.47.0.windows.2')

    fireEvent.click(screen.getByRole('button', { name: 'Open Repository…' }))

    expect(await screen.findByText('main ↑2 ↓1')).toBeTruthy()
    expect(screen.getByText('C:\\repo')).toBeTruthy()
  })

  it('shows an open failure in a banner that can be dismissed', async () => {
    fakeTessera({
      'git.resolve': async () => ok,
      'repo.pick': async () => 'C:\\nope',
      'repo.open': async () => ({ ok: false, reason: 'fatal: not a git repository' })
    })
    render(<App />)
    await screen.findByText('git 2.47.0.windows.2')

    fireEvent.click(screen.getByRole('button', { name: 'Open Repository…' }))

    expect((await screen.findByRole('alert')).textContent).toContain('fatal: not a git repository')

    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }))

    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('shows the app-store error in the banner', async () => {
    fakeTessera({ 'git.resolve': async () => ok })
    render(<App />)
    await screen.findByText('git 2.47.0.windows.2')

    useAppStore.setState({ error: 'Git worker exited with code 1' })

    expect((await screen.findByRole('alert')).textContent).toContain('Git worker exited with code 1')
  })

  it('refreshes the status when the window gets focus', async () => {
    const tessera = fakeTessera({
      'git.resolve': async () => ok,
      'repo.branchStatus': async () => ({
        branch: 'main',
        detached: false,
        oid: 'abc1234',
        upstream: null,
        ahead: null,
        behind: null
      })
    })

    render(<App />)
    await screen.findByText('git 2.47.0.windows.2')
    useReposStore.setState({ path: 'C:\\repo' })

    fireEvent.focus(window)

    expect(await screen.findByText('main (no upstream)')).toBeTruthy()
    expect(tessera.invoke).toHaveBeenCalledWith('repo.branchStatus', { cwd: 'C:\\repo' })
  })

  it('shows the console drawer when the status bar button is clicked', async () => {
    fakeTessera({ 'git.resolve': async () => ok })
    render(<App />)
    await screen.findByText('git 2.47.0.windows.2')

    fireEvent.click(screen.getByRole('button', { name: /Console/ }))

    expect(screen.getByLabelText('Git Console')).toBeTruthy()
  })
})
