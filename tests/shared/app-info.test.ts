/*
* Author: Jamius Siam
* Since: 02/12/2026
*/

import { describe, expect, it } from 'vitest'
import { APP_NAME } from '@shared/app-info'

describe('app-info', () => {
  it('exposes the app name through the @shared alias', () => {
    expect(APP_NAME).toBe('Tessera')
  })
})
