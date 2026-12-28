/** Records the examples ahead of time, so that the page works before Python has loaded. */
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { EXAMPLES } from '../src/examples/examples.ts';

mkdirSync('public/examples', { recursive: true });
for (const { id } of EXAMPLES) {
  const program = `examples/${id}.py`;
  const output = execFileSync(
    'uv',
    ['run', '--project', 'tracer', 'python', '-m', 'timemachine', program],
    { encoding: 'utf8', env: { ...process.env, PYTHONPATH: 'tracer' }, maxBuffer: 50_000_000 },
  );
  const { end, steps } = JSON.parse(output);
  const source = readFileSync(program, 'utf8').replaceAll('\r\n', '\n');
  writeFileSync(`public/examples/${id}.json`, JSON.stringify({ source, end, steps }));
  console.log(
    `${id}: ${steps.length} steps, ${end.status}, ${Math.round(output.length / 1024)} KB`,
  );
}
