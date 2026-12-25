import type { PageLocale } from '@aera/core/translation';
import type { DomainProbe } from '@aera/core/dns';
import type { Discord } from '@aera/core/discord';
import type { Channels } from '@aera/core/integrations';
import type {
  AccountEmailJob,
  LinkBookingJob,
  PushJob,
  ReplyEmailJob,
  CallEmailJob,
  RequestEmailJob,
  SessionEmailJob,
  RowJob,
  BundleEmailJob,
  GuestPostEmailJob,
  SplitEmailJob,
  SignInEmailJob,
  VideoLimitJob,
} from '@aera/core/queues';
import type { Storage } from '@aera/core/storage';
import type { Db } from '@aera/db';
import type { Redis } from 'ioredis';
import type { Env } from './env';
import type { Billing } from './lib/billing';
import type { IdentityCheck } from './lib/identity';
import type { OAuthProviders } from './lib/oauth';
import type { Payouts } from './lib/payouts';
import type { QueueReader } from './lib/queue-reader';

/** Alles, was Routen von aussen brauchen. Tests setzen hier eigene Teile ein. */
export interface Context {
  env: Env;
  db: Db;
  redis: Redis;
  oauth: OAuthProviders;
  storage: Storage;
  /** Fehlt, solange Stripe nicht eingerichtet ist. */
  identity: IdentityCheck | null;
  /** Fehlt, solange Stripe nicht eingerichtet ist. */
  billing: Billing | null;
  /** Fehlt, solange Stripe Connect nicht eingerichtet ist. */
  payouts: Payouts | null;
  domains: DomainProbe;
  /** Twitch, YouTube und Kick. Ohne Zugangsdaten fehlt die Plattform. */
  channels: Channels;
  /** Fehlt, solange die App bei Discord nicht eingerichtet ist. */
  discord: Discord | null;
  /** Liest einen Text als WAV vor. Null, wenn der Server das nicht kann. */
  speak(text: string, locale: PageLocale): Promise<Buffer | null>;
  queues: QueueReader;
  sendSignInEmail(job: SignInEmailJob): Promise<unknown>;
  sendGuardianEmail(job: RowJob): Promise<unknown>;
  sendModerationEmail(job: RowJob): Promise<unknown>;
  sendReviewEmail(job: RowJob): Promise<unknown>;
  /** Link zum Auszahlungskonto an die gesetzliche Vertretung; die Zeile ist ihre Einwilligung. */
  sendGuardianPayoutEmail(job: RowJob): Promise<unknown>;
  /** Hinweis an den Fan auf eine Nachricht des Creators. */
  sendMessageEmail(job: RowJob): Promise<unknown>;
  sendReplyEmail(job: ReplyEmailJob): Promise<unknown>;
  /** Mitteilung aus einem Forum, die Zeile ist die in community_notices. */
  sendCommunityEmail(job: RowJob): Promise<unknown>;
  /** Holt Titel und Beschreibung zum Link eines Themas. */
  fetchLinkPreview(job: RowJob): Promise<unknown>;
  /** Mitteilung auf die Geräte der Person. */
  sendPush(job: PushJob): Promise<unknown>;
  /** Meldet dem Creator eine Anfrage aus dem Kontaktformular. */
  sendLinkRequestEmail(job: RowJob): Promise<unknown>;
  /** Meldet einen gebuchten oder abgesagten Termin. */
  sendLinkBookingEmail(job: LinkBookingJob): Promise<unknown>;
  /** Meldet Zusage, Absage oder Rückzug einer Wunsch-Anfrage. */
  sendRequestEmail(job: RequestEmailJob): Promise<unknown>;
  /** Meldet, was mit einem Video-Call geschehen ist. */
  sendCallEmail(job: CallEmailJob): Promise<unknown>;
  /** Meldet, was mit einer Gruppen-Session geschehen ist. */
  sendSessionEmail(job: SessionEmailJob): Promise<unknown>;
  /** Einladung in ein Team; die Zeile steht in creator_members. */
  sendTeamInviteEmail(job: RowJob): Promise<unknown>;
  /** Meldet Einladung, Antwort und Ende eines geteilten Umsatzes. */
  sendSplitEmail(job: SplitEmailJob): Promise<unknown>;
  sendBundleEmail(job: BundleEmailJob): Promise<unknown>;
  sendGuestPostEmail(job: GuestPostEmailJob): Promise<unknown>;
  /** Fragt einen Creator, ob er eine gegenseitige Empfehlung möchte. */
  sendRecommendationEmail(job: RowJob): Promise<unknown>;
  /** Bittet um die Bestätigung eines Eintrags auf einer Warteliste. */
  sendWaitlistEmail(job: RowJob): Promise<unknown>;
  sendDeletionEmail(job: RowJob): Promise<unknown>;
  /** Sagt einer Person, was ein Admin an ihrem Konto geändert hat. */
  sendAccountEmail(job: AccountEmailJob): Promise<unknown>;
  /** Baut den Export eines Creators oder den Datenexport eines Kontos. */
  runExport(name: 'creator' | 'personal_data', job: RowJob): Promise<unknown>;
  processMedia(job: RowJob): Promise<unknown>;
  /** Audio und Dateien: prüfen und freigeben. */
  processFile(job: RowJob): Promise<unknown>;
  /** Zeichnet die persönliche Kopie einer Datei. */
  markDownload(job: RowJob): Promise<unknown>;
  /** Einladungen aus dem Patreon-Import, je Zeile in import_members ein Auftrag. */
  sendImportInvites(memberIds: string[]): Promise<unknown>;
  processVideo(job: RowJob): Promise<unknown>;
  /** Freier Ausschnitt eines gesperrten Videos. */
  makeVideoClip(job: RowJob): Promise<unknown>;
  /** Sucht in einem Video nach Highlights; die Zeile steht in highlight_runs. */
  findHighlights(job: RowJob): Promise<unknown>;
  /** Schneidet einen Clip in dieser Fassung. */
  cutClip(job: RowJob, revision: number): Promise<unknown>;
  sendVideoLimitEmail(job: VideoLimitJob): Promise<unknown>;
  /** Meldet einen verknüpften Kanal bei seiner Plattform an. */
  syncChannel(job: RowJob): Promise<unknown>;
  /** Meldung von Twitch oder Kick; die Zeile steht in integration_events. */
  processNotice(job: RowJob): Promise<unknown>;
  processEvent(job: RowJob): Promise<unknown>;
}
