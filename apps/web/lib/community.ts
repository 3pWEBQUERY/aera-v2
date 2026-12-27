import type { ForumAlerts } from '@aera/core/forum';
import type {
  COMMENT_SORTS,
  ForumAction,
  ForumKind,
  LINK_RULES,
  RoundState,
  ThreadType,
} from '@aera/core/forum';
import type { TextBlock } from '@aera/core/rich-text';
import type { ApiImage, MediaItem, MemberImage, Money, Page, Poll, PostView, Price } from './types';

export interface ForumFlair {
  id: string;
  kind: 'thread' | 'member';
  label: string;
  color: string;
}
export interface ForumRule {
  action: ForumAction;
  kind: 'public' | 'follower' | 'tier';
  tier_id?: string | null;
}
type LinkRule = (typeof LINK_RULES)[number];
interface ForumBase {
  id: string;
  /** `chat` ist ein Kanal in Echtzeit (C-1). */
  kind: ForumKind;
  name: string;
  slug: string;
  description: string | null;
  icon: string | null;
  cover: ApiImage | null;
  rules: string | null;
  titles_public: boolean;
  show_ranking: boolean;
  flairs: ForumFlair[];
}
/** Forum mit allem, was der Creator einstellt. */
export interface ForumSettings extends ForumBase {
  access: ForumRule[];
  auto: {
    approve_first: number;
    min_account_days: number;
    min_reputation: number;
    links: LinkRule;
    seconds_between: number;
  };
}
export interface ForumOffer {
  kind: 'follow' | 'tier';
  tier: { id: string; name: string; price: Price | null } | null;
}
/** Forum, wie Besucher es sehen. */
export interface Forum extends ForumBase {
  notifications: ForumAlerts;
  links: LinkRule;
  read_public: boolean;
  can_read: boolean;
  can_thread: boolean;
  can_comment: boolean;
  offers: Record<ForumAction, ForumOffer | null>;
  thread_count: number;
  last_thread_at: string | null;
  /** Ungelesene Nachrichten in einem Kanal. */
  unread: number;
  /** Es gibt eine Wiki-Seite, und diese Person darf sie lesen (FO-19). */
  has_wiki: boolean;
}
export interface CommunityViewer {
  user_id: string | null;
  role: 'visitor' | 'fan' | 'moderator' | 'creator';
  needs_name: boolean;
  ban: { kind: 'mute' | 'ban'; reason: string; ends_at: string | null } | null;
  unread_notices: number;
}
export const moderates = ({ role }: Pick<CommunityViewer, 'role'>) =>
  role === 'creator' || role === 'moderator';

export interface CommunityAuthor {
  user_id: string;
  name: string;
  avatar: MemberImage | null;
  role: 'creator' | 'moderator' | 'member';
  flair: Pick<ForumFlair, 'id' | 'label' | 'color'> | null;
  reputation: number;
  badge: { tier: string; months: number } | null;
  /** Abzeichen für die Treue, das jüngste zuerst. */
  loyalty: string[];
}
type Vote = -1 | 0 | 1;
interface ForumRef {
  id: string;
  name: string;
  slug: string;
}
/** Fragerunde (FO-18): Einträge der obersten Ebene sind Fragen. */
export interface QuestionRound {
  starts_at: string;
  ends_at: string;
  state: RoundState;
  /** Leer, wenn es keine bezahlten Fragen gibt. */
  prices: Money[];
  answer_days: number;
  question_count: number;
  answered_count: number;
  /** Nur für Creator und Moderation. */
  paid_open_count: number | null;
}
export interface ForumThread {
  id: string;
  forum: ForumRef;
  type: ThreadType;
  title: string;
  slug: string;
  status: 'visible' | 'pending' | 'removed';
  status_reason: string | null;
  flair: Pick<ForumFlair, 'id' | 'label' | 'color'> | null;
  announcement: boolean;
  pinned: boolean;
  closed: boolean;
  answered: boolean;
  comment_count: number;
  created_at: string;
  edited: boolean;
  /** Ohne Zugang stehen nur Titel und Milchglas da. */
  locked: boolean;
  placeholder_line_lengths: number[];
  blurred_images: ApiImage[];
  author: CommunityAuthor | null;
  mine: boolean;
  score: number | null;
  vote: Vote;
  saved: boolean;
  following: boolean;
  excerpt: string;
  blocks: TextBlock[] | null;
  media: MediaItem[];
  media_pending: boolean;
  link: { url: string; title: string | null; description: string | null } | null;
  poll: Omit<Poll, 'question'> | null;
  post: PostView | null;
  answer_comment_id: string | null;
  round: QuestionRound | null;
}
export interface ForumComment {
  id: string;
  thread_id: string;
  parent_id: string | null;
  depth: number;
  reply_count: number;
  created_at: string;
  status: 'visible' | 'pending' | 'removed' | 'deleted';
  status_reason: string | null;
  author: CommunityAuthor | null;
  blocks: TextBlock[];
  score: number | null;
  vote: Vote;
  mine: boolean;
  edited: boolean;
  /** Nur in einer Fragerunde auf der obersten Ebene. */
  question: {
    answered: boolean;
    paid: boolean;
    /** Betrag und Frist sehen nur der Creator und die Person, die gefragt hat. */
    sale: { status: 'open' | 'answered' | 'refunded'; amount: Money; answer_due_at: string | null } | null;
  } | null;
}
export interface Wiki {
  blocks: TextBlock[];
  revision: number;
  updated_at: string;
  updated_by: string;
}
export interface WikiPage {
  forum: Forum;
  viewer: CommunityViewer;
  wiki: Wiki | null;
}
export interface WikiRevision {
  revision: number;
  created_at: string;
  author: string;
}
/** Nachricht in einem Kanal (C-2). */
export interface ChatMessage extends Omit<
  ForumComment,
  'thread_id' | 'depth' | 'score' | 'vote' | 'question'
