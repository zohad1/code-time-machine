"""Programs that never end, print too much, wait for input or misbehave."""

import builtins
import random
import sys
import time
from types import SimpleNamespace

from timemachine import record


def test_endless_loops_stop_and_keep_their_steps(run):
    result = run("n = 0\nwhile True:\n    n += 1\n", steps=100)
    assert (result.end["status"], result.end["steps"], len(result.moments)) == (
        "too-many-steps", 100, 100,
    )  # fmt: skip


def test_the_limit_cannot_be_caught_by_except_exception(run):
    source = "while True:\n    try:\n        x = 1\n    except Exception:\n        pass\n"
    assert run(source, steps=50).end["status"] == "too-many-steps"


def test_a_swallowed_limit_is_still_reported(run):
    source = "try:\n    while True:\n        x = 1\nexcept BaseException:\n    pass\n1 / 0\n"
    assert run(source, steps=50).end["status"] == "too-many-steps"


def test_endless_recursion_is_an_ordinary_error(run):
    started = time.perf_counter()
    result = run("def f(n):\n    return f(n + 1)\nf(0)\n")
    assert result.end["type"] == "RecursionError"
    deepest = max(result.moments, key=lambda moment: moment.step.get("hidden", 0))
    assert deepest.step["hidden"] > 800
    assert len(deepest.stack) == 60
    assert time.perf_counter() - started < 5


def test_printing_too_much(run):
    result = run("while True:\n    print('x' * 100)\n", output=1000)
    assert result.end["status"] == "too-much-output"
    assert len(result.output) <= 1000


def test_a_trace_that_grows_too_large(run):
    result = run("a = []\nwhile True:\n    a.append('x' * 50)\n", size=20_000)
    assert result.end["status"] == "too-large"


def test_input_is_asked_for_and_then_replayed(run):
    source = "name = input('Name? ')\nprint('Hi', name)\n"
    first = run(source)
    assert (first.end["status"], first.end["prompt"]) == ("needs-input", "Name? ")
    second = run(source, inputs=["Ada"])
    assert second.end["status"] == "finished"
    assert second.output == "Name? Ada\nHi Ada\n"


def test_runs_are_repeatable_and_do_not_wait(run):
    source = "import random, time\ntime.sleep(60)\nx = random.random()\n"
    first, second = run(source), run(source)
    assert first.moments[-1].vars()["x"] == second.moments[-1].vars()["x"]


def test_everything_is_put_back_afterwards(run):
    before = sys.stdout, builtins.input, time.sleep, random.getstate(), sys.gettrace()
    run("import random\nrandom.seed(5)\nprint(1)\n1 / 0\n")
    assert (sys.stdout, builtins.input, time.sleep, random.getstate(), sys.gettrace()) == before


def test_sends_each_step_before_the_next_line_runs():
    sent: list[str] = []
    seen: list[int] = []
    sys.modules["probe"] = SimpleNamespace(look=lambda: seen.append(len(sent)))
    try:
        record("import probe\nprobe.look()\nprobe.look()\n", sent.append)
    finally:
        del sys.modules["probe"]
    assert seen == [2, 3]


def test_a_program_cannot_spoil_the_next_one(run):
    run("import builtins\nbuiltins.len = None\nbuiltins.extra = 1\nprint = None\n")
    result = run("print(len([1, 2]))\ntry:\n    extra\nexcept NameError:\n    print('gone')\n")
    assert result.output == "2\ngone\n"
