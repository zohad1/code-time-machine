import type { RefObject } from 'react';
import styles from './About.module.css';

export default function About({ ref }: { ref: RefObject<HTMLDialogElement | null> }) {
  return (
    <dialog ref={ref} className={styles.about} aria-labelledby="about-title">
      <form method="dialog">
        <h2 id="about-title">Reading the picture</h2>
        <button type="submit" aria-label="Close">
          <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
            <path d="m5 5 14 14M19 5 5 19" fill="none" stroke="currentColor" strokeWidth="2" />
          </svg>
        </button>
      </form>
      <p>
        Time runs to the right. Each mark is one step, at the height of the line that ran. The
        colour shows how many calls deep the program is.
      </p>
      <dl>
        <dt data-mark="change" />
        <dd>A thick mark changed something</dd>
        <dt data-mark="look" />
        <dd>A thin mark only checked something</dd>
        <dt data-mark="call" />
        <dd>A sand shape is one call of a function, from start to finish</dd>
        <dt data-mark="print" />
        <dd>A ring means the program printed</dd>
        <dt data-mark="error" />
        <dd>A red shape is an error</dd>
        <dt data-mark="follow" />
        <dd>Press a variable’s name to mark every step that changed it</dd>
      </dl>
      <h3>Keys</h3>
      <p>
        <kbd>Ctrl</kbd> <kbd>Enter</kbd> runs. <kbd>←</kbd> <kbd>→</kbd> move one step, or ten with{' '}
        <kbd>Shift</kbd>. <kbd>Space</kbd> plays.
      </p>
      <h3>Good to know</h3>
      <ul>
        <li>Python runs on your own device. Your code is never sent anywhere.</li>
        <li>A shared link holds the program itself, so anyone with the link can read it.</li>
        <li>
          Runs stop after 10,000 steps. Random numbers are the same every time, and{' '}
          <code>time.sleep</code> does not wait.
        </li>
        <li>Python’s standard library works. Packages such as NumPy do not.</li>
      </ul>
      <p>
        The picture is inspired by Rainer Wehinger’s listening score for György Ligeti’s{' '}
        <cite>Artikulation</cite>.
      </p>
    </dialog>
  );
}
