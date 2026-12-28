import { describe, expect, it } from 'vitest';
import { createLink, readSharedCode } from '../../src/features/session/share.ts';

const hashOf = (link: string) => link.slice(link.indexOf('#'));

describe('sharing', () => {
  it.each(['print(1)\n', '', 'x = "سلام 🚂"\n', 'a = 1\n'.repeat(3000)])(
    'returns the same program (%#)',
    async (source) => {
      const link = await createLink(source, 'https://example.com/');
      expect(link).toMatch(/^https:\/\/example\.com\/#code=[\w-]*$/);
      expect(await readSharedCode(hashOf(link))).toBe(source);
    },
  );

  it.each(['', '#', '#other', '#code=!!!', '#code=AAAA', '#code=%00'])(
    'ignores the damaged link %j',
    async (hash) => {
      expect(await readSharedCode(hash)).toBeNull();
    },
  );

  it('refuses a small link that unpacks to something huge', async () => {
    const link = await createLink('a'.repeat(20_000_000), 'https://example.com/');
    expect(link.length).toBeLessThan(50_000);
    expect(await readSharedCode(hashOf(link))).toBeNull();
  });
});
