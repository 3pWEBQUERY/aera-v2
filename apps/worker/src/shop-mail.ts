import { storedLocale, type PageLocale } from '@aera/core/translation';
import { creatorUrl } from '@aera/core/page';
import { opensAt, type Goods, type ShopConfig } from '@aera/core/shop';
import { inventory } from '@aera/db/shop';
import { mailTexts } from './mail-texts';
import { isSuppressed, renderEmail, type EmailDeps } from './email';

const subject: Record<PageLocale, Record<string, string>> = mailTexts(
  {
    seller: 'Neue Bestellung',
    new: 'Bestellung bestätigt',
    making: 'In Herstellung',
    ready: 'Bestellung bereit',
    sent: 'Bestellung verschickt',
    done: 'Bestellung abgeschlossen',
    return_requested: 'Rückgabe angefragt',
    return_approved: 'Rückgabe genehmigt',
    returned: 'Rücksendung eingetroffen',
    available: 'Jetzt erhältlich',
  },
  (tr) => ({
    seller: tr('New order'),
    new: tr('Order confirmed'),
    making: tr('In production'),
    ready: tr('Order ready'),
    sent: tr('Order dispatched'),
    done: tr('Order complete'),
    return_requested: tr('Return requested'),
    return_approved: tr('Return approved'),
    returned: tr('Return received'),
    available: tr('Now available'),
  }),
);
const button = mailTexts('Details ansehen', (tr) => tr('View details'));
// Bei vielen wartenden Fans in jeder Runde eine andere Seite prüfen.
let batchOffset = 0;
export async function sendShopMail({ db, sendMail, webOrigin }: EmailDeps) {
  async function send(
    user: { locale: string; email: string | null; status: string },
    event: string,
    title: string,
    url: string,
    note: string,
  ) {
    if (!user.email || user.status !== 'active' || (await isSuppressed(db, user.email))) return;
    const locale = storedLocale(user.locale);
    const text = subject[locale][event] ?? 'Ovateo';
    await sendMail({
      to: user.email,
      ...renderEmail(
        locale,
        url,
        {
          subject: text,
          intro: [text + ' · ', title, ''],
          button: button[locale],
          note,
        },
        webOrigin,
      ),
    });
  }
  const queue = await db.shop_mail.findMany({
    where: { order_id: { not: null }, next_at: { lte: new Date() }, attempts: { lt: 12 } },
    orderBy: { next_at: 'asc' },
    take: 40,
    select: { id: true, attempts: true },
  });
  for (const { id, attempts } of queue) {
    // Eine Bestellung kann während des Stapels erstattet werden. Erst beim Versand den Stand lesen.
    const [claim] = await db.shop_mail.updateManyAndReturn({
      where: { id, attempts },
      data: {
        attempts: { increment: 1 },
        next_at: new Date(Date.now() + Math.min(720, 2 ** attempts) * 60000),
      },
      include: { shipments: { include: { orders: { include: { users: true, creators: true } } } } },
    });
    if (!claim?.shipments) continue;
    const { event, shipments: s } = claim;
    // Die Rücksendung kann auch nach der Erstattung noch ausstehen.
    const returning = ['return_requested', 'return_approved', 'returned'].includes(event);
    if (!returning && !['paid', 'partially_refunded'].includes(s.orders.status)) {
      await db.shop_mail.deleteMany({ where: { id } });
      continue;
    }
    const seller = event === 'seller' || event === 'return_requested';
    const user = seller
      ? await db.users.findUniqueOrThrow({ where: { id: s.orders.creators.owner_user_id } })
      : s.orders.users;
    try {
      await send(
        user,
        event,
        s.orders.creators.name + ' · #' + s.order_id.slice(-8),
        webOrigin + (seller ? '/studio' : '') + '/bestellungen#' + s.order_id,
        s.tracking ?? 'Ovateo',
      );
      await db.shop_mail.deleteMany({ where: { id } });
    } catch {
      /* Die nächste Ausführung wiederholt den Versand. */
    }
  }
  const rows = await db.shop_watches.findMany({
    where: {
      products: {
        status: 'published',
        deleted_at: null,
        creators: {
          status: 'published',
          deleted_at: null,
          creator_features: { some: { feature: 'shop', enabled: true } },
        },
      },
    },
    include: { users: true, products: { include: { creators: { include: { shop_settings: true } } } } },
    skip: batchOffset,
    take: 200,
    orderBy: [{ user_id: 'asc' }, { product_id: 'asc' }, { variant: 'asc' }],
  });
  batchOffset = rows.length === 200 ? batchOffset + 200 : 0;
  const left = await inventory(
    db,
    rows.map((r) => r.products),
  );
  for (const { products: p, users: u, user_id, product_id, variant } of rows) {
    const g = p.goods as Goods,
      v = g.variants.find((v) => v.id === variant);
    const where = { user_id, product_id, variant };
    if (!v) {
      await db.shop_watches.deleteMany({ where });
      continue;
    }
    if (!left(p.id, v) || !(p.creators.shop_settings?.settings as ShopConfig | undefined)?.rates.length)
      continue;
    const member =
      (g.members_only || !!g.early_hours) &&
      !!(await db.entitlements.count({
        where: {
          user_id,
          creator_id: p.creator_id,
          resource_type: 'tier',
          revoked_at: null,
          starts_at: { lte: new Date() },
          OR: [{ ends_at: null }, { ends_at: { gt: new Date() } }],
        },
      }));
    if ((g.members_only && !member) || opensAt(g, member)) continue;
    if (!(await db.shop_watches.deleteMany({ where })).count) continue;
    try {
      await send(
        u,
        'available',
        p.name + ' · ' + v.name,
        creatorUrl(webOrigin, p.creators.handle) + '/produkt/' + p.slug,
        p.creators.name,
      );
    } catch {
      await db.shop_watches.createMany({ data: [where], skipDuplicates: true });
    }
  }
}
