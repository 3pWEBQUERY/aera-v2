import { PrismaPg } from '@prisma/adapter-pg';
import { Prisma, PrismaClient } from '../generated/client';

export { Prisma, PrismaClient };
export type * from '../generated/client';

export function createDb(connectionString: string) {
  // Der Adapter überträgt Zeitstempel in UTC ohne Offset. Das gilt auch für neue Pool-Verbindungen.
  const url = new URL(connectionString);
  const options = url.searchParams.get('options') ?? '';
  url.searchParams.set('options', `${options} -c timezone=UTC`.trim());
  return new PrismaClient({ adapter: new PrismaPg({ connectionString: url.href }) });
}
/** Beim Start prüfen, ob auch ein vorgeschalteter Pool die Einstellung übernimmt. */
export async function checkDatabaseTime(db: Db) {
  const [row] = await db.$queryRaw<{ zone: string }[]>`select current_setting('TimeZone') as zone`;
  if (row?.zone !== 'UTC') throw new Error('Die Datenbankverbindung muss UTC verwenden');
}

export type Db = ReturnType<typeof createDb>;
/** Datenbank oder laufende Transaktion. */
export type DbLike = Db | Prisma.TransactionClient;
