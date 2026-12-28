"""Takes a picture of the program at one step, and reduces it to what changed since the last."""

from types import FrameType

from .values import Value, children, simple

MAX_OBJECTS = 600
MAX_FRAMES = 60


class Camera:
    """Remembers the previous picture so that each step stores only the difference."""

    def __init__(self) -> None:
        self._frames: dict[int, dict] = {}
        self._heap: dict[int, dict] = {}
        self._stack: list[int] = []
        # Python reuses the address of a deleted object. Holding on to the objects of the previous
        # picture guarantees that an address seen twice in a row is the same object.
        self._numbers: dict[int, tuple[object, int]] = {}
        self._last_number = 0

    def take(self, frames: list[tuple[int, FrameType, str]]) -> dict:
        """``frames`` lists number, frame and name from the outermost call to the current one."""
        numbers: dict[int, tuple[object, int]] = {}
        queue: list[tuple[object, int]] = []

        def encode(value: object) -> Value:
            plain = simple(value)
            if plain is not None:
                return plain
            address = id(value)
            known = numbers.get(address)
            if known is None:
                if len(numbers) >= MAX_OBJECTS:
                    return ["more", type(value).__name__]
                known = self._numbers.get(address)
                if known is None:
                    self._last_number += 1
                    known = (value, self._last_number)
                numbers[address] = known
                queue.append(known)
            return ["ref", known[1]]

        shown = frames
        if len(frames) > MAX_FRAMES:
            # Deep recursion: keep the start and the most recent calls.
            shown = frames[:10] + frames[-(MAX_FRAMES - 10) :]
        now_frames = {
            number: {
                "name": name,
                "line": frame.f_lineno,
                "vars": {
                    key: encode(value)
                    for key, value in frame.f_locals.items()
                    if not (key.startswith("__") and key.endswith("__"))
                    and not _is_definition(key, value, frame)
                },
            }
            for number, frame, name in shown
        }
        now_heap: dict[int, dict] = {}
        while queue:
            value, number = queue.pop()
            shape, content, size = children(value)
            if shape == "items":
                content = [encode(item) for item in content]
            elif shape == "pairs":
                content = [[encode(key), encode(item)] for key, item in content]
            elif shape == "fields":
                content = [[key, encode(item)] for key, item in content]
            now_heap[number] = {"type": type(value).__name__, shape: content, "size": size}

        change: dict = {}
        stack = [number for number, _, _ in shown]
        if stack != self._stack:
            change["stack"] = stack
            change["hidden"] = len(frames) - len(shown)
        if frames_changed := _changed(self._frames, now_frames):
            change["frames"] = frames_changed
        if heap_changed := _changed(self._heap, now_heap):
            change["heap"] = heap_changed
        if gone := [number for number in self._heap if number not in now_heap]:
            change["gone"] = gone
        self._stack, self._frames, self._heap, self._numbers = stack, now_frames, now_heap, numbers
        return change


def _changed(before: dict[int, dict], now: dict[int, dict]) -> dict[int, dict]:
    return {number: entry for number, entry in now.items() if before.get(number) != entry}


def _is_definition(key: str, value: object, frame: FrameType) -> bool:
    """Functions, classes and modules at the top level are code, not state worth showing."""
    if frame.f_locals is not frame.f_globals:
        return False
    plain = simple(value)
    return plain is not None and plain[0] in ("function", "class", "module")