> {
  forum_id: string;
  last_reply_at: string | null;
  media: MediaItem[];
  reactions: { emoji: string; count: number; mine: boolean }[];
}
/** Nachrichten in der Reihenfolge, in der sie kamen. */
export interface ChatPage {
  items: ChatMessage[];
  more: boolean;
}
/** Profil eines Mitglieds (C-4). */
export interface CommunityMember extends Omit<CommunityAuthor, 'flair'> {
  since: string;
  entry_count: number;
  flairs: { forum: string; label: string; color: string }[];
  ban: { id: string; kind: 'mute' | 'ban'; reason: string; ends_at: string | null } | null;
}
export type ForumHit = { thread: ForumThread; comment: { id: string; excerpt: string } | null };
export type ForumList = Page<Forum> & { viewer: CommunityViewer };
export interface ForumThreadPage {
  thread: ForumThread;
  forum: Forum;
  viewer: CommunityViewer;
}

export interface QueueItem {
  type: 'thread' | 'comment';
  id: string;
  status: 'visible' | 'pending' | 'removed';
  status_reason: string | null;
  thread: { id: string; title: string; slug: string };
  forum: ForumRef;
  /** Pfad auf der Seite des Creators. */
  path: string;
  author: CommunityAuthor;
  excerpt: string;
  /** Wie viele Bilder dabei sind. */
  images: number;
  created_at: string;
  reports: { reason: string | null; reporter: string | null; created_at: string }[];
}
export interface CommunityBan {
  id: string;
  user_id: string;
  name: string;
  kind: 'mute' | 'ban';
  reason: string;
  ends_at: string | null;
  created_at: string;
}
export interface Moderator {
  user_id: string;
  name: string;
  created_at: string;
}
export interface WordFilter {
  word: string;
  action: 'hold' | 'block';
}
export interface CommunityLogEntry {
  id: string;
  action: string;
  actor: string | null;
  target: string | null;
  reason: string | null;
  thread: { title: string; path: string } | null;
  created_at: string;
}
export interface CommunityNotice {
  id: string;
  kind: 'topic' | 'announcement' | 'reply' | 'mention' | 'approved' | 'removed' | 'post_comment' | 'question';
  creator: { id: string; name: string; handle: string };
  actor: string | null;
  actor_avatar: MemberImage | null;
  /** Thema im Forum oder, bei `post_comment`, der Beitrag. Das andere ist null. */
  thread: { id: string; title: string } | null;
  post: { id: string; title: string } | null;
  /** Pfad auf der Seite des Creators. */
  path: string;
  excerpt: string;
  reason: string | null;
  read: boolean;
  created_at: string;
}
export type NoticePage = Page<CommunityNotice> & { unread: number };

/** Werte in der Adresse, zuerst der Startwert. */
export const SORT_PARAMS = {
  hot: 'angesagt',
  new: 'neu',
  top: 'beste',
  controversial: 'umstritten',
} as const;
export const PERIOD_PARAMS = { day: 'tag', week: 'woche', month: 'monat', all: 'gesamt' } as const;
export const COMMENT_PARAMS: Record<(typeof COMMENT_SORTS)[number], string> = {
  best: 'beste',
  new: 'neu',
  old: 'alt',
};
export const QUESTION_PARAMS = { all: 'alle', open: 'offen', answered: 'beantwortet' } as const;
export type QuestionFilter = keyof typeof QUESTION_PARAMS;
/** Wert der API zu einem aus der Adresse. */
export function fromParam<K extends string>(params: Record<K, string>, value: unknown, fallback: K): K {
  const [found] = (Object.entries(params) as [K, string][]).find(([, name]) => name === value) ?? [];
  return found ?? fallback;
}
/** Hängt an, was gesetzt ist. */
export function withQuery(path: string, query: Record<string, string | null | undefined>) {
  const given = Object.entries(query).filter((entry): entry is [string, string] => Boolean(entry[1]));
  return given.length ? `${path}?${new URLSearchParams(given)}` : path;
}

/** Ansichten unter /studio/kommentare und wie sie in der Adresse heissen. */
export const COMMENT_VIEWS = [
  ['all', undefined],
  ['open', 'unbeantwortet'],
  ['hidden', 'verborgen'],
  ['bans', 'gesperrt'],
] as const;
export type CommentsView = (typeof COMMENT_VIEWS)[number][0];
