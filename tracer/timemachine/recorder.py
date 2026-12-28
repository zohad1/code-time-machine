"""Runs a program and reports what happened at every step."""

import ast
import builtins
import io
import json
import opcode
import random
import sys
import time
from collections.abc import Callable
from contextlib import contextmanager
from dataclasses import dataclass
from inspect import CO_GENERATOR, CO_OPTIMIZED
from types import CodeType, FrameType, TracebackType

from .snapshot import Camera
from .values import USER_MODULE, clip, simple

FILE = "<your code>"
BATCH_STEPS = 400
BATCH_SECONDS = 0.05
_NAMES = {
    "<module>": "main program",
    "<lambda>": "lambda",
    "<genexpr>": "generator expression",
}
YIELD = opcode.opmap["YIELD_VALUE"]


@dataclass(frozen=True)
class Limits:
    steps: int = 10_000
    output: int = 100_000
    """Characters the program may print."""
    size: int = 40_000_000
    """Characters of trace."""


class _Halt(BaseException):
    """Ends the program from inside. Not an Exception, so ``except Exception`` lets it through."""

    def __init__(self, status: str, **details: object) -> None:
        super().__init__(status)
        self.end = {"status": status, **details}


def record(
    source: str,
    send: Callable[[str], None],
    inputs: list[str] | None = None,
    limits: Limits | None = None,
) -> dict:
    """Runs ``source`` and sends its steps in batches, each a JSON array.

    Returns how the program ended. ``status`` is one of ``finished``, ``error``, ``syntax-error``,
    ``needs-input``, ``too-many-steps``, ``too-much-output`` and ``too-large``.
    """
    try:
        tree = ast.parse(source, FILE)
        code = compile(tree, FILE, "exec")
    except SyntaxError as error:
        return {
            "status": "syntax-error",
            "type": type(error).__name__,
            "message": error.msg,
            "line": error.lineno or 1,
            "column": error.offset or 1,
        }
    except (ValueError, RecursionError, MemoryError) as error:
        return {
            "status": "syntax-error",
            "type": type(error).__name__,
            "message": str(error) or "This program is nested too deeply.",
            "line": 1,
            "column": 1,
        }
    end = _Recorder(send, inputs or [], limits or Limits()).run(code)
    return {**end, "indexes": _index_names(tree)}


