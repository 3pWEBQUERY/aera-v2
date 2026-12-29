import { pendingFootball } from '@aera/db/football';
import { notifyAlert } from '@aera/core/alerts';
import { announceHighlights, missingFilters } from './media-tools';
import {
  callEmails,
  CHANNEL_QUEUE,
  DISCORD_QUEUE,
  CLOCK_QUEUE,
  DOMAIN_QUEUE,
  EMAIL_QUEUE,
  EVENT_QUEUE,
  EXPORT_QUEUE,
  FILE_QUEUE,
  IMPORT_INVITE,
  LINK_BOOKING,
  COMMUNITY_NOTICE,
  LINK_PREVIEW,
  TEAM_INVITE,
  LINK_REQUEST,
  jobOptions,
  loginDeliveryKey,
  signInEmailJob,
  MESSAGE_PUSH_DELAY,
  PUSH_QUEUE,
  pushOptions,
  LONG_VIDEO_QUEUE,
  MARK_QUEUE,
  messageEmailOptions,
  MEDIA_QUEUE,
  POST_EMAIL_QUEUE,
  SCAN_QUEUE,
  SETTLEMENT_QUEUE,
  postEmailOptions,
  replyEmailOptions,
  VIDEO_QUEUE,
  cutOptions,
  highlightOptions,
  videoOptions,
  rowJob,
  type PlanEmailJob,
  type CallEmailJob,
  type RequestEmailJob,
  type SessionEmailJob,
  type PushJob,
  type RowJob,
} from '@aera/core/queues';
import { createDomainProbe } from '@aera/core/dns';
import { createChannels } from '@aera/core/integrations';
import { notifyUsers } from '@aera/core/realtime';
import { createStorage } from '@aera/core/storage';
import { vatFor } from '@aera/core/vat';
import { conversionKey } from '@aera/core/video';
import { checkDatabaseTime, createDb } from '@aera/db';
import { bookingsDueSoon, settleBookings } from '@aera/db/bookings';
import { sessionsDueSoon, settleSessions } from '@aera/db/group-sessions';
import { grantLoyalty } from '@aera/db/loyalty';
import { queueAnnualOffers } from '@aera/db/annual';
import { sendBroadcasts } from '@aera/db/broadcasts';
import { createDiscord } from '@aera/core/discord';
import { syncDiscord } from '@aera/db/discord';
import { checkChannels, processNotice, queueLiveNotices, stuckNotices, syncChannel } from '@aera/db/channels';
import { closeMemberships } from '@aera/db/deletion';
import { releaseRewards } from '@aera/db/fan-referrals';
import { endUnpaid, queueDunning } from '@aera/db/dunning';
import { checkDueDomains } from '@aera/db/domains';
import { runDueAutomations } from '@aera/db/automations';
import { refundQuestions, type NoticeRow } from '@aera/db/forum';
import { deliverPrepared, preparedNotices, refundUnanswered, type MessageNotice } from '@aera/db/inbox';
import { resumeMemberships } from '@aera/db/memberships';
import { expireRequests, requestsDueSoon } from '@aera/db/requests';
import { videoPriority } from '@aera/db/plans';
import { queueWinBacks } from '@aera/db/win-back';
import { queueGifts } from '@aera/db/gifts';
import { queueTrials } from '@aera/db/trials';
import { Queue, Worker, type Job, type RateLimiterOptions } from 'bullmq';
import { Redis } from 'ioredis';
import { pino } from 'pino';
import { syncCalendars } from './calendar-sync';
import { sendCallEmail } from './call-email';
import { sendSessionEmail } from './session-email';
import { sendAnnualEmail } from './annual-email';
import { exportCreatorData } from './creator-export';
import { sendAccountEmail } from './account-email';
import { sendDeletionEmail } from './deletion-email';
import { readEnv } from './env';
import { saveExchangeRates } from './exchange-rates';
import {
  queueWaitlists,
  sendRecommendationEmail,
  sendRewardEmail,
  sendWaitlistEmail,
  sendWaitlistOpenEmail,
} from './growth-email';
import { sendGuardianEmail, sendGuardianPayoutEmail } from './guardian-email';
import { ALARM_PAUSE_SECONDS, sendHealthAlarms } from './health-alarm';
import { createChoose } from './highlight-choice';
import {
  cutClip,
  findHighlights,
  heardSchema,
  giveUpClip,
  giveUpHighlights,
  releaseHighlights,
  searchOriginal,
  type HighlightTools,
} from './highlights';
import { processImage } from './image';
import { giveUpMark, markDownload } from './watermark';
import { giveUpInvite, sendImportInvite } from './import-invite';
import { createLoginMailer, createMailer } from './mailer';
import { sendLiveEmail } from './live-email';
import { sendLinkBookingEmail } from './link-booking-email';
import { sendBundleEmail } from './bundle-email';
import { sendGuestPostEmail } from './guest-post-email';
import { sendSplitEmail } from './split-email';
import { sendTeamInviteEmail } from './team-invite-email';
import { sendLinkRequestEmail } from './link-request-email';
import { sendMessageEmail } from './message-email';
import { sendMessageRefundedEmail } from './message-refunded-email';
import { sendQuestionRefundedEmail } from './question-refunded-email';
import { sendDunningEmail } from './dunning-email';
import { sendModerationEmail } from './moderation-email';
import { createPayments } from './payments';
import { endUnpaidPlans, sendPlanEmail } from './plan';
import { exportPersonalData } from './personal-data';
import { createPush, queueFootballPushes, queueLivePushes, queuePostPushes, sendPushNotice } from './push';
import { queuePostEmails, sendPostEmail } from './post-email';
import { sendCommunityEmail } from './community-email';
import { fetchLinkPreview, loadPage } from './link-preview';
import { sendReplyEmail } from './reply-email';
import { applyLaterPrices, publishDuePosts } from './scheduled-posts';
import { sendReceiptEmail } from './receipt-email';
import { sendGiftEmail } from './gift-email';
import { sendTrialEmail } from './trial-email';
import { processFile, scanMissing } from './scan';
import { sendScanAlarm } from './scan-alarm';
import { createScanners } from './scanners';
import { sendRequestEmail } from './request-email';
import { sendReviewEmail } from './review-email';
import {
  bookOpenPayments,
  planReferralShares,
  reverseTransfers,
  sendRefunds,
  sendTransfers,
} from './settlement';
import { sendSignInEmail } from './sign-in-email';
import { createTranscribe } from './speech';
import { deliverNotifications } from './payment-notifications';
import { processStripeEvent, stuckEvents } from './stripe-event';
import { sendVideoFailedEmail, sendVideoLimitEmail } from './video-email';
import { makeClip, processVideo, type ConvertTools } from './video';
import { sendWinBackEmail } from './win-back-email';
import { unlessStopped } from './unless-stopped';
import { createTurns } from './video-turns';

