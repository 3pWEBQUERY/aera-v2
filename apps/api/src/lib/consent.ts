import type { DbLike } from '@aera/db';

/** Es zählt die letzte Entscheidung. Ohne Entscheidung wird nicht gemessen. */
export async function hasAnalyticsConsent(db: DbLike, userId: string) {
  const last = await db.privacy_consents.findFirst({
    where: { user_id: userId },
    orderBy: { created_at: 'desc' },
    select: { analytics: true },
  });
  return last?.analytics ?? false;
}
