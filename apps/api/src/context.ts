import type { SignInEmailJob } from '@aera/core/queues';
import type { Db } from '@aera/db';
import type { Redis } from 'ioredis';
import type { Env } from './env';
import type { OAuthProviders } from './lib/oauth';

/** Alles, was Routen von aussen brauchen. Tests setzen hier eigene Teile ein. */
export interface Context {
  env: Env;
  db: Db;
  redis: Redis;
  oauth: OAuthProviders;
  sendSignInEmail(job: SignInEmailJob): Promise<unknown>;
}
