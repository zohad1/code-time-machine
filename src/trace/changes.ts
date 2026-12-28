import { contents, type State } from './history.ts';
import type { HeapObject, Value } from './types.ts';

export interface Change {
  /** Where, as the reader would write it: `total`, `scores[2]` or `node.next`. */
  where: string;
  how: 'set' | 'changed' | 'added' | 'removed' | 'deleted';
  before?: Value;
  after?: Value;
  /** Another name for the object that was edited in place. */
  alsoKnownAs?: string;
  /** The name of a variable that already held the assigned object. */
  sameAs?: string;
}

/** Everything that differs between two steps, as seen from the current call. */
export function changesBetween(before: State | null, after: State): Change[] {
  const current = after.stack.at(-1);
  if (current === undefined) return [];
  const changes: Change[] = [];
  for (const number of after.stack) {
    const now = after.frames.get(number)?.vars ?? {};
    const old = before?.stack.includes(number) ? before.frames.get(number)?.vars : undefined;
    if (!old) continue; // A call that just began. Its arguments are part of the call itself.
    for (const [name, value] of Object.entries(now)) {
      if (!old[name]) changes.push({ where: name, how: 'set', after: value });
      else if (!same(old[name], value)) {
        changes.push({ where: name, how: 'changed', before: old[name], after: value });
      }
    }
    for (const [name, value] of Object.entries(old)) {
      if (!now[name]) changes.push({ where: name, how: 'deleted', before: value });
    }
  }
  const paths = pathsFromCall(after, current);
  for (const [number, object] of after.heap) {
    const old = before?.heap.get(number);
    if (!old || old === object) continue;
    const path = paths.get(number);
    const alsoKnownAs = namesOf(after, number).find((name) => name !== path);
    changes.push(...inside(old, object, path).map((change) => ({ ...change, alsoKnownAs })));
  }
  return changes.map((change) => {
    const [kind, number] = change.after ?? [];
    // An object that existed before now has one more name. Nothing was copied.
    if (kind !== 'ref' || !before?.heap.has(number as number)) return change;
    // Names in a call that just ended are gone, so they would only confuse.
    const visible = { ...before, stack: before.stack.filter((call) => after.stack.includes(call)) };
    const sameAs = namesOf(visible, number as number).find((name) => name !== change.where);
    return { ...change, sameAs };
  });
}

function inside(old: HeapObject, now: HeapObject, path: string | undefined): Change[] {
  if (!path) return []; // Not reachable by a name the reader can see.
  if (old.items && now.items) return itemChanges(old.items, now.items, path, now.type);
  const entries = (object: HeapObject): [string, Value][] =>
    object.fields?.map(([name, value]) => [`${path}.${name}`, value]) ??
    object.pairs?.map(([key, value]) => [`${path}[${text(key)}]`, value]) ??
    [];
  const before = new Map(entries(old));
  const after = new Map(entries(now));
  const changes: Change[] = [];
  for (const [where, value] of after) {
    const previous = before.get(where);
    if (!previous) changes.push({ where, how: 'set', after: value });
    else if (!same(previous, value)) {
      changes.push({ where, how: 'changed', before: previous, after: value });
    }
  }
  for (const [where, value] of before) {
    if (!after.has(where)) changes.push({ where, how: 'deleted', before: value });
  }
  return changes;
}

function itemChanges(old: Value[], now: Value[], path: string, type: string): Change[] {
  if (type === 'set' || old.length !== now.length) {
    const removed = without(old, now);
    const added = without(now, old);
    return [
      ...added.map((after): Change => ({ where: path, how: 'added', after })),
      ...removed.map((before): Change => ({ where: path, how: 'removed', before })),
    ];
  }
  return now.flatMap((value, i): Change[] => {
    const previous = old[i];
    if (!previous || same(previous, value)) return [];
    return [{ where: `${path}[${i}]`, how: 'changed', before: previous, after: value }];
  });
}

