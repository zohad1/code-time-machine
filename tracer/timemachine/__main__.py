"""Records a program from the command line: ``python -m timemachine program.py > trace.json``."""

import argparse
import json
import sys
from pathlib import Path

from .recorder import record


def main() -> None:
    parser = argparse.ArgumentParser(prog="timemachine", description=__doc__)
    parser.add_argument("program", type=Path)
    parser.add_argument("--input", action="append", default=[], help="an answer to input()")
    options = parser.parse_args()

    steps: list[str] = []
    end = record(options.program.read_text("utf-8"), steps.append, options.input)
    trace = {"end": end, "steps": [json.loads(step) for step in steps]}
    sys.stdout.reconfigure(encoding="utf-8", newline="\n")
    print(json.dumps(trace, separators=(",", ":"), ensure_ascii=False))


if __name__ == "__main__":
    main()
