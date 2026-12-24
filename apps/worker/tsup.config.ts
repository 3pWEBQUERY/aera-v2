import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/index.ts', 'src/transcribe.ts'],
  format: 'esm',
  target: 'node22',
  sourcemap: true,
  clean: true,
  noExternal: [/^@aera\//],
});
