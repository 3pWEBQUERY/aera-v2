/** Umsatz teilen (P-1, P-3): Regeln und Rechnung. Anteile in Basispunkten, Beträge in der kleinsten Einheit. */
export const SPLIT_MIN_BPS = 100;
/** Zusammen gehen höchstens so viele Anteile weg, damit dem Creator immer etwas bleibt. */
export const SPLIT_MAX_BPS = 9000;
/** Offene und laufende Vereinbarungen je Seite. */
export const SPLIT_LIMIT = 100;
export const SPLIT_ROLE_MAX = 40;
/** Gast-Beiträge (P-4): offene Einladungen je Seite und Länge der Texte dazu. */
export const GUEST_POST_LIMIT = 50;
export const GUEST_TOPIC_MAX = 300;
export const GUEST_NOTE_MAX = 1000;
/** So lange lässt sich eine Einladung annehmen. */
export const SPLIT_INVITE_DAYS = 30;

export const SPLIT_SCOPES = ['page', 'post', 'product', 'course'] as const;
export type SplitScope = (typeof SPLIT_SCOPES)[number];
/** Einnahmen, an denen ein fester Anteil an der ganzen Seite gelten kann. */
export const SPLIT_KINDS = ['memberships', 'posts', 'products', 'contact', 'tips'] as const;
export type SplitKind = (typeof SPLIT_KINDS)[number];

const KINDS: Record<string, SplitKind> = {
  subscription: 'memberships',
  post: 'posts',
  pass: 'posts',
  product: 'products',
  course: 'products',
  bundle: 'products',
  paid_message: 'contact',
  message_unlock: 'contact',
  request: 'contact',
  booking: 'contact',
  question: 'contact',
  group_session: 'contact',
  tip: 'tips',
};
/** Zu welchen Einnahmen eine Zahlung gehört. Ein Geschenk zählt wie das, was verschenkt wird. */
export const splitKind = (itemKind: string, giftedPost = false): SplitKind | null =>
  itemKind === 'gift' ? (giftedPost ? 'posts' : 'memberships') : (KINDS[itemKind] ?? null);

export const splitInviteEnd = (invitedAt: Date) =>
  new Date(invitedAt.getTime() + SPLIT_INVITE_DAYS * 24 * 3600 * 1000);

export interface ShareRule {
  id: string;
  creatorId: string;
  bps: number;
}
export interface Share {
  splitId: string;
  creatorId: string;
  amount: number;
}
const take = (base: number, rules: ShareRule[]): Share[] =>
  rules
    .map(({ id, creatorId, bps }) => ({
      splitId: id,
      creatorId,
      amount: Math.floor((base * bps) / 10_000),
    }))
    .filter(({ amount }) => amount > 0);

/**
 * Verteilt, was dem Creator nach allen Gebühren bleibt. Zuerst kommen die Anteile an den einzelnen Inhalten, danach
 * jene an der ganzen Seite, gerechnet vom Rest. Abgerundet wird zugunsten des Creators.
 */
export function shareOut(
  net: number,
  /** Was verkauft wurde; `value` ist das Gewicht im Bundle, die Summe darf nicht null sein. */
  items: { value: number; rules: ShareRule[] }[],
  pageRules: ShareRule[],
): Share[] {
  if (net <= 0) return [];
  const total = items.reduce((sum, item) => sum + item.value, 0);
  const own = items.flatMap(({ value, rules }) => take(Math.floor((net * value) / total), rules));
  const rest = net - own.reduce((sum, { amount }) => sum + amount, 0);
  const all = [...own, ...take(rest, pageRules)];
  // Dieselbe Vereinbarung kann über mehrere Inhalte mehrmals vorkommen.
  const sums = new Map<string, Share>();
  for (const share of all) {
    const known = sums.get(share.splitId);
    if (known) known.amount += share.amount;
    else sums.set(share.splitId, { ...share });
  }
  return [...sums.values()];
}

/** Eine Seite, die an einer Zahlung beteiligt ist, mit ihren eigenen Vereinbarungen. */
export interface Party {
  creatorId: string;
  items: { value: number; rules: ShareRule[] }[];
  pageRules: ShareRule[];
}

/**
 * Verteilt die Zahlung für ein gemeinsames Bundle (P-2). Zuerst bekommt jeder Partner seinen Teil, dann gelten auf
 * jedem Teil die Vereinbarungen dieser Seite, als hätte sie allein verkauft. Der Rest gehört dem Verkäufer.
 */
export function shareJointly(
  net: number,
  seller: Party,
  partners: (Party & { bps: number })[],
): (Omit<Share, 'splitId'> & { splitId: string | null })[] {
  const parts = partners.map((party) => ({ party, part: Math.floor((net * party.bps) / 10_000) }));
  const rest = net - parts.reduce((sum, { part }) => sum + part, 0);
  return [
    ...shareOut(rest, seller.items, seller.pageRules),
    ...parts.flatMap(({ party, part }) => {
      const given = shareOut(part, party.items, party.pageRules);
      const kept = part - given.reduce((sum, { amount }) => sum + amount, 0);
      return [
        { splitId: null, creatorId: party.creatorId, amount: kept },
        // Was der Partner dem Verkäufer abgibt, bleibt ohne Buchung bei diesem.
        ...given.filter(({ creatorId }) => creatorId !== seller.creatorId),
      ];
    }),
  ].filter(({ amount }) => amount > 0);
}
