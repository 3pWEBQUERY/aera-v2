import { answerLink, requestAnswer, requestField, type RequestAnswer } from '@aera/core/requests';
import type { creators, DbLike, Prisma } from '@aera/db';
import type { Env } from '../env';
import { isMinor } from './birth-date';
import { features, paidOffersVisible } from './creators';
import { money, publicCreators } from './fan-views';
import type { Side } from './inbox';
import { invalidField } from './problem';

export const typeInclude = {
  request_type_prices: { orderBy: { currency: 'asc' } },
} satisfies Prisma.request_typesInclude;
type TypeRow = Prisma.request_typesGetPayload<{ include: typeof typeInclude }>;

/** Schema `RequestOffer`, wie Fans es sehen. */
export const offerView = (row: TypeRow) => ({
  id: row.id,
  kind: row.kind,
  title: row.title,
  description: row.description,
  delivery_days: row.delivery_days,
  fields: requestField.array().parse(row.fields),
  prices: row.request_type_prices.map((price) => money(price.amount_minor, price.currency)),
});

/**
 * Angebote für Wunsch-Anfragen, die Fans kaufen können (D-6). Unter 18 gibt es sie nie (ON-9). In der Vorschau sieht
 * der Creator sie schon vor der Auszahlung.
 */
export async function requestOffers(db: DbLike, creator: creators, { preview = false } = {}) {
  const [on, visible, owner, rows] = await Promise.all([
    features(db, creator.id),
    preview || paidOffersVisible(db, creator.id),
    db.users.findUniqueOrThrow({ where: { id: creator.owner_user_id } }),
    db.request_types.findMany({
      where: { creator_id: creator.id, status: 'published', request_type_prices: { some: {} } },
      include: typeInclude,
      orderBy: { id: 'asc' },
    }),
  ]);
  if (!on.has('inbox') || !visible || isMinor(owner.birth_date)) return [];
  return rows.map(offerView);
}

/** Prüft die Antworten gegen das Formular und hält sie mit den Fragen von heute fest. */
export function readAnswers(
  fields: ReturnType<typeof offerView>['fields'],
  given: Record<string, string>,
): RequestAnswer[] {
  return fields.flatMap(({ id, label, type, required }) => {
    const value = given[id] ?? '';
    if (!value) {
      if (required) throw invalidField(`item.answers.${id}`, 'required', 'Diese Antwort fehlt');
      return [];
    }
    const link = type === 'link' ? answerLink(value) : value;
    if (!link) throw invalidField(`item.answers.${id}`, 'invalid', 'Das ist keine Webadresse');
    return [{ label, type, value: link }];
  });
}

export const requestInclude = {
  creators: true,
  orders: true,
  users: { select: { id: true, display_name: true } },
} satisfies Prisma.requestsInclude;
type RequestRow = Prisma.requestsGetPayload<{ include: typeof requestInclude }>;

/** Schema `Request`. Der Fan erfährt erst mit der Zustellung, dass geliefert wurde. */
export async function requestViews(db: DbLike, env: Env, side: Side, rows: RequestRow[], userId: string) {
  const creators = await publicCreators(
    db,
    env,
    rows.map((row) => row.creators),
    userId,
  );
  return rows.map((row) => ({
    id: row.id,
    creator: creators.get(row.creator_id)!,
    fan: side === 'creator' ? { user_id: row.users.id, display_name: row.users.display_name } : null,
    kind: row.kind,
    title: row.title,
    answers: requestAnswer.array().parse(row.answers),
    price: money(row.orders.total_minor, row.orders.currency),
    status: side === 'fan' && row.status === 'delivering' ? 'accepted' : row.status,
    decide_by: row.decide_by,
    due_at: row.due_at,
    note: row.note,
    conversation_id: row.conversation_id,
    created_at: row.created_at,
    closed_at: row.closed_at,
  }));
}
