/*
* Author: Jamius Siam
* Since: 03/12/2026
*/

import { MIN_GIT_VERSION } from '@shared/app-info'
import { probeGit, resolveGit } from './git-resolver'
import { createRouter } from './router'

// Entry of the git utility process. Main forks this file.
createRouter(
  {
    'git.resolve': ({ customPath, bundledPath }) =>
      resolveGit({
        customPath,
        bundledPath,
        minVersion: MIN_GIT_VERSION,
        probe: probeGit
      })
  },
  process.parentPort
)
