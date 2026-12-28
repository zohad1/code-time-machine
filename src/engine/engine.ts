import type { RunEnd, Step } from '../trace/types.ts';
import type { EngineMessage, RunRequest } from './protocol.ts';

/** One operation may take this long. Python cannot be interrupted, so the worker is ended. */
const PATIENCE = 5000;

export interface RunHandlers {
  onSteps: (steps: Step[]) => void;
  onEnd: (end: RunEnd) => void;
}

export type EngineStatus = 'idle' | 'loading' | 'ready' | 'failed';

/** Runs programs in a worker, one at a time, and survives those that never answer. */
export class Engine {
  private worker: Worker | null = null;
  private current: { id: number; handlers: RunHandlers } | null = null;
  private watchdog: ReturnType<typeof setTimeout> | undefined;
  private lastId = 0;
  private isReady = false;

  private readonly createWorker: () => Worker;
  private readonly onStatus: (status: EngineStatus) => void;

  constructor(createWorker: () => Worker, onStatus: (status: EngineStatus) => void) {
    this.createWorker = createWorker;
    this.onStatus = onStatus;
  }

  /** Loads Python. Safe to call more than once. */
  load(): void {
    if (this.worker) return;
    this.onStatus('loading');
    this.worker = this.createWorker();
    this.worker.addEventListener('message', ({ data }: MessageEvent<EngineMessage>) => {
      this.receive(data);
    });
    this.worker.addEventListener('error', () => this.fail());
  }

  run(source: string, inputs: string[], handlers: RunHandlers): void {
    if (this.current) this.restart();
    this.load();
    this.lastId += 1;
    this.current = { id: this.lastId, handlers };
    const request: RunRequest = { id: this.lastId, source, inputs };
    this.worker?.postMessage(request);
    if (this.isReady) this.watch();
  }

  private receive(message: EngineMessage): void {
    if (message.type === 'ready') {
      this.isReady = true;
      this.onStatus('ready');
      if (this.current) this.watch();
      return;
    }
    if (message.type === 'failed') {
      this.fail();
      return;
    }
    if (message.id !== this.current?.id) return;
    const { handlers } = this.current;
    if (message.type === 'steps') {
      this.watch();
      handlers.onSteps(JSON.parse(message.json));
      return;
    }
    this.finish();
    handlers.onEnd(message.end);
  }

  private watch(): void {
    clearTimeout(this.watchdog);
    this.watchdog = setTimeout(() => {
      const handlers = this.current?.handlers;
      this.restart();
      handlers?.onEnd({ status: 'stuck' });
    }, PATIENCE);
  }

  private finish(): void {
    clearTimeout(this.watchdog);
    this.current = null;
  }

  private restart(): void {
    this.finish();
    this.worker?.terminate();
    this.worker = null;
    this.isReady = false;
    this.load();
  }

  private fail(): void {
    this.finish();
    this.worker?.terminate();
    this.worker = null;
    this.isReady = false;
    this.onStatus('failed');
  }
}
