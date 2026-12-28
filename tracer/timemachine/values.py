"""Turns live Python objects into plain data without running any of the program's own code.

Looking at a value must never change the program. A user-defined ``__repr__``, ``__iter__`` or
property could print, loop forever or raise, so objects are read through the built-in types.
``isinstance`` is avoided for the same reason: it may ask the object itself for its class.
"""

import types
from collections import deque
from contextlib import suppress

type Value = list
"""``[kind, text]`` for simple values, or ``["ref", number]`` for an object in the heap."""

USER_MODULE = "__main__"
MAX_TEXT = 200
MAX_ITEMS = 100

_NUMBERS = {int: "int", float: "float", complex: "complex"}
_FUNCTIONS = (
    types.FunctionType,
    types.BuiltinFunctionType,
    types.MethodType,
    types.MethodWrapperType,
)


def clip(text: str) -> str:
    return text if len(text) <= MAX_TEXT else text[: MAX_TEXT - 1] + "…"


def simple(value: object) -> Value | None:
    """Encodes a value that needs no box of its own, or returns None for an object."""
    kind = type(value)
    if value is None:
        return ["none", "None"]
    if kind is bool:
        return ["bool", str(value)]
    if kind is int and value.bit_length() > 2000:
        # Python refuses to print enormous integers, and it would be slow.
        return ["int", f"a {value.bit_length():,}-bit number"]
    if kind in _NUMBERS:
        return [_NUMBERS[kind], clip(repr(value))]
    if kind is str or kind is bytes:
        # Cut before calling repr, so that a very long text costs nothing.
        return [kind.__name__, clip(repr(value[: MAX_TEXT + 1]))]
    if issubclass(kind, type):
        return ["class", value.__name__]
    if issubclass(kind, _FUNCTIONS):
        return ["function", getattr(value, "__name__", "function")]
    if issubclass(kind, types.ModuleType):
        return ["module", value.__name__]
    return None


def children(value: object) -> tuple[str, list, int]:
    """Returns the shape of an object, its contents, and how many entries it has in total.

    Shapes: ``items`` holds values, ``pairs`` holds key and value, ``fields`` holds name and value,
    and ``text`` holds one string.
    """
    kind = type(value)
    for base in (list, tuple, set, frozenset, deque):
        if issubclass(kind, base):
            return "items", _take(base.__iter__(value)), base.__len__(value)
    if issubclass(kind, dict):
        return "pairs", _take(dict.items(value)), dict.__len__(value)
    if kind is types.GeneratorType:
        return "text", [_generator_state(value)], 1

    fields = _fields(value)
    if kind.__module__ == USER_MODULE or fields:
        return "fields", fields[:MAX_ITEMS], len(fields)
    # A type from the standard library without visible fields, such as range or Decimal.
    try:
        return "text", [clip(repr(value))], 1
    except Exception:
        return "text", [kind.__name__], 1


def _take(entries) -> list:
    return [entry for entry, _ in zip(entries, range(MAX_ITEMS), strict=False)]


def _fields(value: object) -> list[tuple[str, object]]:
    if type(value).__module__ not in (USER_MODULE, "types"):
        return []
    try:
        found = list(object.__getattribute__(value, "__dict__").items())
    except AttributeError:
        found = []
    for cls in type(value).__mro__:
        slots = cls.__dict__.get("__slots__", ())
        for name in (slots,) if isinstance(slots, str) else slots:
            slot = cls.__dict__.get(name)
            if isinstance(slot, types.MemberDescriptorType):
                with suppress(AttributeError):  # Declared, but not set yet.
                    found.append((name, slot.__get__(value)))
    return found


def _generator_state(value: types.GeneratorType) -> str:
    if value.gi_running:
        return "running"
    if value.gi_frame is None:
        return "finished"
    return "paused" if value.gi_suspended else "not started"