const env = readEnv();
const log = pino();
const db = createDb(env.DATABASE_URL);
await checkDatabaseTime(db);
const redis = new Redis(env.REDIS_URL, { maxRetriesPerRequest: null });
const emails = new Queue<RowJob>(EMAIL_QUEUE, { connection: redis, defaultJobOptions: jobOptions });
const postEmails = new Queue(POST_EMAIL_QUEUE, { connection: redis });
const pushes = new Queue<PushJob>(PUSH_QUEUE, { connection: redis });
const push = createPush(env);
const payments = createPayments(env);
const discord = createDiscord(env);
/** Einem Kanal gefolgt, entfolgt und wieder gefolgt: Das zählt einmal am Tag. */
async function isNewFollow(person: string, eventId: string) {
  const key = `channel-follow:${person}`;
  const known = await redis.set(key, eventId, 'EX', 24 * 3600, 'NX', 'GET');
  return known === null || known === eventId;
}
const addPushes = (jobs: PushJob[], delivery?: string) =>
  pushes.addBulk(
    jobs.map((job) => ({
      name: 'push',
      data: job,
      opts: { ...pushOptions(job), ...keepDelivery(delivery) },
    })),
  );
import { dueBoxes } from '@aera/db/boxes';
import { sendShopMail } from './shop-mail';
// Auch ein Absturz nach der Übergabe an Redis, vor dem Löschen des DB-Auftrags,
// darf beim nächsten Anlauf keine zweite Bestätigung auslösen.
const keepDelivery = (id?: string) => (id ? { removeOnComplete: { age: 7 * 24 * 3600 } } : {});
const deliveryOptions = (id?: string) => (id ? { jobId: 'payment-' + id, ...keepDelivery(id) } : {});
const deps = {
  db,
  payments,
  reportNotification: (err: unknown, id: string) =>
    log.error({ err, id }, 'Zahlungsmitteilung wartet auf erneute Übergabe'),
  sendReceipt: (job: RowJob, delivery: string) => emails.add('receipt', job, deliveryOptions(delivery)),
  sendPlanEmail: (job: PlanEmailJob, delivery?: string) => emails.add('plan', job, deliveryOptions(delivery)),
  sendRequestEmail: (job: RequestEmailJob, delivery?: string) =>
    emails.add('request', job, {
      jobId: `request-${job.id}-${job.event}`,
      delay: 1000,
      ...deliveryOptions(delivery),
    }),
  sendCallEmail: (job: CallEmailJob, delivery?: string) => emails.add('call', job, deliveryOptions(delivery)),
  sendSessionEmail: (job: SessionEmailJob, delivery?: string) =>
    emails.add('group_session', job, deliveryOptions(delivery)),
  notifyMessage: ({ users, conversation_id }: MessageNotice) =>
    notifyUsers(redis, users, { type: 'message', conversation_id }),
  channels: createChannels(env),
  isNewFollow,
  push,
  /** Hinweis auf eine Nachricht: gleich auf die Geräte, später per E-Mail, falls sie ungelesen bleibt. */
  tellMessage: async ({ id }: RowJob, delivery?: string) => {
    const job: PushJob = { kind: 'message', id };
    if (push)
      await pushes.add('push', job, { ...pushOptions(job, MESSAGE_PUSH_DELAY), ...keepDelivery(delivery) });
    await postEmails.add(
      'message',
      { id },
      { ...messageEmailOptions, ...keepDelivery(delivery), jobId: `nachricht-${id}` },
    );
  },
  tellCommunity: async (notices: NoticeRow[], delivery?: string) => {
    await notifyUsers(
      redis,
      notices.map((n) => n.user_id),
      { type: 'community' },
    );
    for (const { id } of notices)
      await postEmails.add(
        COMMUNITY_NOTICE,
        { id },
        { ...replyEmailOptions, ...keepDelivery(delivery), jobId: `community-${id}` },
      );
    if (push)
      await addPushes(
        notices.map(({ id }) => ({ kind: 'community', id })),
        delivery,
      );
  },
  notifyAlert: (creatorId: string, id: string) => notifyAlert(redis, creatorId, id),
  vatFor: (country: string | null) => vatFor(env, country),
  sendMail: createMailer(env),
  webOrigin: env.WEB_ORIGIN,
  supportEmail: env.SUPPORT_EMAIL,
  storage: createStorage(env),
  scanners: createScanners(env),
  sendModeration: (job: RowJob) => emails.add('moderation', job, { jobId: job.id }),
  sendAlarm: (job: RowJob) => emails.add('scan_alarm', job, { jobId: `alarm-${job.id}` }),
  report: (err: unknown, media: string) => log.error({ err, media }, 'Prüfung eines Uploads'),
};

