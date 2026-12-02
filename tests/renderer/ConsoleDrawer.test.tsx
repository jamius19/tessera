/*
* Author: Jamius Siam
* Since: 03/12/2026
*/

import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import ConsoleDrawer from '@renderer/components/console/ConsoleDrawer'
import { useConsoleStore } from '@renderer/stores/console-store'

function run(
  id: string,
  args: string[],
  result: { exitCode?: number | null; stdout?: string; stderr?: string; error?: string; truncated?: boolean } | null
): void {
  const { apply } = useConsoleStore.getState()

  apply({ kind: 'start', id, cwd: 'C:\\work\\my-repo', args, startedAt: 1000 })

  if (result) {
    apply({
      kind: 'end',
      id,
      exitCode: result.exitCode === undefined ? 0 : result.exitCode,
      durationMs: 42,
      stdout: result.stdout ?? '',
      stderr: result.stderr ?? '',
      truncated: result.truncated ?? false,
      canceled: false,
      ...(result.error !== undefined && { error: result.error })
    })
  }
}

beforeEach(() => {
  useConsoleStore.setState({ entries: [], open: true })
})

describe('ConsoleDrawer', () => {
  it('says when there are no commands', () => {
    render(<ConsoleDrawer />)

    expect(screen.getByText('No git commands yet')).toBeTruthy()
  })

  it('shows a row with repo name, command, exit code and duration', () => {
    run('a', ['-c', 'core.quotepath=false', 'status', '--branch'], { stdout: 'x' })
    render(<ConsoleDrawer />)

    expect(screen.getByText('my-repo')).toBeTruthy()
    expect(screen.getByText('git -c core.quotepath=false status --branch')).toBeTruthy()
    expect(screen.getByText('0')).toBeTruthy()
    expect(screen.getByText('42 ms')).toBeTruthy()
  })

  it('quotes an argument that has a space', () => {
    run('a', ['commit', '-m', 'two words'], {})
    render(<ConsoleDrawer />)

    expect(screen.getByText('git commit -m "two words"')).toBeTruthy()
  })

  it('shows running for a command without an end', () => {
    run('a', ['fetch'], null)
    render(<ConsoleDrawer />)

    expect(screen.getByText('running…')).toBeTruthy()
  })

  it('styles a non-zero exit as danger and a zero exit as muted', () => {
    run('ok', ['status'], { exitCode: 0 })
    run('bad', ['rev-parse'], { exitCode: 128 })
    render(<ConsoleDrawer />)

    expect(screen.getByText('128').className).toContain('text-danger')
    expect(screen.getByText('0').className).not.toContain('text-danger')
  })

  it('shows output only after a click, stderr styled as danger', () => {
    run('a', ['rev-parse'], { exitCode: 128, stdout: 'some out', stderr: 'fatal: not a git repository' })
    render(<ConsoleDrawer />)

    expect(screen.queryByText('fatal: not a git repository')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: /rev-parse/ }))

    expect(screen.getByText('some out')).toBeTruthy()
    expect(screen.getByText('fatal: not a git repository').className).toContain('text-danger')

    fireEvent.click(screen.getByRole('button', { name: /rev-parse/ }))

    expect(screen.queryByText('some out')).toBeNull()
  })

  it('shows the start error and the truncation note', () => {
    run('a', ['status'], { exitCode: null, error: 'spawn git ENOENT', truncated: true })
    render(<ConsoleDrawer />)

    expect(screen.getByText('error')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: /status/ }))

    expect(screen.getByText('spawn git ENOENT')).toBeTruthy()
    expect(screen.getByText('Output cut at 64 KiB')).toBeTruthy()
  })

  it('Clear removes the rows', () => {
    run('a', ['status'], {})
    render(<ConsoleDrawer />)

    fireEvent.click(screen.getByRole('button', { name: 'Clear' }))

    expect(screen.getByText('No git commands yet')).toBeTruthy()
  })
})
