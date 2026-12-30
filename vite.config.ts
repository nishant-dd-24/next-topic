import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

/** With FAULT=<id>, tests get a file from tests/faults in place of the real one. Never active in a build. */
function fault(): Plugin {
  const id = process.env['FAULT'];
  if (id === undefined || process.env['VITEST'] === undefined) return { name: 'no-fault' };
  const list = JSON.parse(readFileSync('tests/faults/index.json', 'utf8')) as Record<string, string>;
  const target = list[id];
  if (target === undefined) throw new Error('unknown fault ' + id);
  const real = resolve(target);
  const broken = resolve('tests/faults', id + '.ts');
  return {
    name: 'fault',
    enforce: 'pre',
    async resolveId(source, importer, options) {
      if (importer === undefined || importer === broken) return null;
      const found = await this.resolve(source, importer, { ...options, skipSelf: true });
      return found?.id === real ? broken : null;
    },
  };
}

/** Fills the list of allowed addresses into the page's security rule, from services.txt and nowhere else. */
function services(): Plugin {
  const origins = readFileSync('services.txt', 'utf8')
    .split('\n')
    .filter((line) => line.trim() !== '' && !line.startsWith('#'))
    .map((line) => new URL((line.split('|')[1] ?? '').trim()).origin);
  if (origins.length === 0 || origins.some((origin) => !origin.startsWith('https://'))) throw new Error('services.txt');
  return { name: 'services', transformIndexHtml: (html) => html.replace('%SERVICES%', origins.join(' ')) };
}

export default defineConfig({
  base: './',
  plugins: [react(), services(), fault()],
  define: { __BUILD_ID__: JSON.stringify(process.env['BUILD_ID'] ?? 'dev'), __VERSION__: JSON.stringify(/^name=(\d+\.\d+\.\d+)$/m.exec(readFileSync('version.properties', 'utf8'))?.[1] ?? 'no version') },
  build: { sourcemap: false, target: 'chrome140', modulePreload: { polyfill: false } },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    // Off, because the stored copies don't know which fault is in force: a fault would then import itself
    fsModuleCache: false,
    setupFiles: ['tests/setup.ts'],
    testTimeout: 20_000,
    allowOnly: false,
    passWithNoTests: false,
    expect: { requireAssertions: true },
  },
});