function start(
  queue: string,
  concurrency: number,
  tasks: Record<string, (data: unknown) => Promise<unknown>>,
  onGiveUp?: (job: Job) => Promise<unknown>,
  options: { limiter?: RateLimiterOptions; maxStalledCount?: number } = {},
) {
  const worker = new Worker(
    queue,
    async (job, token) => {
      const task = tasks[job.name];
      if (!task) throw new Error(`Unbekannter Auftrag «${job.name}»`);
      return unlessStopped(job, token, stopping.signal, () => task(job.data));
    },
    { connection: redis, concurrency, ...options },
  );
  worker.on('failed', (job, err) => {
    log.error({ err, queue, job: job?.id, attempt: job?.attemptsMade }, 'Auftrag gescheitert');
    if (job && onGiveUp && job.attemptsMade >= (job.opts.attempts ?? 1)) {
      onGiveUp(job).catch((err) => log.error({ err, queue, job: job.id }, 'Nacharbeit gescheitert'));
    }
  });
  worker.on('error', (err) => log.error({ err, queue }, 'Fehler in der Warteschlange'));
  return worker;
}

/** Bricht beim Beenden lange Arbeiten ab. Ein Video würde es sonst um Minuten aufhalten. */
const stopping = new AbortController();

/** Sonst wartet der Browser ewig auf eine Datei, die niemand mehr bearbeitet. */
const giveUpMedia = (job: Job) =>
  db.media_assets.updateMany({
    where: { id: job.data.id, status: 'processing' },
    data: { status: 'failed' },
  });
