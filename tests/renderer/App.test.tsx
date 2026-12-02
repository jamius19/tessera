/*
* Author: Jamius Siam
* Since: 02/12/2026
*/

import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { APP_NAME } from '@shared/app-info'
import App from '@renderer/App'

describe('App', () => {
  it('renders the app name', () => {
    render(<App />)

    expect(screen.getByText(APP_NAME)).toBeTruthy()
    expect(screen.getByText('No repository')).toBeTruthy()
  })
})
