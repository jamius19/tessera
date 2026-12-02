/*
* Author: Jamius Siam
* Since: 03/12/2026
*/

import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { BranchStatus, OpenRepoResult } from '@shared/git-types'
import type { SessionLoadResult } from '@shared/session'
import { initialReposState, useReposStore } from '@renderer/stores/repos-store'

const status: BranchStatus = {
  branch: 'main',
  detached: false,
  oid: 'abc1234',
  upstream: 'origin/main',
  ahead: 2,
  behind: 1
}

const A = 'C:\\repos\\a'
const B = 'C:\\repos\\b'
const C = 'C:\\repos\\c'

type Handlers = Record<string, (req?: unknown) => Promise<unknown>>

/** Every path opens as itself and has `status`, unless a handler says otherwise. */
function fakeTessera(handlers: Handlers = {}): { invoke: ReturnType<typeof vi.fn> } {
  const all: Handlers = {
    'repo.open': async (req) => ({ ok: true, path: (req as { path: string }).path }),
    'repo.branchStatus': async () => status,
    'session.save': async () => undefined,
    ...handlers
  }
  const fake = {
    invoke: vi.fn((channel: string, req?: unknown) => all[channel](req)),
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

function saves(tessera: { invoke: ReturnType<typeof vi.fn> }): unknown[] {
  return tessera.invoke.mock.calls
    .filter(([channel]) => channel === 'session.save')
    .map(([, req]) => req)
}

function messages(): string[] {
  return useReposStore.getState().notices.map((notice) => notice.message)
}

function session(overrides: Partial<SessionLoadResult>): SessionLoadResult {
  return { tabs: [], activeTab: null, recents: [], skipped: [], ...overrides }
}

/** Closes every tab, so no request stays in flight between tests. */
function reset(): void {
  // The closes below send `session.save`. The fake of the last test may reject it.
  fakeTessera()

  const { tabs, closeTab } = useReposStore.getState()

  tabs.forEach(closeTab)
  useReposStore.setState({ ...initialReposState, restoreStarted: true, restored: true })
}

beforeEach(reset)

describe('openRepo', () => {
  it('adds a tab, activates it, loads its status and saves the session', async () => {
    const tessera = fakeTessera()

    await useReposStore.getState().openRepo('c:\\repos\\a\\sub')
    await vi.waitFor(() => expect(useReposStore.getState().status['c:\\repos\\a\\sub']?.value).toEqual(status))

    expect(tessera.invoke).toHaveBeenCalledWith('repo.open', { path: 'c:\\repos\\a\\sub' })
    expect(tessera.invoke).toHaveBeenCalledWith('repo.branchStatus', { cwd: 'c:\\repos\\a\\sub' })
    expect(useReposStore.getState()).toMatchObject({
      tabs: ['c:\\repos\\a\\sub'],
      activeTab: 'c:\\repos\\a\\sub',
      recents: ['c:\\repos\\a\\sub']
    })
    expect(saves(tessera)).toEqual([{ openTabs: ['c:\\repos\\a\\sub'], activeTab: 'c:\\repos\\a\\sub' }])
  })

  it('uses the canonical path that main returns as the tab key', async () => {
    fakeTessera({ 'repo.open': async () => ({ ok: true, path: A }) })

    await useReposStore.getState().openRepo('c:\\REPOS\\A')

    expect(useReposStore.getState().tabs).toEqual([A])
  })

  it('appends later tabs and activates the newest', async () => {
    const tessera = fakeTessera()

    await useReposStore.getState().openRepo(A)
    await useReposStore.getState().openRepo(B)

    expect(useReposStore.getState()).toMatchObject({ tabs: [A, B], activeTab: B, recents: [B, A] })
    expect(saves(tessera).at(-1)).toEqual({ openTabs: [A, B], activeTab: B })
  })

  it('only activates a repo that is already open and keeps its status', async () => {
    const tessera = fakeTessera()

    await useReposStore.getState().openRepo(A)
    await useReposStore.getState().openRepo(B)
    await vi.waitFor(() => expect(useReposStore.getState().status[B]?.loading).toBe(false))

    const refreshing = deferred<BranchStatus>()

    tessera.invoke.mockImplementation((channel: string, req?: unknown) =>
      channel === 'repo.branchStatus'
        ? refreshing.promise
        : channel === 'repo.open'
          ? Promise.resolve({ ok: true, path: (req as { path: string }).path })
          : Promise.resolve(undefined)
    )

    await useReposStore.getState().openRepo(A)

    const state = useReposStore.getState()

    expect(state.tabs).toEqual([A, B])
    expect(state.activeTab).toBe(A)
    // No "Loading..." flash: the old status stays while the refresh runs.
    expect(state.status[A]).toEqual({ value: status, loading: true, error: null })
    expect(saves(tessera).at(-1)).toEqual({ openTabs: [A, B], activeTab: A })

    refreshing.resolve(status)
    await vi.waitFor(() => expect(useReposStore.getState().status[A]?.loading).toBe(false))
  })

  it('shows the reason when git rejects the folder, and drops it from the recents', async () => {
    const tessera = fakeTessera({
      'repo.open': async (): Promise<OpenRepoResult> => ({ ok: false, reason: 'fatal: not a git repository' })
    })

    useReposStore.setState({ recents: [A, B] })
    await useReposStore.getState().openRepo(B)

    expect(messages()).toEqual([`Could not open ${B}: fatal: not a git repository`])
    expect(useReposStore.getState()).toMatchObject({ tabs: [], activeTab: null, recents: [A] })
    expect(saves(tessera)).toEqual([])
  })

  it('shows an unexpected failure in a notice', async () => {
    fakeTessera({
      'repo.open': async () => {
        throw new Error("Error invoking remote method 'repo.open': Error: worker died")
      }
    })

    await useReposStore.getState().openRepo(A)

    expect(messages()).toEqual(['worker died'])
    expect(useReposStore.getState().tabs).toEqual([])
  })

  it('does nothing before the session is restored', async () => {
    const tessera = fakeTessera()

    useReposStore.setState({ restored: false })
    await useReposStore.getState().openRepo(A)

    expect(tessera.invoke).not.toHaveBeenCalled()
  })

  it('reports a failed session save without breaking the open', async () => {
    fakeTessera({
      'session.save': async () => {
        throw new Error('ipc broke')
      }
    })

    await useReposStore.getState().openRepo(A)
    await vi.waitFor(() => expect(messages()).toContain('Could not save the session: ipc broke'))

    expect(useReposStore.getState().tabs).toEqual([A])
  })
})

describe('pickAndOpen', () => {
  it('changes nothing when the dialog is canceled', async () => {
    const tessera = fakeTessera({ 'repo.pick': async () => null })

    await useReposStore.getState().pickAndOpen()

    expect(tessera.invoke).toHaveBeenCalledTimes(1)
    expect(useReposStore.getState()).toMatchObject({ tabs: [], notices: [] })
  })

  it('opens the picked folder', async () => {
    const tessera = fakeTessera({ 'repo.pick': async () => A })

    await useReposStore.getState().pickAndOpen()

    expect(tessera.invoke).toHaveBeenCalledWith('repo.open', { path: A })
    expect(useReposStore.getState().tabs).toEqual([A])
  })

  it('shows a failed dialog in a notice', async () => {
    fakeTessera({
      'repo.pick': async () => {
        throw new Error('dialog failed')
      }
    })

    await useReposStore.getState().pickAndOpen()

    expect(messages()).toEqual(['dialog failed'])
  })

  it('does nothing before the session is restored', async () => {
    const tessera = fakeTessera()

    useReposStore.setState({ restored: false })
    await useReposStore.getState().pickAndOpen()

    expect(tessera.invoke).not.toHaveBeenCalled()
  })
})

describe('closeTab', () => {
  async function openAll(tessera: { invoke: ReturnType<typeof vi.fn> }): Promise<void> {
    for (const path of [A, B, C]) {
      await useReposStore.getState().openRepo(path)
    }

    tessera.invoke.mockClear()
  }

  it('activates the right neighbour when the active tab closes', async () => {
    const tessera = fakeTessera()

    await openAll(tessera)
    useReposStore.getState().activate(B)
    useReposStore.getState().closeTab(B)

    expect(useReposStore.getState()).toMatchObject({ tabs: [A, C], activeTab: C })
    expect(saves(tessera).at(-1)).toEqual({ openTabs: [A, C], activeTab: C })
  })

  it('activates the left neighbour when the last tab closes', async () => {
    const tessera = fakeTessera()

    await openAll(tessera)
    useReposStore.getState().closeTab(C)

    expect(useReposStore.getState()).toMatchObject({ tabs: [A, B], activeTab: B })
  })

  it('keeps the active tab when another tab closes', async () => {
    const tessera = fakeTessera()

    await openAll(tessera)
    useReposStore.getState().closeTab(A)

    expect(useReposStore.getState()).toMatchObject({ tabs: [B, C], activeTab: C })
    expect(saves(tessera).at(-1)).toEqual({ openTabs: [B, C], activeTab: C })
  })

  it('shows the Welcome page (null) after the last tab closes', async () => {
    const tessera = fakeTessera()

    await useReposStore.getState().openRepo(A)
    useReposStore.getState().closeTab(A)

    expect(useReposStore.getState()).toMatchObject({ tabs: [], activeTab: null, status: {} })
    expect(saves(tessera).at(-1)).toEqual({ openTabs: [], activeTab: null })
  })

  it('ignores a path that is not a tab', async () => {
    const tessera = fakeTessera()

    await openAll(tessera)
    useReposStore.getState().closeTab('C:\\other')

    expect(useReposStore.getState().tabs).toEqual([A, B, C])
    expect(tessera.invoke).not.toHaveBeenCalled()
  })

  it('refreshes the tab that becomes active', async () => {
    const tessera = fakeTessera()

    await openAll(tessera)
    useReposStore.getState().closeTab(C)

    expect(tessera.invoke).toHaveBeenCalledWith('repo.branchStatus', { cwd: B })
  })
})

describe('activate', () => {
  it('shows the Welcome page with null and saves it', async () => {
    const tessera = fakeTessera()

    await useReposStore.getState().openRepo(A)
    useReposStore.getState().activate(null)

    expect(useReposStore.getState().activeTab).toBeNull()
    expect(saves(tessera).at(-1)).toEqual({ openTabs: [A], activeTab: null })
  })

  it('switches tab, saves, and refreshes the new tab', async () => {
    const tessera = fakeTessera()

    await useReposStore.getState().openRepo(A)
    await useReposStore.getState().openRepo(B)
    tessera.invoke.mockClear()
    useReposStore.getState().activate(A)

    expect(useReposStore.getState().activeTab).toBe(A)
    expect(saves(tessera)).toEqual([{ openTabs: [A, B], activeTab: A }])
    expect(tessera.invoke).toHaveBeenCalledWith('repo.branchStatus', { cwd: A })
  })

  it('does not save when the active tab does not change', async () => {
    const tessera = fakeTessera()

    await useReposStore.getState().openRepo(A)
    tessera.invoke.mockClear()
    useReposStore.getState().activate(A)

    expect(saves(tessera)).toEqual([])
  })

  it('ignores a path that is not a tab', async () => {
    fakeTessera()
    await useReposStore.getState().openRepo(A)
    useReposStore.getState().activate('C:\\other')

    expect(useReposStore.getState().activeTab).toBe(A)
  })
})

describe('refresh', () => {
  it('drops a trigger while a request for the same tab runs', async () => {
    const request = deferred<BranchStatus>()
    const tessera = fakeTessera({ 'repo.branchStatus': () => request.promise })

    await useReposStore.getState().openRepo(A)

    const first = useReposStore.getState().refresh(A)
    const second = useReposStore.getState().refresh(A)
    const calls = tessera.invoke.mock.calls.filter(([channel]) => channel === 'repo.branchStatus')

    expect(calls).toHaveLength(1)
    expect(useReposStore.getState().status[A]).toEqual({ value: null, loading: true, error: null })

    request.resolve(status)
    await Promise.all([first, second])

    expect(useReposStore.getState().status[A]).toEqual({ value: status, loading: false, error: null })
  })

  it('runs requests for different tabs at the same time', async () => {
    const a = deferred<BranchStatus>()
    const b = deferred<BranchStatus>()
    const tessera = fakeTessera({
      'repo.branchStatus': (req) => (req as { cwd: string }).cwd === A ? a.promise : b.promise
    })

    await useReposStore.getState().openRepo(A)
    await useReposStore.getState().openRepo(B)

    const calls = tessera.invoke.mock.calls.filter(([channel]) => channel === 'repo.branchStatus')

    expect(calls).toHaveLength(2)

    a.resolve(status)
    b.resolve(status)
    await vi.waitFor(() => expect(useReposStore.getState().status[B]?.loading).toBe(false))
  })

  it('ignores a response that arrives after the tab was closed', async () => {
    const request = deferred<BranchStatus>()

    fakeTessera({ 'repo.branchStatus': () => request.promise })
    await useReposStore.getState().openRepo(A)
    useReposStore.getState().closeTab(A)
    request.resolve(status)
    await Promise.resolve()
    await Promise.resolve()

    expect(useReposStore.getState().status).toEqual({})
  })

  it('ignores the old response when the tab was closed and opened again', async () => {
    const old = deferred<BranchStatus>()
    const fresh = deferred<BranchStatus>()
    const answers = [old.promise, fresh.promise]

    fakeTessera({ 'repo.branchStatus': () => answers.shift() as Promise<BranchStatus> })
    await useReposStore.getState().openRepo(A)
    useReposStore.getState().closeTab(A)
    await useReposStore.getState().openRepo(A)

    old.resolve({ ...status, branch: 'old' })
    await Promise.resolve()
    await Promise.resolve()

    expect(useReposStore.getState().status[A]).toEqual({ value: null, loading: true, error: null })

    fresh.resolve({ ...status, branch: 'fresh' })
    await vi.waitFor(() => expect(useReposStore.getState().status[A]?.value?.branch).toBe('fresh'))
  })

  it('keeps the last good status after a failure, sets the tab error and shows one notice', async () => {
    let fail = false

    fakeTessera({
      'repo.branchStatus': async () => {
        if (fail) {
          throw new Error("Error invoking remote method 'repo.branchStatus': Error: git timed out")
        }

        return status
      }
    })
    await useReposStore.getState().openRepo(A)
    await vi.waitFor(() => expect(useReposStore.getState().status[A]?.value).toEqual(status))

    fail = true
    await useReposStore.getState().refresh(A)

    expect(useReposStore.getState().status[A]).toEqual({
      value: status,
      loading: false,
      error: 'git timed out'
    })
    expect(messages()).toEqual([`Could not refresh ${A}: git timed out`])
  })

  it('does not raise a dismissed banner again for the same message', async () => {
    fakeTessera({
      'repo.branchStatus': async () => {
        throw new Error('git timed out')
      }
    })
    await useReposStore.getState().openRepo(A)
    await vi.waitFor(() => expect(messages()).toHaveLength(1))

    useReposStore.getState().dismissNotice(useReposStore.getState().notices[0].id)
    await useReposStore.getState().refresh(A)
    await useReposStore.getState().refresh(A)

    expect(messages()).toEqual([])
    expect(useReposStore.getState().status[A]?.error).toBe('git timed out')
  })

  it('raises a banner for a different message and again after a good refresh', async () => {
    const answers: (Error | BranchStatus)[] = [
      new Error('first'),
      new Error('second'),
      status,
      new Error('second')
    ]

    fakeTessera({
      'repo.branchStatus': async () => {
        const answer = answers.shift() as Error | BranchStatus

        if (answer instanceof Error) {
          throw answer
        }

        return answer
      }
    })
    await useReposStore.getState().openRepo(A)
    await vi.waitFor(() => expect(messages()).toHaveLength(1))
    await useReposStore.getState().refresh(A)
    await useReposStore.getState().refresh(A)

    expect(useReposStore.getState().status[A]?.error).toBeNull()

    await useReposStore.getState().refresh(A)

    expect(messages()).toEqual([
      `Could not refresh ${A}: first`,
      `Could not refresh ${A}: second`,
      `Could not refresh ${A}: second`
    ])
  })

  it('ignores a tab that is not open', async () => {
    const tessera = fakeTessera()

    await useReposStore.getState().refresh(A)

    expect(tessera.invoke).not.toHaveBeenCalled()
  })
})

describe('restore', () => {
  beforeEach(() => {
    useReposStore.setState({ restoreStarted: false, restored: false })
  })

  it('opens the saved tabs in order and activates the saved active tab', async () => {
    const tessera = fakeTessera({
      'session.load': async () => session({ tabs: [A, B, C], activeTab: B, recents: [C, B, A] })
    })

    await useReposStore.getState().restore()

    expect(useReposStore.getState()).toMatchObject({
      tabs: [A, B, C],
      activeTab: B,
      restored: true,
      notices: []
    })
    // Opened one by one in tab order: the last tab is the most recent, as in main.
    expect(useReposStore.getState().recents).toEqual([C, B, A])
    // Same tabs as saved: no write needed.
    expect(saves(tessera)).toEqual([])
    expect(tessera.invoke).toHaveBeenCalledWith('repo.branchStatus', { cwd: B })
  })

  it('keeps the Welcome page when it was saved as the active tab', async () => {
    fakeTessera({ 'session.load': async () => session({ tabs: [A], activeTab: null }) })

    await useReposStore.getState().restore()

    expect(useReposStore.getState()).toMatchObject({ tabs: [A], activeTab: null })
  })

  it('closes a tab that fails to open, names it in one notice and saves the result', async () => {
    const tessera = fakeTessera({
      'session.load': async () => session({ tabs: [A, B, C], activeTab: A, recents: [A, B, C] }),
      'repo.open': async (req) => {
        const { path } = req as { path: string }

        return path === B
          ? { ok: false, reason: 'fatal: not a git repository' }
          : { ok: true, path }
      }
    })

    await useReposStore.getState().restore()

    expect(useReposStore.getState()).toMatchObject({ tabs: [A, C], activeTab: A, recents: [C, A] })
    expect(messages()).toEqual([`Closed 1 tab:\n${B} (fatal: not a git repository)`])
    expect(saves(tessera)).toEqual([{ openTabs: [A, C], activeTab: A }])
  })

  it('lists the tabs main skipped and the tabs that failed together', async () => {
    fakeTessera({
      'session.load': async () => session({ tabs: [A], activeTab: A, skipped: [B, C] }),
      'repo.open': async () => {
        throw new Error('worker died')
      }
    })

    await useReposStore.getState().restore()

    expect(useReposStore.getState()).toMatchObject({ tabs: [], activeTab: null })
    expect(messages()).toEqual([
      `Closed 3 tabs:\n${B} (folder not found)\n${C} (folder not found)\n${A} (worker died)`
    ])
  })

  it('uses the last tab when the saved active tab fails to open', async () => {
    fakeTessera({
      'session.load': async () => session({ tabs: [A, B, C], activeTab: C }),
      'repo.open': async (req) => {
        const { path } = req as { path: string }

        return path === C ? { ok: false, reason: 'gone' } : { ok: true, path }
      }
    })

    await useReposStore.getState().restore()

    expect(useReposStore.getState()).toMatchObject({ tabs: [A, B], activeTab: B })
  })

  it('uses the canonical path of a tab and drops a duplicate', async () => {
    fakeTessera({
      'session.load': async () => session({ tabs: ['c:\\repos\\a', A], activeTab: A }),
      'repo.open': async () => ({ ok: true, path: A })
    })

    await useReposStore.getState().restore()

    expect(useReposStore.getState()).toMatchObject({ tabs: [A], activeTab: A })
  })

  it('shows a notice and ends restoring when the session cannot be loaded', async () => {
    fakeTessera({
      'session.load': async () => {
        throw new Error('boom')
      }
    })

    await useReposStore.getState().restore()

    expect(messages()).toEqual(['Could not restore the session: boom'])
    expect(useReposStore.getState()).toMatchObject({ tabs: [], restored: true })
  })

  it('runs only once', async () => {
    const tessera = fakeTessera({ 'session.load': async () => session({}) })

    await Promise.all([useReposStore.getState().restore(), useReposStore.getState().restore()])
    await useReposStore.getState().restore()

    expect(tessera.invoke.mock.calls.filter(([channel]) => channel === 'session.load')).toHaveLength(1)
  })
})
