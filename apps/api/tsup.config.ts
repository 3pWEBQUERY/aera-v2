import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/server.ts', 'src/setup-bucket.ts', 'src/set-role.ts'],
  format: 'esm',
  target: 'node22',
  sourcemap: true,
  clean: true,
  noExternal: [/^@aera\//],
});
