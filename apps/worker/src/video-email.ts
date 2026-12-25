import { storedLocale, formatLocale, type PageLocale } from '@aera/core/translation';
import { rowJob, videoLimitJob } from '@aera/core/queues';
import { mailTexts } from './mail-texts';
import { deliver, isSuppressed, renderEmail, type EmailDeps, type EmailText } from './email';

type Text = EmailText;
const texts = mailTexts(
  {
    80: (minutes: string): Text => ({
      subject: 'Deine kostenlosen Videos erreichen bald die Grenze',
      intro: [
        'Besucher und Follower haben ',
        '80 Prozent',
        ` der ${minutes} freien Minuten dieses Monats geschaut.`,
      ],
      button: 'Zum Verbrauch',
      note: 'Sind sie aufgebraucht, pausieren deine Videos für sie bis zum Monatsende. Für Mitglieder und Käufer laufen sie immer.',
    }),
    100: (minutes: string): Text => ({
      subject: 'Deine kostenlosen Videos machen Pause',
      intro: ['Besucher und Follower haben ', `alle ${minutes} freien Minuten`, ' dieses Monats geschaut.'],
      button: 'Zum Verbrauch',
      note: 'Am Monatsersten laufen deine Videos wieder für alle. Für Mitglieder und Käufer laufen sie immer.',
    }),
    failed: (name: string): Text => ({
      subject: 'Dein Video liess sich nicht umwandeln',
      intro: ['Mit der Datei ', `«${name}»`, ' stimmt etwas nicht. Der Beitrag wartet, bis du sie ersetzt.'],
      button: 'Zu deinen Beiträgen',
      note: 'Öffne den Beitrag, entferne das Video und lade es nochmals hoch, am besten als MP4.',
    }),
    live: (name: string): Text => ({
      subject: 'Dein Video liess sich nicht umwandeln',
      intro: ['Mit der Datei ', `«${name}»`, ' stimmt etwas nicht. Sie erscheint darum nicht im Beitrag.'],
      button: 'Zu deinen Beiträgen',
      note: 'Öffne den Beitrag, entferne das Video und lade es nochmals hoch, am besten als MP4.',
    }),
    lesson: (name: string): Text => ({
      subject: 'Dein Video liess sich nicht umwandeln',
      intro: ['Mit der Datei ', `«${name}»`, ' stimmt etwas nicht. Die Lektion zeigt darum kein Video.'],
      button: 'Zum Kurs',
      note: 'Öffne die Lektion, entferne das Video und lade es nochmals hoch, am besten als MP4.',
    }),
    message: (name: string): Text => ({
      subject: 'Dein Video liess sich nicht umwandeln',
      intro: ['Mit der Datei ', `«${name}»`, ' stimmt etwas nicht. Deine Nachricht ging darum nicht raus.'],
      button: 'Zum Postfach',
      note: 'Verwirf die Nachricht und schick das Video nochmals, am besten als MP4.',
    }),
    broadcast: (name: string): Text => ({
      subject: 'Dein Video liess sich nicht umwandeln',
      intro: [
        'Mit der Datei ',
        `«${name}»`,
        ' stimmt etwas nicht. Deine Rundnachricht geht darum nicht raus.',
      ],
      button: 'Zur Rundnachricht',
      note: 'Entferne das Video und lade es nochmals hoch, am besten als MP4.',
    }),
  },
  (tr) => ({
    80: (minutes: string): Text => ({
      subject: tr('Your free videos are close to the limit'),
      intro: [
        tr('Visitors and followers have watched '),
        tr('80 percent'),
        tr(' of this month’s {0} free minutes.', minutes),
      ],
      button: tr('See usage'),
      note: tr(
        'Once they are used up, your videos pause for them until the end of the month. Members and buyers can always watch.',
      ),
    }),
    100: (minutes: string): Text => ({
      subject: tr('Your free videos are paused'),
      intro: [
        tr('Visitors and followers have watched '),
        tr('all {0} free minutes', minutes),
        tr(' of this month.'),
      ],
      button: tr('See usage'),
      note: tr(
        'On the first of the month your videos play for everyone again. Members and buyers can always watch.',
      ),
    }),
    failed: (name: string): Text => ({
      subject: tr('Your video couldn’t be converted'),
      intro: [
        tr('Something is wrong with the file '),
        tr('“{0}”', name),
        tr('. The post is waiting until you replace it.'),
      ],
      button: tr('Go to your posts'),
      note: tr('Open the post, remove the video and upload it again, ideally as MP4.'),
    }),
    live: (name: string): Text => ({
      subject: tr('Your video couldn’t be converted'),
      intro: [
        tr('Something is wrong with the file '),
        tr('“{0}”', name),
        tr(', so it doesn’t appear in the post.'),
      ],
      button: tr('Go to your posts'),
      note: tr('Open the post, remove the video and upload it again, ideally as MP4.'),
    }),
    lesson: (name: string): Text => ({
      subject: tr('Your video couldn’t be converted'),
      intro: [
        tr('Something is wrong with the file '),
        tr('“{0}”', name),
        tr(', so the lesson shows no video.'),
      ],
      button: tr('Go to the course'),
      note: tr('Open the lesson, remove the video and upload it again, ideally as MP4.'),
    }),
    message: (name: string): Text => ({
      subject: tr('Your video couldn’t be converted'),
      intro: [
        tr('Something is wrong with the file '),
        tr('“{0}”', name),
        tr(', so your message wasn’t sent.'),
      ],
      button: tr('Go to your inbox'),
      note: tr('Discard the message and send the video again, ideally as MP4.'),
    }),
    broadcast: (name: string): Text => ({
      subject: tr('Your video couldn’t be converted'),
      intro: [
        tr('Something is wrong with the file '),
        tr('“{0}”', name),
        tr(', so your broadcast won’t be sent.'),
      ],
      button: tr('Go to the broadcast'),
      note: tr('Remove the video and upload it again, ideally as MP4.'),
    }),
  }),
);

