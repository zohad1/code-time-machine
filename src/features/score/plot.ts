import type { History } from '../../trace/history.ts';
import type { Step } from '../../trace/types.ts';

/**
 * The score: time runs to the right and the lines of the program run downwards, like the notes in
 * Rainer Wehinger's listening score for Ligeti's "Artikulation". Loops, recursion and errors all
 * have a shape that can be recognised at a glance.
 */
export interface Mark {
  index: number;
  line: number;
  colour: string;
  /** A filled mark changed something. A thin one only looked. */
  isChange: boolean;
}

export interface Call {
  from: number;
  to: number;
  firstLine: number;
  lastLine: number;
  depth: number;
}

export interface Plot {
  marks: Mark[];
  calls: Call[];
  errors: { index: number; line: number }[];
  outputs: number[];
}

const INK = '#15140f';
const COLOURS = ['#2748a8', '#c4480f', '#2b7a4b', '#8b3a8f', '#11778a', '#946200'];

/** Each level of calls has its own colour, so that recursion shows its layers. */
export const colourOfDepth = (depth: number): string =>
  depth <= 0 ? INK : (COLOURS[(depth - 1) % COLOURS.length] ?? INK);

export function plot(history: History): Plot {
  const result: Plot = { marks: [], calls: [], errors: [], outputs: [] };
  const open = new Map<number, Call>();
  let stack: number[] = [];
  let hidden = 0;
  let previous: Step | undefined;

  history.steps.forEach((step, index) => {
    const line = step.done ?? step.line;
    if (step.stack) {
      stack = step.stack;
      hidden = step.hidden ?? 0;
      for (const [number, call] of open) if (!stack.includes(number)) close(number, call, index);
    }
    for (const [depth, number] of stack.entries()) {
      if (depth === 0) continue;
      const call = open.get(number);
      if (!call) {
        open.set(number, { from: index, to: index, firstLine: line, lastLine: line, depth });
      } else if (number === step.frame) {
        call.firstLine = Math.min(call.firstLine, line);
        call.lastLine = Math.max(call.lastLine, line);
      }
    }
    if (step.kind === 'raise') result.errors.push({ index, line: step.line });
    if (step.output) result.outputs.push(index);
    result.marks.push({
      index,
      line,
      colour: colourOfDepth(stack.length - 1 + hidden),
      isChange: step.kind !== 'line' || Boolean(step.heap) || variablesDiffer(previous, step),
    });
    previous = step;
  });
  for (const [number, call] of open) close(number, call, history.length);
  // Outer calls first, so that inner ones are painted on top.
  result.calls.sort((a, b) => a.depth - b.depth);
  return result;

  function close(number: number, call: Call, to: number): void {
    result.calls.push({ ...call, to });
    open.delete(number);
  }
}

function variablesDiffer(before: Step | undefined, step: Step): boolean {
  const now = step.frames?.[step.frame];
  const old = before?.frames?.[step.frame];
  return !now || !old || JSON.stringify(now.vars) !== JSON.stringify(old.vars);
}

export interface Box {
  width: number;
  height: number;
}

export const MARGIN = { top: 26, right: 14, bottom: 26, left: 40 };

export function scales({ width, height }: Box, steps: number, lines: number) {
  const plotWidth = width - MARGIN.left - MARGIN.right;
  const row = (height - MARGIN.top - MARGIN.bottom) / Math.max(1, lines);
  const column = plotWidth / Math.max(1, steps);
  return {
    row,
    column,
    x: (index: number) => MARGIN.left + (index + 0.5) * column,
    y: (line: number) => MARGIN.top + (line - 0.5) * row,
    indexAt: (x: number) => Math.floor((x - MARGIN.left) / column),
  };
}

export function paint(
  context: CanvasRenderingContext2D,
  box: Box,
  { marks, calls, errors, outputs }: Plot,
  lines: number,
  followed: number[],
): void {
  const { x, y, row, column } = scales(box, marks.length, lines);
  const bottom = box.height - MARGIN.bottom;
  context.clearRect(0, 0, box.width, box.height);

  // Calls: the sand-coloured shapes that hold the notes together.
  for (const { from, to, firstLine, lastLine, depth } of calls) {
    const left = x(from) - column / 2 - 3;
    const width = Math.max(4, (to - from) * column + 6);
    const pad = Math.max(3, Math.min(9, row * 0.75)) - Math.min(4, depth * 0.6);
    const top = y(firstLine) - row / 2 - pad;
    const height = y(lastLine) - y(firstLine) + row + pad * 2;
    context.fillStyle = `rgb(226 192 138 / ${depth === 1 ? 0.42 : 0.3})`;
    context.beginPath();
    context.roundRect(left, top, width, height, Math.min(width / 2, height / 2, 22));
    context.fill();
  }

  context.fillStyle = '#8b3a8f';
  for (const index of followed) {
    context.globalAlpha = 0.28;
    context.fillRect(x(index) - 0.5, MARGIN.top - 4, 1, bottom - MARGIN.top + 4);
    context.globalAlpha = 1;
    circle(context, x(index), bottom + 1, Math.max(2.5, Math.min(5, column * 0.4)));
    context.fill();
  }

  const width = Math.max(1.4, column * 0.72);
  const thick = Math.max(2, Math.min(9, row * 0.62));
  for (const { index, line, colour, isChange } of marks) {
    const height = isChange ? thick : Math.max(1, thick * 0.24);
    context.fillStyle = colour;
    context.fillRect(x(index) - width / 2, y(line) - height / 2, width, height);
  }

  context.fillStyle = '#dc3f27';
  for (const { index, line } of errors) {
    const size = Math.max(7, thick * 1.5);
    context.beginPath();
    context.moveTo(x(index) - size, y(line) + size);
    context.quadraticCurveTo(x(index) - size * 0.2, y(line) + size * 0.4, x(index), y(line) - size);
    context.lineTo(x(index) + size * 0.9, y(line) - size * 0.9);
    context.quadraticCurveTo(
      x(index) + size * 0.8, y(line) + size * 0.8, x(index) - size, y(line) + size,
    ); // biome-ignore format: pairs of coordinates
    context.fill();
  }

  // Output: open circles above the staff.
  context.strokeStyle = INK;
  context.lineWidth = 1.5;
  for (const index of outputs) {
    circle(context, x(index), MARGIN.top - 13, 4);
    context.stroke();
  }
}

function circle(context: CanvasRenderingContext2D, x: number, y: number, radius: number): void {
  context.beginPath();
  context.arc(x, y, radius, 0, Math.PI * 2);
}

/** Round numbers for the axis, at most about eight of them. */
export function ticks(steps: number): number[] {
  const rough = steps / 8;
  const power = 10 ** Math.floor(Math.log10(Math.max(1, rough)));
  const size = [1, 2, 5, 10].map((n) => n * power).find((n) => n >= rough) ?? power;
  const count = Math.floor((steps - 1) / size);
  return Array.from({ length: Math.max(0, count) }, (_, i) => (i + 1) * size);
}
