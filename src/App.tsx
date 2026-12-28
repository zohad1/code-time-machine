import { useEffect, useRef, useState } from 'react';
import styles from './App.module.css';
import { EXAMPLES } from './examples/examples.ts';
import About from './features/about/About.tsx';
import Editor from './features/editor/Editor.tsx';
import Score from './features/score/Score.tsx';
import { createLink } from './features/session/share.ts';
import { FIRST_VIEW, useSession } from './features/session/store.ts';
import { useKeyboard, usePlayback } from './features/session/useControls.ts';
import StatePanel from './features/state/StatePanel.tsx';
import { Ending, Output, Sentence } from './features/story/Story.tsx';

export default function App() {
  const { openExample, openLink } = useSession.getState();
  useKeyboard();
  usePlayback();
  useEffect(() => {
    const open = async () => {
      if (!(await openLink())) await openExample(FIRST_VIEW.id, FIRST_VIEW.at);
    };
    void open();
    window.addEventListener('hashchange', openLink);
    return () => window.removeEventListener('hashchange', openLink);
  }, [openExample, openLink]);

  return (
    <div className={styles.app}>
      <Header />
      <main className={styles.main}>
        <section className={styles.code} aria-label="Program">
          <Editor />
        </section>
        <section className={styles.state} aria-label="What is happening">
          <Sentence />
          <Ending />
          <StatePanel />
          <Output />
        </section>
      </main>
      <section className={styles.time} aria-label="Timeline">
        <Transport />
        <Score />
      </section>
    </div>
  );
}

function Header() {
  const { source, recorded, isRunning, example, run, openExample } = useSession();
  const isRecorded = source === recorded;
  const about = useRef<HTMLDialogElement>(null);
  return (
    <header className={styles.header}>
      <h1>Code Time Machine</h1>
      <p className={styles.tagline}>
        Paste Python, press Run,
        <br />
        then drag through every step.
      </p>
      <label className={styles.examples}>
        <span className="visually-hidden">Examples</span>
        <select value={example ?? ''} onChange={(event) => openExample(event.target.value)}>
          <option value="" disabled>
            Open an example
          </option>
          {EXAMPLES.map(({ id, title }) => (
            <option key={id} value={id}>
              {title}
            </option>
          ))}
        </select>
      </label>
      <Share source={source} />
      <button type="button" className={styles.quiet} onClick={() => about.current?.showModal()}>
        About
      </button>
      <button
        type="button"
        className={styles.run}
        data-waiting={!isRecorded || undefined}
        disabled={isRunning}
        title="Ctrl + Enter"
        onClick={() => run()}
      >
        {isRunning ? 'Running…' : 'Run'}
      </button>
      <About ref={about} />
    </header>
  );
}

function Share({ source }: { source: string }) {
  const [message, setMessage] = useState('Share');
  const share = async () => {
    const link = await createLink(source, window.location.href.split('#')[0] ?? '');
    try {
      await navigator.clipboard.writeText(link);
      setMessage('Link copied');
    } catch {
      window.history.replaceState(null, '', link);
      setMessage('Copy the address bar');
    }
    setTimeout(() => setMessage('Share'), 2500);
  };
  return (
    <button type="button" className={styles.quiet} onClick={share}>
      <span aria-live="polite">{message}</span>
    </button>
  );
}

function Transport() {
  const { history, index, isPlaying, go, setPlaying } = useSession();
  const last = history.length - 1;
  const move = (to: number) => () => {
    setPlaying(false);
    go(to);
  };
  return (
    <div className={styles.transport}>
      <button type="button" aria-label="First step" disabled={index <= 0} onClick={move(0)}>
        <Icon path="M7 5v14M19 5 9 12l10 7z" />
      </button>
      <button type="button" aria-label="Step back" disabled={index <= 0} onClick={move(index - 1)}>
        <Icon path="M16 5 6 12l10 7z" />
      </button>
      <button
        type="button"
        className={styles.play}
        aria-label={isPlaying ? 'Pause' : 'Play'}
        disabled={last < 1}
        onClick={() => setPlaying(!isPlaying)}
      >
        <Icon path={isPlaying ? 'M7 5h4v14H7zM14 5h4v14h-4z' : 'M7 4l13 8-13 8z'} />
      </button>
      <button
        type="button"
        aria-label="Step forward"
        disabled={index >= last}
        onClick={move(index + 1)}
      >
        <Icon path="M8 5l10 7-10 7z" />
      </button>
      <button type="button" aria-label="Last step" disabled={index >= last} onClick={move(last)}>
        <Icon path="M17 5v14M5 5l10 7-10 7z" />
      </button>
      {history.length > 0 && (
        <span className={styles.count}>
          Step {(index + 1).toLocaleString('en')} of {history.length.toLocaleString('en')}
        </span>
      )}
    </div>
  );
}

const Icon = ({ path }: { path: string }) => (
  <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
    <path d={path} fill="currentColor" stroke="currentColor" strokeWidth="1.6" />
  </svg>
);