const turns = createTurns();
const longVideos = new Queue<RowJob>(LONG_VIDEO_QUEUE, {
  connection: redis,
  defaultJobOptions: videoOptions,
});
const videoTools: ConvertTools = {
  ...deps,
  threads: env.VIDEO_THREADS,
  signal: stopping.signal,
  showProgress: (id, conversion) => redis.set(conversionKey(id), JSON.stringify(conversion), 'EX', 30),
};
const convertVideo = async (tools: ConvertTools, data: unknown) => {
  const result = await processVideo(tools, data);
  if (['ready', 'failed', 'blocked'].includes(result))
    await releaseHighlights(deps, data as RowJob, result === 'ready', ({ id }) =>
      longVideos.add('highlights', { id }, highlightOptions(id)),
    );
  if (result === 'failed') await reportFailedVideo(data as RowJob);
  // Gesperrt: Die E-Mail dazu verschickt die Prüfung.
  if (result === 'blocked') await refreshPrepared(data as RowJob);
  if (result === 'ready')
    await sendPrepared().catch((err) => log.error({ err }, 'Nachrichten warten weiter'));
  return result;
};
/** Clips in dieselbe Schlange wie kurze Videos, aber nach ihnen: Sie sind schnell geschnitten, und jemand wartet darauf. */
const shortVideos = new Queue<RowJob>(VIDEO_QUEUE, { connection: redis, defaultJobOptions: videoOptions });
/** Was die Spracherkennung schon gehört hat. Liegt nur so lange bereit, bis die Suche fertig ist. */
const heardKey = (id: string) => `highlights:gehoert:${id}`;
const HEARD_SECONDS = 24 * 3600;
const { SPEECH_MODEL_DIR: model, OPENAI_API_KEY: apiKey } = env;
const highlightTools: HighlightTools = {
  ...videoTools,
  webOrigin: env.WEB_ORIGIN,
  transcribe: model ? createTranscribe(model, env.SPEECH_PROGRAM) : undefined,
  choose: apiKey
    ? createChoose({
        db,
        apiKey,
        baseURL: env.OPENAI_BASE_URL,
        onUsage: (usage) => log.info(usage, 'Highlights ausgewählt'),
      })
    : undefined,
  heard: {
    async load(id) {
      const text = await redis.get(heardKey(id));
      return text ? heardSchema.parse(JSON.parse(text)) : null;
    },
    save: (id, heard) => redis.set(heardKey(id), JSON.stringify(heard), 'EX', HEARD_SECONDS),
    clear: (id) => redis.del(heardKey(id)),
  },
  report: (err) => log.error({ err }, 'Der Ausschnitt folgt niemandem und bleibt fest'),
  cutClip: ({ id }, revision) => shortVideos.add('cut', { id }, cutOptions(id, revision)),
};
const giveUpVideo = async (job: Job) => {
  if (job.name === 'highlights') return giveUpHighlights(deps, job.data);
  if (job.name === 'cut') return giveUpClip(deps, job.data);
  if (job.name !== 'convert') return;
  await giveUpMedia(job);
  await releaseHighlights(deps, job.data, false, async () => {});
  await reportFailedVideo(job.data);
};
/** Nachrichten, die auf ein Video gewartet haben. Der Minutentakt holt nach, was hier scheitert. */
async function sendPrepared() {
  const report = (err: unknown, id: string) =>
    log.error({ err, message: id }, 'Nachricht liess sich nicht zustellen');
  for (const notice of await deliverPrepared(db, report)) {
    const { message_id: id } = notice;
    await deps.notifyMessage(notice);
    await deps.tellMessage({ id });
  }
}
async function sendAutomations() {
  const report = (err: unknown, run: string) => log.error({ err, run }, 'Automation gescheitert');
  await announce(await runDueAutomations(db, report));
}
async function announce(notices: MessageNotice[]) {
  for (const notice of notices) {
    await deps.notifyMessage(notice);
    await deps.tellMessage({ id: notice.message_id });
  }
}
async function reportFailedVideo(job: RowJob) {
  await emails.add('video_failed', job);
  await refreshPrepared(job);
}
async function refreshPrepared(job: RowJob) {
  for (const notice of await preparedNotices(db, job.id)) await deps.notifyMessage(notice);
}
const domains = createDomainProbe(env.WEB_ORIGIN);
const loginMail = { ...deps, sendMail: createLoginMailer(env, deps.sendMail) };
async function reportDelivery(receipt: string, id: string) {
  // A failure to store the receipt must never cause a second email.
  try {
    await redis.set(loginDeliveryKey(receipt), id, 'EX', 180);
  } catch {
    log.warn('Versandstatus konnte nicht gespeichert werden');
  }
}
const workers = [
  start(
    EMAIL_QUEUE,
    10,
    {
      sign_in: (data) => sendSignInEmail(loginMail, data, reportDelivery),
      guardian_consent: (data) => sendGuardianEmail(deps, data),
      moderation: (data) => sendModerationEmail(deps, data),
      scan_alarm: (data) => sendScanAlarm(deps, data),
      review: (data) => sendReviewEmail(deps, data),
      guardian_payout: (data) => sendGuardianPayoutEmail(deps, data),
      receipt: (data) => sendReceiptEmail(deps, data),
      payment_failed: (data) => sendDunningEmail(deps, data),
      trial: (data) => sendTrialEmail(deps, data),
      gift: (data) => sendGiftEmail(deps, data),
      video_limit: (data) => sendVideoLimitEmail(deps, data),
      video_failed: (data) => sendVideoFailedEmail(deps, data),
      message_refunded: (data) => sendMessageRefundedEmail(deps, data),
      question_refunded: (data) => sendQuestionRefundedEmail(deps, data),
      request: (data) => sendRequestEmail(deps, data),
      call: (data) => sendCallEmail(deps, data),
      group_session: (data) => sendSessionEmail(deps, data),
      plan: (data) => sendPlanEmail(deps, data),
      [LINK_BOOKING]: (data) => sendLinkBookingEmail(deps, data),
      [TEAM_INVITE]: (data) => sendTeamInviteEmail(deps, data),
      split: (data) => sendSplitEmail(deps, data),
      bundle: (data) => sendBundleEmail(deps, data),
      guest_post: (data) => sendGuestPostEmail(deps, data),
      referral_reward: (data) => sendRewardEmail(deps, data),
      recommendation: (data) => sendRecommendationEmail(deps, data),
      waitlist: (data) => sendWaitlistEmail(deps, data),
      account: (data) => sendAccountEmail(deps, data),
      account_deletion: (data) => sendDeletionEmail(deps, data),
    },
    async (job) => {
      if (job.name !== 'sign_in') return;
      const { receipt } = signInEmailJob.parse(job.data);
      if (receipt) await reportDelivery(receipt, 'failed');
    },
  ),
  start(
    POST_EMAIL_QUEUE,
    5,
    {
      new_post: (data) => sendPostEmail(deps, data),
      comment_reply: (data) => sendReplyEmail(deps, data),
      [COMMUNITY_NOTICE]: (data) => sendCommunityEmail(deps, data),
      [IMPORT_INVITE]: (data) => sendImportInvite(deps, data),
      message: (data) => sendMessageEmail(deps, data),
      annual_offer: (data) => sendAnnualEmail(deps, data),
      win_back: (data) => sendWinBackEmail(deps, data),
      live: (data) => sendLiveEmail(deps, data),
      [LINK_REQUEST]: (data) => sendLinkRequestEmail(deps, data),
      waitlist_open: (data) => sendWaitlistOpenEmail(deps, data),
    },
    async (job) => {
      if (job.name === IMPORT_INVITE) return giveUpInvite(db, job.data);
      return (
        ['new_post', 'live'].includes(job.name) &&
        db.email_messages.updateMany({
          where: { id: job.data.id, status: 'queued' },
          data: { status: 'failed' },
        })
      );
    },
    // Resend nimmt je Konto zehn Anfragen pro Sekunde an. Die Hälfte bleibt für Anmeldungen frei.
    { limiter: { max: 5, duration: 1000 } },
  ),
  start(
    MEDIA_QUEUE,
    2,
    {
      image: (data) => processImage(deps, data),
      [LINK_PREVIEW]: (data) => fetchLinkPreview({ db, load: loadPage }, data),
    },
    async (job) => job.name === 'image' && giveUpMedia(job),
  ),
  start(FILE_QUEUE, 2, { file: (data) => processFile(deps, data) }, giveUpMedia),
  start(MARK_QUEUE, 1, { mark: (data) => markDownload(deps, data) }, (job) => giveUpMark(db, job.data)),
  start(SCAN_QUEUE, 1, { scan_missing: () => scanMissing(deps) }),
  // Umwandeln braucht viel Rechenzeit, darum rechnet immer nur ein Video. Lange kommen in eine eigene Schlange und machen
  // Pause, solange ein kurzes läuft. Stürzt der Worker dabei ab, beginnt es von vorn.
  start(
    VIDEO_QUEUE,
    1,
    {
      convert: (data) => {
        const defer = async (id: string) =>
          longVideos.add('convert', { id }, { jobId: id, priority: await videoPriority(db, id) });
        return turns.short(() => convertVideo({ ...videoTools, defer }, data), stopping.signal);
      },
      clip: (data) => turns.short(() => makeClip(videoTools, data), stopping.signal),
      cut: (data) => turns.short(() => cutClip(highlightTools, data), stopping.signal),
    },
    giveUpVideo,
    { maxStalledCount: 5 },
  ),
  start(
    LONG_VIDEO_QUEUE,
    1,
    {
      convert: (data) =>
        convertVideo(
          {
            ...{ ...videoTools, turns },
            first: (id, original) =>
              searchOriginal({ ...highlightTools, turns }, id, original, (err, run) =>
                log.error({ err, run }, 'Highlights warten auf das umgewandelte Video'),
              ),
          },
          data,
        ),
      // In dieser Schlange, damit nie ein langes Video und die Spracherkennung zugleich rechnen.
      highlights: (data) => findHighlights({ ...highlightTools, turns }, data),
    },
    giveUpVideo,
    { maxStalledCount: 5 },
  ),
  start(EVENT_QUEUE, 5, { stripe: (data) => processStripeEvent(deps, data) }),
  // Eigene Schlange: Auf fremde Server zu warten, darf keinen geplanten Beitrag aufhalten.
  start(DOMAIN_QUEUE, 2, {
    check_domains: () => checkDueDomains(db, domains),
    sync_calendars: () =>
      syncCalendars(db, (err, creator) => log.warn({ err, creator }, 'Kalender liess sich nicht abgleichen')),
  }),
  start(CHANNEL_QUEUE, 3, {
    notice: (data) => processNotice(deps, rowJob.parse(data).id),
    sync: (data) => syncChannel(db, deps.channels, rowJob.parse(data).id),
    check_channels: async () => {
      const report = (err: unknown, id: string) => log.error({ err, id }, 'Verknüpfter Kanal');
      for (const { id } of await stuckNotices(db))
        await processNotice(deps, id).catch((err) => report(err, id));
      await checkChannels(db, deps.channels, env.WEB_ORIGIN, report);
      await queueLiveNotices(
        db,
        (ids) =>
          postEmails.addBulk(
            ids.map((id) => ({
              name: 'live',
              data: { id },
              opts: { ...postEmailOptions, jobId: `live-${id}` },
            })),
          ),
        push ? (creator_id) => queueLivePushes(db, creator_id, addPushes) : undefined,
      );
    },
  }),
  start(DISCORD_QUEUE, 1, {
    sync_discord: () => syncDiscord(db, discord, (err, id) => log.error({ err, id }, 'Rollen bei Discord')),
  }),
  start(
    EXPORT_QUEUE,
    1,
    {
      creator: (data) => exportCreatorData(deps, data),
      personal_data: (data) => exportPersonalData(deps, data),
    },
    (job) =>
      db.export_jobs.updateMany({
        where: { id: job.data.id, status: { in: ['queued', 'running'] } },
        data: { status: 'failed' },
      }),
  ),
  start(CLOCK_QUEUE, 1, {
    exchange_rates: () => saveExchangeRates(db),
    publish_posts: async () => {
      await publishDuePosts(db);
      // Erst nach Ablauf aller Upload-Links löschen. Neue Nachrichten dürfen nur frische Uploads benutzen.
      try {
        const orphaned = await db.inbox_blobs.findMany({
          where: { post_id: null, message_id: null, created_at: { lt: new Date(Date.now() - 2 * 3600_000) } },
          take: 500,
          select: { id: true },
        });
        if (orphaned.length) {
          await deps.storage.remove(orphaned.map((b) => 'groups/sealed/' + b.id));
          await db.inbox_blobs.deleteMany({
            where: { id: { in: orphaned.map((b) => b.id) }, post_id: null, message_id: null },
          });
        }
      } catch (err) {
        log.error({ err }, 'Gruppenanhänge');
      }
      await db
        .$transaction((tx) => pendingFootball(tx), { timeout: 30000 })
        .catch((err) => log.error({ err }, 'Vereinshefte'));
      if (push)
        await queueFootballPushes(db, addPushes).catch((err) => log.error({ err }, 'Vereinsheft Push'));
      await dueBoxes(db).catch((err) => log.error({ err }, 'Monatspakete'));
      await sendShopMail(deps).catch((err) => log.error({ err }, 'Bestellnachrichten'));
      await applyLaterPrices(db);
      await sendPrepared();
      await sendBroadcasts(db, {
        notify: (users, conversation_id) => notifyUsers(redis, users, { type: 'message', conversation_id }),
        push: async (ids) => {
          if (!push) return;
          await pushes.addBulk(
            ids.map((id) => {
              const data: PushJob = { kind: 'message', id };
              return { name: 'push', data, opts: pushOptions(data, MESSAGE_PUSH_DELAY) };
            }),
          );
        },
        email: (ids) =>
          postEmails.addBulk(
            ids.map((id) => ({
              name: 'message',
              data: { id },
              opts: { ...messageEmailOptions, jobId: `nachricht-${id}` },
            })),
          ),
        report: (err, id) => log.error({ err, broadcast: id }, 'Rundnachricht'),
      });
      for (const { id } of await requestsDueSoon(db)) await deps.sendRequestEmail({ id, event: 'due' });
      for (const { id, event, users } of await bookingsDueSoon(db)) {
        await Promise.all(callEmails(id, event).map((job) => deps.sendCallEmail(job)));
        if (!push || event !== 'soon') continue;
        const jobs = users.map((user_id): PushJob => ({ kind: 'call', id, user_id }));
        await pushes.addBulk(jobs.map((job) => ({ name: 'push', data: job, opts: pushOptions(job) })));
      }
      for (const { id, seat_id, event, user_id } of await sessionsDueSoon(db)) {
        await deps.sendSessionEmail({ id, event, ...(seat_id ? { seat_id, to: 'fan' } : { to: 'creator' }) });
        if (push && event === 'soon') await addPushes([{ kind: 'group_session', id, user_id }]);
      }
      await resumeMemberships(db);
      await sendAutomations();
      await queueAnnualOffers(db, (id) =>
        postEmails.add('annual_offer', { id }, { ...postEmailOptions, jobId: `jahresabo-${id}` }),
      ).catch((err) => log.error({ err }, 'Jahresangebote warten'));
      await queueWinBacks(db, (id) =>
        postEmails.add('win_back', { id }, { ...postEmailOptions, jobId: `rueckkehr-${id}` }),
      ).catch((err) => log.error({ err }, 'Angebote zur Rückkehr warten'));
      await queuePostEmails(db, (ids) =>
        postEmails.addBulk(
          // Dieselbe Kennung verhindert, dass ein zweiter Anlauf eine Nachricht doppelt einreiht.
          ids.map((id) => ({ name: 'new_post', data: { id }, opts: { ...postEmailOptions, jobId: id } })),
        ),
      );
      await queueWaitlists(db, (ids) =>
        postEmails.addBulk(
          ids.map((id) => ({
            name: 'waitlist_open',
            data: { id },
            opts: { ...postEmailOptions, jobId: `start-${id}` },
          })),
        ),
      );
      if (push) await queuePostPushes(db, addPushes);
    },
  }),
  start(PUSH_QUEUE, 10, { push: (data) => sendPushNotice(deps, data) }),
  start(SETTLEMENT_QUEUE, 1, {
    settle_payments: async () => {
      if (!payments) return;
      const report = (task: string) => (err: unknown, id: string) => log.error({ err, task, id }, 'Stripe');
      await deliverNotifications(deps).catch((err) => report('notification')(err, 'queue'));
      for (const event of await stuckEvents(db)) {
        await processStripeEvent(deps, event).catch((err) => report('event')(err, event.id));
      }
      await queueDunning(db, ({ id, notice }) =>
        emails.add('payment_failed', { id }, { jobId: `payment-failed-${id}-${notice}` }),
      ).catch((err) => report('dunning')(err, 'queue'));
      await queueTrials(db, (job) =>
        emails.add('trial', job, { jobId: `trial-${job.id}-${job.notice}` }),
      ).catch((err) => report('trial')(err, 'queue'));
      await queueGifts(db, (job) => emails.add('gift', job, { jobId: `gift-${job.id}` })).catch((err) =>
        report('gift')(err, 'queue'),
      );
      await endUnpaid(db, payments.endOverdue, report('dunning'));
      await closeMemberships(db, payments, report('closing'));
      await bookOpenPayments(db, payments, report('booking'));
      await endUnpaidPlans({ ...deps, payments }, report('plan'));
      for (const notice of await refundUnanswered(db, report('unanswered'))) {
        const { message_id: id } = notice;
        await emails.add('message_refunded', { id }, { jobId: `message-refunded-${id}` });
        await deps.notifyMessage(notice);
      }
      for (const id of await expireRequests(db, report('request')))
        await deps.sendRequestEmail({ id, event: 'expired' });
      for (const id of await refundQuestions(db, report('question')))
        await emails.add('question_refunded', { id }, { jobId: `question-refunded-${id}` });
      for (const { id, event } of await settleBookings(db, report('booking')))
        await Promise.all(callEmails(id, event).map((job) => deps.sendCallEmail(job)));
      for (const { event, ...notice } of await settleSessions(db, report('group_session')))
        await deps.sendSessionEmail({ ...notice, event, to: notice.seat_id ? 'fan' : 'creator' });
      // Zuerst zurück, dann hinaus: So geht kein Geld an den Creator, das dem Fan zusteht.
      await sendRefunds(db, payments, report('refund'));
      await reverseTransfers(db, payments, report('reversal'));
      await announce(await grantLoyalty(db, payments, report('loyalty')));
      await planReferralShares(db).catch((err) => report('referral_share')(err, 'plan'));
      await sendTransfers(db, payments, report('transfer'));
      const rewards = await releaseRewards(db, payments.moveRenewal, report('reward')).catch((err) => {
        report('reward')(err, 'release');
        return [];
      });
      for (const id of rewards) await emails.add('referral_reward', { id }, { jobId: `belohnung-${id}` });
      await sendHealthAlarms(
        deps,
        async (kind) => (await redis.set(`alarm:${kind}`, '1', 'EX', ALARM_PAUSE_SECONDS, 'NX')) === 'OK',
      ).catch((err) => report('alarm')(err, 'health'));
    },
  }),
];
// Eine fehlende Videofunktion darf die Zahlungsabwicklung nicht anhalten.
try {
  const missing = missingFilters();
  if (missing.length) log.error({ missing }, 'ffmpeg braucht libass und libzimg');
  if (highlightTools.transcribe && highlightTools.choose && !missing.includes('ass')) {
    await announceHighlights(redis, stopping.signal, (err) =>
      log.error({ err }, 'Bereitschaft für Highlights fehlt'),
    );
  }
} catch (err) {
  log.error({ err }, 'Videowerkzeuge für Highlights nicht bereit');
}
// Der Plan liegt in Redis. Mehrere Worker teilen ihn sich, jede Minute läuft er einmal.
const clocks = Object.entries({
  publish_posts: CLOCK_QUEUE,
  settle_payments: SETTLEMENT_QUEUE,
  scan_missing: SCAN_QUEUE,
  check_domains: DOMAIN_QUEUE,
  sync_calendars: DOMAIN_QUEUE,
  check_channels: CHANNEL_QUEUE,
  sync_discord: DISCORD_QUEUE,
}).map(([name, queue]) => ({ name, queue: new Queue(queue, { connection: redis }) }));
for (const { name, queue } of clocks) {
  await queue.upsertJobScheduler(
    name,
    { every: 60_000 },
    { name, opts: { removeOnComplete: true, removeOnFail: { age: 7 * 24 * 3600 } } },
  );
}
await clocks[0]!.queue.upsertJobScheduler(
  'exchange_rates',
  { every: 6 * 3600_000 },
  { name: 'exchange_rates', opts: { ...jobOptions, backoff: { type: 'exponential', delay: 60_000 } } },
);
log.info('Worker läuft');

for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.once(signal, async () => {
    stopping.abort();
    await Promise.all(
      [...workers, ...clocks.map((c) => c.queue), emails, postEmails, pushes, longVideos, shortVideos].map(
        (w) => w.close(),
      ),
    );
    await db.$disconnect();
    redis.disconnect();
    process.exit(0);
  });
}
