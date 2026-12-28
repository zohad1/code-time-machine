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
  /** One step, still as text, which copies faster. */
  | { type: 'step'; id: number; json: string }
  | { type: 'end'; id: number; end: RunEnd };
