import { rowJob } from '@aera/core/queues';
import { mailTexts } from './mail-texts';
import { tellAdmins } from './admins';
import type { EmailDeps } from './email';

const texts = mailTexts(
  {
    subject: 'Verbotener Inhalt gesperrt',
    before: 'Ein Upload von ',
    after:
      ' stimmt mit bekanntem verbotenem Material überein. Die Datei ist gesperrt, bevor sie jemand sehen konnte.',
    seen: ' stimmt mit bekanntem verbotenem Material überein. Die Datei ist jetzt gesperrt.',
    button: 'Treffer ansehen',
    note: 'Die Datei nicht verbreiten und nicht löschen. Entscheide über das Konto und melde den Fall der zuständigen Behörde.',
  },
  (tr) => ({
    subject: tr('Prohibited content blocked'),
    before: tr('An upload by '),
    after: tr(' matches known prohibited material. The file was blocked before anyone could see it.'),
    seen: tr(' matches known prohibited material. The file is now blocked.'),
    button: tr('View match'),
    note: tr(
      'Do not share or delete the file. Decide about the account and report the case to the responsible authority.',
    ),
  }),
);

/** Meldet allen Admins einen Treffer von Shield (A-2). Die Datei selbst steht weder in der E-Mail noch als Vorschau. */
export async function sendScanAlarm(deps: EmailDeps, data: unknown) {
  const { db } = deps;
  const { id } = rowJob.parse(data);
  const media = await db.media_assets.findUnique({
    where: { id },
    include: {
      creators_media_assets_creator_idTocreators: true,
      content_scans: { where: { kind: 'prohibited_content', result: 'flagged' } },
    },
  });
  if (!media?.content_scans.length) return 'obsolete';
  const action = await db.moderation_actions.findFirst({
    where: { target_type: 'media', target_id: id, action: 'block_content' },
    orderBy: { created_at: 'desc' },
  });
  const name = media.creators_media_assets_creator_idTocreators?.name ?? 'Ovateo';
  return tellAdmins(deps, '/admin/uploads?stand=gesperrt', (locale) => {
    const t = texts[locale];
    return {
      subject: t.subject,
      intro: [t.before, `«${name}»`, action?.previous_status === 'processing' ? t.after : t.seen],
      button: t.button,
      note: t.note,
    };
  });
}