async function send(
  deps: EmailDeps,
  creator_id: string,
  path: string,
  write: (t: (typeof texts)['de'], locale: PageLocale) => Text,
) {
  const creator = await deps.db.creators.findUnique({
    where: { id: creator_id },
    include: { users_creators_owner_user_idTousers: true },
  });
  const user = creator?.users_creators_owner_user_idTousers;
  if (!user?.email || user.status !== 'active') return 'obsolete';
  if (await isSuppressed(deps.db, user.email)) return 'suppressed';
  const locale = storedLocale(user.locale);
  const mail = renderEmail(locale, new URL(path, deps.webOrigin).href, write(texts[locale], locale));
  await deliver(deps, { to: user.email, ...mail }, { kind: 'creator_tasks', user_id: user.id, creator_id });
  return 'sent';
}

/** Hinweis an den Creator, wenn das kostenlose Abspielen zu 80 oder 100 % aufgebraucht ist (S-7). */
export async function sendVideoLimitEmail(deps: EmailDeps, data: unknown) {
  const { id, percent } = videoLimitJob.parse(data);
  const active = await deps.db.creator_plans.findFirst({ where: { creator_id: id, ended_at: null } });
  const plan = await deps.db.plans.findUniqueOrThrow({ where: { code: active?.plan_code ?? 'standard' } });
  return send(deps, id, '/studio/einstellungen#settings-videos', (t, locale) =>
    t[percent](new Intl.NumberFormat(formatLocale(locale)).format(plan.free_video_minutes_per_month)),
  );
}

/** Der Creator wartet vielleicht nicht im Editor, bis ein Video umgewandelt ist. */
export async function sendVideoFailedEmail(deps: EmailDeps, data: unknown) {
  const { id } = rowJob.parse(data);
  const media = await deps.db.media_assets.findUnique({ where: { id } });
  const used = await deps.db.post_media.findFirst({
    where: { media_id: id, posts: { deleted_at: null } },
    include: { posts: true },
  });
  if (media?.status !== 'failed' || !media.creator_id) return 'obsolete';
  const message = await deps.db.messages.findFirst({
    where: { status: 'preparing', message_attachments: { some: { media_id: id } } },
  });
  if (message)
    return send(deps, media.creator_id, `/studio/postfach/${message.conversation_id}`, (t) =>
      t.message(media.file_name),
    );
  const broadcast = await deps.db.broadcast_attachments.findFirst({
    where: { media_id: id, broadcasts: { status: { in: ['scheduled', 'failed'] } } },
  });
  if (broadcast)
    return send(deps, media.creator_id, `/studio/rundnachrichten/${broadcast.broadcast_id}`, (t) =>
      t.broadcast(media.file_name),
    );
  const lesson = await deps.db.lessons.findFirst({ where: { media_id: id } });
  if (!used && lesson)
    return send(deps, media.creator_id, `/studio/kurse/${lesson.course_id}`, (t) =>
      t.lesson(media.file_name),
    );
  if (!used) return 'obsolete';
  return send(deps, media.creator_id, '/studio/beitraege', (t) =>
    t[used.posts.published_at ? 'live' : 'failed'](media.file_name),
  );
}
