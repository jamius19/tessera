/*
* Author: Jamius Siam
* Since: 03/12/2026
*/

import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { GitResolution } from '@shared/git-types'
import GitErrorScreen from '@renderer/components/shell/GitErrorScreen'
import { useAppStore } from '@renderer/stores/app-store'

const ok: GitResolution = { ok: true, exe: 'git', version: '2.47.0', source: 'system' }
const failed: GitResolution = {
  ok: false,
  minVersion: '2.35.0',
  attempts: [
    { source: 'system', path: 'git', problem: 'File not found' },
    { source: 'bundled', path: 'C:\\app\\git.exe', problem: 'File not found' }
  ]
}

function fakeTessera(result: unknown): { invoke: ReturnType<typeof vi.fn> } {
  const fake = { invoke: vi.fn(async () => result), on: vi.fn() }

  window.tessera = fake as never

  return fake
}

beforeEach(() => {
  useAppStore.setState({ status: 'git-error', git: failed, error: null, busy: false })
})

describe('GitErrorScreen', () => {
  it('shows the minimum version and every attempt', () => {
    render(<GitErrorScreen />)

    expect(screen.getByText('Git 2.35.0 or newer is required')).toBeTruthy()
    expect(screen.getAllByText('File not found')).toHaveLength(2)
    expect(screen.getByText('C:\\app\\git.exe')).toBeTruthy()
  })

  it('says the check failed (not that git is missing) when there is no result', () => {
    useAppStore.setState({ git: null, error: 'worker died' })
    render(<GitErrorScreen />)

    expect(screen.getByText('Could not check git')).toBeTruthy()
    expect(screen.queryByText(/or newer is required/)).toBeNull()
  })

  it('shows an unexpected error', () => {
    useAppStore.setState({ git: null, error: 'worker died' })
    render(<GitErrorScreen />)

    expect(screen.getByRole('alert').textContent).toBe('worker died')
  })

  it('retry asks again and moves to ready', async () => {
    const tessera = fakeTessera(ok)

    render(<GitErrorScreen />)
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))

    await vi.waitFor(() => expect(useAppStore.getState().status).toBe('ready'))
    expect(tessera.invoke).toHaveBeenCalledWith('git.resolve')
  })

  it('choose does nothing when the dialog is canceled', async () => {
    const tessera = fakeTessera(null)

    render(<GitErrorScreen />)
    fireEvent.click(screen.getByRole('button', { name: 'Choose git executable…' }))

    await vi.waitFor(() => expect(tessera.invoke).toHaveBeenCalledWith('git.chooseExe'))
    expect(useAppStore.getState().status).toBe('git-error')
  })

  it('choose moves to ready for a valid pick', async () => {
    fakeTessera({ ...ok, source: 'custom' })

    render(<GitErrorScreen />)
    fireEvent.click(screen.getByRole('button', { name: 'Choose git executable…' }))

    await vi.waitFor(() => expect(useAppStore.getState().status).toBe('ready'))
  })

  it('choose stays on the screen for a bad pick and lists the new attempt', async () => {
    fakeTessera({
      ...failed,
      attempts: [{ source: 'custom', path: 'C:\\notepad.exe', problem: 'Not a git executable' }, ...failed.attempts]
    })

    render(<GitErrorScreen />)
    fireEvent.click(screen.getByRole('button', { name: 'Choose git executable…' }))

    expect(await screen.findByText('C:\\notepad.exe')).toBeTruthy()
    expect(useAppStore.getState().status).toBe('git-error')
  })

  it('disables both buttons while a request is pending', async () => {
    let finish: (value: unknown) => void = () => undefined
    const tessera = { invoke: vi.fn(() => new Promise((resolve) => { finish = resolve })), on: vi.fn() }

    window.tessera = tessera as never
    render(<GitErrorScreen />)

    const retry = screen.getByRole('button', { name: 'Retry' }) as HTMLButtonElement
    const choose = screen.getByRole('button', { name: 'Choose git executable…' }) as HTMLButtonElement

    fireEvent.click(retry)

    await vi.waitFor(() => expect(retry.disabled).toBe(true))
    expect(choose.disabled).toBe(true)

    fireEvent.click(choose)
    expect(tessera.invoke).toHaveBeenCalledTimes(1)

    finish(failed)

    await vi.waitFor(() => expect(retry.disabled).toBe(false))
    expect(choose.disabled).toBe(false)
  })
})
