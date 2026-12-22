import { PrismaPg } from '@prisma/adapter-pg';
import { Prisma, PrismaClient } from '../generated/client';

export { Prisma, PrismaClient };
export type * from '../generated/client';

export function createDb(connectionString: string) {
  return new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
}
export type Db = ReturnType<typeof createDb>;
/** Datenbank oder laufende Transaktion. */
export type DbLike = Db | Prisma.TransactionClient;
