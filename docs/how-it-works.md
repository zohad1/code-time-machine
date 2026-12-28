# How it works

A walk through the project in the order a program travels, with the reason behind each choice.

## 1. Recording

Python can call a function of ours before every line, call, return and error: `sys.settrace`. The recorder in `tracer/timemachine/recorder.py` uses it to take a picture of every variable.

- **Only changes are stored.** A full picture of a 200-node linked list at every step took 8,636 KB. The changes took 136 KB.
- **Looking must not change anything.** A class can define `__repr__` or `__getattr__`, and calling them would run the visitor's code in the middle of a step. The recorder reads built-in types directly and never asks an object to describe itself.
- **Runs repeat exactly.** `random` starts from a fixed seed and `sleep` returns at once.

## 2. Running it safely

The program runs in a web worker, away from the page.

| Danger | Answer |
| --- | --- |
| A loop that never ends | The recorder stops after 10,000 steps |
| `except:` catches that stop | The recorder raises it again at the next step |
| One line that never ends | Nothing inside can interrupt it. The page notices 5 silent seconds and ends the worker |
| Steps lost with that worker | Every step is sent before the next line runs |
| A shared program that sends data away | It never starts by itself. If started, JavaScript modules are blocked, network functions are removed, and the page's security policy refuses other servers |

The security policy is the wall that counts. A determined program can undo the first two, and a browser test does exactly that to prove that the third holds.

**Why send every step alone?** The first version sent groups of 400 because messages cost time. When a program hung, the last group was never sent, and those were the steps worth seeing. In three test programs of 6,000 to 10,000 steps, sending them singly added 5 to 90 ms. The page still handles them in groups, 20 times a second.

**How does `input()` work?** Python would have to pause and wait for the page, which a worker cannot do without special headers. Instead the program stops, asks, and runs again from the start with the answers so far. Because runs repeat exactly, it arrives at the same place.

## 3. Going back in time

`src/trace/history.ts` rebuilds a moment by applying changes in order. Starting from step 1 each time would be slow near step 10,000, so a complete state is kept at regular intervals and replay starts from the nearest one.

## 4. Describing a step

`src/trace/narrate.ts` compares two moments and picks what matters most: an error, a call, a return, output, then changes to variables. It also explains sharing, which a list of variables cannot: "added 'eggs' to `monday`, which is also `tuesday`".

These are rules, not a language model. The sentence is always true to the recording, costs nothing and appears at once.

## 5. Drawing the run

The picture has time across and line numbers down. Every step is a mark on its line. It is drawn on a canvas, because 10,000 elements would make dragging slow. The playhead is an ordinary element on top, so moving it does not redraw the picture.

## 6. How it is tested

- **The recorder**, on ordinary Python: steps, shared objects, loops in memory, limits, and objects that try to interfere.
- **Replay and sentences**, against real recordings.
- **The engine**, with a pretend worker and a pretend clock, so that a 5-second wait takes none.
- **The whole site**, in Chrome on two screen sizes: running code, dragging, hanging programs, shared links, escape attempts and accessibility.

## Questions worth asking

**Why not a server?** Running strangers' code safely needs isolation, limits and money. In the browser the visitor's own device does the work and the code stays private. The cost is one download of about 6 MB, so the first example is recorded in advance and the page is useful at once.

**What would you do next?** Compare two runs side by side, and find the first step where they differ.
