/**
 * Shares a program inside the link itself, after the `#`.
 * Browsers never send that part to a server, so the code stays between the two people.
 */
const PREFIX = '#code=';
const MAX_SOURCE = 100_000;

export async function createLink(source: string, base: string): Promise<string> {
  const bytes = await pipe(new TextEncoder().encode(source), new CompressionStream('deflate-raw'));
  const text = btoa(String.fromCharCode(...bytes));
  return `${base}${PREFIX}${text.replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')}`;
}

/** Returns null when there is no program in the link, or when it is damaged. */
export async function readSharedCode(hash: string): Promise<string | null> {
  if (!hash.startsWith(PREFIX)) return null;
  try {
    const text = atob(hash.slice(PREFIX.length).replaceAll('-', '+').replaceAll('_', '/'));
    const bytes = Uint8Array.from(text, (character) => character.charCodeAt(0));
    const source = await pipe(bytes, new DecompressionStream('deflate-raw'), MAX_SOURCE);
    return new TextDecoder('utf-8', { fatal: true }).decode(source);
  } catch {
    return null;
  }
}

async function pipe(
  bytes: Uint8Array<ArrayBuffer>,
  through: CompressionStream | DecompressionStream,
  limit = Number.POSITIVE_INFINITY,
): Promise<Uint8Array> {
  const reader = new Blob([bytes]).stream().pipeThrough(through).getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (let next = await reader.read(); !next.done; next = await reader.read()) {
    size += next.value.length;
    // A short link can unpack to gigabytes. Stop long before that.
    if (size > limit) throw new RangeError('The program in this link is too long');
    chunks.push(next.value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) {
    all.set(chunk, at);
    at += chunk.length;
  }
  return all;
}
