"""What happened, in which order, and which line did it."""


def test_each_step_names_the_line_that_just_ran(run):
    result = run("a = 1\nb = a + 1\nprint(b)\n")
    assert result.end == {"status": "finished", "indexes": [], "steps": 4}
    assert [(m.step["line"], m.step.get("done")) for m in result.moments] == [
        (1, None),
        (2, 1),
        (3, 2),
        (3, 3),
    ]
    assert result.moments[-1].vars() == {"a": ["int", "1"], "b": ["int", "2"]}
    assert result.output == "2\n"


def test_a_call_adds_a_frame_and_reports_its_result(run):
    result = run("def double(n):\n    return n * 2\nx = double(4)\n")
    call = result.of_kind("call")[0]
    assert [call.frames[number]["name"] for number in call.stack] == ["main program", "double"]
    assert call.vars() == {"n": ["int", "4"]}
    assert result.of_kind("return")[0].step["value"] == ["int", "8"]
    assert result.moments[-1].vars() == {"x": ["int", "8"]}


def test_every_recursive_call_is_its_own_frame(run):
    result = run("def f(n):\n    if n:\n        f(n - 1)\nf(3)\n")
    deepest = max(result.moments, key=lambda moment: len(moment.stack))
    assert [deepest.frames[n]["vars"] for n in deepest.stack[1:]] == [
        {"n": ["int", str(n)]} for n in (3, 2, 1, 0)
    ]


def test_class_bodies_and_definitions_are_not_steps(run):
    source = "class A:\n    x = 1\n    def f(self):\n        return self.x\nr = A().f()\n"
    result = run(source)
    assert [m.step["line"] for m in result.of_kind("line")] == [1, 5, 4]
    assert result.moments[-1].vars() == {"r": ["int", "1"]}
    assert result.moments[-2].frames[result.moments[-2].stack[-1]]["name"] == "A.f"


def test_generators_pause_and_resume_in_the_same_frame(run):
    result = run("def g():\n    yield 1\n    yield 2\nfor x in g():\n    pass\n")
    kinds = [kind for kind in result.kinds if kind != "line"]
    assert kinds == ["call", "yield", "resume", "yield", "resume", "return", "end"]
    frames = {m.step["frame"] for m in result.moments if m.step["kind"] in ("call", "resume")}
    assert len(frames) == 1


def test_a_caught_error_is_shown_and_the_program_goes_on(run):
    source = (
        "def f():\n    return 1 / 0\ntry:\n    f()\nexcept ZeroDivisionError as e:\n    x = 1\n"
    )
    result = run(source)
    assert result.end["status"] == "finished"
    raised = result.of_kind("raise")
    assert [(m.step["line"], m.step["error"]["type"]) for m in raised] == [
        (2, "ZeroDivisionError"),
        (4, "ZeroDivisionError"),
    ]
    assert result.kinds.count("unwind") == 1


def test_an_uncaught_error_ends_the_run_at_its_line(run):
    result = run("items = [1]\nprint(items[5])\n")
    assert {key: result.end[key] for key in ("status", "type", "message", "line")} == {
        "status": "error",
        "type": "IndexError",
        "message": "list index out of range",
        "line": 2,
    }


def test_for_loops_do_not_report_how_they_end(run):
    source = (
        "class C:\n    def __iter__(self):\n        return iter([1])\nfor x in C():\n    pass\n"
    )
    assert "raise" not in run(source).kinds


def test_syntax_errors_point_at_the_place(run):
    result = run("x = 1\nif x\n    pass\n")
    assert (result.end["status"], result.end["line"]) == ("syntax-error", 2)
    assert "expected ':'" in result.end["message"]


def test_finds_variables_used_as_positions(run):
    assert run("a = [1]\ni = 0\nj = 'k'\na[i]\na[0]\n").end["indexes"] == [["a", "i"]]


def test_exit_is_a_normal_end(run):
    assert run("import sys\nx = 1\nsys.exit()\n").end["status"] == "finished"
