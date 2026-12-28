import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

/** Also in vercel.json. Programs from shared links run in a worker that this policy covers. */
const headers = {
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
};

export default defineConfig({
  plugins: [react()],
  worker: { format: 'es' },
  // Inlined fonts would need a weaker security policy.
  build: { assetsInlineLimit: 0, chunkSizeWarningLimit: 700 },
  preview: { headers },
  test: { include: ['tests/unit/**/*.test.ts'] },
});
