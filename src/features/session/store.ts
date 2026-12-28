import { create } from 'zustand';
import { Engine, type EngineStatus } from '../../engine/engine.ts';
import { EXAMPLES } from '../../examples/examples.ts';
import { History } from '../../trace/history.ts';
import type { RunEnd, Step } from '../../trace/types.ts';
import { readSharedCode } from './share.ts';

/** A variable whose changes are marked on the score. */
export interface Followed {
  frame: number;
  name: string;
}

interface Session {
  /** What is in the editor. */
  source: string;
  /** The program that `history` belongs to. */
  recorded: string;
  history: History;
  /** Grows with every batch, because `history` itself is changed in place. */
  revision: number;
  index: number;
  end: RunEnd | null;
  inputs: string[];
  isRunning: boolean;
  isPlaying: boolean;
  /** The program came with a link. It only runs when the visitor asks for it. */
  isFromLink: boolean;
  example: string | null;
  engine: EngineStatus;
  followed: Followed | null;

  openExample: (id: string, at?: number) => Promise<void>;
  openLink: () => Promise<boolean>;
  edit: (source: string) => void;
  run: (inputs?: string[]) => void;
  answer: (text: string) => void;
  go: (index: number) => void;
  setPlaying: (isPlaying: boolean) => void;
  follow: (variable: Followed | null) => void;
}

export const useSession = create<Session>((set, get) => {
  const engine = new Engine(
    () => new Worker(new URL('../../engine/worker.ts', import.meta.url), { type: 'module' }),
    // Without Python, the run that asked for it will never end.
    (status) => set({ engine: status, ...(status === 'failed' && { isRunning: false }) }),
  );

  const start = (source: string, isRunning: boolean) => ({
    recorded: source,
    history: new History(),
    revision: get().revision + 1,
    index: 0,
    end: null,
    isRunning,
    isPlaying: false,
    followed: null,
  });

  return {
    source: '',
    recorded: '',
    history: new History(),
    revision: 0,
    index: 0,
    end: null,
    inputs: [],
    isRunning: false,
    isPlaying: false,
    isFromLink: false,
    example: null,
    engine: 'idle',
    followed: null,

    openExample: async (id, at = 0) => {
      set({ example: id });
      const response = await fetch(`${import.meta.env.BASE_URL}examples/${id}.json`);
      if (!response.ok) throw new Error(`The example ${id} did not load`);
      const { source, end, steps }: { source: string; end: RunEnd; steps: Step[] } =
        await response.json();
      if (get().example !== id) return; // Another example was chosen meanwhile.
      const next = start(source, false);
      next.history.append(steps);
      set({ ...next, source, end, index: at, inputs: [], isFromLink: false });
    },

    openLink: async () => {
      const source = await readSharedCode(window.location.hash);
      if (source === null) return false;
      set({ ...start('', false), source, inputs: [], isFromLink: true, example: null });
      return true;
    },

    edit: (source) => {
      if (source === get().source) return;
      set({ source, example: null, isPlaying: false });
      engine.load();
    },

    run: (inputs = []) => {
      const { source, index: before } = get();
      const isContinuing = inputs.length > 0;
      const next = start(source, true);
      set({ ...next, inputs, isFromLink: false });
      engine.run(source, inputs, {
        onSteps: (steps) => {
          next.history.append(steps);
          set((state) => ({ revision: state.revision + 1 }));
        },
        onEnd: (end) => {
          if (end.output) next.history.appendOutput(end.output);
          set((state) => ({
            end,
            isRunning: false,
            revision: state.revision + 1,
            // After an answer the reader stays where the question was asked.
            index: isContinuing
              ? Math.min(before, Math.max(0, next.history.length - 1))
              : state.index,
          }));
        },
      });
    },

    answer: (text) => get().run([...get().inputs, text]),

    go: (index) => {
      const last = Math.max(0, get().history.length - 1);
      set({ index: Math.max(0, Math.min(last, Math.round(index))) });
    },

    setPlaying: (isPlaying) => {
      const { index, history } = get();
      const isAtEnd = index >= history.length - 1;
      set({ isPlaying, ...(isPlaying && isAtEnd ? { index: 0 } : {}) });
    },

    follow: (followed) => set({ followed }),
  };
});

/** A step in the middle, so that the first look already shows something happening. */
export const FIRST_VIEW = { id: EXAMPLES[0].id, at: 49 };
