import type { RunEnd } from '../trace/types.ts';

/** Messages between the page and the worker that runs Python. */
export interface RunRequest {
  id: number;
  source: string;
  inputs: string[];
}

export type EngineMessage =
  | { type: 'ready' }
  /** Python could not be loaded. */
  | { type: 'failed'; message: string }
  /** `json` is an array of steps. It stays text until the page needs it, which copies faster. */
  | { type: 'steps'; id: number; json: string }
  | { type: 'end'; id: number; end: RunEnd };
