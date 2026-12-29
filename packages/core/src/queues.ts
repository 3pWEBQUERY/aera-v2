import { PAGE_LOCALES } from './translation';
import { z } from 'zod';

export const EMAIL_QUEUE = 'email';
/** Beiträge an Fans. Getrennt, damit ein grosser Versand keine Anmeldung aufhält. */
export const POST_EMAIL_QUEUE = 'post-email';
export const MEDIA_QUEUE = 'media';
/** Audio und Dateien. Getrennt, weil das Prüfen grosser Dateien sonst die Bilder aufhält. */
export const FILE_QUEUE = 'files';
/** Videos umwandeln dauert Minuten. Getrennt, damit Bilder nicht darauf warten. */
export const VIDEO_QUEUE = 'video';
/** Lange Videos. Kurze kommen dazwischen an die Reihe. */
export const LONG_VIDEO_QUEUE = 'video-long';
export const EVENT_QUEUE = 'events';
/** Exporte dauern länger und laufen darum einzeln. */
export const EXPORT_QUEUE = 'exports';
/** Aufträge nach der Uhr, die der Worker selbst einplant. */
export const CLOCK_QUEUE = 'clock';
/** Holt die automatische Prüfung von Uploads nach. */
export const SCAN_QUEUE = 'scans';
/** Prüft eigene Domains (S-2), ebenfalls nach der Uhr. */
export const DOMAIN_QUEUE = 'domains';
/** Abrechnung mit Stripe nach der Uhr. Eigene Warteschlange, damit sie das Veröffentlichen nicht aufhält. */
export const SETTLEMENT_QUEUE = 'settlement';
/** Kanäle bei Twitch, YouTube und Kick. Getrennt, damit eine langsame Plattform keine Zahlung aufhält. */
export const CHANNEL_QUEUE = 'channels';
export const DISCORD_QUEUE = 'discord';
/** Mitteilungen auf Geräte (F-8). */
export const PUSH_QUEUE = 'push';
/** Persönliche Kopien mit Wasserzeichen (I-10). Getrennt, denn jemand wartet darauf, und jede braucht viel Speicher. */
export const MARK_QUEUE = 'watermarks';
/** Alle Warteschlangen, in der Reihenfolge des Admin-Bereichs (A-11). Neue hier eintragen. */
export const QUEUES = [
  EMAIL_QUEUE,
  POST_EMAIL_QUEUE,
  MEDIA_QUEUE,
  FILE_QUEUE,
  VIDEO_QUEUE,
  EXPORT_QUEUE,
  EVENT_QUEUE,
  SETTLEMENT_QUEUE,
  CLOCK_QUEUE,
  SCAN_QUEUE,
  DOMAIN_QUEUE,
  CHANNEL_QUEUE,
  DISCORD_QUEUE,
  PUSH_QUEUE,
  MARK_QUEUE,
] as const;
export type QueueName = (typeof QUEUES)[number];

export const localeSchema = z.enum(['de', 'en']);
export type Locale = z.infer<typeof localeSchema>;

/** Der Worker erzeugt den Link selbst. So steht das Token nie in Redis. */
export const signInEmailJob = z.object({
  email: z.email(),
  receipt: z.uuidv4().optional(),
  redirect_path: z.string().nullable(),
  locale: z.enum(PAGE_LOCALES),
  /** Seite, auf der sich die Person registriert. Ihr folgt sie, sobald sie den Link einlöst. */
  follow: z.object({ creator_id: z.uuid(), email_opt_in: z.boolean() }).optional(),
});
export type SignInEmailJob = z.infer<typeof signInEmailJob>;
export const loginDeliveryKey = (receipt: string) => 'login-delivery:' + receipt;

/** Verweist auf eine Zeile: Einwilligung, Medium oder eingegangenes Ereignis. */
export const rowJob = z.object({ id: z.uuid() });
export type RowJob = z.infer<typeof rowJob>;

/** Antwort auf einen Kommentar und wer davon erfährt. */
export const replyEmailJob = z.object({ id: z.uuid(), user_id: z.uuid() });
export type ReplyEmailJob = z.infer<typeof replyEmailJob>;

/**
 * Mitteilung auf die Geräte einer Person (F-8). `id` ist die Zeile dazu: Beitrag, Kommentar, Nachricht, Mitteilung aus
 * dem Forum oder, wenn jemand live ist, der Creator. Bei Nachricht und Forum ergibt sich die Person daraus.
 */
