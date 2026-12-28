import { useEffect } from 'react';
import { useSession } from './store.ts';

/** A whole recording takes about this long to play, within the limits below. */
const PLAY_SECONDS = 24;
const FASTEST = 60;
const SLOWEST = 4;

/** Moves through the steps while playing. */
export function usePlayback(): void {
  const isPlaying = useSession((state) => state.isPlaying);
  useEffect(() => {
    if (!isPlaying) return;
    let frame = 0;
    let previous = performance.now();
    let position = useSession.getState().index;
    const tick = (now: number) => {
      const { history, index, go, setPlaying } = useSession.getState();
      // The reader may drag while it plays. Carry on from there.
      if (Math.floor(position) !== index) position = index;
      const speed = Math.max(SLOWEST, Math.min(FASTEST, history.length / PLAY_SECONDS));
      position += ((now - previous) / 1000) * speed;
      previous = now;
      go(Math.floor(position));
      if (position >= history.length - 1) setPlaying(false);
      else frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [isPlaying]);
}

/** Ctrl+Enter runs. Arrow keys and space move through time, except while typing. */
export function useKeyboard(): void {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const { run, go, index, history, isPlaying, setPlaying } = useSession.getState();
      if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
        event.preventDefault();
        run();
        return;
      }
      const target = event.target as HTMLElement;
      const isTyping = target.closest('input, select, textarea, [contenteditable="true"]');
      if (isTyping || event.ctrlKey || event.metaKey || event.altKey) return;
      const move: Record<string, number> = {
        ArrowLeft: index - (event.shiftKey ? 10 : 1),
        ArrowRight: index + (event.shiftKey ? 10 : 1),
        Home: 0,
        End: history.length - 1,
      };
      const to = move[event.key];
      if (to !== undefined) {
        event.preventDefault();
        setPlaying(false);
        go(to);
      } else if (event.key === ' ' && !target.closest('button, a, summary')) {
        event.preventDefault();
        setPlaying(!isPlaying);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
}
