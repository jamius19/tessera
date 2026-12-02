/*
* Author: Jamius Siam
* Since: 03/12/2026
*/

import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import Notices from '@renderer/components/shell/Notices'
import { useAppStore } from '@renderer/stores/app-store'
import { initialReposState, useReposStore } from '@renderer/stores/repos-store'

beforeEach(() => {
  useAppStore.setState({ error: null })
  useReposStore.setState({ ...initialReposState })
})

describe('Notices', () => {
  it('renders nothing without banners', () => {
    const { container } = render(<Notices />)

    expect(container.firstChild).toBeNull()
  })

  it('puts every banner in one scroll container with a height cap', () => {
    useAppStore.setState({ error: 'worker died' })
    useReposStore.setState({
      notices: Array.from({ length: 8 }, (_, index) => ({ id: index, message: `notice ${index}` }))
    })
    render(<Notices />)

    const alerts = screen.getAllByRole('alert')

    expect(alerts).toHaveLength(9)
    expect(alerts[0].parentElement?.className).toContain('max-h-40')
    expect(alerts[0].parentElement?.className).toContain('overflow-y-auto')
    expect(new Set(alerts.map((alert) => alert.parentElement)).size).toBe(1)
  })
})
