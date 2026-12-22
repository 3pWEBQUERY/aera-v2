import { existsSync } from 'node:fs';
import { defineConfig } from 'prisma/config';

if (existsSync('../../.env')) process.loadEnvFile('../../.env');

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  // «prisma generate» braucht keine Datenbank, darum ist der Wert hier nicht Pflicht.
  datasource: { url: process.env.DATABASE_URL ?? '' },
});
