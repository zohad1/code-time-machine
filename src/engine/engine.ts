import type { RunEnd, Step } from '../trace/types.ts';
import type { EngineMessage, RunRequest } from './protocol.ts';

/** One operation may take this long. Python cannot be interrupted, so the worker is ended. */
const PATIENCE = 5000;
/** Steps arrive one by one, thousands a second. The page is told this often, in milliseconds. */
const RHYTHM = 50;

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
  private waiting: Step[] = [];
  private delivery: ReturnType<typeof setTimeout> | undefined;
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
    if (message.type === 'step') {
      this.watch();
      this.waiting.push(JSON.parse(message.json));
      this.delivery ??= setTimeout(() => this.deliver(), RHYTHM);
      return;
    }
    const { handlers } = this.current;
    this.deliver();
    this.finish();
    handlers.onEnd(message.end);
  }

  private deliver(): void {
    clearTimeout(this.delivery);
    this.delivery = undefined;
    const steps = this.waiting;
    this.waiting = [];
    if (steps.length > 0) this.current?.handlers.onSteps(steps);
  }

  private watch(): void {
    clearTimeout(this.watchdog);
    this.watchdog = setTimeout(() => {
      const handlers = this.current?.handlers;
      this.deliver();
      this.restart();
      handlers?.onEnd({ status: 'stuck' });
    }, PATIENCE);
  }

  private finish(): void {
    clearTimeout(this.watchdog);
    clearTimeout(this.delivery);
    this.delivery = undefined;
    this.waiting = [];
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
