import { createDomainProbe } from '@aera/core/dns';
import { createDiscord } from '@aera/core/discord';
import { createChannels } from '@aera/core/integrations';
import {
  CHANNEL_QUEUE,
  EMAIL_QUEUE,
  EVENT_QUEUE,
  EXPORT_QUEUE,
  FILE_QUEUE,
  IMPORT_INVITE,
  LINK_BOOKING,
  COMMUNITY_NOTICE,
  LINK_PREVIEW,
  linkPreviewOptions,
  LINK_REQUEST,
  jobOptions,
  MARK_QUEUE,
  MEDIA_QUEUE,
  MESSAGE_PUSH_DELAY,
  POST_EMAIL_QUEUE,
  postEmailOptions,
  PUSH_QUEUE,
  pushOptions,
  messageEmailOptions,
  replyEmailOptions,
  TEAM_INVITE,
  VIDEO_QUEUE,
  cutOptions,
  highlightOptions,
  LONG_VIDEO_QUEUE,
  videoOptions,
  type PushJob,
  type ReplyEmailJob,
  type AccountEmailJob,
  type RowJob,
  type SignInEmailJob,
  type VideoLimitJob,
} from '@aera/core/queues';
import { createStorage } from '@aera/core/storage';
import { videoPriority } from '@aera/db/plans';
import { checkDatabaseTime, createDb } from '@aera/db';
import { Queue } from 'bullmq';
import { Redis } from 'ioredis';
import { buildApp } from './app';
import { readEnv } from './env';
import { speak } from './lib/speech';
import { createBilling } from './lib/billing';
import { createIdentityCheck } from './lib/identity';
import { createOAuthProviders } from './lib/oauth';
import { createPayouts } from './lib/payouts';
import { createQueueReader } from './lib/queue-reader';

const env = readEnv();
const db = createDb(env.DATABASE_URL);
await checkDatabaseTime(db);
const redis = new Redis(env.REDIS_URL, { maxRetriesPerRequest: 2 });
const queueOptions = { connection: redis, defaultJobOptions: jobOptions };
const emails = new Queue<SignInEmailJob | RowJob | VideoLimitJob | AccountEmailJob>(
  EMAIL_QUEUE,
  queueOptions,
);
const postEmails = new Queue<ReplyEmailJob | RowJob>(POST_EMAIL_QUEUE, queueOptions);
const pushes = new Queue<PushJob>(PUSH_QUEUE, { connection: redis });
const media = new Queue<RowJob>(MEDIA_QUEUE, queueOptions);
const files = new Queue<RowJob>(FILE_QUEUE, queueOptions);
const marks = new Queue<RowJob>(MARK_QUEUE, queueOptions);
const videos = new Queue<RowJob>(VIDEO_QUEUE, { connection: redis, defaultJobOptions: videoOptions });
const longVideos = new Queue<RowJob>(LONG_VIDEO_QUEUE, { connection: redis });
const exportJobs = new Queue<RowJob>(EXPORT_QUEUE, queueOptions);
const events = new Queue<RowJob>(EVENT_QUEUE, queueOptions);
const channelJobs = new Queue<RowJob>(CHANNEL_QUEUE, queueOptions);
const queues = createQueueReader(redis);

