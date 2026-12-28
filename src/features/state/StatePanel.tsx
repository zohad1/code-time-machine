import { useMemo } from 'react';
import { type State, sharedObjects } from '../../trace/history.ts';
import type { Frame, Value } from '../../trace/types.ts';
import { colourOfDepth } from '../score/plot.ts';
import { useSession } from '../session/store.ts';
import styles from './State.module.css';
import ValueView, { SceneContext } from './ValueView.tsx';

const MOST_CALLS = 8;

/** The variables of every call in progress, the current one first. */
export default function StatePanel() {
  const { history, index, end, revision } = useSession();
  const step = history.steps[index];
  const scene = useMemo(() => {
    if (!step) return null;
    const state = history.stateAt(index);
    const before = index > 0 ? history.stateAt(index - 1) : null;
    const current = Object.values(state.frames.get(state.stack.at(-1) ?? -1)?.vars ?? {});
    const inCurrentCall = new Set(current.flatMap(([kind, at]) => (kind === 'ref' ? [at] : [])));
    return { state, before, shared: sharedObjects(state), inCurrentCall };
  }, [history, index, revision]);

  if (!scene || !step) return null;
  const { state, before } = scene;
  const calls = state.stack.toReversed();
  const hidden = state.hidden + Math.max(0, calls.length - MOST_CALLS);
  const shown = hidden > 0 ? [...calls.slice(0, MOST_CALLS - 1), ...calls.slice(-1)] : calls;

  return (
    <SceneContext value={scene}>
      <div className={styles.panel}>
        {shown.map((number, i) => {
          const frame = state.frames.get(number);
          if (!frame) return null;
          return (
            <section key={number} className={styles.call} data-current={i === 0 || undefined}>
              <h2>
                <span
                  className={styles.swatch}
                  style={{ background: colourOfDepth(depthOf(number, state)) }}
                />
                {frame.name}
                {i > 0 && <small>waiting at line {frame.line}</small>}
              </h2>
              <Variables
                number={number}
                frame={frame}
                before={before?.frames.get(number)}
                isWaiting={i > 0}
                indexes={end?.indexes ?? []}
              />
              {hidden > 0 && i === shown.length - 2 && (
                <p className={styles.faint}>
                  {hidden.toLocaleString('en')} more {hidden === 1 ? 'call' : 'calls'} in between
                </p>
              )}
            </section>
          );
        })}
      </div>
    </SceneContext>
  );
}

interface VariablesProps {
  number: number;
  frame: Frame;
  before: Frame | undefined;
  isWaiting: boolean;
  indexes: [string, string][];
}

function Variables({ number, frame, before, isWaiting, indexes }: VariablesProps) {
  const followed = useSession((state) => state.followed);
  const follow = useSession((state) => state.follow);
  const names = Object.entries(frame.vars);
  if (names.length === 0) return <p className={styles.faint}>No variables yet</p>;
  return (
    <dl className={styles.variables}>
      {names.map(([name, value]) => {
        const old = before?.vars[name];
        const isChanged = before !== undefined && String(old) !== String(value);
        const isFollowed = followed?.frame === number && followed.name === name;
        return (
          <div key={name} className={styles.variable}>
            <dt>
              <button
                type="button"
                aria-pressed={isFollowed}
                title={
                  isFollowed ? 'Stop marking its changes' : 'Mark every change on the timeline'
                }
                onClick={() => follow(isFollowed ? null : { frame: number, name })}
              >
                {name}
              </button>
            </dt>
            <dd className={styles.content} data-changed={isChanged || undefined}>
              <ValueView
                value={value}
                isBrief={isWaiting}
                pointers={pointersInto(name, frame.vars, indexes)}
              />
            </dd>
          </div>
        );
      })}
    </dl>
  );
}

const depthOf = (number: number, { stack, hidden }: State): number => {
  const at = stack.indexOf(number);
  // Calls are left out after the tenth, so everything below them is deeper than it seems.
  return at < 10 ? at : at + hidden;
};

/** Positions in `list` held by other variables, found where the program writes `list[i]`. */
function pointersInto(
  list: string,
  vars: Record<string, Value>,
  indexes: [string, string][],
): Map<number, string[]> {
  const pointers = new Map<number, string[]>();
  for (const [name, position] of indexes) {
    const value = vars[position];
    if (name !== list || value?.[0] !== 'int') continue;
    const at = Number(value[1]);
    pointers.set(at, [...(pointers.get(at) ?? []), position]);
  }
  return pointers;
}
