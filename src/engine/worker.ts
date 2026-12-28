/// <reference lib="webworker" />
import type { PyodideInterface } from 'pyodide';
import type { EngineMessage, RunRequest } from './protocol.ts';

const recorder = import.meta.glob<string>('../../tracer/timemachine/*.py', {
  query: '?raw',
  import: 'default',
  eager: true,
});

/** Taken before the lock-down below, so that the program cannot replace it. */
const post = self.postMessage.bind(self) as (message: EngineMessage) => void;

const engine = start();
engine.then(
  () => post({ type: 'ready' }),
  (error: unknown) => post({ type: 'failed', message: String(error) }),
);

self.addEventListener('message', async ({ data }: MessageEvent<RunRequest>) => {
  const { id, source, inputs } = data;
  const python = await engine;
  const send = (json: string) => post({ type: 'steps', id, json });
  const run = python.globals.get('run') as (...args: unknown[]) => string;
  post({ type: 'end', id, end: JSON.parse(run(source, send, JSON.stringify(inputs))) });
});

async function start(): Promise<PyodideInterface> {
  const base = new URL(`${import.meta.env.BASE_URL}engine/`, self.location.origin).href;
  const { loadPyodide } = await import(/* @vite-ignore */ `${base}pyodide.mjs`);
  const python: PyodideInterface = await loadPyodide({ indexURL: base });
  python.FS.mkdirTree('/engine/timemachine');
  for (const [path, text] of Object.entries(recorder)) {
    python.FS.writeFile(`/engine/timemachine/${path.split('/').at(-1)}`, text);
  }
  python.runPython(`
import sys
sys.path.insert(0, "/engine")
import json
from timemachine import record

def run(source, send, inputs):
    return json.dumps(record(source, send, json.loads(inputs)))

# A program may come from a link that somebody shared. It gets Python, and nothing of the page.
for name in ("js", "pyodide_js", "pyodide.ffi", "pyodide.http", "pyodide.code", "_pyodide_core"):
    sys.modules[name] = None
`);
  removeNetwork();
  return python;
}

/** A second wall behind the blocked modules. The page's security policy is the third. */
function removeNetwork(): void {
  const names = [
    'fetch', 'XMLHttpRequest', 'WebSocket', 'WebTransport', 'EventSource', 'importScripts',
    'indexedDB', 'caches', 'BroadcastChannel', 'Worker', 'postMessage',
  ]; // biome-ignore format: a list of names
  for (const name of names) {
    Object.defineProperty(self, name, { value: undefined, configurable: false, writable: false });
  }
}