const app = await buildApp({
  env,
  db,
  redis,
  oauth: createOAuthProviders(env),
  storage: createStorage(env),
  identity: createIdentityCheck(env),
  billing: createBilling(env),
  payouts: createPayouts(env),
  domains: createDomainProbe(env.WEB_ORIGIN),
  channels: createChannels(env),
  discord: createDiscord(env),
  queues,
  sendSignInEmail: (job) => emails.add('sign_in', job),
  sendGuardianEmail: (job) => emails.add('guardian_consent', job),
  sendModerationEmail: (job) => emails.add('moderation', job, { jobId: job.id }),
  // Über dieselbe Seite wird unter Umständen mehrmals entschieden, darum ohne feste Kennung.
  sendReviewEmail: (job) => emails.add('review', job),
  sendGuardianPayoutEmail: (job) => emails.add('guardian_payout', job),
  sendMessageEmail: (job) =>
    postEmails.add('message', job, { ...messageEmailOptions, jobId: `nachricht-${job.id}` }),
  sendReplyEmail: (job) =>
    postEmails.add('comment_reply', job, { ...replyEmailOptions, jobId: `antwort-${job.id}` }),
  sendCommunityEmail: (job) =>
    postEmails.add(COMMUNITY_NOTICE, job, { ...replyEmailOptions, jobId: `community-${job.id}` }),
  fetchLinkPreview: (job) => media.add(LINK_PREVIEW, job, linkPreviewOptions),
  // Eine Antwort lässt sich in der ersten Minute noch zurücknehmen, wie bei der E-Mail dazu.
  sendPush: async (job) =>
    (env.VAPID_PRIVATE_KEY || env.APNS_ENABLED) &&
    pushes.add(
      'push',
      job,
      pushOptions(job, job.kind === 'message' ? MESSAGE_PUSH_DELAY : replyEmailOptions.delay),
    ),
  sendLinkRequestEmail: (job) =>
    postEmails.add(LINK_REQUEST, job, { ...postEmailOptions, jobId: `anfrage-${job.id}` }),
  sendLinkBookingEmail: (job) => emails.add(LINK_BOOKING, job),
  sendRequestEmail: (job) => emails.add('request', job, { jobId: `request-${job.id}-${job.event}` }),
  sendCallEmail: (job) => emails.add('call', job),
  sendSessionEmail: (job) => emails.add('group_session', job),
  sendTeamInviteEmail: (job) => emails.add(TEAM_INVITE, job),
  sendSplitEmail: (job) => emails.add('split', job, { jobId: `anteil-${job.id}-${job.event}` }),
  sendBundleEmail: (job) => emails.add('bundle', job),
  sendGuestPostEmail: (job) => emails.add('guest_post', job),
  sendRecommendationEmail: (job) => emails.add('recommendation', job, { jobId: `empfehlung-${job.id}` }),
  sendWaitlistEmail: (job) => emails.add('waitlist', job),
  sendDeletionEmail: (job) => emails.add('account_deletion', job),
  sendAccountEmail: (job) => emails.add('account', job),
  runExport: (name, job) => exportJobs.add(name, job, { jobId: job.id }),
  processMedia: (job) => media.add('image', job, { jobId: job.id }),
  processFile: (job) => files.add('file', job, { jobId: job.id }),
  markDownload: (job) => marks.add('mark', job, { jobId: job.id, attempts: 2, removeOnFail: true }),
  sendImportInvites: (ids) =>
    postEmails.addBulk(ids.map((id) => ({ name: IMPORT_INVITE, data: { id }, opts: postEmailOptions }))),
  makeVideoClip: (job) => videos.add('clip', job),
  findHighlights: ({ id }) => longVideos.add('highlights', { id }, highlightOptions(id)),
  cutClip: ({ id }, revision) => videos.add('cut', { id }, cutOptions(id, revision)),
  sendVideoLimitEmail: (job) => emails.add('video_limit', job),
  processVideo: async (job) =>
    videos.add('convert', job, { jobId: job.id, priority: await videoPriority(db, job.id) }),
  speak,
  syncChannel: (job) => channelJobs.add('sync', job),
  processNotice: (job) => channelJobs.add('notice', job, { jobId: job.id }),
  processEvent: (job) => events.add('stripe', job, { jobId: job.id }),
});
redis.on('error', (err) => app.log.error({ err }, 'Redis ist nicht erreichbar'));

app.addHook('onClose', async () => {
  await Promise.all(
    [
      emails,
      postEmails,
      pushes,
      media,
      files,
      marks,
      videos,
      longVideos,
      events,
      channelJobs,
      exportJobs,
      queues,
    ].map((queue) => queue.close()),
  );
  await db.$disconnect();
  redis.disconnect();
});
for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.once(signal, () => void app.close().then(() => process.exit(0)));
}

await app.listen({ host: env.HOST, port: env.PORT });
