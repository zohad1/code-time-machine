import { type Change, changesBetween, inline } from './changes.ts';
import type { History, State } from './history.ts';
import type { RunEnd } from './types.ts';

/** Part of a sentence. Code is shown in the code font. */
export type Part = string | { code: string };

const code = (value: string): Part => ({ code: value });
const MOST_CHANGES = 3;
const CONSTRUCTOR = '.__init__';

/** Says in plain words what the program just did. */
export function narrate(history: History, index: number, source: string[]): Part[] {
  const step = history.steps[index];
  if (!step) return [];
  const state = history.stateAt(index);
  const before = index > 0 ? history.stateAt(index - 1) : null;
  const name = state.frames.get(step.frame)?.name ?? 'the function';

  switch (step.kind) {
    case 'call': {
      const isNew = name.endsWith(CONSTRUCTOR);
      const args = Object.entries(state.frames.get(step.frame)?.vars ?? {});
      const shown = isNew ? args.slice(1) : args; // Without `self`, which is still empty.
      const start: Part[] = isNew
        ? ['A new ', code(name.replace(CONSTRUCTOR, '')), ' is being made']
        : [code(name), ' was called'];
      const list = shown.map(([key, value]): Part[] => [
        code(`${key} = ${inline(value, state, 26)}`),
      ]);
      return [...start, ...(list.length > 0 ? [' with ', ...join(list)] : []), '.'];
    }
    case 'return': {
      if (name.endsWith(CONSTRUCTOR)) {
        return ['The new ', code(name.replace(CONSTRUCTOR, '')), ' is ready.'];
      }
      if (!step.value || step.value[0] === 'none') return [code(name), ' finished.'];
      return [code(name), ' returned ', returned(step.value), '.'];
    }
    case 'yield':
      return [
        code(name),
        ' handed over ',
        returned(step.value ?? ['none', 'None']),
        ' and paused.',
      ];
    case 'resume':
      return [code(name), ' continued where it had paused.'];
    case 'raise': {
      const type = code(step.error?.type ?? 'error');
      if (history.steps[index - 1]?.kind === 'unwind') {
        return ['The ', type, ` arrived at line ${step.line}, where the call was made.`];
      }
      const message = step.error?.message ? `, ${step.error.message}` : '';
      return [`Line ${step.line} failed: `, type, `${message}.`];
    }
    case 'unwind':
      return name === 'main program'
        ? ['The error was not caught, so the program stopped.']
        : ['The error was not caught in ', code(name), ', so it passes to the caller.'];
    default:
      return afterLine(
        step.done,
        step.line,
        step.kind === 'end',
        step.output,
        source,
        state,
        before,
      );
  }
}

const returned = (value: [string, string | number]): Part =>
  value[0] === 'object' ? `a ${value[1]}` : code(String(value[1]));

function afterLine(
  done: number | undefined,
  next: number,
  isEnd: boolean,
  output: string | undefined,
  source: string[],
  state: State,
  before: State | null,
): Part[] {
  if (!done) return next === 1 ? ['Ready to start.'] : [`Starting at line ${next}.`];
  const changes = changesBetween(before, state);
  const shown = changes
    .slice(0, MOST_CHANGES)
    .map((change, i) => sentence(change, state, before, changes[i - 1]));
  const line = source[done - 1]?.trim() ?? '';
  const start = `Line ${done} `;
  if (shown.length > 0) {
    const more = changes.length - shown.length;
    if (more > 0) shown.push([`${more} more ${more === 1 ? 'change' : 'changes'}`]);
    return [start, ...join(shown), '.', ...(isEnd ? [' The program finished.'] : [])];
  }
  if (output) return [`${start}printed `, code(JSON.stringify(output.replace(/\n$/, ''))), '.'];
  if (isEnd) return ['The program finished.'];
  const condition = line.match(/^(?:if|elif|while)\b\s*(.+?):/)?.[1];
  if (condition) {
    const answer = isInside(done, next, source) ? 'true' : 'false';
    return ['The check ', code(condition), ` on line ${done} was ${answer}.`];
  }
  if (/^for\b/.test(line) && !isInside(done, next, source))
    return [`The loop on line ${done} ended.`];
  if (/^(def|class|import|from|async def)\b/.test(line)) {
    return [
      start,
      'defined ',
      code(line.replace(/[:(].*$/, '').replace(/^(async )?(def|class) /, '')),
      '.',
    ];
  }
  return [`${start}ran. No variable changed.`];
}

function sentence(
  change: Change,
  state: State,
  before: State | null,
  previous: Change | undefined,
): Part[] {
  const { where, how, sameAs, alsoKnownAs } = change;
  const value = change.after && code(inline(change.after, state));
  const old = change.before && code(inline(change.before, before ?? state));
  // "set a to 1 and b to 2" instead of "set a to 1 and set b to 2".
  const verb = (word: string) => (previous?.how === how && !previous.sameAs ? '' : `${word} `);

  if (sameAs && change.after?.[0] === 'ref' && (how === 'set' || how === 'changed')) {
    const type = state.heap.get(change.after[1])?.type ?? 'object';
    return ['made ', code(where), ' point to the same ', type, ' as ', code(sameAs)];
  }
  const also: Part[] = alsoKnownAs ? [', which is also ', code(alsoKnownAs)] : [];
  if (how === 'set' && value) return [verb('set'), code(where), ' to ', value];
  if (how === 'added' && value) return ['added ', value, ' to ', code(where), ...also];
  if (how === 'removed' && old) return ['removed ', old, ' from ', code(where), ...also];
  if (how === 'changed' && old && value) {
    return [verb('changed'), code(where), ' from ', old, ' to ', value];
  }
  return ['deleted ', code(where)];
}

/** Joins parts as "a, b and c". */
function join(list: Part[][]): Part[] {
  return list.flatMap((parts, i) => {
    if (i === 0) return parts;
    return [i === list.length - 1 ? ' and ' : ', ', ...parts];
  });
}

/** Whether the next line belongs to the block opened on the finished line. */
function isInside(done: number, next: number, source: string[]): boolean {
  const indent = (line: number) => source[line - 1]?.match(/^\s*/)?.[0].length ?? 0;
  if (next === done) return true; // `while x: do()` on one line.
  if (next < done) return false;
  for (let line = done + 1; line <= next; line++) {
    if (source[line - 1]?.trim() && indent(line) <= indent(done)) return false;
  }
  return true;
}

/** Explains why a run ended early. Returns null when it simply finished. */
export function explainEnd(end: RunEnd, steps: number): { title: string; help: string } | null {
  switch (end.status) {
    case 'finished':
      return null;
    case 'error':
      return {
        title: `${end.type}${end.line ? ` on line ${end.line}` : ''}`,
        help: end.message || 'The program raised this error and nothing caught it.',
      };
    case 'syntax-error':
      return { title: `Python cannot read line ${end.line}`, help: `${end.message}.` };
    case 'needs-input':
      return { title: 'The program is waiting for input', help: end.prompt?.trim() ?? '' };
    case 'too-many-steps':
      return {
        title: `Stopped after ${steps.toLocaleString('en')} steps`,
        help: 'If this was not planned, look for a loop that never ends. All steps so far are kept.',
      };
    case 'too-much-output':
      return { title: 'Stopped because it printed too much', help: 'All steps so far are kept.' };
    case 'too-large':
      return {
        title: 'Stopped because it held too much data',
        help: 'Try the same program with fewer items. All steps so far are kept.',
      };
    case 'stuck':
      return {
        title: 'Stopped because one line took more than 5 seconds',
        help: 'Try smaller numbers. All steps up to that line are kept.',
      };
  }
}
