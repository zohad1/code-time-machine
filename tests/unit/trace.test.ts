import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { EXAMPLES } from '../../src/examples/examples.ts';
import { inline } from '../../src/trace/changes.ts';
import { History, type State, sharedObjects } from '../../src/trace/history.ts';
import { explainEnd, narrate, type Part } from '../../src/trace/narrate.ts';
import type { RunEnd, Step, Value } from '../../src/trace/types.ts';

interface Recording {
  source: string;
  end: RunEnd;
  steps: Step[];
}

/** Real recordings, made by the Python recorder. */
function load(id: string) {
  const file = new URL(`../../public/examples/${id}.json`, import.meta.url);
  const recording = JSON.parse(readFileSync(file, 'utf8')) as Recording;
  const history = new History();
  history.append(recording.steps);
  return { ...recording, history };
}

const plain = (parts: Part[]) =>
  parts.map((part) => (typeof part === 'string' ? part : part.code)).join('');

const story = (id: string) => {
  const { history, source } = load(id);
  return history.steps.map((_, i) => plain(narrate(history, i, source.split('\n'))));
};

const variable = (state: State, name: string): Value => {
  const value = state.frames.get(state.stack.at(-1) ?? -1)?.vars[name];
  if (!value) throw new Error(`There is no variable ${name}`);
  return value;
};

describe('recorded examples', () => {
  it.each(EXAMPLES)('$id matches its program', ({ id }) => {
    const { source, history } = load(id);
    const program = readFileSync(new URL(`../../examples/${id}.py`, import.meta.url), 'utf8');
    expect(source).toBe(program.replaceAll('\r\n', '\n'));
    expect(history.length).toBeGreaterThan(5);
  });

  it.each(EXAMPLES)('$id has a sentence for every step', ({ id }) => {
    for (const sentence of story(id)) {
      expect(sentence).toMatch(/^[A-Za-z_].*\.$/s);
      expect(sentence).not.toMatch(/undefined|null|\[object/);
    }
  });
});

describe('history', () => {
  it('gives the same state in any order of visiting', () => {
    const { history } = load('quicksort');
    const forwards = history.steps.map((_, i) => JSON.stringify(serialise(history.stateAt(i))));
    for (let i = history.length - 1; i >= 0; i--) {
      expect(JSON.stringify(serialise(history.stateAt(i)))).toBe(forwards[i]);
    }
  });

  it('accepts steps in batches', () => {
    const { steps, history } = load('fibonacci');
    const batched = new History();
    for (let i = 0; i < steps.length; i += 7) batched.append(steps.slice(i, i + 7));
    const last = history.length - 1;
    expect(serialise(batched.stateAt(last))).toEqual(serialise(history.stateAt(last)));
    expect(batched.output).toBe(history.output);
  });

  it('knows what was printed by each step', () => {
    const { history } = load('generator');
    const printed = history.steps.map((_, i) => history.output.slice(0, history.outputLengthAt(i)));
    expect(printed[0]).toBe('');
    expect(printed).toContain('3\n');
    expect(printed.at(-1)).toBe('3\n2\n1\nLift off\n');
  });

  it('finds every change of a variable, including edits through another name', () => {
    const { history, source } = load('shared-list');
    const steps = history.changesOf(1, 'tuesday');
    const lines = source.split('\n');
    expect(steps.map((i) => plain(narrate(history, i, lines)))).toEqual([
      'Line 2 made tuesday point to the same list as monday.',
      "Line 3 added 'eggs' to monday, which is also tuesday.",
    ]);
  });

  it('marks objects that are used in two places', () => {
    const { history } = load('shared-list');
    const state = history.stateAt(history.length - 1);
    const shared = sharedObjects(state);
    expect(shared.get(variable(state, 'monday')[1] as number)).toBe('A');
    expect(variable(state, 'tuesday')).toEqual(variable(state, 'monday'));
    expect(shared.has(variable(state, 'wednesday')[1] as number)).toBe(false);
  });
});

describe('narration', () => {
  it.each([
    ['quicksort', 'The check numbers[i] < pivot on line 7 was true.'],
    ['quicksort', 'Line 8 changed numbers[0] from 7 to 2 and numbers[1] from 2 to 7.'],
    ['default-argument', "add_item was called with item = 'dates' and basket = ['apples']."],
    ['default-argument', 'Line 7 made sara point to the same list as ali.'],
    ['linked-list', "A new Node is being made with value = 'caboose' and next = None."],
    ['linked-list', 'The new Node is ready.'],
    ['find-the-bug', 'Line 5 failed: ZeroDivisionError, division by zero.'],
    ['find-the-bug', 'The loop on line 3 ended.'],
    ['generator', 'countdown handed over 3 and paused.'],
    ['fibonacci', 'fibonacci returned 1.'],
  ])('%s: %s', (id, sentence) => {
    expect(story(id)).toContain(sentence);
  });

  it('explains every way a run can stop early', () => {
    expect(explainEnd({ status: 'finished' }, 5)).toBeNull();
    const statuses = [
      'error', 'syntax-error', 'needs-input', 'too-many-steps', 'too-much-output', 'too-large', 'stuck',
    ] as const; // biome-ignore format: one line reads better
    for (const status of statuses) {
      const text = explainEnd({ status, type: 'E', message: 'm', line: 1, prompt: 'p' }, 5);
      expect(text?.title).toBeTruthy();
      expect(text?.help).toBeTruthy();
    }
  });
});

describe('values on one line', () => {
  const state: State = {
    stack: [],
    hidden: 0,
    frames: new Map(),
    heap: new Map([
      [1, { type: 'list', size: 1, items: [['ref', 1]] }],
      [2, { type: 'tuple', size: 1, items: [['int', '1']] }],
      [3, { type: 'set', size: 0, items: [] }],
      [
        4,
        {
          type: 'dict',
          size: 1,
          pairs: [
            [
              ['str', "'a'"],
              ['ref', 2],
            ],
          ],
        },
      ],
      [5, { type: 'list', size: 500, items: [['int', '1']] }],
    ]),
  };

  it.each([
    [1, '[…]'],
    [2, '(1,)'],
    [3, 'set()'],
    [4, "{'a': (1,)}"],
    [5, '[1, …]'],
  ])('writes object %i as %s', (number, text) => {
    expect(inline(['ref', number], state)).toBe(text);
  });
});

const serialise = (state: State) => ({
  ...state,
  frames: [...state.frames].sort(([a], [b]) => a - b),
  heap: [...state.heap].sort(([a], [b]) => a - b),
});

it('does not confuse the name of a list with the name of what was put in it', () => {
  const vars = (a: Value, b: Value, extra: Value): Step['frames'] => ({
    1: { name: 'main program', line: 1, vars: { rows: a, table: b, row: extra } },
  });
  const history = new History();
  history.append([
    {
      kind: 'line', line: 1, frame: 1, stack: [1], frames: vars(['ref', 1], ['ref', 1], ['ref', 2]),
      heap: {
        1: { type: 'list', size: 1, items: [['int', '0']] },
        2: { type: 'list', size: 0, items: [] },
      },
    },
    {
      kind: 'end', line: 1, done: 1, frame: 1,
      heap: { 1: { type: 'list', size: 1, items: [['ref', 2]] } },
    },
  ]); // biome-ignore format: compact on purpose
  expect(plain(narrate(history, 1, ['rows[0] = row']))).toBe(
    'Line 1 made rows[0] point to the same list as row. The program finished.',
  );
});
