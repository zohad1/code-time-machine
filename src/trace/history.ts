import type { Frame, HeapObject, Step, Value } from './types.ts';

/** The whole program at one step. */
export interface State {
  /** Calls in progress, outermost first. */
  stack: number[];
  /** Calls left out of the middle of a very deep stack. */
  hidden: number;
  frames: Map<number, Frame>;
  heap: Map<number, HeapObject>;
}

const KEYFRAME_EVERY = 100;

/**
 * Rebuilds the program at any step from the recorded changes.
 *
 * A full state is kept every 100 steps, so a jump to any step replays at most 99 changes.
 */
export class History {
  readonly steps: Step[] = [];
  /** Everything printed, and how much of it existed after each step. */
  output = '';
  private readonly outputEnds: number[] = [];
  private readonly keyframes: State[] = [];
  private readonly latest: State = { stack: [], hidden: 0, frames: new Map(), heap: new Map() };
  private cached: { index: number; state: State } | null = null;

  get length(): number {
    return this.steps.length;
  }

  append(steps: Step[]): void {
    for (const step of steps) {
      apply(this.latest, step);
      if (this.steps.length % KEYFRAME_EVERY === 0) this.keyframes.push(copy(this.latest));
      this.steps.push(step);
      this.output += step.output ?? '';
      this.outputEnds.push(this.output.length);
    }
  }

  /** Text printed after the last step. */
  appendOutput(text: string): void {
    this.output += text;
    if (this.outputEnds.length > 0)
      this.outputEnds[this.outputEnds.length - 1] = this.output.length;
  }

  outputLengthAt(index: number): number {
    return this.outputEnds[index] ?? 0;
  }

  stateAt(index: number): State {
    if (this.cached?.index === index) return this.cached.state;
    const start = Math.floor(index / KEYFRAME_EVERY);
    const keyframe = this.keyframes[start];
    if (!keyframe) throw new RangeError(`There is no step ${index}`);
    const state = copy(keyframe);
    for (let i = start * KEYFRAME_EVERY + 1; i <= index; i++) {
      const step = this.steps[i];
      if (step) apply(state, step);
    }
    this.cached = { index, state };
    return state;
  }

  /** The steps at which a variable, or an object it holds, changed. */
  changesOf(frame: number, name: string): number[] {
    const found: number[] = [];
    const state: State = { stack: [], hidden: 0, frames: new Map(), heap: new Map() };
    let value: string | undefined;
    let inside = new Set<number>();
    this.steps.forEach((step, index) => {
      apply(state, step);
      const next = state.frames.get(frame)?.vars[name];
      const isReassigned = JSON.stringify(next) !== value;
      const isEdited = Object.keys(step.heap ?? {}).some((number) => inside.has(Number(number)));
      if (!next || !(isReassigned || isEdited)) return;
      value = JSON.stringify(next);
      inside = reachable(state, next);
      found.push(index);
    });
    return found;
  }
}

function apply(state: State, step: Step): void {
  if (step.stack) {
    state.stack = step.stack;
    state.hidden = step.hidden ?? 0;
  }
  for (const number in step.frames) {
    const frame = step.frames[number];
    if (frame) state.frames.set(Number(number), frame);
  }
  for (const number in step.heap) {
    const object = step.heap[number];
    if (object) state.heap.set(Number(number), object);
  }
  for (const number of step.gone ?? []) state.heap.delete(number);
}

const copy = (state: State): State => ({
  ...state,
  frames: new Map(state.frames),
  heap: new Map(state.heap),
});

/** Every value directly inside an object. */
export function contents(object: HeapObject): Value[] {
  return object.items ?? object.pairs?.flat() ?? object.fields?.map(([, value]) => value) ?? [];
}

/** The numbers of all objects that can be reached from a value. */
export function reachable(state: State, from: Value): Set<number> {
  const seen = new Set<number>();
  const queue = [from];
  for (let value = queue.pop(); value; value = queue.pop()) {
    if (value[0] !== 'ref' || seen.has(value[1])) continue;
    seen.add(value[1]);
    const object = state.heap.get(value[1]);
    if (object) queue.push(...contents(object));
  }
  return seen;
}

/**
 * Objects that can be reached in more than one way, with a letter for each.
 * Seeing "A" in two places tells the reader that both are the same object.
 */
export function sharedObjects(state: State): Map<number, string> {
  const uses = new Map<number, number>();
  const count = (value: Value) => {
    if (value[0] === 'ref') uses.set(value[1], (uses.get(value[1]) ?? 0) + 1);
  };
  for (const number of state.stack) {
    Object.values(state.frames.get(number)?.vars ?? {}).forEach(count);
  }
  for (const object of state.heap.values()) contents(object).forEach(count);
  const shared = [...uses].filter(([, times]) => times > 1).map(([number]) => number);
  return new Map(shared.sort((a, b) => a - b).map((number, i) => [number, letter(i)]));
}

const letter = (index: number): string =>
  index < 26
    ? String.fromCharCode(65 + index)
    : `${letter(Math.floor(index / 26) - 1)}${letter(index % 26)}`;
