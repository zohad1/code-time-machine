/** Copies Pyodide into `public/`, so that the site serves Python itself and needs no other host. */
import { copyFileSync, mkdirSync } from 'node:fs';

const FILES = [
  'pyodide.mjs',
  'pyodide.asm.mjs',
  'pyodide.asm.wasm',
  'python_stdlib.zip',
  'pyodide-lock.json',
];

mkdirSync('public/engine', { recursive: true });
for (const file of FILES) copyFileSync(`node_modules/pyodide/${file}`, `public/engine/${file}`);
