/*
* Author: Jamius Siam
* Since: 03/12/2026
*/

import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { GitResolution } from '@shared/git-types'
import { useAppStore } from '@renderer/stores/app-store'

const ok: GitResolution = { ok: true, exe: 'git', version: '2.47.0', source: 'system' }
const failed: GitResolution = {
  ok: false,
  minVersion: '2.35.0',
  attempts: [{ source: 'system', path: 'git', problem: 'File not found' }]
}

function fakeTessera(invoke: (channel: string) => Promise<unknown>): { invoke: ReturnType<typeof vi.fn> } {
  const fake = { invoke: vi.fn(invoke), on: vi.fn() }

  window.tessera = fake as never

  return fake
}

beforeEach(() => {
  useAppStore.setState({ status: 'loading', git: null, error: null, busy: false })
})

describe('app-store', () => {
  it('init moves to ready when git resolves', async () => {
    const tessera = fakeTessera(async () => ok)

    await useAppStore.getState().init()

    expect(tessera.invoke).toHaveBeenCalledWith('git.resolve')
    expect(useAppStore.getState()).toMatchObject({ status: 'ready', git: ok, error: null })
  })

  it('init moves to git-error when git is missing', async () => {
    fakeTessera(async () => failed)

    await useAppStore.getState().init()

    expect(useAppStore.getState()).toMatchObject({ status: 'git-error', git: failed })
  })

  it('init shows an unexpected failure as an error', async () => {
    fakeTessera(async () => {
      throw new Error('worker died')
    })

    await useAppStore.getState().init()

    expect(useAppStore.getState()).toMatchObject({ status: 'git-error', error: 'worker died' })
  })

  it("strips Electron's prefix from an unexpected failure", async () => {
    fakeTessera(async () => {
      throw new Error("Error invoking remote method 'git.resolve': Error: worker died")
    })

    await useAppStore.getState().init()

    expect(useAppStore.getState().error).toBe('worker died')
  })

  it('dismissError clears the error', () => {
    useAppStore.setState({ error: 'boom' })
    useAppStore.getState().dismissError()

    expect(useAppStore.getState().error).toBeNull()
  })

  it('retry moves from git-error to ready and clears the error', async () => {
    useAppStore.setState({ status: 'git-error', git: failed, error: 'old' })
    fakeTessera(async () => ok)

    await useAppStore.getState().retry()

    expect(useAppStore.getState()).toMatchObject({ status: 'ready', git: ok, error: null })
  })

  it('chooseExe changes nothing when the dialog is canceled', async () => {
    useAppStore.setState({ status: 'git-error', git: failed })
    const tessera = fakeTessera(async () => null)

    await useAppStore.getState().chooseExe()

    expect(tessera.invoke).toHaveBeenCalledWith('git.chooseExe')
    expect(useAppStore.getState()).toMatchObject({ status: 'git-error', git: failed })
  })

  it('chooseExe moves to ready for a valid pick', async () => {
    useAppStore.setState({ status: 'git-error', git: failed })
    fakeTessera(async () => ({ ...ok, source: 'custom' }))

    await useAppStore.getState().chooseExe()

    expect(useAppStore.getState().status).toBe('ready')
  })

  it('chooseExe stays blocked for a bad pick and keeps the new attempts', async () => {
    const bad: GitResolution = {
      ...failed,
      attempts: [{ source: 'custom', path: 'notepad.exe', problem: 'Not a git executable' }, ...failed.attempts]
    }

    useAppStore.setState({ status: 'git-error', git: failed })
    fakeTessera(async () => bad)

    await useAppStore.getState().chooseExe()

    expect(useAppStore.getState()).toMatchObject({ status: 'git-error', git: bad })
  })

  it('ignores a second request while one is pending', async () => {
    let finish: (value: unknown) => void = () => undefined
    const tessera = fakeTessera(() => new Promise((resolve) => { finish = resolve }))

    const first = useAppStore.getState().retry()
    const second = useAppStore.getState().retry()

    await second
    expect(useAppStore.getState().busy).toBe(true)
    expect(tessera.invoke).toHaveBeenCalledTimes(1)

    finish(ok)
    await first

    expect(useAppStore.getState()).toMatchObject({ busy: false, status: 'ready' })
  })

  it('is not busy after a rejection', async () => {
    fakeTessera(async () => {
      throw new Error('worker died')
    })

    await useAppStore.getState().retry()

    expect(useAppStore.getState().busy).toBe(false)
  })
})
