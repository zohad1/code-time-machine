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

    batches: list[str] = []
    end = record(options.program.read_text("utf-8"), batches.append, options.input)
    steps = [step for batch in batches for step in json.loads(batch)]
    trace = json.dumps({"end": end, "steps": steps}, separators=(",", ":"), ensure_ascii=False)
    sys.stdout.reconfigure(encoding="utf-8", newline="\n")
    print(trace)


if __name__ == "__main__":
    main()
