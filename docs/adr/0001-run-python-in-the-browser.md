# ADR 1: Run and record Python in the browser

**Status:** accepted, 29 December 2026

## Context

Visitors paste any Python program and expect to move through its steps at once. The program may loop forever, may be hostile, and may be private. Hosting must be free.

## Options

| Option | For | Against |
| --- | --- | --- |
| Sandboxed server, as [Python Tutor](https://pythontutor.com) uses | No download for the visitor | Running strangers' code needs isolation, limits and a budget. The code leaves the visitor's device |
| Our own small interpreter | Full control, tiny download | Never quite Python. Every difference teaches something false |
| [Skulpt](https://github.com/skulpt/skulpt) | Small, runs in the browser | Covers only part of Python 3, and its own debugger would have to be extended |
| **[Pyodide](https://pyodide.org) in a worker** | Real CPython 3.14 with `sys.settrace`. Nothing to host | A download of about 6 MB, once |

## Measurements

Recording with `sys.settrace` and a picture of all variables at every step, on a laptop with Node 24. "Changes" stores only what differs from the step before.

| Program | Steps | Every step in full | Changes only |
| --- | --- | --- | --- |
| Endless loop, stopped by the limit | 10,000 | 60 ms, 447 KB | 107 ms, 486 KB |
| Recursive Fibonacci, stopped by the limit | 10,000 | 290 ms, 3,240 KB | 292 ms, 3,279 KB |
| Bubble sort of 40 numbers | 2,033 | 55 ms, 640 KB | 45 ms, 236 KB |
| Linked list of 200 nodes | 1,211 | 814 ms, 8,636 KB | 491 ms, 136 KB |

Pyodide starts in about 1.5 seconds once downloaded.

## Decision

Pyodide in a web worker, recording changes only. Limit of 10,000 steps, ten times that of Python Tutor.

- The recorder is an ordinary Python package in `tracer/`, tested on normal CPython and loaded unchanged in the browser.
- The first example is recorded ahead of time, so the page is useful before Pyodide has arrived.
- A program stuck in one long operation cannot be interrupted from inside. The page watches from outside and ends the worker, keeping the steps already received.

## Consequences

- No accounts, database or server code.
- Packages such as NumPy are not included.
- Phones with little memory may not be able to load Pyodide. The recorded examples still work there.
