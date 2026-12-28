import { useMemo } from 'react';
import { explainEnd, narrate } from '../../trace/narrate.ts';
import type { Step } from '../../trace/types.ts';
import { useSession } from '../session/store.ts';
import styles from './Story.module.css';

/** What just happened, in a sentence. */
export function Sentence() {
  const { history, index, recorded, revision, isRunning, engine, isFromLink } = useSession();
  const parts = useMemo(
    () => narrate(history, index, recorded.split('\n')),
    [history, index, recorded, revision],
  );
  if (history.length === 0) {
    const text = isRunning
      ? engine === 'ready'
        ? 'Running your program…'
        : 'Getting Python ready. The first time takes a few seconds…'
      : isFromLink
        ? 'Someone shared this program with you. Read it, then press Run.'
        : 'Press Run to record this program.';
    return <p className={styles.sentence}>{text}</p>;
  }
  return (
    <p className={styles.sentence} aria-live="polite">
      {parts.map((part, i) => (typeof part === 'string' ? part : <code key={i}>{part.code}</code>))}
    </p>
  );
}

/** Why the program stopped early, and what to do about it. */
export function Ending() {
  const { end, history, index, go, answer, engine, isRunning } = useSession();
  if (engine === 'failed') {
    return (
      <div className={styles.ending} role="alert">
        <strong>Python did not load</strong>
        <span>
          Check your connection and reload the page. The examples work without it, except for
          changes you make to them.
        </span>
      </div>
    );
  }
  const reason = end && !isRunning ? explainEnd(end, history.length) : null;
  if (!reason) return null;
  const place = placeOfEnd(history.steps);
  return (
    <div className={styles.ending} role="status">
      <strong>{reason.title}</strong>
      <span>{reason.help}</span>
      {end?.status === 'needs-input' && (
        <form
          className={styles.answer}
          onSubmit={(event) => {
            event.preventDefault();
            const field = new FormData(event.currentTarget).get('answer');
            event.currentTarget.reset();
            answer(String(field ?? ''));
          }}
        >
          <input name="answer" aria-label="Your answer" autoComplete="off" />
          <button type="submit">Answer</button>
        </form>
      )}
      {end?.status !== 'needs-input' && place > 0 && index !== place && (
        <button type="button" onClick={() => go(place)}>
          {end?.status === 'error' ? 'Go to the error' : 'Go to the last step'}
        </button>
      )}
    </div>
  );
}

/** The step where it went wrong, before the error passed through any callers. */
function placeOfEnd(steps: Step[]): number {
  let place = steps.length - 1;
  while (steps[place - 1]?.kind === 'raise' || steps[place - 1]?.kind === 'unwind') place -= 1;
  return place;
}

/** Everything printed so far. */
export function Output() {
  const { history, index } = useSession();
  const text = history.output.slice(0, history.outputLengthAt(index));
  if (!history.output) return null;
  return (
    <section className={styles.output} aria-label="Printed so far">
      <h2>Printed</h2>
      {text ? <pre>{text}</pre> : <p>Nothing yet</p>}
    </section>
  );
}
