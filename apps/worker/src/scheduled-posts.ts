import { rulesOf } from '@aera/core/sales-rules';
import type { Db } from '@aera/db';

/**
 * Veröffentlicht geplante Beiträge, deren Zeitpunkt da ist (I-4). Als Erscheinen zählt der geplante Zeitpunkt, auch
 * wenn der Worker später dran ist. Ein Beitrag wartet, bis seine Videos umgewandelt sind. Eine einzige Anweisung: Wer gleichzeitig umplant oder löscht, verliert nichts.
 */
export const publishDuePosts = (db: Db) =>
  db.$executeRaw`
    update posts set status = 'published', published_at = publish_at, publish_at = null
    where status = 'scheduled' and publish_at <= now() and deleted_at is null
      and not exists (
        select from post_media m join media_assets a on a.id = m.media_id
        where m.post_id = posts.id and a.kind = 'video' and a.status <> 'ready')`;

const DAY = 24 * 3600 * 1000;
/**
 * Setzt den Preis, der einige Tage nach dem Erscheinen gilt (V-13). Wie bei einer Änderung von Hand endet der alte Preis
 * und ein neuer beginnt; bisherige Käufer behalten ihren Zugang. Die Regel ist damit erledigt.
 */
export async function applyLaterPrices(db: Db) {
  const due = await db.$queryRaw<{ id: string }[]>`
    select id from posts
    where sales_rules->'later_price' <> 'null'::jsonb and deleted_at is null
      and published_at <= now() - make_interval(days => (sales_rules->'later_price'->>'after_days')::int)
    order by published_at limit 100`;
  for (const { id } of due) {
    await db.$transaction(async (tx) => {
      await tx.$queryRaw`select id from posts where id = ${id}::uuid for update`;
      const post = await tx.posts.findUniqueOrThrow({
        where: { id },
        include: { creators: true, prices: { where: { valid_until: null } } },
      });
      const rules = rulesOf(post);
      const { later_price: later } = rules;
      // Gerade eben hat jemand die Regel geändert.
      if (!later || !post.published_at || post.published_at.getTime() + later.after_days * DAY > Date.now())
        return;
      const { creator_id } = post;
      const old = post.prices.find((p) => p.currency === post.creators.default_currency);
      if (old && old.model === 'fixed' && Number(old.amount_minor) !== later.amount_minor) {
        await tx.$executeRaw`update prices set valid_until = clock_timestamp() where id = ${old.id}::uuid`;
        await tx.prices.create({
          data: {
            creator_id,
            post_id: id,
            currency: old.currency,
            billing_interval: old.billing_interval,
            model: old.model,
            amount_minor: later.amount_minor,
            created_by: old.created_by,
          },
        });
        const by = post.creators.owner_user_id;
        if (by) {
          await tx.sales_settings_log.create({
            data: {
              creator_id,
              target_type: 'post',
              target_id: id,
              changed_by: by,
              before: { price: Number(old.amount_minor) },
              after: { price: later.amount_minor, rule: { ...later } },
            },
          });
        }
      }
      // Ein besonderer Preis, der nun nicht mehr günstiger ist, sagt nichts mehr.
      const lower = <T extends { amount_minor: number }>(special: T | null) =>
        special && special.amount_minor < later.amount_minor ? special : null;
      await tx.posts.update({
        where: { id },
        data: {
          sales_rules: {
            ...rules,
            later_price: null,
            intro_price: lower(rules.intro_price),
            first_buyers: lower(rules.first_buyers),
          },
        },
      });
    });
  }
  return due.length;
}