export const pushJob = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('football'), id: z.uuid() }),
  z.object({ kind: z.literal('new_post'), id: z.uuid(), user_id: z.uuid() }),
  z.object({ kind: z.literal('comment_reply'), id: z.uuid(), user_id: z.uuid() }),
  z.object({ kind: z.literal('message'), id: z.uuid() }),
  /** Ein Video-Call beginnt bald (D-7). */
  z.object({ kind: z.literal('call'), id: z.uuid(), user_id: z.uuid() }),
  /** Eine Gruppen-Session beginnt bald (D-8). */
  z.object({ kind: z.literal('group_session'), id: z.uuid(), user_id: z.uuid() }),
  z.object({ kind: z.literal('community'), id: z.uuid() }),
  /** Kommentar zu einem Beitrag, für den Creator; `id` ist die Mitteilung dazu. */
  z.object({ kind: z.literal('post_comment'), id: z.uuid() }),
  z.object({ kind: z.literal('live'), id: z.uuid(), user_id: z.uuid() }),
]);
export type PushJob = z.infer<typeof pushJob>;

/** Tarif eines Creators und was damit geschehen ist (S-7). */
export const planEmailJob = z.object({
  id: z.uuid(),
  change: z.enum(['started', 'payment_failed', 'ended']),
});
export type PlanEmailJob = z.infer<typeof planEmailJob>;

/** Was ein Admin an einem Konto geändert hat (A-12). Beim Wechsel der Adresse geht die Nachricht an die alte. */
export const accountEmailJob = z.discriminatedUnion('change', [
  z.object({ id: z.uuid(), change: z.enum(['created', 'role']) }),
  z.object({ id: z.uuid(), change: z.literal('email_changed'), to: z.email() }),
]);
export type AccountEmailJob = z.infer<typeof accountEmailJob>;

/** Mitgliedschaft in der Probezeit: 1 zum Beginn, 2 vor der ersten Abbuchung (E-10). */
export const trialEmailJob = z.object({ id: z.uuid(), notice: z.union([z.literal(1), z.literal(2)]) });
export type TrialEmailJob = z.infer<typeof trialEmailJob>;

/** Neuer oder abgesagter Termin von der Link-Seite, und wer davon erfährt. Als Auftrag in EMAIL_QUEUE. */
export const LINK_BOOKING = 'link_booking';
export const linkBookingJob = z.object({
  id: z.uuid(),
  to: z.enum(['creator', 'visitor']),
  event: z.enum(['booked', 'canceled']),
});
export type LinkBookingJob = z.infer<typeof linkBookingJob>;

/** Was mit einer Wunsch-Anfrage geschehen ist (D-6). Als Auftrag in EMAIL_QUEUE; wer davon erfährt, folgt daraus. */
export const requestEmailJob = z.object({
  id: z.uuid(),
  event: z.enum(['new', 'due', 'accepted', 'declined', 'canceled', 'expired']),
});
export type RequestEmailJob = z.infer<typeof requestEmailJob>;
/** Was mit einem geteilten Umsatz geschehen ist (P-1, P-3). Bei der Einladung schreibt der Verkäufer, sonst je nach Ereignis. */
export const splitEmailJob = z.object({
  id: z.uuid(),
  event: z.enum(['invited', 'accepted', 'declined', 'ended_by_creator', 'ended_by_recipient']),
});
export type SplitEmailJob = z.infer<typeof splitEmailJob>;
/** Was mit einem gemeinsamen Bundle geschehen ist (P-2). Nach `invited`, `changed` und `ended_by_creator` schreibt es dem Partner, sonst dem Creator des Bundles. */
export const bundleEmailJob = z.object({
  id: z.uuid(),
  event: z.enum(['invited', 'changed', 'accepted', 'declined', 'ended_by_creator', 'ended_by_partner']),
});
export type BundleEmailJob = z.infer<typeof bundleEmailJob>;
/** Was mit einem Gast-Beitrag geschehen ist (P-4). Nach `invited` und `returned` schreibt es dem Gast, sonst der Seite, die einlädt. */
export const guestPostEmailJob = z.object({
  id: z.uuid(),
  event: z.enum(['invited', 'submitted', 'returned', 'declined', 'withdrawn']),
});
export type GuestPostEmailJob = z.infer<typeof guestPostEmailJob>;
/** Einladung in das Team eines Creators (ST-9). Als Auftrag in EMAIL_QUEUE. */
export const TEAM_INVITE = 'team_invite';

