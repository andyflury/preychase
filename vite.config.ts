import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const page = (path: string) => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig({
  base: './',
  build: {
    target: 'es2023',
    rolldownOptions: { input: { main: page('index.html'), sim: page('dev/sim.html') } },
  },
  test: { include: ['src/**/*.test.ts', 'scripts/**/*.test.ts'] },
});
