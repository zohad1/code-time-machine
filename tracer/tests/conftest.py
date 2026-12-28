import json
from dataclasses import dataclass, field

import pytest

from timemachine import Limits, record


@dataclass
class Moment:
    """The whole program at one step, rebuilt from the changes."""

    step: dict
    stack: list[int]
    frames: dict[int, dict]
    heap: dict[int, dict]

    def vars(self, depth: int = -1) -> dict:
        return self.frames[self.stack[depth]]["vars"]

    def show(self, value: list) -> object:
        """Follows references, so that tests can compare plain structures."""
        kind, content = value
        if kind != "ref":
            return content
        entry = self.heap[content]
        if "items" in entry:
            return [self.show(item) for item in entry["items"]]
        if "pairs" in entry:
            return {self.show(key): self.show(item) for key, item in entry["pairs"]}
        if "fields" in entry:
            return {key: self.show(item) for key, item in entry["fields"]}
        return entry["text"][0]


@dataclass
class Run:
    end: dict
    moments: list[Moment] = field(default_factory=list)

    @property
    def kinds(self) -> list[str]:
        return [moment.step["kind"] for moment in self.moments]

    @property
    def output(self) -> str:
        steps = "".join(moment.step.get("output", "") for moment in self.moments)
        return steps + self.end.get("output", "")

    def of_kind(self, kind: str) -> list[Moment]:
        return [moment for moment in self.moments if moment.step["kind"] == kind]


@pytest.fixture
def run():
    def run_source(source: str, inputs: list[str] | None = None, **limits: int) -> Run:
        batches: list[str] = []
        end = record(source, batches.append, inputs, Limits(**limits))
        result = Run(end)
        stack, frames, heap = [], {}, {}
        for step in (step for batch in batches for step in json.loads(batch)):
            stack = step.get("stack", stack)
            frames = {**frames, **{int(k): v for k, v in step.get("frames", {}).items()}}
            heap = {**heap, **{int(k): v for k, v in step.get("heap", {}).items()}}
            heap = {k: v for k, v in heap.items() if k not in step.get("gone", [])}
            result.moments.append(Moment(step, stack, frames, heap))
        return result

    return run_source
