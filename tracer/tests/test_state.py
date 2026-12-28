"""What the program held in memory."""

import pytest


def last(result):
    return result.moments[-1]


def value_of(result, name):
    moment = last(result)
    return moment.show(moment.vars()[name])


def test_two_names_for_one_list_share_one_object(run):
    moment = last(run("a = [1]\nb = a\nc = [1]\nb.append(2)\n"))
    a, b, c = (moment.vars()[name] for name in "abc")
    assert a == b != c
    assert moment.show(a) == ["1", "2"]


def test_only_changes_are_stored(run):
    result = run("a = [1, 2, 3]\nx = 1\nx = 2\na[0] = 9\npass\n")
    assert ["heap" in moment.step for moment in result.moments] == [
        False, True, False, False, True, False,
    ]  # fmt: skip


def test_a_new_object_at_a_reused_address_is_not_the_old_one(run):
    result = run("for n in range(50):\n    a = [n]\n    a = None\n")
    seen = [m.vars()["a"][1] for m in result.moments if m.vars().get("a", ["none"])[0] == "ref"]
    assert len(set(seen)) == 50


def test_forgets_objects_that_are_gone(run):
    result = run("a = [1]\na = None\nb = 1\n")
    assert last(result).heap == {}


@pytest.mark.parametrize(
    ("source", "expected"),
    [
        ("x = {'a': [1]}", {"'a'": ["1"]}),
        ("x = (1, 'two', None, True, 2.5)", ["1", "'two'", "None", "True", "2.5"]),
        ("x = {3}", ["3"]),
        ("from collections import deque\nx = deque([1, 2])", ["1", "2"]),
        ("from collections import Counter\nx = Counter('aab')", {"'a'": "2", "'b'": "1"}),
        ("x = range(3)", "range(0, 3)"),
        ("from decimal import Decimal\nx = Decimal('1.5')", "Decimal('1.5')"),
        ("class P:\n    def __init__(self):\n        self.v = 1\nx = P()", {"v": "1"}),
        ("class S:\n    __slots__ = ('v', 'unset')\nx = S()\nx.v = 1", {"v": "1"}),
        (
            "from dataclasses import dataclass\n@dataclass\nclass D:\n    v: int\nx = D(1)",
            {"v": "1"},
        ),
        ("class L(list):\n    pass\nx = L([1])", ["1"]),
        ("x = (n for n in [1])", "not started"),
    ],
)
def test_shows_the_contents_of(run, source, expected):
    assert value_of(run(source), "x") == expected


def test_looking_never_runs_the_programs_own_code(run):
    result = run(
        "class Trap(list):\n"
        "    def __repr__(self): print('repr!')\n"
        "    def __iter__(self): print('iter!')\n"
        "    def __len__(self): print('len!')\n"
        "    def __eq__(self, other): print('eq!')\n"
        "    def __getattribute__(self, name): print('get!')\n"
        "    @property\n"
        "    def p(self): print('property!')\n"
        "x = Trap([1])\n"
        "y = 1\n"
    )
    assert result.output == ""
    assert value_of(result, "x") == ["1"]


def test_objects_that_contain_themselves(run):
    moment = last(run("a = [1]\na.append(a)\n"))
    reference = moment.vars()["a"]
    assert moment.heap[reference[1]]["items"] == [["int", "1"], reference]


def test_long_values_are_cut_and_keep_their_size(run):
    moment = last(run("a = list(range(5000))\ns = 'x' * 10**6\nn = 10 ** 5000\n"))
    entry = moment.heap[moment.vars()["a"][1]]
    assert (len(entry["items"]), entry["size"]) == (100, 5000)
    assert len(moment.vars()["s"][1]) == 200
    assert moment.vars()["n"][1] == "a 16,610-bit number"


def test_variables_changed_from_an_inner_function(run):
    source = (
        "def outer():\n    n = 0\n    def inner():\n        nonlocal n\n        n += 1\n"
        "    inner()\n    return n\nouter()\n"
    )
    inner_return = run(source).of_kind("return")[0]
    assert inner_return.vars(-2)["n"] == ["int", "1"]
