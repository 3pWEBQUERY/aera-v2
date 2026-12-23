import type { DbLike } from '@aera/db';
import type { Auth } from '../plugins/sessions';
import { isOwner } from './creators';

/** Alle Tageswerte rechnen in dieser Zeitzone. */
export const STATS_ZONE = 'Europe/Zurich';
const ROBOTS = /bot\b|crawl|spider|slurp|preview|facebookexternalhit/i;

/** Eigene Besuche und Suchmaschinen verfälschen die Zahlen. */
export const countable = (creatorId: string, auth: Auth | null, agent = '') =>
  !isOwner(auth, creatorId) && !ROBOTS.test(agent);

/** Tageswert um eins erhöhen. */
export const addDaily = (db: DbLike, creatorId: string, day: string, metric: string, dimension = '') =>
  db.$executeRaw`
    insert into analytics_daily (creator_id, day, metric, dimension, value)
    values (${creatorId}::uuid, ${day}::date, ${metric}, ${dimension}, 1)
    on conflict (coalesce(creator_id, '00000000-0000-0000-0000-000000000000'), day, metric, dimension, coalesce(currency, ''))
    do update set value = analytics_daily.value + 1`;
