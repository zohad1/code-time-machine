# Code Time Machine

**See what your Python really did.** Paste a program, press Run, then drag backwards and forwards through every step.

**[Open code-time-machine-eight.vercel.app](https://code-time-machine-eight.vercel.app)**

[![CI](https://github.com/zohad1/code-time-machine/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/zohad1/code-time-machine/actions/workflows/ci.yml)
[![Licence: MIT](https://img.shields.io/badge/licence-MIT-15140f)](LICENSE)

![Dragging through quicksort while the list, the variables and the current line follow](docs/images/demo.webp)

## What you can do

- **Drag through time.** The current line, every variable and the output follow, in both directions.
- **Read what happened.** Each step has a plain sentence, such as "Line 3 changed `total` from 2 to 5".
- **See the whole run at once.** Loops, calls and recursion have shapes you learn to recognise.
- **Spot shared objects.** When two names hold the same list, both carry the same letter.
- **Follow a variable.** Press its name to mark every step that changed it.
- **Share a program.** The link holds the code itself, so there is nothing to upload.

| Two names, one list | An error, at the step it happened |
| --- | --- |
| ![Two variables marked with the letter A](docs/images/memory.webp) | ![A division by zero marked in red](docs/images/error.webp) |

## Your code stays with you

Python runs inside your browser. Programs are never sent to a server, and a program from a shared link runs only when you press Run.

## How it works

[Pyodide](https://pyodide.org) runs real CPython 3.14 in a web worker. A small Python package records what changed at every step, and the page replays those changes to rebuild any moment.

- [How it works, step by step](docs/how-it-works.md)
- [Architecture and folder rules](docs/architecture.md)
- [Four ways to run Python, compared and measured](docs/adr/0001-run-python-in-the-browser.md)
- [Design notes and references](docs/design.md)

Built with Python, TypeScript, React, CodeMirror and Vite.

## Limits

- Runs stop after 10,000 steps, or when one line takes more than 5 seconds.
- The standard library works, but packages such as NumPy do not. Neither do threads and network access.
- `random` gives the same numbers every time, and `time.sleep` does not wait, so that a run can be repeated.
- Large collections show their first items only.

## Run it

You need Node 22.18 or newer. There are no accounts or keys.

```bash
git clone https://github.com/zohad1/code-time-machine.git
cd code-time-machine
npm install
npm run dev        # http://localhost:5173
```

| Command | What it does |
| --- | --- |
| `npm test` | Tests replay, narration, sharing and the engine |
| `cd tracer && uv run pytest` | Tests the recorder on ordinary Python. Needs [uv](https://docs.astral.sh/uv/) |
| `npm run build && npm run test:e2e` | Drives the real site on desktop and phone sizes. Needs Chrome |
| `npm run examples` | Records the examples again |

The recorder also works alone: `cd tracer && uv run python -m timemachine program.py > trace.json`

## Licence

[MIT](LICENSE). The picture of a run is inspired by Rainer Wehinger's listening score for György Ligeti's *Artikulation*.