/** The entries of `list` that `other` does not have, counting duplicates. */
function without(list: Value[], other: Value[]): Value[] {
  const left = new Map<string, number>();
  for (const value of other) left.set(key(value), (left.get(key(value)) ?? 0) + 1);
  return list.filter((value) => {
    const count = left.get(key(value)) ?? 0;
    left.set(key(value), count - 1);
    return count <= 0;
  });
}

/** Variables of the current call and the main program that hold this very object. */
export function namesOf(state: State, number: number): string[] {
  const calls = new Set([state.stack.at(-1), state.stack[0]]);
  const names = [...calls].flatMap((call) =>
    Object.entries(state.frames.get(call ?? -1)?.vars ?? {})
      .filter(([, value]) => value[0] === 'ref' && value[1] === number)
      .map(([name]) => name),
  );
  return [...new Set(names)];
}

/** The shortest way to write each object, starting from the names in the current call. */
function pathsFromCall(state: State, current: number): Map<number, string> {
  const paths = new Map<number, string>();
  const queue: [string, Value][] = [];
  for (const number of [current, ...state.stack.toReversed()]) {
    queue.push(...Object.entries(state.frames.get(number)?.vars ?? {}));
  }
  for (let i = 0; i < queue.length; i++) {
    const [path, value] = queue[i] ?? ['', ['none', 'None']];
    if (value[0] !== 'ref' || paths.has(value[1])) continue;
    paths.set(value[1], path);
    const object = state.heap.get(value[1]);
    if (!object) continue;
    if (object.items) {
      object.items.forEach((item, at) => {
        queue.push([object.type === 'set' ? path : `${path}[${at}]`, item]);
      });
    }
    for (const [name, field] of object.fields ?? []) queue.push([`${path}.${name}`, field]);
    for (const [name, field] of object.pairs ?? []) queue.push([`${path}[${text(name)}]`, field]);
  }
  return paths;
}

const key = (value: Value) => `${value[0]}:${value[1]}`;
const same = (a: Value, b: Value) => a[0] === b[0] && a[1] === b[1];
const text = (value: Value) => (value[0] === 'ref' ? '…' : value[1]);

/** A value on one line, for sentences. */
export function inline(value: Value, state: State, room = 48): string {
  if (value[0] !== 'ref') return shorten(value[1], room);
  return shorten(write(value, state, new Set()), room);
}

function write(value: Value, state: State, open: Set<number>): string {
  if (value[0] !== 'ref') return value[1];
  const object = state.heap.get(value[1]);
  if (!object) return 'an object';
  if (open.has(value[1]) || open.size > 3) return '…';
  // An object inside an object is only named, so that a long chain stays readable.
  if (object.fields && open.size > 0) return `${object.type}(…)`;
  const next = new Set(open).add(value[1]);
  const inner = (entry: Value) => write(entry, state, next);
  const rest = object.size > contents(object).length && !object.pairs ? ', …' : '';
  if (object.items) {
    const [start, end] = BRACKETS[object.type] ?? [`${object.type}(`, ')'];
    if (object.type === 'set' && object.size === 0) return 'set()';
    const comma = object.type === 'tuple' && object.size === 1 ? ',' : '';
    return `${start}${object.items.map(inner).join(', ')}${comma}${rest}${end}`;
  }
  if (object.pairs) {
    return `{${object.pairs.map(([name, entry]) => `${inner(name)}: ${inner(entry)}`).join(', ')}}`;
  }
  if (object.fields) {
    return `${object.type}(${object.fields.map(([name, entry]) => `${name}=${inner(entry)}`).join(', ')})`;
  }
  return object.type === 'generator'
    ? `a generator, ${object.text?.[0]}`
    : (object.text?.[0] ?? '');
}

const BRACKETS: Record<string, [string, string]> = {
  list: ['[', ']'],
  tuple: ['(', ')'],
  set: ['{', '}'],
};

const shorten = (value: string, room: number) =>
  value.length > room ? `${value.slice(0, room - 1)}…` : value;
