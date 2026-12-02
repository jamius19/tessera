/*
* Author: Jamius Siam
* Since: 03/12/2026
*/

export type GitSource = 'custom' | 'system' | 'bundled'

export type GitAttempt = {
  source: GitSource
  path: string
  problem: string
}

export type GitResolution =
  | {
      ok: true
      exe: string
      version: string
      source: GitSource
    }
  | {
      ok: false
      minVersion: string
      attempts: GitAttempt[]
    }