/** Was mit einem Video-Call geschehen ist (D-7), und wer davon erfährt. Als Auftrag in EMAIL_QUEUE. */
export const callEmailJob = z.object({
  id: z.uuid(),
  to: z.enum(['creator', 'fan']),
  event: z.enum(['booked', 'moved', 'move_asked', 'canceled', 'tomorrow', 'soon', 'missed', 'taken']),
});
export type CallEmailJob = z.infer<typeof callEmailJob>;
/** Beide Seiten desselben Ereignisses. */
export const callEmails = (id: string, event: CallEmailJob['event']): CallEmailJob[] => [
  { id, to: 'fan', event },
  { id, to: 'creator', event },
];

/** Was mit einer Gruppen-Session geschehen ist (D-8). Mit Platz geht es um diese eine Person. Als Auftrag in EMAIL_QUEUE. */
export const sessionEmailJob = z.object({
  id: z.uuid(),
  seat_id: z.uuid().optional(),
  to: z.enum(['creator', 'fan']),
  event: z.enum(['booked', 'left', 'canceled', 'tomorrow', 'soon', 'missed', 'taken']),
});
export type SessionEmailJob = z.infer<typeof sessionEmailJob>;

export const jobOptions = {
  attempts: 5,
  backoff: { type: 'exponential', delay: 2_000 },
  removeOnComplete: true,
  // Aufträge enthalten E-Mail-Adressen; fehlgeschlagene bleiben nur so lange, wie die Suche nach der Ursache dauert.
  removeOnFail: { age: 7 * 24 * 3600 },
};
/** Name des Auftrags in POST_EMAIL_QUEUE für eine Einladung aus dem Patreon-Import (W-1). */
export const IMPORT_INVITE = 'import_invite';
/** Zählt nur, was wirklich scheitert. Ein Neustart des Workers kostet keinen Versuch. */
export const videoOptions = { ...jobOptions, attempts: 10 };
/** Suche nach Highlights in LONG_VIDEO_QUEUE. Videos, die noch niemand abspielen kann, kommen vorher dran. */
export const highlightOptions = (id: string) => ({ ...videoOptions, jobId: `highlights-${id}`, priority: 3 });
/** Clip schneiden, in VIDEO_QUEUE. Jede Fassung ist ein eigener Auftrag. */
export const cutOptions = (id: string, revision: number) => ({
  ...videoOptions,
  jobId: `clip-${id}-${revision}`,
  priority: 3,
});
/** Grenze des kostenlosen Abspielens: zu welchem Creator und wie viel davon aufgebraucht ist. */
export const videoLimitJob = z.object({ id: z.uuid(), percent: z.union([z.literal(80), z.literal(100)]) });
export type VideoLimitJob = z.infer<typeof videoLimitJob>;

/** Ist das Tageskontingent des E-Mail-Dienstes aufgebraucht, reichen die Versuche bis über Mitternacht (UTC) hinaus. */
export const postEmailOptions = {
  ...jobOptions,
  attempts: 12,
  backoff: { type: 'exponential', delay: 60_000 },
};
/** Eine Minute Zeit, um sich zu verbessern oder die Antwort wieder zu löschen. */
export const replyEmailOptions = { ...postEmailOptions, delay: 60_000 };
/** Anfrage aus dem Kontaktformular der Link-Seite, als Auftrag in POST_EMAIL_QUEUE. */
export const LINK_REQUEST = 'link_request';
/** Mitteilung aus einem Forum (FO-12), als Auftrag in POST_EMAIL_QUEUE. */
export const COMMUNITY_NOTICE = 'community_notice';
/** Vorschau zum Link eines Themas (FO-3), als Auftrag in MEDIA_QUEUE. Fremde Seiten fragt der Worker nur wenige Male. */
export const LINK_PREVIEW = 'link_preview';
export const linkPreviewOptions = { ...jobOptions, attempts: 2 };
/** Wer gerade mitliest, braucht keine E-Mail zur neuen Nachricht. */
export const messageEmailOptions = { ...postEmailOptions, delay: 5 * 60_000 };
/** Derselbe Anlass kommt je Person nur einmal in die Schlange. Danach lohnt sich eine Mitteilung bald nicht mehr. */
export const pushOptions = (job: PushJob, delay = 0) => ({
  ...jobOptions,
  delay,
  backoff: { type: 'exponential', delay: 10_000 },
  jobId: [job.kind, job.id, ...('user_id' in job ? [job.user_id] : [])].join('-'),
});
/** Wer das Gespräch gerade offen hat, liest die Nachricht in dieser Zeit und braucht keine Mitteilung. */
export const MESSAGE_PUSH_DELAY = 5000;
