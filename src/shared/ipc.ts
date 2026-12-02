/*
* Author: Jamius Siam
* Since: 03/12/2026
*/

import type {
  BranchStatus,
  ConsoleEvent,
  GitResolution,
  OpenRepoResult
} from './git-types'
import type { SessionLoadResult, SessionSnapshot } from './session'

/** Renderer -> main requests. The key is the IPC channel name. */
export type Commands = {
  'git.resolve': { req: void; res: GitResolution }
  /** `null` means the user canceled the file dialog. */
  'git.chooseExe': { req: void; res: GitResolution | null }
  /** Native folder dialog. `null` means the user canceled. */
  'repo.pick': { req: void; res: string | null }
  'repo.open': { req: { path: string }; res: OpenRepoResult }
  'repo.branchStatus': { req: { cwd: string }; res: BranchStatus }
  /** Saved tabs and recents. Folders that are gone are already removed. */
  'session.load': { req: void; res: SessionLoadResult }
  /** The renderer fires and forgets. Main logs a failed write and does not reject. */
  'session.save': { req: SessionSnapshot; res: void }
}

/** Main -> renderer events. */
export type Events = {
  'git.console': ConsoleEvent
}

/** Channels the preload may forward. Adding a channel to `Commands` or `Events` fails to compile until it is listed here. */
export const COMMAND_CHANNELS = {
  'git.resolve': true,
  'git.chooseExe': true,
  'repo.pick': true,
  'repo.open': true,
  'repo.branchStatus': true,
  'session.load': true,
  'session.save': true
} satisfies Record<keyof Commands, true>

export const EVENT_CHANNELS = {
  'git.console': true
} satisfies Record<keyof Events, true>

type ReqArgs<K extends keyof Commands> = Commands[K]['req'] extends void
  ? []
  : [req: Commands[K]['req']]

/** The `window.tessera` bridge. */
export type TesseraApi = {
  invoke<K extends keyof Commands>(
    channel: K,
    ...args: ReqArgs<K>
  ): Promise<Commands[K]['res']>
  on<K extends keyof Events>(
    event: K,
    listener: (payload: Events[K]) => void
  ): () => void
}

/** Main -> worker methods. */
export type WorkerMethods = {
  'git.resolve': {
    params: { customPath: string | null; bundledPath: string | null }
    result: GitResolution
  }
  'repo.open': { params: { path: string }; result: OpenRepoResult }
  'repo.branchStatus': { params: { cwd: string }; result: BranchStatus }
}

/** Messages sent by main to the worker (`child.postMessage`). */
export type WorkerInbound =
  | { type: 'req'; id: number; method: string; params: unknown }
  | { type: 'cancel'; id: number }

/** Messages sent by the worker to main (`parentPort.postMessage`). */
export type WorkerOutbound =
  | { type: 'res'; id: number; ok: true; value: unknown }
  | { type: 'res'; id: number; ok: false; error: string }
  | { type: 'event'; name: string; payload: unknown }
