/** Regeln für Foren und Kanäle, die API, Worker und Web gemeinsam nutzen. */

export const FORUM_NAME_MAX = 60;
export const FORUM_DESCRIPTION_MAX = 300;
export const FORUM_RULES_MAX = 4000;
export const FORUMS_MAX = 50;
export const FORUM_TEXT_MAX = 20_000;
export const THREAD_TITLE_MAX = 200;
export const THREAD_BLOCKS_MAX = 200;
export const THREAD_IMAGES_MAX = 10;
export const THREADS_PINNED_MAX = 5;
export const FLAIRS_MAX = 20;
export const FLAIR_MAX = 30;
export const WORD_FILTERS_MAX = 500;
export const WORD_MAX = 60;
export const COMMUNITY_REASON_MAX = 500;

/** Was sich je Forum getrennt freigeben lässt (FO-2). */
export const FORUM_ACTIONS = ['read', 'thread', 'comment'] as const;
export type ForumAction = (typeof FORUM_ACTIONS)[number];

export const THREAD_TYPES = ['text', 'image', 'video', 'link', 'poll', 'post', 'questions'] as const;
export type ThreadType = (typeof THREAD_TYPES)[number];

/** Fragerunden (FO-18): So lange dauert eine höchstens, und so lange nach ihrem Ende bleibt Zeit für bezahlte Fragen. */
export const ROUND_DAYS_MAX = 14;
export const ROUND_ANSWER_DAYS = 3;
export const ROUND_STATES = ['upcoming', 'open', 'closed'] as const;
export type RoundState = (typeof ROUND_STATES)[number];
/** Wer das Thema schliesst, beendet auch die Runde. */
export const roundState = (
  round: { starts_at: Date | string; ends_at: Date | string },
  closed: boolean,
  now = Date.now(),
): RoundState =>
  closed || new Date(round.ends_at).getTime() <= now
    ? 'closed'
    : new Date(round.starts_at).getTime() > now
      ? 'upcoming'
      : 'open';

/** Fassungen, die von einer Wiki-Seite bleiben (FO-19). */
export const WIKI_REVISIONS_MAX = 50;

/** Reihenfolgen (FO-6); die erste gilt ohne Wahl. */
export const THREAD_SORTS = ['hot', 'new', 'top', 'controversial'] as const;
export type ThreadSort = (typeof THREAD_SORTS)[number];
export const THREAD_PERIODS = ['day', 'week', 'month', 'all'] as const;
export type ThreadPeriod = (typeof THREAD_PERIODS)[number];
export const COMMENT_SORTS = ['best', 'new', 'old'] as const;
export type CommentSort = (typeof COMMENT_SORTS)[number];

/** So viele Ebenen lädt eine Ansicht. Tiefere Äste öffnet ein Link (FO-5). */
export const TREE_DEPTH = 5;
/** Tiefer lässt sich nicht mehr antworten; die Antwort kommt dann neben die letzte. */
export const TREE_DEPTH_MAX = 100;

export const LINK_RULES = ['allowed', 'held', 'blocked'] as const;

/** Startwerte eines neuen Forums: lesen darf jeder, schreiben nur, wer folgt. */
export const FORUM_DEFAULTS = {
  access: [
    { action: 'read', kind: 'public', tier_id: null },
    { action: 'thread', kind: 'follower', tier_id: null },
    { action: 'comment', kind: 'follower', tier_id: null },
  ],
  auto: { approve_first: 0, min_account_days: 0, min_reputation: 0, links: 'held', seconds_between: 10 },
} as const;

export const FORUM_KINDS = ['forum', 'chat'] as const;
export type ForumKind = (typeof FORUM_KINDS)[number];
/** Startwerte eines neuen Kanals: Follower lesen und schreiben, ohne Bremse. */
export const CHAT_DEFAULTS = {
  access: [
    { action: 'read', kind: 'follower', tier_id: null },
    { action: 'thread', kind: 'follower', tier_id: null },
    { action: 'comment', kind: 'follower', tier_id: null },
  ],
  auto: { ...FORUM_DEFAULTS.auto, seconds_between: 0 },
} as const;
export const CHAT_TEXT_MAX = 4000;
export const CHAT_IMAGES_MAX = 4;
/** Reaktionen im Kanal; von jeder höchstens eine je Person. */
export const CHAT_REACTIONS = ['👍', '❤️', '😂', '🎉', '😮', '😢', '🔥', '👏', '🙏', '👀'] as const;

/** Pfad eines Eintrags auf der Seite des Creators. */
export function entryPath(
  thread: { slug: string; forums: { slug: string; kind: string } },
  commentId?: string | null,
) {
  const { slug, kind } = thread.forums;
  if (kind === 'chat') return `/chat/${slug}${commentId ? `?nachricht=${commentId}` : ''}`;
  return `/forum/${slug}/${thread.slug}${commentId ? `?ast=${commentId}` : ''}`;
}

const LINK = /\bhttps?:\/\/|\bwww\.[a-z0-9-]+\.[a-z]/i;

/** Ob in einem Eintrag ein Link steckt, ob als Auszeichnung oder ausgeschrieben. */
export const hasLink = (blocks: { content: { text: string; styles?: { type: string }[] } }[]) =>
  blocks.some(({ content }) => LINK.test(content.text) || content.styles?.some((s) => s.type === 'link'));

/**
 * Strengste Regel, die ein Wort im Text auslöst. Gesucht wird am Wortanfang, damit «Ass» nicht in «Klasse» anschlägt,
 * eine Endung aber nicht hilft.
 */
export function matchFilter(text: string, filters: { word: string; action: string }[]) {
  const plain = (value: string) => value.normalize('NFKC').toLowerCase();
  const all = plain(text);
  const hits = filters.filter(({ word }) => {
    const part = plain(word);
    for (let at = all.indexOf(part); at >= 0; at = all.indexOf(part, at + 1))
      if (at === 0 || !/[\p{L}\p{N}]/u.test(all[at - 1]!)) return true;
    return false;
  });
  return hits.some((hit) => hit.action === 'block') ? 'block' : hits.length ? 'hold' : null;
}

/** Zusätzliche Benachrichtigungen pro Forum. Einzelnen Themen kann man unabhängig davon folgen. */
export const FORUM_ALERTS = ['personal', 'announcements', 'topics', 'all'] as const;
export type ForumAlerts = (typeof FORUM_ALERTS)[number];