class _Recorder:
    def __init__(self, send: Callable[[str], None], inputs: list[str], limits: Limits) -> None:
        self.send = send
        self.inputs = iter(inputs)
        self.limits = limits
        self.camera = Camera()
        self.batch: list[str] = []
        self.sent_at = time.perf_counter()
        self.steps = 0
        self.size = 0
        self.printed = 0
        self.output = ""
        self.frames: dict[FrameType, int] = {}
        self.calls = 0
        self.last_line: dict[int, int] = {}
        self.unwinding: set[int] = set()
        self.halt: _Halt | None = None

    def run(self, code: CodeType) -> dict:
        scope = {"__name__": USER_MODULE, "__builtins__": builtins}
        end: dict = {"status": "finished"}
        with self._controlled_world():
            sys.settrace(self._trace)
            try:
                exec(code, scope)
            except _Halt as halt:
                end = halt.end
            except SystemExit:
                pass
            except BaseException as error:
                # A program that swallows the halt and then fails was still halted.
                end = self.halt.end if self.halt else _describe(error)
            finally:
                sys.settrace(None)
        self._flush()
        # Anything printed after the last step, for example by an exit handler.
        return {**end, "steps": self.steps, **({"output": self.output} if self.output else {})}

    # What the program sees

    @contextmanager
    def _controlled_world(self):
        """Makes a run repeatable: same inputs, same random numbers, no waiting."""
        saved = sys.stdout, sys.stderr, builtins.input, time.sleep, random.getstate()
        sys.stdout = sys.stderr = _Output(self._print)
        builtins.input = self._input
        time.sleep = lambda seconds: None
        random.seed(0)
        try:
            yield
        finally:
            sys.stdout, sys.stderr, builtins.input, time.sleep = saved[:4]
            random.setstate(saved[4])

    def _print(self, text: str) -> None:
        self.printed += len(text)
        if self.printed > self.limits.output:
            self._stop("too-much-output")
        self.output += text

    def _input(self, prompt: object = "") -> str:
        text = str(prompt)
        self._print(text)
        answer = next(self.inputs, None)
        if answer is None:
            self._stop("needs-input", prompt=clip(text))
        self._print(answer + "\n")
        return answer

    def _stop(self, status: str, **details: object) -> None:
        self.halt = _Halt(status, **details)
        raise self.halt

    # What we see

    def _trace(self, frame: FrameType, event: str, arg: object):
        if not _is_shown(frame.f_code):
            return None
        if self.halt:
            raise self.halt
        kind = self._kind(frame, event, arg)
        if kind:
            self._step(frame, kind, arg)
        return self._trace

    def _kind(self, frame: FrameType, event: str, arg: object) -> str | None:
        if event == "call":
            is_new = frame not in self.frames
            if is_new:
                self.calls += 1
                self.frames[frame] = self.calls
            if frame.f_back is None or frame.f_code.co_name == "<module>":
                return None
            return "call" if is_new else "resume"
        number = self.frames[frame]
        if event == "exception":
            if arg[0] in (StopIteration, GeneratorExit):
                return None  # How every for loop ends. Not a problem worth showing.
            self.unwinding.add(number)
            return "raise"
        if event == "line":
            self.unwinding.discard(number)
            return "line"
        if number in self.unwinding:
            return "unwind"
        code = frame.f_code
        if code.co_flags & CO_GENERATOR and code.co_code[frame.f_lasti] == YIELD:
            return "yield"
        return "end" if code.co_name == "<module>" else "return"

    def _step(self, frame: FrameType, kind: str, arg: object) -> None:
        if self.steps >= self.limits.steps:
            self._stop("too-many-steps")
        number = self.frames[frame]
        stack = []
        current: FrameType | None = frame
        while current is not None:
            if current in self.frames:
                stack.append((self.frames[current], current, _name(current.f_code)))
            current = current.f_back
        stack.reverse()

        step: dict = {"kind": kind, "line": frame.f_lineno, "frame": number}
        if (done := self.last_line.get(number)) and kind in ("line", "end", "return", "yield"):
            step["done"] = done
        if kind == "line":
            self.last_line[number] = frame.f_lineno
        if kind in ("return", "yield"):
            step["value"] = simple(arg) or ["object", type(arg).__name__]
        if kind == "raise":
            step["error"] = _describe(arg)
        if self.output:
            step["output"], self.output = self.output, ""
        step.update(self.camera.take(stack))
        if kind in ("return", "unwind", "end") and not frame.f_code.co_flags & CO_GENERATOR:
            del self.frames[frame]

        text = json.dumps(step, separators=(",", ":"), ensure_ascii=False)
        self.steps += 1
        self.size += len(text)
        self.batch.append(text)
        if self.size > self.limits.size:
            self._stop("too-large")
        if len(self.batch) >= BATCH_STEPS or time.perf_counter() - self.sent_at > BATCH_SECONDS:
            self._flush()

    def _flush(self) -> None:
        if self.batch:
            self.send(f"[{','.join(self.batch)}]")
            self.batch = []
        self.sent_at = time.perf_counter()


class _Output(io.TextIOBase):
    def __init__(self, write: Callable[[str], None]) -> None:
        self._write = write

    def writable(self) -> bool:
        return True

    def write(self, text: str) -> int:
        self._write(str(text))
        return len(text)


def _is_shown(code: CodeType) -> bool:
    """The user's own code, except class bodies: running those only defines methods."""
    is_function = code.co_flags & CO_OPTIMIZED
    return code.co_filename == FILE and (is_function or code.co_name == "<module>")


def _name(code: CodeType) -> str:
    name = code.co_qualname.split("<locals>.")[-1]
    return _NAMES.get(name, name)


def _describe(error: BaseException | tuple[type, BaseException, TracebackType]) -> dict:
    """The type, message and line in the user's own code of an error."""
    if isinstance(error, tuple):
        kind, value, trace = error
    else:
        kind, value, trace = type(error), error, error.__traceback__
    line = None
    while trace is not None:
        if trace.tb_frame.f_code.co_filename == FILE:
            line = trace.tb_lineno
        trace = trace.tb_next
    try:
        message = clip(str(value))
    except Exception:
        message = ""
    return {"status": "error", "type": kind.__name__, "message": message, "line": line}


def _index_names(tree: ast.AST) -> list[list[str]]:
    """Finds ``numbers[i]`` in the source, so that i can be drawn as a marker on numbers."""
    found = {
        (node.value.id, node.slice.id)
        for node in ast.walk(tree)
        if isinstance(node, ast.Subscript)
        and isinstance(node.value, ast.Name)
        and isinstance(node.slice, ast.Name)
    }
    return [list(pair) for pair in sorted(found)]
