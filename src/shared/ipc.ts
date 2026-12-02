/*
* Author: Jamius Siam
* Since: 03/12/2026
*/

import type { GitResolution } from './git-types'

/** Renderer -> main requests. The key is the IPC channel name. */
export type Commands = {
  'git.resolve': { req: void; res: GitResolution }
  /** `null` means the user canceled the file dialog. */
  'git.chooseExe': { req: void; res: GitResolution | null }
}

/** Main -> renderer events. Empty until M3. */
export type Events = Record<never, never>

/** Channels the preload may forward. Adding a channel to `Commands` or `Events` fails to compile until it is listed here. */
export const COMMAND_CHANNELS = {
  'git.resolve': true,
  'git.chooseExe': true
} satisfies Record<keyof Commands, true>

export const EVENT_CHANNELS = {} satisfies Record<keyof Events, true>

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
