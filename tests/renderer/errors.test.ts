/*
* Author: Jamius Siam
* Since: 03/12/2026
*/

import { describe, expect, it } from 'vitest'
import { errorMessage } from '@renderer/lib/errors'

describe('errorMessage', () => {
  it("strips Electron's remote method prefix and the Error: label", () => {
    const error = new Error("Error invoking remote method 'repo.open': Error: Git worker exited with code 1")

    expect(errorMessage(error)).toBe('Git worker exited with code 1')
  })

  it('strips the prefix when no Error: label follows', () => {
    const error = new Error("Error invoking remote method 'repo.open': Blocked IPC call")

    expect(errorMessage(error)).toBe('Blocked IPC call')
  })

  it('keeps a plain message', () => {
    expect(errorMessage(new Error('boom'))).toBe('boom')
  })

  it('keeps an "Error:" that is part of the real message', () => {
    expect(errorMessage(new Error('Error: not ours'))).toBe('Error: not ours')
  })

  it('converts a non-Error value to text', () => {
    expect(errorMessage('plain')).toBe('plain')
  })
})
