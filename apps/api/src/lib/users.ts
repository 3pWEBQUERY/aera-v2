import type { Locale } from '@aera/core/queues';
import type { Db, DbLike } from '@aera/db';
import type { FastifyRequest } from 'fastify';
import type { Env } from '../env';
import { needsSecondFactor, type Auth } from '../plugins/sessions';
import { invitesFor } from './team';
import { hasAnalyticsConsent } from './consent';
import { avatarView, userImage } from './images';
import { Problem } from './problem';

export const normalizeEmail = (email: string) => email.trim().toLowerCase();

export const accountUnavailable = () =>
  new Problem(403, 'account_unavailable', 'Dieses Konto ist gesperrt oder gelöscht');

/** Vom Nutzer gewählte Sprache, sonst die des Browsers. Startwert ist Deutsch. */
export function requestLocale(request: FastifyRequest): Locale {
  const chosen = request.cookies.locale;
  if (chosen === 'de' || chosen === 'en') return chosen;
  for (const part of (request.headers['accept-language'] ?? '').split(',')) {
    const language = part.trim().slice(0, 2).toLowerCase();
    if (language === 'de' || language === 'en') return language;
  }
  return 'de';
}

/**
 * Konto zu einer E-Mail, deren Besitz gerade belegt wurde. Legt es bei Bedarf an und macht aus einem Gastkonto ein
 * volles Konto (AN-8). Die Anmeldeseite nennt das Mindestalter von 16; wer fortfährt, bestätigt es (AN-7).
 */
export async function resolveVerifiedUser(db: DbLike, email: string, locale: Locale): Promise<string> {
  // Ein Gast kann eine fremde Adresse angegeben haben. Sobald sie jemand belegt, enden darum seine Sitzungen.
  await db.sessions.updateMany({
    where: { revoked_at: null, users: { email: normalizeEmail(email), is_guest: true } },
    data: { revoked_at: new Date() },
  });
  const [user] = await db.$queryRaw<{ id: string; status: string }[]>`
    insert into users (email, email_verified_at, age_confirmed_at, locale)
    values (${normalizeEmail(email)}, now(), now(), ${locale})
    on conflict (email) do update set
      email_verified_at = coalesce(users.email_verified_at, now()),
      age_confirmed_at = coalesce(users.age_confirmed_at, now()),
      is_guest = false
    returning id, status`;
  if (user?.status !== 'active') throw accountUnavailable();
  return user.id;
}

/** Schema `User` aus openapi.yaml. */
export async function userView(db: Db, env: Env, auth: Omit<Auth, 'sessionId'>) {
  const [user, analytics_consent, team, teams] = await Promise.all([
    db.users.findUniqueOrThrow({ where: { id: auth.userId }, include: userImage }),
    hasAnalyticsConsent(db, auth.userId),
    auth.team &&
      db.creators.findUnique({ where: { id: auth.team.creatorId }, select: { id: true, name: true } }),
    db.creator_members.count({
      where: {
        OR: [{ user_id: auth.userId }, await invitesFor(db, auth.userId)],
        creators: { status: { not: 'deleted' } },
      },
    }),
  ]);
  return {
    id: user.id,
    email: user.email,
    email_verified: user.email_verified_at !== null,
    display_name: user.display_name,
    avatar: avatarView(env, user.media_assets_users_avatar_media_idTomedia_assets),
    birth_date: user.birth_date?.toISOString().slice(0, 10) ?? null,
    locale: user.locale,
    color_mode: user.color_mode,
    time_zone: user.time_zone,
    country: user.country,
    creator_id: auth.creatorId,
    team: team && { creator_id: team.id, name: team.name, roles: auth.team!.roles },
    team_count: teams,
    roles: auth.roles,
    mfa_enabled: auth.hasTotp || auth.hasPasskey,
    mfa_verified: auth.mfaVerified,
    mfa_methods: [...(auth.hasTotp ? ['totp'] : []), ...(auth.hasPasskey ? ['passkey'] : [])],
    mfa_required: needsSecondFactor(auth),
    analytics_consent,
  };
}
