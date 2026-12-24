import { z } from 'zod';

/** Stand eines Fans bei einem Creator (ST-4). */
export const MEMBER_STATUSES = ['active', 'past_due', 'paused', 'canceled', 'follower'] as const;
export type MemberStatus = (typeof MEMBER_STATUSES)[number];

export const NOTE_MAX = 2000;
export const SEGMENT_NAME_MAX = 60;
export const SEGMENTS_MAX = 30;
export const MEMBER_QUERY_MAX = 120;

/** Auswahl in der Mitgliederliste. Ein Segment ist eine solche Auswahl mit Namen. */
export const memberFilter = z.object({
  status: z.enum(MEMBER_STATUSES).optional(),
  tier_id: z.uuid().optional(),
  /** Mindestens so viele Monate Mitglied; der angebrochene Monat zählt mit. */
  min_months: z.coerce.number().int().min(1).max(120).optional(),
  /** Nur Mitglieder, die seltener da sind als früher (B-7). In der Adresse steht «true» als Text. */
  at_risk: z
    .union([z.literal(true), z.literal('true')])
    .transform(() => true as const)
    .optional(),
  /** Hat schon einmal etwas einzeln gekauft oder noch nie. Mitgliedschaften und Trinkgeld zählen nicht. */
  purchase: z.enum(['any', 'none']).optional(),
  /** Hat dieses Produkt gekauft. */
  product_id: z.uuid().optional(),
  query: z.string().trim().max(MEMBER_QUERY_MAX).optional(),
});
export type MemberFilter = z.infer<typeof memberFilter>;
