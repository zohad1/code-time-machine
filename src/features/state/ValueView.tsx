import { createContext, useContext } from 'react';
import type { State } from '../../trace/history.ts';
import type { HeapObject, Value } from '../../trace/types.ts';
import styles from './State.module.css';

const MOST_ITEMS = 40;
const MOST_DEPTH = 7;

interface Scene {
  state: State;
  before: State | null;
  /** A letter for every object that is used in more than one place. */
  shared: Map<number, string>;
  /** Objects that variables of the current call hold directly. */
  inCurrentCall: Set<number>;
}

export const SceneContext = createContext<Scene | null>(null);

interface Props {
  value: Value;
  /** Objects around this one, to stop at a loop. */
  path?: number[];
  /** Variables used as positions in this list, by position. */
  pointers?: Map<number, string[]>;
  /** In a waiting call, objects that the current call also holds are not drawn again. */
  isBrief?: boolean;
}

export default function ValueView({ value, path = [], pointers, isBrief }: Props) {
  const scene = useContext(SceneContext);
  if (value[0] !== 'ref') return <Simple kind={value[0]} text={value[1]} />;
  const number = value[1];
  const object = scene?.state.heap.get(number);
  if (!scene || !object) return <span className={styles.faint}>an object</span>;

  const letter = scene.shared.get(number);
  const badge = letter && <Badge letter={letter} />;
  if (path.includes(number)) {
    return <span className={styles.faint}>back to {badge ?? object.type}</span>;
  }
  if (isBrief && badge && scene.inCurrentCall.has(number)) {
    return (
      <span className={styles.object}>
        {badge}
        <span className={styles.faint}>same {object.type} as above</span>
      </span>
    );
  }
  if (path.length >= MOST_DEPTH) return <span className={styles.faint}>{object.type} …</span>;

  const inner = [...path, number];
  const old = scene.before?.heap.get(number);
  return (
    <span className={styles.object}>
      {badge}
      {object.items && <Items object={object} old={old} path={inner} pointers={pointers} />}
      {object.pairs && <Pairs object={object} old={old} path={inner} />}
      {object.fields && <Fields object={object} old={old} path={inner} />}
      {object.text && (
        <span className={styles.faint}>
          {object.type === 'generator' ? `generator, ${object.text[0]}` : object.text[0]}
        </span>
      )}
      <More object={object} />
    </span>
  );
}

function Simple({ kind, text }: { kind: string; text: string }) {
  if (kind === 'function' || kind === 'class' || kind === 'module' || kind === 'more') {
    return (
      <span className={styles.faint}>{kind === 'more' ? `${text} …` : `${kind} ${text}`}</span>
    );
  }
  return (
    <code className={styles.simple} data-kind={kind}>
      {text}
    </code>
  );
}

function Badge({ letter }: { letter: string }) {
  return (
    <span className={styles.badge} title={`Every ${letter} is the same object`}>
      {letter}
    </span>
  );
}

type Part = { object: HeapObject; old: HeapObject | undefined; path: number[] };

function Items({ object, old, path, pointers }: Part & Pick<Props, 'pointers'>) {
  const items = (object.items ?? []).slice(0, MOST_ITEMS);
  if (items.length === 0) return <span className={styles.faint}>empty {object.type}</span>;
  const heights = object.type === 'list' ? barHeights(items) : null;
  const isOrdered = object.type !== 'set' && object.type !== 'frozenset';
  return (
    <span className={styles.items} data-type={object.type}>
      {items.map((item, i) => {
        const names = pointers?.get(i);
        const isNew = old?.items !== undefined && !isSame(old.items[i], item);
        return (
          <span key={i} className={styles.cell}>
            {heights && (
              <span className={styles.chart}>
                <span className={styles.bar} style={{ height: heights[i] }} />
              </span>
            )}
            <span className={styles.content} data-changed={isNew || undefined}>
              <ValueView value={item} path={path} />
            </span>
            {isOrdered && <span className={styles.position}>{i}</span>}
            {names?.map((name) => (
              <span key={name} className={styles.pointer}>
                {name}
              </span>
            ))}
          </span>
        );
      })}
    </span>
  );
}

function Pairs({ object, old, path }: Part) {
  if (object.pairs?.length === 0) return <span className={styles.faint}>empty {object.type}</span>;
  const before = new Map(old?.pairs?.map(([key, value]) => [String(key), value]));
  return (
    <span className={styles.rows}>
      {object.pairs?.slice(0, MOST_ITEMS).map(([key, value]) => (
        <span key={String(key)} className={styles.row}>
          <ValueView value={key} path={path} />
          <span
            className={styles.content}
            data-changed={(old && !isSame(before.get(String(key)), value)) || undefined}
          >
            <ValueView value={value} path={path} />
          </span>
        </span>
      ))}
    </span>
  );
}

function Fields({ object, old, path }: Part) {
  const before = new Map(old?.fields);
  return (
    <span className={styles.record}>
      <span className={styles.type}>{object.type}</span>
      {object.fields?.map(([name, value]) => (
        <span key={name} className={styles.row}>
          <span className={styles.field}>{name}</span>
          <span
            className={styles.content}
            data-changed={(old && !isSame(before.get(name), value)) || undefined}
          >
            <ValueView value={value} path={path} />
          </span>
        </span>
      ))}
    </span>
  );
}

function More({ object }: { object: HeapObject }) {
  const total = object.items ?? object.pairs;
  const left = total ? object.size - Math.min(total.length, MOST_ITEMS) : 0;
  return left > 0 ? (
    <span className={styles.faint}>and {left.toLocaleString('en')} more</span>
  ) : null;
}

const isSame = (a: Value | undefined, b: Value) => a?.[0] === b[0] && a[1] === b[1];

/** Lists of numbers also get bars, which make a sort or a search easy to follow. */
function barHeights(items: Value[]): number[] | null {
  if (items.length < 4) return null;
  const numbers = items.map(([kind, text]) =>
    kind === 'int' || kind === 'float' ? Number(text) : Number.NaN,
  );
  const most = Math.max(...numbers);
  if (!numbers.every((n) => n >= 0) || !Number.isFinite(most) || most === 0) return null;
  return numbers.map((n) => 2 + (n / most) * 46);
}
