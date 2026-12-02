/*
* Author: Jamius Siam
* Since: 02/12/2026
*/

import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { APP_NAME } from '@shared/app-info'
import type { GitResolution } from '@shared/git-types'
import App from '@renderer/App'
import { useAppStore } from '@renderer/stores/app-store'

function fakeTessera(result: GitResolution): void {
  window.tessera = { invoke: vi.fn(async () => result), on: vi.fn() } as never
}

beforeEach(() => {
  useAppStore.setState({ status: 'loading', git: null, error: null })
})

describe('App', () => {
  it('renders the app name and the detected git', async () => {
    fakeTessera({ ok: true, exe: 'git', version: '2.47.0.windows.2', source: 'system' })
    render(<App />)

    expect(screen.getByText(APP_NAME)).toBeTruthy()
    expect(await screen.findByText('No repository')).toBeTruthy()
    expect(screen.getByText('git 2.47.0.windows.2 (system)')).toBeTruthy()
  })

  it('blocks the window with the error screen when git is missing', async () => {
    fakeTessera({ ok: false, minVersion: '2.35.0', attempts: [] })
    render(<App />)

    expect(await screen.findByText('Git 2.35.0 or newer is required')).toBeTruthy()
    expect(screen.queryByText('No repository')).toBeNull()
  })
})
