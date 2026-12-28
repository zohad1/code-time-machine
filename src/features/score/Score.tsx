import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useSession } from '../session/store.ts';
import { type Box, MARGIN, paint, plot, scales, ticks } from './plot.ts';
import styles from './Score.module.css';

/** The program as a picture. Drag across it to move through time. */
export default function Score() {
  const { history, revision, recorded, index, followed, go, setPlaying } = useSession();
  const frame = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [box, setBox] = useState<Box>({ width: 0, height: 0 });
  const steps = history.length;
  const lines = Math.max(1, recorded.trimEnd().split('\n').length);

  const picture = useMemo(() => plot(history), [history, revision]);
  const marked = useMemo(
    () => (followed ? history.changesOf(followed.frame, followed.name) : []),
    [history, revision, followed],
  );

  useLayoutEffect(() => {
    if (!frame.current) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setBox({ width: entry.contentRect.width, height: entry.contentRect.height });
    });
    observer.observe(frame.current);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const context = canvas.current?.getContext('2d');
    if (!context || !canvas.current || box.width === 0) return;
    const density = window.devicePixelRatio || 1;
    canvas.current.width = Math.round(box.width * density);
    canvas.current.height = Math.round(box.height * density);
    context.setTransform(density, 0, 0, density, 0, 0);
    paint(context, box, picture, lines, marked);
  }, [box, picture, lines, marked]);

  const scale = scales(box, steps, lines);
  const seek = (event: React.PointerEvent) => {
    const left = event.currentTarget.getBoundingClientRect().left;
    setPlaying(false);
    go(scale.indexAt(event.clientX - left));
  };
  const lineLabels = [1, ...ticks(lines + 1).filter((line) => line > 1)];

  return (
    <div className={styles.score}>
      <div
        ref={frame}
        className={styles.staff}
        role="slider"
        tabIndex={0}
        aria-label="Step"
        aria-valuemin={1}
        aria-valuemax={Math.max(1, steps)}
        aria-valuenow={index + 1}
        aria-valuetext={`Step ${index + 1} of ${steps}`}
        onPointerDown={(event) => {
          if (event.button !== 0 || steps === 0) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          seek(event);
        }}
        onPointerMove={(event) => {
          if (event.currentTarget.hasPointerCapture(event.pointerId)) seek(event);
        }}
      >
        <canvas ref={canvas} className={styles.canvas} />
        {box.width > 0 && steps > 0 && (
          <>
            <div className={styles.future} style={{ left: scale.x(index) + scale.column / 2 }} />
            {lineLabels.map((line) => (
              <span key={line} className={styles.line} style={{ top: scale.y(line) }}>
                {line}
              </span>
            ))}
            {ticks(steps).map((step) => (
              <span key={step} className={styles.tick} style={{ left: scale.x(step - 1) }}>
                {step.toLocaleString('en')}
              </span>
            ))}
            <div className={styles.head} style={{ left: scale.x(index) }}>
              <span
                className={styles.flag}
                style={{ translate: `${flagShift(scale.x(index), box.width)}px 0` }}
              >
                {(index + 1).toLocaleString('en')}
              </span>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

/** Keeps the number at the playhead inside the frame. */
function flagShift(x: number, width: number): number {
  const half = 26;
  if (x < MARGIN.left + half - 20) return MARGIN.left + half - 20 - x;
  return x > width - half ? width - half - x : 0;
}
