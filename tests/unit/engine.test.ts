import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Engine, type EngineStatus } from '../../src/engine/engine.ts';
import type { EngineMessage, RunRequest } from '../../src/engine/protocol.ts';
import type { RunEnd, Step } from '../../src/trace/types.ts';

class FakeWorker extends EventTarget {
  requests: RunRequest[] = [];
  isEnded = false;
  postMessage(request: RunRequest) {
    this.requests.push(request);
  }
  terminate() {
    this.isEnded = true;
  }
  say(data: EngineMessage) {
    this.dispatchEvent(new MessageEvent('message', { data }));
  }
  step(id: number, line: number) {
    this.say({ type: 'step', id, json: JSON.stringify({ kind: 'line', line, frame: 1 }) });
  }
}

let workers: FakeWorker[];
let statuses: EngineStatus[];
let lines: number[][];
let ends: RunEnd[];
let engine: Engine;
const worker = () => workers.at(-1) as FakeWorker;
const handlers = {
  onSteps: (steps: Step[]) => lines.push(steps.map((step) => step.line)),
  onEnd: (end: RunEnd) => ends.push(end),
};

beforeEach(() => {
  vi.useFakeTimers();
  workers = [];
  statuses = [];
  lines = [];
  ends = [];
  engine = new Engine(
    () => {
      workers.push(new FakeWorker());
      return worker() as unknown as Worker;
    },
    (status) => statuses.push(status),
  );
});
afterEach(() => vi.useRealTimers());

describe('engine', () => {
  it('groups the steps of a run, and gives the rest before the end', () => {
    engine.run('x', ['a'], handlers);
    expect(worker().requests).toEqual([{ id: 1, source: 'x', inputs: ['a'] }]);
    worker().say({ type: 'ready' });
    worker().step(1, 1);
    worker().step(1, 2);
    expect(lines).toEqual([]);
    vi.advanceTimersByTime(60);
    worker().step(1, 3);
    worker().say({ type: 'end', id: 1, end: { status: 'finished' } });
    expect(lines).toEqual([[1, 2], [3]]);
    expect(ends).toEqual([{ status: 'finished' }]);
    vi.advanceTimersByTime(60_000);
    expect(ends).toHaveLength(1);
  });

  it('waits for Python to load, however long that takes', () => {
    engine.run('x', [], handlers);
    vi.advanceTimersByTime(60_000);
    expect(ends).toEqual([]);
    expect(workers).toHaveLength(1);
  });

  it('ends a program that hangs, keeps its steps and starts again', () => {
    engine.run('x', [], handlers);
    worker().say({ type: 'ready' });
    worker().step(1, 7);
    vi.advanceTimersByTime(5000);
    expect(lines).toEqual([[7]]);
    expect(ends).toEqual([{ status: 'stuck' }]);
    expect(workers.map(({ isEnded }) => isEnded)).toEqual([true, false]);
    expect(statuses).toEqual(['loading', 'ready', 'loading']);
  });

  it('is patient with a program that keeps making steps', () => {
    engine.run('x', [], handlers);
    worker().say({ type: 'ready' });
    for (let i = 0; i < 5; i++) {
      vi.advanceTimersByTime(4000);
      worker().step(1, i);
    }
    expect(ends).toEqual([]);
  });

  it('ignores what is left of an earlier run', () => {
    const first = { onSteps: vi.fn(), onEnd: vi.fn() };
    engine.run('first', [], first);
    const old = worker();
    old.say({ type: 'ready' });
    old.step(1, 1);
    engine.run('second', [], handlers);
    old.say({ type: 'end', id: 1, end: { status: 'finished' } });
    vi.advanceTimersByTime(60);
    expect(first.onSteps).not.toHaveBeenCalled();
    expect(first.onEnd).not.toHaveBeenCalled();
    expect(old.isEnded).toBe(true);
    expect(worker().requests[0]?.source).toBe('second');
  });

  it('reports a failed load and tries again on the next run', () => {
    engine.load();
    worker().say({ type: 'failed', message: 'offline' });
    expect(statuses).toEqual(['loading', 'failed']);
    engine.run('x', [], handlers);
    expect(workers).toHaveLength(2);
  });
});
