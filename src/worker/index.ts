/*
* Author: Jamius Siam
* Since: 03/12/2026
*/

import { MIN_GIT_VERSION } from '@shared/app-info'
import { probeGit, resolveGit } from './git-resolver'
import { createGitRunner, type GitRunner } from './git-runner'
import { openRepo } from './repo'
import { createRouter } from './router'
import { getBranchStatus } from './status'

// Module state: the runner for the resolved git exe. `git.resolve` replaces it.
let runner: GitRunner | null = null

function requireRunner(): GitRunner {
  if (runner === null) {
    throw new Error('Git is not resolved yet')
  }

  return runner
}

// Entry of the git utility process. Main forks this file.
const router = createRouter(
  {
    'git.resolve': async ({ customPath, bundledPath }) => {
      const resolution = await resolveGit({
        customPath,
        bundledPath,
        minVersion: MIN_GIT_VERSION,
        probe: probeGit
      })

      runner = resolution.ok
        ? createGitRunner({
            exe: resolution.exe,
            onConsole: (event) => router.emit('git.console', event)
          })
        : null

      return resolution
    },

    'repo.open': ({ path }) => openRepo(requireRunner(), path),

    'repo.branchStatus': ({ cwd }) => getBranchStatus(requireRunner(), cwd)
  },
  process.parentPort
)
