import { closeBrackets } from '@codemirror/autocomplete';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { python } from '@codemirror/lang-python';
import {
  bracketMatching,
  HighlightStyle,
  indentOnInput,
  indentUnit,
  syntaxHighlighting,
} from '@codemirror/language';
import { EditorState, RangeSet, StateEffect, StateField } from '@codemirror/state';
import {
  Decoration,
  type DecorationSet,
  drawSelection,
  EditorView,
  GutterMarker,
  gutterLineClass,
  keymap,
  lineNumbers,
} from '@codemirror/view';
import { tags } from '@lezer/highlight';
import { useEffect, useRef } from 'react';
import { useSession } from '../session/store.ts';
import styles from './Editor.module.css';

interface Lines {
  done: number | null;
  next: number | null;
  failed: number | null;
}

const showLines = StateEffect.define<Lines>();

class NextMarker extends GutterMarker {
  elementClass = 'cm-nextLine';
}
const nextMarker = new NextMarker();

const marks = StateField.define<{ lines: DecorationSet; gutter: RangeSet<GutterMarker> }>({
  create: () => ({ lines: Decoration.none, gutter: RangeSet.empty }),
  update(current, transaction) {
    // Any edit makes the recording out of date, so the marks go away.
    if (transaction.docChanged) return { lines: Decoration.none, gutter: RangeSet.empty };
    const effect = transaction.effects.find((each) => each.is(showLines));
    if (!effect) return current;
    const { done, next, failed } = effect.value;
    const { doc } = transaction.state;
    const at = (line: number | null) =>
      line !== null && line >= 1 && line <= doc.lines ? doc.line(line).from : null;
    const ranges = [
      { from: at(failed), name: 'cm-failedLine' },
      { from: failed === done ? null : at(done), name: 'cm-doneLine' },
    ].flatMap(({ from, name }) =>
      from === null ? [] : [Decoration.line({ class: name }).range(from)],
    );
    const nextFrom = at(next);
    return {
      lines: Decoration.set(ranges, true),
      gutter: nextFrom === null ? RangeSet.empty : RangeSet.of([nextMarker.range(nextFrom)]),
    };
  },
  provide: (field) => [
    EditorView.decorations.from(field, (value) => value.lines),
    gutterLineClass.from(field, (value) => value.gutter),
  ],
});

/** Few colours: the marks for time matter more than those for grammar. */
const highlight = HighlightStyle.define([
  { tag: [tags.keyword, tags.operatorKeyword, tags.controlKeyword], fontWeight: '700' },
  { tag: [tags.string, tags.special(tags.string)], color: '#2f6b46' },
  { tag: [tags.number, tags.bool, tags.null], color: '#2748a8' },
  { tag: tags.comment, color: '#66625a', fontStyle: 'italic' },
]);

export default function Editor() {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const source = useSession((state) => state.source);
  const lines = useCurrentLines();

  useEffect(() => {
    if (!host.current) return;
    const editor = new EditorView({
      parent: host.current,
      state: EditorState.create({
        doc: useSession.getState().source,
        extensions: [
          lineNumbers(),
          history(),
          drawSelection(),
          indentOnInput(),
          bracketMatching(),
          closeBrackets(),
          indentUnit.of('    '),
          python(),
          syntaxHighlighting(highlight),
          marks,
          keymap.of([
            // Handled for the whole page. Without this the editor would add an empty line.
            { key: 'Mod-Enter', run: () => true },
            ...defaultKeymap,
            ...historyKeymap,
            indentWithTab,
          ]),
          EditorView.contentAttributes.of({ 'aria-label': 'Python program', tabindex: '0' }),
          EditorView.updateListener.of((update) => {
            if (update.docChanged) useSession.getState().edit(update.state.doc.toString());
          }),
        ],
      }),
    });
    view.current = editor;
    return () => editor.destroy();
  }, []);

  // A program from outside the editor: an example or a link.
  useEffect(() => {
    const editor = view.current;
    if (!editor || editor.state.doc.toString() === source) return;
    editor.setState(editor.state.update({ changes: replaceAll(editor, source) }).state);
  }, [source]);

  useEffect(() => {
    const editor = view.current;
    if (!editor) return;
    editor.dispatch({ effects: showLines.of(lines) });
    const line = lines.done ?? lines.next;
    if (!line || line > editor.state.doc.lines) return;
    // Scroll only when the line is out of sight, so that the code does not jump around.
    const at = editor.lineBlockAt(editor.state.doc.line(line).from);
    const { scrollTop, clientHeight } = editor.scrollDOM;
    if (at.top < scrollTop || at.bottom > scrollTop + clientHeight) {
      editor.scrollDOM.scrollTop = at.top - clientHeight / 2;
    }
  }, [lines]);

  return <div ref={host} className={styles.editor} />;
}

const replaceAll = (editor: EditorView, insert: string) => ({
  from: 0,
  to: editor.state.doc.length,
  insert,
});

function useCurrentLines(): Lines {
  const history = useSession((state) => state.history);
  const index = useSession((state) => state.index);
  const isCurrent = useSession((state) => state.source === state.recorded);
  const end = useSession((state) => state.end);
  // The step count changes while a program runs, and the first steps arrive late.
  useSession((state) => state.revision);
  const cache = useRef<Lines>({ done: null, next: null, failed: null });

  const step = isCurrent ? history.steps[index] : undefined;
  const isFailing = step?.kind === 'raise';
  const now: Lines = {
    done: step ? (step.done ?? (step.kind === 'line' ? null : step.line)) : null,
    next: step?.kind === 'line' ? step.line : null,
    failed: isFailing
      ? step.line
      : isCurrent && end?.status === 'syntax-error'
        ? (end.line ?? null)
        : null,
  };
  const { done, next, failed } = cache.current;
  if (done !== now.done || next !== now.next || failed !== now.failed) cache.current = now;
  return cache.current;
}
