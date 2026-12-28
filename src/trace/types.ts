/** What the recorder in `tracer/` sends. Changing one side means changing the other. */

/** `[kind, text]` for a simple value, `["ref", number]` for an object in the heap. */
export type Value = ['ref', number] | [SimpleKind, string];

export type SimpleKind =
  | 'none'
  | 'bool'
  | 'int'
  | 'float'
  | 'complex'
  | 'str'
  | 'bytes'
  | 'class'
  | 'function'
  | 'module'
  /** An object returned from a call, by type name only. */
  | 'object'
  /** Left out because the picture holds too many objects. */
  | 'more';

export interface Frame {
  name: string;
  line: number;
  vars: Record<string, Value>;
}

/** Exactly one of `items`, `pairs`, `fields` and `text` is present. */
export interface HeapObject {
  type: string;
  size: number;
  items?: Value[];
  pairs?: [Value, Value][];
  fields?: [string, Value][];
  text?: [string];
}

export interface ProgramError {
  type: string;
  message: string;
  line: number | null;
}

export type StepKind = 'line' | 'call' | 'return' | 'yield' | 'resume' | 'raise' | 'unwind' | 'end';

export interface Step {
  kind: StepKind;
  /** The line about to run. */
  line: number;
  /** The line of this call that just finished. */
  done?: number;
  /** Number of the call this step belongs to. */
  frame: number;
  value?: Value;
  error?: ProgramError;
  output?: string;
  stack?: number[];
  hidden?: number;
  frames?: Record<string, Frame>;
  heap?: Record<string, HeapObject>;
  gone?: number[];
}

export interface RunEnd extends Partial<ProgramError> {
  status:
    | 'finished'
    | 'error'
    | 'syntax-error'
    | 'needs-input'
    | 'too-many-steps'
    | 'too-much-output'
    | 'too-large'
    /** Added by the page: one operation ran for so long that the engine was stopped. */
    | 'stuck';
  column?: number;
  prompt?: string;
  output?: string;
  steps?: number;
  /** `[list, position]` pairs written as `list[position]` in the source. */
  indexes?: [string, string][];
}
