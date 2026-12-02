/*
* Author: Jamius Siam
* Since: 03/12/2026
*/

import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { BranchStatus } from '@shared/git-types'
import { useReposStore } from '@renderer/stores/repos-store'

const status: BranchStatus = {
  branch: 'main',
  detached: false,
  oid: 'abc1234',
  upstream: 'origin/main',
  ahead: 2,
  behind: 1
}

type Handlers = Record<string, (req?: unknown) => Promise<unknown>>

function fakeTessera(handlers: Handlers): { invoke: ReturnType<typeof vi.fn> } {
  const fake = {
    invoke: vi.fn((channel: string, req?: unknown) => handlers[channel](req)),
    on: vi.fn()
  }

  window.tessera = fake as never

  return fake
}

/** A promise the test settles by hand. */
function deferred<T>(): { promise: Promise<T>; resolve(value: T): void; reject(error: Error): void } {
  let resolve: (value: T) => void = () => undefined
  let reject: (error: Error) => void = () => undefined
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })

  return { promise, resolve, reject }
}

beforeEach(() => {
  useReposStore.setState({ path: null, status: null, loading: false, lastError: null })
})

describe('repos-store', () => {
  it('open stores the canonical path and loads the status', async () => {
    const tessera = fakeTessera({
      'repo.open': async () => ({ ok: true, path: 'C:\\Repo' }),
      'repo.branchStatus': async () => status
    })

    await useReposStore.getState().open('c:\\repo\\sub')

    expect(tessera.invoke).toHaveBeenCalledWith('repo.open', { path: 'c:\\repo\\sub' })
    expect(tessera.invoke).toHaveBeenCalledWith('repo.branchStatus', { cwd: 'C:\\Repo' })
    expect(useReposStore.getState()).toMatchObject({
      path: 'C:\\Repo',
      status,
      loading: false,
      lastError: null
    })
  })

  it('open shows the reason when git rejects the folder and keeps the open repo', async () => {
    useReposStore.setState({ path: 'C:\\old', status })
    fakeTessera({
      'repo.open': async () => ({ ok: false, reason: 'fatal: not a git repository' })
    })

    await useReposStore.getState().open('C:\\nope')

    expect(useReposStore.getState()).toMatchObject({
      path: 'C:\\old',
      status,
      lastError: 'Could not open C:\\nope: fatal: not a git repository'
    })
  })

  it('open strips the Electron prefix from an unexpected failure', async () => {
    fakeTessera({
      'repo.open': async () => {
        throw new Error("Error invoking remote method 'repo.open': Error: Git worker exited with code 1")
      }
    })

    await useReposStore.getState().open('C:\\repo')

    expect(useReposStore.getState().lastError).toBe('Git worker exited with code 1')
  })

  it('a successful open clears the error', async () => {
    useReposStore.setState({ lastError: 'old' })
    fakeTessera({
      'repo.open': async () => ({ ok: true, path: 'C:\\repo' }),
      'repo.branchStatus': async () => status
    })

    await useReposStore.getState().open('C:\\repo')

    expect(useReposStore.getState().lastError).toBeNull()
  })

  it('pickAndOpen changes nothing when the dialog is canceled', async () => {
    const tessera = fakeTessera({ 'repo.pick': async () => null })

    await useReposStore.getState().pickAndOpen()

    expect(tessera.invoke).toHaveBeenCalledTimes(1)
    expect(useReposStore.getState()).toMatchObject({ path: null, lastError: null })
  })

  it('pickAndOpen opens the picked folder', async () => {
    const tessera = fakeTessera({
      'repo.pick': async () => 'C:\\repo',
      'repo.open': async () => ({ ok: true, path: 'C:\\repo' }),
      'repo.branchStatus': async () => status
    })

    await useReposStore.getState().pickAndOpen()

    expect(tessera.invoke).toHaveBeenCalledWith('repo.open', { path: 'C:\\repo' })
    expect(useReposStore.getState().path).toBe('C:\\repo')
  })

  it('pickAndOpen shows a failure of the dialog command', async () => {
    fakeTessera({
      'repo.pick': async () => {
        throw new Error('dialog failed')
      }
    })

    await useReposStore.getState().pickAndOpen()

    expect(useReposStore.getState().lastError).toBe('dialog failed')
  })

  it('refresh does nothing without an open repo', async () => {
    const tessera = fakeTessera({})

    await useReposStore.getState().refresh()

    expect(tessera.invoke).not.toHaveBeenCalled()
  })

  it('refresh drops a trigger while one is running', async () => {
    const pending = deferred<BranchStatus>()
    const tessera = fakeTessera({ 'repo.branchStatus': () => pending.promise })

    useReposStore.setState({ path: 'C:\\repo' })

    const first = useReposStore.getState().refresh()
    const second = useReposStore.getState().refresh()

    await second
    expect(useReposStore.getState().loading).toBe(true)
    expect(tessera.invoke).toHaveBeenCalledTimes(1)

    pending.resolve(status)
    await first

    expect(useReposStore.getState()).toMatchObject({ status, loading: false })

    await useReposStore.getState().refresh()
    expect(tessera.invoke).toHaveBeenCalledTimes(2)
  })

  it('refresh failure clears the status and shows the error', async () => {
    useReposStore.setState({ path: 'C:\\repo', status })
    fakeTessera({
      'repo.branchStatus': async () => {
        throw new Error('fatal: gone')
      }
    })

    await useReposStore.getState().refresh()

    expect(useReposStore.getState()).toMatchObject({
      status: null,
      loading: false,
      lastError: 'fatal: gone'
    })
  })

  it('drops a status that arrives after another repo was opened', async () => {
    const oldStatus = deferred<BranchStatus>()
    const other: BranchStatus = { ...status, branch: 'other' }

    fakeTessera({
      'repo.open': async () => ({ ok: true, path: 'C:\\new' }),
      'repo.branchStatus': (req) => {
        const { cwd } = req as { cwd: string }

        return cwd === 'C:\\old' ? oldStatus.promise : Promise.resolve(other)
      }
    })
    useReposStore.setState({ path: 'C:\\old' })

    const staleRefresh = useReposStore.getState().refresh()

    await useReposStore.getState().open('C:\\new')
    expect(useReposStore.getState()).toMatchObject({ path: 'C:\\new', status: other })

    oldStatus.resolve(status)
    await staleRefresh

    expect(useReposStore.getState()).toMatchObject({ path: 'C:\\new', status: other, loading: false })
  })

  it('the latest open wins when two overlap', async () => {
    const slow = deferred<unknown>()

    fakeTessera({
      'repo.open': (req) => {
        const { path } = req as { path: string }

        return path === 'C:\\slow' ? slow.promise : Promise.resolve({ ok: true, path })
      },
      'repo.branchStatus': async () => status
    })

    const first = useReposStore.getState().open('C:\\slow')

    await useReposStore.getState().open('C:\\fast')
    slow.resolve({ ok: true, path: 'C:\\slow' })
    await first

    expect(useReposStore.getState().path).toBe('C:\\fast')
  })

  it('dismissError clears the error', () => {
    useReposStore.setState({ lastError: 'boom' })
    useReposStore.getState().dismissError()

    expect(useReposStore.getState().lastError).toBeNull()
  })
})
