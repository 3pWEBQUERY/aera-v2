import type { PromoTarget } from '@aera/core/promo';
import type { AvatarPack } from '@aera/core/avatar-packs';
import type { CoverCrop, TierImagePlacement } from '@aera/core/page';
import type { GoalCounts } from '@aera/core/goals';
import type { CaptionLine, Framing } from '@aera/core/highlights';
import type { Conversion } from '@aera/core/video';
import type { PassHours } from '@aera/core/passes';
import type { PostDisplay } from '@aera/core/post-display';
import type { LoyaltyReward } from '@aera/core/loyalty';
import type { Trigger } from '@aera/core/automations';
import type { SplitKind, SplitScope } from '@aera/core/splits';
import type { TeamRole } from '@aera/core/team';
import type { CampaignState, RewardKind } from '@aera/core/growth';
import type { FEE_KINDS, Flag, MESSAGE_AUDIENCES, MESSAGE_SEVERITIES, PlanCode } from '@aera/core/flags';
import type { MemberFilter, MemberStatus } from '@aera/core/members';
import type { AlertDesign, AlertEventKind } from '@aera/core/alerts';
import type { OverlayDesign, OverlayKind, OverlayPeriod } from '@aera/core/stream';
import type { Platform } from '@aera/core/channels';
import type { WhoCanWrite } from '@aera/core/inbox';
import type { CallSide } from '@aera/core/calls';
import type { RequestAnswer, RequestField, RequestKind } from '@aera/core/requests';
import type { ActionTarget, ModerationKind, ReportCategory, ReportTarget } from '@aera/core/moderation';
import type { RentalHours, SalesRules } from '@aera/core/sales-rules';
import type { LessonKind, Quiz } from '@aera/core/courses';
import type { TextBlock } from '@aera/core/rich-text';
import type { Feature } from '@aera/core/onboarding';
import type { PageFont, PageMode } from '@aera/core/theme';
import type { NOTIFICATIONS, PageEvent, PageLayout, PageMenu, Question, SectionKind } from '@aera/core/page';
import type { LinkBackground, LinkBlockKind, LinkContent, LinkSettings } from '@aera/core/link-page';
import type { Messages } from '@/messages';
import type { DomainProblem } from '@aera/core/domain';
import type { QueueName } from '@aera/core/queues';
import type { PageLocale } from '@aera/core/translation';
import type { ServerReport, ServerWarning } from '@aera/core/server-report';
import type { PAYMENT_KINDS } from './income';

/** Auszug aus docs/spec/openapi.yaml. */
export type ColorMode = 'light' | 'dark' | 'auto';
export interface User {
  id: string;
  email: string;
  display_name: string | null;
  avatar: ApiImage | null;
  locale: PageLocale;
  color_mode: ColorMode;
  time_zone: string;
  creator_id: string | null;
  /** Creator-Seite, für die diese Sitzung als Teammitglied handelt. */
  team: { creator_id: string; name: string; roles: TeamRole[] } | null;
  /** Teams samt offenen Einladungen. */
  team_count: number;
  roles: ('moderator' | 'admin')[];
  mfa_enabled: boolean;
  mfa_verified: boolean;
  mfa_methods: ('totp' | 'passkey')[];
  mfa_required: boolean;
  analytics_consent: boolean;
}
export interface Passkey {
  id: string;
  label: string | null;
  last_used_at: string | null;
  created_at: string;
}
export interface Session {
  id: string;
  user_agent: string | null;
  ip: string | null;
  current: boolean;
  last_seen_at: string;
  created_at: string;
}
export interface Page<T> {
  items: T[];
  next_cursor: string | null;
}
export interface Providers {
  apple: boolean;
  google: boolean;
}
export interface MfaSetup {
  otpauth_url: string;
  recovery_codes: string[];
}
export interface ApiImage {
  crop?: CoverCrop;
  media_id: string;
  url: string;
  width: number | null;
  height: number | null;
  alt: string | null;
}
/** Bild eines Mitglieds. Aus einem Paket des Creators hat es keine `media_id`. */
export type MemberImage = Omit<ApiImage, 'media_id'> & { media_id: string | null };
/** Eigenes Paket mit Profilbildern für Mitglieder. */
export interface AvatarPackView {
  id: string;
  name: string;
  images: ApiImage[];
}
export interface Offer {
  kind: 'tier' | 'tips' | 'skip';
  tier_name?: string;
  monthly_price?: { amount_minor: number; currency: string };
}
export type GuardianStatus = 'not_required' | 'required' | 'requested' | 'granted' | 'declined';
export interface Onboarding {
  blueprint?: import('@aera/core/episodes').Blueprint;
  step: number;
  completed: boolean;
  name: string | null;
  handle: string | null;
  birth_date: string | null;
  creator_types: string[];
  features: { key: Feature; enabled: boolean; available: boolean }[];
  avatar: ApiImage | null;
  cover: ApiImage | null;
  accent_color: string | null;
  offer: Offer | null;
  guardian_consent_status: GuardianStatus;
  from_patreon: boolean;
}
export interface HandleCheck {
  handle: string;
  available: boolean;
  reason: 'taken' | 'reserved' | 'invalid' | null;
  suggestions: string[];
}
export interface GuardianConsent {
  guardian_name: string;
  guardian_email: string;
}

export interface Creator {
  pilot_available?: boolean;
  id: string;
  handle: string;
  name: string;
  bio: string | null;
  avatar: ApiImage | null;
  cover: ApiImage | null;
  default_currency: string;
  status: 'draft' | 'published' | 'suspended';
  url: string;
  plan: PlanCode;
  plan_access: { team: boolean; highlights: boolean; hide_badge: boolean };
  /** Startwerte für neue Beiträge; leer heisst: für alle. */
  post_defaults: Partial<SalesSettings>;
  preview_defaults: PreviewSettings;
  /** Persönlicher Rabatt im Kündigungsablauf. */
  /** Fans dürfen Audio aus Beiträgen in ihrer Podcast-App hören (I-9). */
  podcast_enabled: boolean;
  /** PDF und Bilder zum Herunterladen tragen Name und Code der Person (I-10). */
  watermark_downloads: boolean;
  /** Bilder für Mitglieder ohne eigenes Profilbild. */
  avatar_pack: AvatarPack | null;
  /** Eigenes Paket. Es gilt anstelle von `avatar_pack`. */
  own_avatar_pack_id: string | null;
  retention_discount: { percent: number; months: number } | null;
}
export interface SalesSettings {
  sales_rules?: SalesRules;
  access: { kind: string; tier_id?: string | null; available_from?: string | null }[];
  prices: Price[];
  locked_visibility: PostDraft['locked_visibility'] | null;
}
export interface PricingTemplate extends SalesSettings {
  id: string;
  name: string;
}
export interface PreviewSettings {
  blur: 'light' | 'medium' | 'strong';
  teaser_length: number;
  show: string[];
}
export type ChecklistKey =
  | 'guardian_consent'
  | 'second_factor'
  | 'first_post'
  | 'tiers_ready'
  | 'payout_account'
  | 'link_channel'
  | 'publish_page';
export interface PublishState {
  status: Creator['status'];
  can_publish: boolean;
  checklist: { key: ChecklistKey; done: boolean; required: boolean; target_path: string }[];
  paid_offers_visible: boolean;
}
export interface FeatureState {
  key: Feature;
  enabled: boolean;
  available: boolean;
}
export interface Section {
  id?: string;
  kind: SectionKind;
  is_visible: boolean;
  content: {
    title?: string;
    text?: string;
    items?: (Question | PageEvent)[];
    menu?: PageMenu;
    menu_hidden?: boolean;
  };
}
export interface SitePage {
  id: string;
  kind: 'home';
  sections: Section[];
  seo_title: string | null;
  seo_description: string | null;
  og_image: ApiImage | null;
  updated_at: string;
}
/** Bilder nennt die API zusätzlich zu ihrer Kennung. */
type Pictured<T> = T extends { image_media_id?: string } ? T & { image?: ApiImage | null } : T;
type BlockView<T> = Pictured<
  T extends { items?: (infer I)[] } ? Omit<T, 'items'> & { items?: Pictured<I>[] } : T
>;
/** Baustein der Link-Seite. In der öffentlichen Fassung fehlt bei gesperrten Links die Adresse. */
export type LinkBlock = {
  [K in LinkBlockKind]: {
    id: string;
    kind: K;
    is_visible: boolean;
    content: K extends 'link'
      ? Omit<BlockView<LinkContent<'link'>>, 'url'> & { url?: string }
      : BlockView<LinkContent<K>>;
  };
}[LinkBlockKind];
export type LinkLook = Omit<LinkSettings, 'background'> & {
  background?: LinkBackground & { image?: ApiImage | null };
};
/** Kompakte Link-Seite (S-5). */
export type LinkPage = Omit<SitePage, 'sections' | 'kind'> & {
  kind: 'links';
  sections: LinkBlock[];
  settings: LinkLook;
};
export type PublicLinkPage = Omit<PublicPage, 'page'> & { page: LinkPage };
/** Termin, den jemand auf der Link-Seite gebucht hat. */
export interface LinkBooking {
  id: string;
  title: string;
  place: string | null;
  name: string;
  email: string;
  message: string | null;
  starts_at: string;
  ends_at: string;
}
/** Derselbe Termin für die Person, die ihn gebucht hat. */
export interface BookedView {
  creator_name: string;
  title: string;
  starts_at: string;
  ends_at: string;
  time_zone: string;
  status: 'booked' | 'canceled' | 'past';
}
/** Weitere Link-Seite neben der ersten. */
export interface LinkPageName {
  name: string;
  slug: string;
}
/** Anfrage aus dem Kontaktformular der Link-Seite. */
export interface LinkRequest {
  id: string;
  form_title: string;
  name: string;
  email: string;
  phone: string | null;
  message: string | null;
  answers: { question: string; answer: string }[];
  created_at: string;
  read_at: string | null;
}
export type LinkRequests = Page<LinkRequest> & { unread: number };
export interface KeyCount {
  key: string;
  count: number;
}
export interface LinkPageStats {
  from: string;
  to: string;
  views: number;
  clicks: number;
  series: { day: string; metric: 'views' | 'clicks'; value: number }[];
  views_by_source: KeyCount[];
  views_by_device: KeyCount[];
  clicks_by_block: KeyCount[];
  clicks_by_network: KeyCount[];
}
export interface Price {
  /** Fehlt, solange der Preis erst eingegeben ist. */
  id?: string;
  currency: string;
  model: 'fixed' | 'pay_what_you_want';
  amount_minor: number;
  suggested_minor?: number | null;
  billing_interval: 'once' | 'month' | 'year';
  /** Laufende Aktion, nur auf der Seite. */
  sale?: {
    name: string;
    amount_minor: number;
    ends_at: string | null;
    months: number | null;
    /** So viele Käufe gelten noch zu diesem Preis. */
    left: number | null;
  };
}
export interface Tier {
  id: string;
  name: string;
  description: string | null;
  benefits: string[];
  member_limit: number | null;
  seats_left: number | null;
  trial_days: number | null;
  trial_text: string | null;
  image: ApiImage | null;
  image_placement: TierImagePlacement;
  giftable: boolean;
  status: 'draft' | 'published' | 'archived';
  prices: Price[];
}
export interface Product {
  id: string;
  kind: 'file' | 'file_bundle' | 'license_key' | 'physical' | 'custom';
  goods?: import('@aera/core/shop').Goods;
  available?: number[];
  name: string;
  slug: string;
  description: string | null;
  cover: ApiImage | null;
  status: 'draft' | 'published' | 'archived' | 'blocked';
  prices: Price[];
  files: MediaItem[];
  /** Nur bei Lizenzschlüsseln. */
  license_keys_left: number | null;
  license_keys_used: number | null;
  /** Jemand hat es schon. */
  sold: boolean;
}
/** Was alle vom Produkt sehen. */
export interface ProductView extends Pick<
  Product,
  'id' | 'kind' | 'name' | 'slug' | 'description' | 'cover' | 'prices'
> {
  goods?: import('@aera/core/shop').PublicGoods;
  file_count: number;
  file_types: string[];
  total_bytes: number;
  sold_out: boolean;
  owned: boolean;
}
export interface StudioChoice {
  id: string;
  title: string;
  kind: 'tier' | 'post' | 'product' | 'course';
  slug?: string;
  /** Nur für den Preisvergleich in Bundles. */
  prices?: Price[];
  /** Bereits im Bundle enthaltene Entwürfe bleiben abwählbar. */
  published?: boolean;
}
/** Mehrere Produkte zu einem Preis (E-9). */
export interface Bundle {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  cover: ApiImage | null;
  status: 'draft' | 'published' | 'archived';
  prices: Price[];
  /** Nur eigene Produkte; die der Partner stehen bei ihnen. */
  product_ids: string[];
  course_ids: string[];
  contents: StudioChoice[];
  partners: BundlePartner[];
  /** Alles darin ist auch einzeln veröffentlicht, und alle Partner haben zugesagt. */
  complete: boolean;
}
/** Seite, mit der jemand zusammenarbeitet. */
export interface CollabPartner {
  name: string;
  handle: string;
  avatar: ApiImage | null;
  url: string | null;
}
/** Andere Seite, die bei einem Bundle mitmacht oder eingeladen ist (P-2). */
export interface BundlePartner {
  id: string;
  partner: CollabPartner;
  share_bps: number;
  status: 'invited' | 'active';
  products: { id: string; name: string }[];
}
/** Gemeinsames Bundle aus der Sicht eines Partners. */
export interface BundleOffer extends Pick<Bundle, 'name' | 'description' | 'prices' | 'product_ids'> {
  id: string;
  status: 'invited' | 'active';
  /** War schon dabei; seither hat sich der Preis geändert. */
  changed: boolean;
  seller: CollabPartner;
  share_bps: number;
  others: { name: string; creator_name: string }[];
  on_sale: boolean;
  invited_at: string;
}
export interface BundleView extends Pick<
  Bundle,
  'id' | 'name' | 'slug' | 'description' | 'cover' | 'prices'
> {
  products: ProductView[];
  courses: CourseView[];
  /** Seite, die das Bundle verkauft; auf der Seite eines Partners nicht die eigene. */
  seller: { name: string; handle: string };
  url: string;
  partners: (CollabPartner & { product_ids: string[] })[];
  sold_out: boolean;
  owned: boolean;
}
/** Kurs aus Modulen und Lektionen (K-1). */
export interface Course {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  cover: ApiImage | null;
  status: 'draft' | 'published' | 'archived';
  certificate: boolean;
  prices: Price[];
  tier_ids: string[];
  modules: CourseModule[];
  participants: number;
  completed: number;
  published_at: string | null;
  updated_at: string;
}
export interface CourseModule {
  id: string;
  title: string;
  /** So viele Tage nach dem Beginn öffnet es, oder an einem festen Tag. Ohne beides sofort (K-3). */
  release_days: number | null;
  release_at: string | null;
  lessons: LessonSummary[];
}
export interface LessonSummary {
  id: string;
  kind: LessonKind;
  title: string;
  duration_ms: number | null;
  media_status: MediaItem['status'] | null;
}
/** Lektion samt der Lösung des Quiz, nur für den Creator. */
export interface CourseLesson {
  id: string;
  course_id: string;
  module_id: string;
  kind: LessonKind;
  title: string;
  blocks: TextBlock[];
  media: MediaItem | null;
  quiz: Quiz | null;
}
/** Was alle vom Kurs sehen. */
export interface CourseView extends Pick<
  Course,
  'id' | 'name' | 'slug' | 'description' | 'cover' | 'certificate' | 'prices'
> {
  /** Stufen, die den Kurs enthalten. */
  tiers: { id: string; name: string }[];
  lesson_count: number;
  video_ms: number;
  owned: boolean;
}
export interface PublicCourse extends CourseView {
  modules: (Pick<CourseModule, 'title' | 'release_days' | 'release_at'> & {
    lessons: Pick<LessonSummary, 'title' | 'kind' | 'duration_ms'>[];
  })[];
}
/** Ein Kurs mit dem eigenen Fortschritt (K-2). */
export interface LearningCourse extends Pick<Course, 'id' | 'name' | 'slug' | 'description' | 'cover'> {
  creator: { name: string; handle: string };
  modules: {
    id: string;
    title: string;
    opens_at: string | null;
    is_open: boolean;
    lessons: (Omit<LessonSummary, 'media_status'> & { completed: boolean })[];
  }[];
  lesson_count: number;
  completed_count: number;
  /** Hier geht es weiter. Null, wenn alles Offene erledigt ist. */
  next_lesson_id: string | null;
  certificate_enabled: boolean;
  certificate: { number: string; holder_name: string; issued_at: string } | null;
}
export interface LearningLesson extends Pick<
  CourseLesson,
  'id' | 'module_id' | 'kind' | 'title' | 'blocks' | 'media'
> {
  position_ms: number;
  quiz: {
    pass_percent: number;
    questions: { question: string; multiple: boolean; answers: string[] }[];
  } | null;
  quiz_score: number | null;
  quiz_attempts: number;
  completed: boolean;
}
export interface QuizResult {
  /** Je Frage, ob sie stimmt. Die Lösung bleibt auf dem Server. */
  correct: boolean[];
  score: number;
  passed: boolean;
}
/** Zeitpass für alle Beiträge (E-8). */
export interface Pass {
  id: string;
  hours: PassHours;
  status: 'draft' | 'published';
  prices: Price[];
}
export interface ProductDelivery extends Pick<Product, 'id' | 'kind' | 'name' | 'description' | 'cover'> {
  creator: { name: string; handle: string };
  files: MediaItem[];
  license_keys: string[];
}
export interface Caption {
  id: string;
  language: string;
  label: string;
}
/** Alles in Minuten. */
export interface PlanOffer {
  code: PlanCode;
  monthly_price: Money;
  fees: { item_kind: string; fee_bps: number }[];
  can_hide_badge: boolean;
  video_storage_minutes: number;
  free_video_minutes_per_month: number;
  priority_video: boolean;
  highlight_minutes_per_month: number;
  own_email_brand: boolean;
  link_pages: number;
  /** Team mit Rollen (ST-9). */
  team_roles: boolean;
}
export interface CreatorPlan {
  plan: PlanOffer['code'];
  /** Kleinerer Tarif ab der nächsten Abbuchung. */
  pending_plan: PlanOffer['code'] | null;
  payment_failed: boolean;
  cancel_at_period_end: boolean;
  current_period_end: string | null;
  grace_ends_at: string | null;
  payment_method: PaymentMethod | null;
  /** Nur nach der Rückkehr von Stripe abgefragt: Die Zahlung wurde dort nicht abgeschlossen. */
  payment_open: boolean;
}
export interface PlanInvoice {
  id: string;
  paid_at: string;
  total: Money;
  url: string;
}
export interface VideoUsage {
  stored_minutes: number;
  storage_limit_minutes: number;
  free_minutes_this_month: number;
  free_limit_minutes: number;
  paid_minutes_this_month: number;
}
export interface MediaItem {
  id: string;
  kind: 'image' | 'video' | 'audio' | 'file';
  /** Ein Video wird nach dem Hochladen noch umgewandelt. */
  status?: 'awaiting_upload' | 'processing' | 'ready' | 'blocked' | 'failed';
  file_name: string;
  size_bytes: number;
  duration_ms: number | null;
  width: number | null;
  height: number | null;
  alt_text: string | null;
  /** Nur in Beiträgen: eigener Titel und Cover eines Audios oder Videos. */
  title?: string | null;
  cover_media_id?: string | null;
  /** Nur bei Videos. */
  chapters?: { starts_at_ms: number; title: string }[];
  captions?: Caption[];
  /** Länge des freien Ausschnitts, solange das Video gesperrt ist. */
  preview_seconds?: number | null;
  /** Hier hat die Person aufgehört. */
  progress_ms?: number;
}
export interface Poll {
  question: string;
  multiple_choice: boolean;
  closes_at: string | null;
  /** Ohne Stimmen, solange das Ergebnis verdeckt ist. */
  options: { id: string; label: string; votes: number | null }[];
  my_option_ids: string[];
}
export interface PostBlock {
  kind: string;
  content: Partial<TextBlock['content']>;
}
export interface PostDraft {
  id: string;
  type: 'text' | 'image' | 'video' | 'audio' | 'file' | 'poll' | 'link';
  title: string;
  /** Name des Gasts, der den Beitrag geschrieben hat (P-4). */
  guest_name: string | null;
  slug: string;
  status: 'draft' | 'scheduled' | 'published' | 'archived' | 'blocked';
  publish_at: string | null;
  published_at: string | null;
  pinned: boolean;
  blocks: PostBlock[];
  media: {
    media: MediaItem;
    is_locked: boolean;
    show_file_details: boolean;
    title: string | null;
    cover_media_id: string | null;
  }[];
  link_url: string | null;
  poll: Poll | null;
  prices: Price[];
  sales_rules: SalesRules;
  tags: string[];
  collection_ids: string[];
  locked_visibility: 'blurred' | 'title_only' | 'hidden';
  lock_message: string | null;
  send_as_email: boolean;
  comments_enabled: boolean;
  preview_settings: PreviewSettings | null;
  access: {
    kind: 'public' | 'follower' | 'tier' | 'purchase';
    tier_id: string | null;
    available_from: string | null;
  }[];
  /** Nur in Listen; null, solange der Beitrag nie erschienen ist. */
  counts?: { views: number; likes: number; comments: number } | null;
}
export interface PostView {
  sponsor_name?: string;
  related?: ProductView[];
  excerpt?: string | null;
  id: string;
  type: PostDraft['type'];
  title: string;
  slug: string;
  /** Seite des Gasts, der den Beitrag geschrieben hat (P-4). Fehlt in der Ansicht des Editors. */
  guest?: CollabPartner | null;
  published_at: string;
  pinned: boolean;
  has_access: boolean;
  access_reason?: 'public' | 'follower' | 'tier' | 'purchase' | 'owner' | null;
  /** Ende einer Miete. */
  access_ends_at?: string | null;
  /** Einzelkauf; null, wenn es keinen gibt. */
  offer: {
    state: 'open' | 'sold_out' | 'ended';
    left: number | null;
    ends_at: string | null;
    access_hours: RentalHours | null;
    giftable: boolean;
    currency: string;
  } | null;
  tags: string[];
  blocks: PostBlock[];
  media: MediaItem[];
  link_url: string | null;
  poll: Poll | null;
  reactions: ReactionCount[];
  /** Fehlt, wenn Kommentare aus sind oder der Creator die Zahl vor Gesperrtem nicht zeigt. */
  comment_count: number | null;
  comments_enabled: boolean;
  locked: {
    blurred_images: {
      media_id: string;
      blur?: PreviewSettings['blur'];
      width?: number | null;
      height?: number | null;
    }[];
    cover_media_id: string | null;
    /** Wie `blur` oben, für das Cover. */
    cover_blur?: PreviewSettings['blur'];
    /** Ein Zeitpass öffnet diesen Beitrag. */
    in_pass: boolean;
    placeholder_line_lengths: number[];
    hidden_media_count: number;
    /** Freier Ausschnitt eines Videos. Fehlt in der Ansicht des Editors. */
    preview_clip_url?: string | null;
    duration_ms: number | null;
    files: { name: string | null; size_bytes: number | null }[];
    message: string | null;
    /** Früherer Zugang für andere: ab wann der Beitrag weiteren offensteht. */
    opens: { at: string; kind: 'public' | 'follower' | 'tier'; tier_name: string | null } | null;
    cheapest_offer: {
      kind: 'follow' | 'tier' | 'purchase';
      /** Fehlt in der Ansicht des Editors. */
      tier_id?: string | null;
      price: Price | null;
    } | null;
  } | null;
}
export interface ReactionCount {
  emoji: string;
  count: number;
  mine: boolean;
}
export interface Comment {
  id: string;
  parent_id: string | null;
  /** Wem eine Antwort innerhalb des Gesprächs gilt. */
  reply_to: { comment_id: string; name: string } | null;
  /** `loyalty`: Abzeichen für die Treue, das jüngste zuerst. */
  author: {
    user_id: string;
    name: string;
    avatar: MemberImage | null;
    is_creator: boolean;
    loyalty: string[];
  };
  body: string;
  media: MediaItem[];
  /** Ein Video wird noch umgewandelt. */
  media_pending: boolean;
  pinned: boolean;
  hidden: boolean;
  mine: boolean;
  reactions: ReactionCount[];
  created_at: string;
  edited: boolean;
}
/** Kommentar in der Übersicht des Studios. */
export interface StudioComment {
  comment: Comment;
  post: { id: string; title: string; slug: string; comments_enabled: boolean };
}
export interface TeamMember {
  id: string;
  email: string;
  name: string | null;
  roles: TeamRole[];
  status: 'invited' | 'expired' | 'active';
  invited_at: string;
  accepted_at: string | null;
}
export interface Team {
  /** Ob der Tarif Team-Rollen enthält. */
  available: boolean;
  limit: number;
  items: TeamMember[];
}
/** Seite, in deren Team jemand ist oder eingeladen wurde. */
export interface TeamMembership {
  id: string;
  creator: CreatorRef;
  roles: TeamRole[];
  status: 'active' | 'invited';
  available: boolean;
  current: boolean;
}
export type CommentPage = Page<Comment> & {
  /** Anzahl sichtbarer Kommentare und Antworten auf der ersten Seite der Moderation. */
  total?: number;
  viewer: {
    role: 'visitor' | 'fan' | 'creator';
    needs_name: boolean;
    may_write: boolean;
    ban: { kind: 'mute' | 'ban'; reason: string; ends_at: string | null } | null;
  };
  /** Ob unter diesem Beitrag kommentiert werden kann. */
  enabled: boolean;
};
export type CreatorRef = Pick<Creator, 'id' | 'handle' | 'name' | 'avatar'>;
export interface FeedItem {
  creator: CreatorRef;
  post: PostView;
}
export type DiscoveredCreator = PublicPage['creator'] & {
  creator_types: string[];
  accent_color: string;
  url?: string;
};
export type Discovery = Page<DiscoveredCreator> & {
  /** Tätigkeiten, zu denen es Seiten gibt. */
  types: string[];
};
export interface LibraryItem {
  kind: 'post' | 'product' | 'course';
  id: string;
  title: string;
  slug: string;
  post_type: PostDraft['type'] | null;
  creator: CreatorRef;
  cover: ApiImage | null;
  source: 'follow' | 'subscription' | 'order' | 'manual';
  added_at: string;
  ends_at: string | null;
  progress_ms: number | null;
  duration_ms: number | null;
  /** Nur bei Kursen: alle Lektionen und die schon erledigten. */
  lessons: number | null;
  lessons_done: number | null;
}
/** Beitrag auf der Leseliste (F-8). */
export interface ReadingItem {
  id: string;
  title: string;
  slug: string;
  post_type: PostDraft['type'];
  creator: CreatorRef;
  cover: ApiImage | null;
  added_at: string;
  updated_at: string;
}
export interface LibraryCreator extends CreatorRef {
  online: boolean;
  following: boolean;
  email_opt_in: boolean;
  /** Name der Stufe, falls eine Mitgliedschaft läuft. */
  membership: string | null;
}
/** Eigener Podcast-Feed bei einem Creator (I-9). */
/** Wer eine Datei mit einem bestimmten Code geladen hat (I-10). */
export interface DownloadMark {
  code: string;
  file_name: string;
  user_id: string;
  display_name: string | null;
  created_at: string;
}

export interface PodcastFeed {
  creator: CreatorRef;
  episodes: number;
  url: string | null;
  last_opened_at: string | null;
}
export interface DeletionState {
  /** Hat das Team sie veranlasst, lässt sie sich nicht selbst zurückziehen. */
  request: { id: string; execute_at: string; by_staff: boolean } | null;
  /** Laufende Mitgliedschaft oder Zahlungen auf der eigenen Seite. */
  blocked_by: 'membership' | 'plan' | null;
}
export type FanNotification = (typeof NOTIFICATIONS)[number];
export interface NotificationSettings {
  /** Null, solange es keine Mitteilungen gibt. */
  push_key: string | null;
  creators: CreatorRef[];
  prefs: { creator_id: string; kind: FanNotification; email_enabled: boolean; push_enabled: boolean }[];
}
export interface Collection {
  id: string;
  kind: 'collection' | 'series';
  title: string;
  slug: string;
  description: string | null;
  post_ids: string[];
}
export interface PayoutAccount {
  status: 'not_started' | 'requirements_due' | 'verifying' | 'active';
  /** Unter 18 lautet das Konto auf die gesetzliche Vertretung. */
  holder: 'creator' | 'guardian';
  country: string | null;
  requirements_due: string[];
  payout_interval: 'daily' | 'weekly' | 'monthly';
  review_status: ReviewStatus;
  review_reason: string | null;
}
export type ReviewStatus = 'pending' | 'approved' | 'rejected';
export interface Money {
  amount_minor: number;
  currency: string;
}
export interface StudioHome {
  /** Nur für die Inhaber einer veröffentlichten Seite. */
  first_sale: 'offer' | 'payout' | 'preview' | 'confirmed' | null;
  revenue_today: Money[];
  revenue_month: Money[];
  new_members_month: number;
  new_followers_month: number;
  tasks: { kind: string; title: string; due_at: string | null; target_path: string }[];
}
/** Tageswerte der Übersicht. Die erste Hälfte ist die Vorperiode; null ist, was die Rolle nicht sehen darf. */
export interface StudioOverview {
  from: string;
  to: string;
  days: number;
  revenue: { currency: string; values: number[] }[] | null;
  members: number[];
  post_views: number[] | null;
}
export interface StudioActivity {
  id: string;
  /** Neue Arten von Käufen kommen aus PAYMENT_KINDS; ohne eigenen Satz in `board.did` schlägt die Typprüfung an. */
  kind:
    | Exclude<(typeof PAYMENT_KINDS)[number], 'subscription'>
    | 'joined'
    | 'renewed'
    | 'purchase'
    | 'message'
    | 'comment'
    | 'follow';
  at: string;
  user_id: string;
  fan_name: string | null;
  fan_avatar: MemberImage | null;
  label: string | null;
  amount: Money | null;
  conversation_id: string | null;
  needs_reply: boolean;
}
export interface Theme {
  accent_color: string;
  /** Eigener Hintergrund. Ohne ihn gelten die Farben für hell und dunkel. */
  background_color: string | null;
  /** Nur mit eigenem Hintergrund; null wählt die Schrift passend dazu. */
  text_color: string | null;
  font: PageFont;
  logo: ApiImage | null;
  logo_is_svg: boolean;
  logo_color: string | null;
  social_links: import('@aera/core/link-page').ProfileLink[];
  mode: PageMode;
  layout: PageLayout;
  /** Anordnung und Aussehen der Beiträge. */
  post_display: PostDisplay;
  /** Wirkt nur im Pro-Tarif. */
  hide_platform_badge: boolean;
}
/** Texte der Seite mit ihrer Übersetzung (S-8). */
export interface PageTranslation {
  page_locale: PageLocale;
  locale: PageLocale;
  is_published: boolean;
  texts: {
    source: string;
    group: 'profile' | 'home' | 'offers' | 'products' | 'courses' | 'links';
    text: string | null;
  }[];
}
export interface RecommendedCreator {
  name: string;
  handle: string;
  bio: string | null;
  avatar: ApiImage | null;
  url: string;
}
export interface Wish {
  id: string;
  title: string;
  description: string;
  image: ApiImage | null;
  url: string | null;
  currency: string;
  target_minor: number;
  raised_minor: number;
  reserved_minor: number;
  collective: boolean;
  birthday: boolean;
  archived: boolean;
  contributors: number;
}
export interface Wishlist {
  enabled: boolean;
  suggestions: boolean;
  birthday: string | null;
  mode: 'test' | 'off';
  items: Wish[];
}
export interface ManagedWishlist extends Wishlist {
  stream: boolean;
  thanks: string;
  proposals: { id: string; title: string; url: string | null }[];
  contributions: {
    id: string;
    title: string;
    name: string | null;
    message: string;
    currency: string;
    amount_minor: number;
    paid_at: string;
  }[];
}
export interface PublicPage {
  website?: import('@aera/core/website').PublishedWebsite;
  wishlist?: Wishlist | null;
  member_count: number;
  post_count: number;
  creator: Pick<Creator, 'id' | 'handle' | 'name' | 'bio' | 'avatar' | 'cover'> & {
    following: boolean;
    email_opt_in: boolean;
    default_currency: string;
    membership_tier_id: string | null;
  };
  theme: Theme;
  /** Hauptadresse: die eigene Domain, sonst name.<Domain>. */
  url: string;
  page: SitePage;
  tiers: Tier[];
  products: ProductView[];
  bundles: BundleView[];
  courses: CourseView[];
  passes: Pass[];
  /** Bis dann reicht der eigene Zeitpass. */
  pass_ends_at: string | null;
  tips_enabled: boolean;
  funding_goal: PublicGoal | null;
  sponsoring?: boolean;
  request_offers: RequestOffer[];
  call_offers: CallOffer[];
  group_offers: GroupOffer[];
  messages_enabled: boolean;
  forum_enabled: boolean;
  chat_enabled: boolean;
  show_platform_badge: boolean;
  podcast_enabled: boolean;
  /** Sprache, in der die Texte hier stehen, und alle, in denen es die Seite gibt. */
  locale: PageLocale;
  locales: PageLocale[];
  /** Verknüpfte Kanäle, die der Creator zeigt, auch ohne laufenden Stream. */
  channels: PublicChannel[];
  /** Verknüpfte Kanäle, die gerade senden (SA-2). */
  live: LiveChannel[];
  /** Wer hier Freunde wirbt, bekommt etwas dafür (W-4). */
  fan_referrals_enabled: boolean;
  recommendations: (RecommendedCreator & { note: string | null })[];
}
export interface PublicChannel {
  platform: Platform;
  /** Name des Kanals. */
  channel: string;
  url: string;
}
export interface LiveChannel extends PublicChannel {
  /** Titel des Streams. */
  title: string | null;
  player_url: string;
  started_at: string;
}
/** Verknüpfter Kanal im Studio (SA-1). */
export interface Integration {
  id: string;
  platform: Platform;
  title: string;
  url: string;
  status: 'active' | 'disconnected';
  show_live: boolean;
  notify_fans: boolean;
  /** Fehlt bei YouTube, das den Chat nicht freigibt. */
  chat: { enabled: boolean; command: string; text: string; url: string; allowed: boolean } | null;
  live: LiveChannel | null;
  checked_at: string | null;
  created_at: string;
}
export interface Integrations {
  /** Plattformen, bei denen sich hier ein Kanal verknüpfen lässt. */
  platforms: Platform[];
  items: Integration[];
}
export interface DiscordSettings {
  available: boolean;
  server: {
    name: string;
    status: 'active' | 'disconnected';
    /** Leer, wenn Discord gerade nicht antwortet. */
    roles: { id: string; name: string; assignable: boolean }[] | null;
    mappings: { tier_id: string; role_id: string; role_name: string; failed: boolean }[];
    member_count: number;
  } | null;
}
export interface MyDiscord {
  account: { name: string } | null;
  items: {
    creator: { handle: string; name: string; avatar: ApiImage | null };
    server: string;
    joined: boolean;
  }[];
}
export interface ModerationTarget {
  title: string;
  status: string;
  url: string | null;
  creator_name: string | null;
}
export interface AdminReport {
  id: string;
  target_type: ReportTarget;
  target: ModerationTarget | null;
  category: ReportCategory;
  description: string | null;
  copyright_claim: {
    rights_holder: string;
    work_description: string;
    original_url?: string;
    signature: string;
  } | null;
  reporter_email: string | null;
  status: 'open' | 'in_review' | 'actioned' | 'dismissed';
  assigned_to: string | null;
  due_at: string;
  created_at: string;
}
export interface ModerationAction {
  id: string;
  target_type: ActionTarget;
  target: ModerationTarget | null;
  action: ModerationKind;
  reason: string;
  created_at: string;
  lifted: boolean;
  lifted_at: string | null;
  lift_reason: string | null;
}
export interface AdminReportDetail {
  report: AdminReport;
  text: string | null;
  media: { id: string; kind: MediaItem['kind']; title: string; status: string }[];
  other_reports: number;
  actions: ModerationAction[];
  options: { target_type: ActionTarget; target_id: string; action: ModerationKind; active: boolean }[];
}
/** Ein Konto in der Verwaltung (A-12). */
export interface AdminUser {
  id: string;
  email: string;
  display_name: string | null;
  status: 'active' | 'suspended';
  is_guest: boolean;
  email_verified: boolean;
  role: 'admin' | 'moderator' | null;
  avatar: ApiImage | null;
  creator: Pick<Creator, 'id' | 'handle' | 'name' | 'status'> | null;
  deletion: DeletionState['request'];
  last_seen_at: string | null;
  created_at: string;
}
export interface AdminUserDetail {
  user: AdminUser;
  own: boolean;
  locale: string;
  country: string | null;
  birth_date: string | null;
  birth_date_locked: boolean;
  mfa_enabled: boolean;
  sessions: number;
  memberships: number;
  orders: number;
  actions: ModerationAction[];
}
export interface AdminCreator {
  id: string;
  handle: string;
  name: string;
  avatar: ApiImage | null;
  cover: ApiImage | null;
  status: Creator['status'];
  review_status: ReviewStatus;
  identity_status: PayoutAccount['status'];
  payouts_held: boolean;
  waiting: Money[];
  is_minor: boolean;
  plan: string;
  created_at: string;
}
export interface AdminCreatorDetail {
  sent_transfers?: Money[];
  creator: AdminCreator;
  owner_user_id: string;
  own: boolean;
  url: string;
  bio: string | null;
  published_at: string | null;
  guardian_consent_status: GuardianStatus;
  country: string | null;
  requirements_due: number;
  verified_at: string | null;
  reviewed_at: string | null;
  reviewed_by_name: string | null;
  review_reason: string | null;
  counts: { posts: number; tiers: number; products: number; open_reports: number };
  posts: { id: string; title: string; url: string; published_at: string | null }[];
  actions: ModerationAction[];
}
export interface SupportSession {
  id: string;
  subject_user_id: string;
  expires_at: string;
}
/** Nur was die Support-Ansicht zeigt. */
export interface SupportAccount {
  session: SupportSession;
  account_status: string;
  is_guest: boolean;
  created_at: string;
  last_seen_at: string | null;
  user: User & { email_verified: boolean; country: string | null };
  creator: (Creator & { plan: string }) | null;
  subscriptions: {
    id: string;
    creator: { name: string };
    tier: { name: string };
    price: Price;
    status: string;
    current_period_end: string | null;
    cancel_at_period_end: boolean;
  }[];
  orders: {
    id: string;
    creator: { name: string };
    items: { label: string }[];
    total: Money;
    status: string;
    paid_at: string | null;
  }[];
  payments: {
    id: string;
    creator: { name: string } | null;
    label: string;
    amount: Money;
    status: string;
    method: string;
    paid_at: string | null;
    receipt_number: string | null;
  }[];
  emails: { id: string; kind: string; status: string; created_at: string }[];
  email_suppressed: boolean;
}
export interface ContentScan {
  id: string;
  media_id: string | null;
  kind: 'virus' | 'prohibited_content' | 'manual_sample';
  result: 'pending' | 'clean' | 'flagged' | 'error';
  checks: { kind: 'virus' | 'prohibited_content'; result: 'clean' | 'flagged' | 'error' }[];
  preview_url: string | null;
  media: { kind: MediaItem['kind']; purpose: string; file_name: string; status: string } | null;
  creator_id: string | null;
  creator_name: string | null;
  created_at: string;
}
export interface RiskPayment {
  payment: StudioPayment;
  creator_id: string;
  creator_name: string;
  receipt_number: string | null;
  stripe_url: string | null;
  risk_level: 'normal' | 'elevated' | 'highest' | null;
  dispute: {
    id: string;
    status: 'needs_response' | 'under_review' | 'won' | 'lost';
    amount: Money;
    reason: string | null;
    evidence_due_at: string | null;
  } | null;
  refunds: {
    id: string;
    amount: Money;
    reason: string;
    status: 'pending' | 'succeeded' | 'failed';
    created_at: string;
  }[];
}
/** Zahlung eines Creators für seinen Tarif; steht in derselben Liste. */
export interface PlanPayment {
  id: string;
  plan: Exclude<PlanCode, 'standard'>;
  creator_id: string;
  creator_name: string;
  amount: Money;
  refunded_minor: number;
  status: 'succeeded' | 'partially_refunded' | 'refunded' | 'disputed';
  paid_at: string;
  stripe_url: string;
}
export interface PlatformMetrics {
  from: string;
  to: string;
  volume: Money[];
  platform_revenue: Money[];
  active_creators: number;
  creators_online: number;
  creators_with_payout: number;
  onboarding: { step: number; entered: number; completed: number; drop_off_bps: number }[];
  median_seconds_to_draft: number | null;
  series: AnalyticsSummary['series'];
}
export interface FeatureFlag {
  key: Flag;
  description: string;
  enabled: boolean;
}
export interface FeeRule {
  id: string;
  plan: PlanCode;
  item_kind: (typeof FEE_KINDS)[number];
  fee_bps: number;
  creator_id: string | null;
  creator_name: string | null;
  valid_from: string;
}
export interface SystemMessage {
  id: string;
  audience: (typeof MESSAGE_AUDIENCES)[number];
  severity: (typeof MESSAGE_SEVERITIES)[number];
  body: string;
  starts_at: string;
  ends_at: string | null;
}
export interface AuditEntry {
  id: string;
  actor_name: string | null;
  action: string;
  target_type: string;
  target_id: string | null;
  details: {
    reason?: string;
    note?: string;
    title?: string | null;
    role?: 'admin' | 'moderator' | null;
    fields?: (keyof Messages['accounts']['fields'])[];
    plan?: FeeRule['plan'];
    item_kind?: FeeRule['item_kind'];
    fee_bps?: number;
    previous_bps?: number | null;
    amount_minor?: number;
    currency?: string;
    refund_reason?: keyof Messages['payments']['refundReasons'];
  };
  created_at: string;
}

/** Kurzlink mit Ergebnis (W-3). */
export interface TrackingLink {
  id: string;
  code: string;
  url: string;
  label: string;
  target_title?: string;
  target_path: string;
  utm_source: string | null;
  utm_medium: string | null;
  utm_campaign: string | null;
  clicks: number;
  purchases: number;
  revenue: Money[];
}

/** Verschenkte Mitgliedschaft (E-10). */
export interface Gift {
  code: string;
  creator: PublicPage['creator'];
  kind: 'tier' | 'post';
  name: string;
  benefits: string[];
  /** Nur bei Mitgliedschaften. */
  months: number | null;
  /** Nur bei einem Beitrag zum Leihen. */
  access_hours: RentalHours | null;
  target_path: string | null;
  sender_name: string | null;
  message: string | null;
  status: 'open' | 'redeemed' | 'unavailable';
  mine: boolean;
  starts_at: string | null;
  ends_at: string | null;
}

/** Rabattcode oder Aktion ohne Code, mit Ergebnis (E-10). */
export type PromoGroups = Record<Exclude<PromoTarget, 'all' | 'pass'>, { id: string; name: string }[]> & {
  pass: { id: string; hours: number }[];
};
export interface PromoCode {
  id: string;
  code: string | null;
  name: string | null;
  percent: number;
  months: number;
  applies_to: PromoTarget;
  pass_hours: number | null;
  target_label: string | null;
  starts_at: string;
  ends_at: string | null;
  max_redemptions: number | null;
  status: 'scheduled' | 'active' | 'ended' | 'used_up';
  redemptions: number;
  revenue: Money[];
  url: string;
}

/** Eigene Domain (S-2). */
export interface Domain {
  id: string;
  hostname: string;
  status: 'pending_dns' | 'issuing_certificate' | 'active' | 'failed';
  dns_records: { type: 'A' | 'CNAME' | 'TXT'; name: string; value: string }[];
  failure_reason: DomainProblem | null;
  is_primary: boolean;
  activated_at: string | null;
}

/** Creator wirbt Creator (W-2). */
export interface Referral {
  code: string;
  url: string;
  share_bps: number;
  referred_count: number;
  earned: Money[];
  conversions: { creator_name: string | null; starts_at: string; ends_at: string; earned: Money[] }[];
}

/** Was Fans für Empfehlungen bekommen (W-4). */
export interface FanReferralProgram {
  enabled: boolean;
  reward_kind: RewardKind;
  credit: Money | null;
  /** Währung, in der ein neues Guthaben gilt. */
  currency: string;
  waiting_count: number;
  rewarded_count: number;
}
export interface FanReferral {
  creator: Pick<RecommendedCreator, 'name' | 'handle' | 'avatar'>;
  /** Fehlt, wenn das Programm aus ist oder die Person nicht mehr folgt. */
  url: string | null;
  reward_kind: RewardKind | null;
  credit: Money | null;
  waiting_count: number;
  rewarded_count: number;
  /** Fällige Freimonate, denen eine laufende Mitgliedschaft fehlt. */
  held_months: number;
  balance: Money[];
}
/** Gegenseitige Empfehlung (W-5). */
export interface Recommendation {
  id: string;
  status: 'pending' | 'active';
  direction: 'sent' | 'received';
  partner: RecommendedCreator;
  note: string | null;
  partner_note: string | null;
  created_at: string;
}

/** Anteil am Umsatz, den eine Seite einer anderen gibt (P-1, P-3). */
export interface Split {
  id: string;
  direction: 'given' | 'received';
  status: 'invited' | 'expired' | 'active' | 'declined' | 'ended';
  scope: SplitScope;
  kinds: SplitKind[];
  target: { id: string; title: string | null } | null;
  role: string | null;
  share_bps: number;
  partner: CollabPartner | null;
  email: string | null;
  invited_at: string;
  expires_at: string | null;
  accepted_at: string | null;
}
export interface MySplits {
  has_page: boolean;
  payout_ready: boolean;
  items: Split[];
}
/** Einladung zu einem Gast-Beitrag und was daraus wurde (P-4). */
export interface GuestPost {
  id: string;
  /** `removed`: Die andere Seite hat den Beitrag gelöscht. */
  status: 'invited' | 'submitted' | 'published' | 'removed' | 'declined' | 'ended';
  share_bps: number;
  topic: string | null;
  note: string | null;
  partner: CollabPartner;
  /** Für den Gast sein eigener Beitrag, sonst die Kopie auf der Seite. */
  post: { id: string; title: string; url: string | null } | null;
  invited_at: string;
  submitted_at: string | null;
}
/** Erhaltener Anteil an einer Zahlung. */
export interface SplitShare extends Pick<StudioPayment, 'id' | 'paid_at' | 'kind' | 'label' | 'currency'> {
  creator_name: string;
  role: string | null;
  amount_minor: number;
  returned_minor: number;
  transfer_status: StudioPayment['transfer_status'];
}

/** Aktionsseite im Studio (W-6). */
/** Finanzierungsziel, wie Fans es sehen (E-11). */
export interface PublicGoal {
  id: string;
  title: string;
  text: string;
  currency: string;
  target_minor: number;
  raised_minor: number;
  supporters: number;
  counts: GoalCounts;
  ends_at: string | null;
  state: 'running' | 'ended';
}
export interface Goal extends PublicGoal {
  starts_at: string;
  closed_at: string | null;
}

export interface Campaign {
  id: string;
  slug: string;
  title: string;
  text: string;
  image: ApiImage | null;
  starts_at: string;
  ends_at: string | null;
  state: CampaignState;
  status: 'draft' | 'published';
  offer: { kind: 'tier' | 'product' | 'post'; id: string; name: string; for_sale: boolean };
  waitlist_count: number;
  notified_at: string | null;
}
/** Was alle davon sehen. Das Angebot fehlt, solange es nicht zu kaufen ist. */
export interface CampaignView extends Pick<
  Campaign,
  'id' | 'slug' | 'title' | 'text' | 'image' | 'starts_at' | 'ends_at' | 'state'
> {
  offer: {
    kind: Campaign['offer']['kind'];
    id: string;
    name: string;
    path: string | null;
    prices: Price[];
  } | null;
  on_waitlist: boolean;
}

/** Umzug von Patreon (W-1), Schema `Import`. */
export interface Migration {
  id: string;
  status: 'uploaded' | 'parsing' | 'needs_mapping' | 'ready' | 'inviting' | 'done' | 'failed';
  tiers: {
    id: string;
    name: string;
    amount_minor: number | null;
    currency: string | null;
    member_count: number;
    tier_id: string | null;
  }[];
  member_count: number;
  invitable_count: number;
  invited_count: number;
  joined_count: number;
  discount_percent: number | null;
  discount_months: number | null;
}
export interface ImportMember {
  id: string;
  email: string;
  name: string | null;
  import_tier_id: string | null;
  invited_at: string | null;
  opened_at: string | null;
  joined: boolean;
  queued: boolean;
  unsubscribed: boolean;
}
/** Persönliche Einladung, Schema `Invite`. */
export interface ImportInvitation {
  kind: 'patreon' | 'win_back';
  creator: PublicPage['creator'];
  tier: Tier | null;
  percent_off: number | null;
  duration_months: number | null;
  email_hint: string;
}

export interface Message {
  seal?: string | null;
  sender?: import('@aera/core/group-seal').PublicPart | null;
  reply_to_id?: string | null;
  file_seal?: string | null;
  file_count?: number;
  privateFiles?: import('@aera/core/group-seal').SecretFile[];
  locked?: boolean;
  id: string;
  conversation_id: string;
  from_creator: boolean;
  /** Teammitglied, das für den Creator schrieb; nur auf dessen Seite gesetzt. */
  sent_by: string | null;
  /** Von einer Automation verschickt (B-8). */
  automatic: boolean;
  body: string | null;
  /** `preparing` wartet auf ein Video, bei `failed` liess es sich nicht umwandeln. Beides sieht nur, wer schreibt. */
  status: 'sent' | 'preparing' | 'failed';
  /** `media` fehlt, solange der Fan den Anhang nicht freigeschaltet hat (D-3). */
  attachments: {
    kind: MediaItem['kind'];
    locked: boolean;
    media: MediaItem | null;
    blurred: { url: string } | null;
  }[];
  unlock: { id: string; price: Money; unlocked: boolean } | null;
  /** Bezahlte Nachricht eines Fans (D-2). */
  paid: { amount: Money; status: 'awaiting_reply' | 'answered' | 'refunded'; reply_due_at: string } | null;
  /** Je Person höchstens eine. */
  reactions: {
    emoji: string;
    from_creator: boolean;
    seal?: string | null;
    sender?: import('@aera/core/group-seal').PublicPart | null;
  }[];
  /** Aus einer Rundnachricht. Das erfährt nur der Creator (D-5). */
  broadcast: boolean;
  created_at: string;
}
export interface Broadcast {
  id: string;
  body: string | null;
  filter: MemberFilter;
  attachments: MediaItem[];
  unlock_price: Money | null;
  send_as_email: boolean;
  status: 'scheduled' | 'sending' | 'sent' | 'failed';
  send_at: string;
  sent_at: string | null;
  created_at: string;
  stats: { recipients: number; read: number; sales: number; revenue: Money | null };
}
/** Angebot für einen Video-Call, wie Fans es sehen (D-7). */
export interface CallOffer {
  id: string;
  title: string;
  description: string | null;
  minutes: number;
  prices: Money[];
}
export interface CallType extends CallOffer {
  status: 'draft' | 'published';
}
export interface CallSlots {
  slots: string[];
  cancel_hours: number;
}
export interface CallHours {
  weekday: number;
  from: string;
  to: string;
}
export interface CallSettings {
  hours: CallHours[];
  gap_minutes: number;
  notice_hours: number;
  ahead_days: number;
  cancel_hours: number;
  away_from: string | null;
  away_until: string | null;
  time_zone: string;
  feed_active: boolean;
  calendar: { host: string; status: 'pending' | 'ok' | 'failed'; synced_at: string | null } | null;
}
export interface Call {
  id: string;
  creator: PublicPage['creator'];
  /** Nur für den Creator. */
  fan: { user_id: string; display_name: string | null } | null;
  title: string;
  topic: string | null;
  minutes: number;
  starts_at: string;
  ends_at: string;
  room_opens_at: string;
  room_closes_at: string;
  price: Money;
  status: 'booked' | 'completed' | 'missed' | 'canceled' | 'refunded';
  canceled_by: 'creator' | 'fan' | null;
  note: string | null;
  free_until: string;
  move_asked: boolean;
  can_cancel: boolean;
  can_move: boolean;
  created_at: string;
  closed_at: string | null;
}
/** Gruppen-Session, wie Fans sie auf der Seite sehen (D-8). */
export interface GroupOffer extends CallOffer {
  starts_at: string;
  seats: number;
  seats_left: number;
  cancel_hours: number;
}
export interface GroupSession extends GroupOffer {
  creator: PublicPage['creator'];
  side: CallSide;
  ends_at: string;
  room_opens_at: string;
  room_closes_at: string;
  status: 'draft' | 'published' | 'completed' | 'missed' | 'canceled';
  note: string | null;
  /** Eigener Platz, nur für Fans. */
  seat: {
    id: string;
    status: Call['status'];
    canceled_by: 'creator' | 'fan' | null;
    price: Money;
    free_until: string;
    can_leave: boolean;
  } | null;
}
export interface GroupSeat {
  id: string;
  fan: { user_id: string; display_name: string | null };
  status: Call['status'];
  joined: boolean;
  booked_at: string | null;
}
export interface GroupRoom {
  /** Eigene Kennung im Raum. */
  me: string;
  ice_servers: RTCIceServer[];
}
export interface CallRoom {
  side: CallSide;
  ice_servers: RTCIceServer[];
}

/** Angebot für Wunsch-Anfragen, wie Fans es sehen (D-6). */
export interface RequestOffer {
  id: string;
  kind: RequestKind;
  title: string;
  description: string | null;
  delivery_days: number;
  fields: RequestField[];
  prices: Money[];
}
export interface RequestType extends RequestOffer {
  status: 'draft' | 'published';
}
export interface WishRequest {
  id: string;
  creator: PublicPage['creator'];
  /** Nur für den Creator. */
  fan: { user_id: string; display_name: string | null } | null;
  kind: RequestKind;
  title: string;
  answers: RequestAnswer[];
  price: Money;
  status: 'open' | 'accepted' | 'delivering' | 'delivered' | 'declined' | 'canceled' | 'expired' | 'refunded';
  decide_by: string | null;
  due_at: string | null;
  /** Begründung der Absage. */
  note: string | null;
  conversation_id: string;
  created_at: string;
  closed_at: string | null;
}
export interface Conversation {
  id: string;
  creator: PublicPage['creator'];
  /** Leer, wenn der Fan keinen Namen angegeben hat. */
  fan_name: string;
  /** Nur in der Ansicht des Creators. */
  fan_avatar: MemberImage | null;
  last_message: Message | null;
  unread: boolean;
  blocked: boolean;
  /** Frist der dringendsten bezahlten Nachricht ohne Antwort. */
  next_reply_due_at: string | null;
  /** Bis wann das Gegenüber gelesen hat. */
  seen_at: string | null;
}
/** Angaben zum Fan neben dem Gespräch. */
export interface ConversationFan {
  user_id: string;
  name: string | null;
  avatar: MemberImage | null;
  email: string | null;
  /** Null: folgt nicht und ist nicht Mitglied. */
  status: MemberStatus | null;
  tier_name: string | null;
  member_since: string | null;
  months: number;
  total_spent: Money[];
  purchases: number;
  note_count: number;
}
export interface ContactOptions {
  /** Dateien gehen, sobald der Creator geantwortet hat. */
  can_attach: boolean;
  can_write_free: boolean;
  needs: 'follow' | 'membership' | null;
  conversation_id: string | null;
  paid_messages_enabled: boolean;
  prices: Money[];
  reply_deadline_days: number;
}
export interface InboxSettings {
  who_can_write: WhoCanWrite;
  paid_messages_enabled: boolean;
  reply_deadline_days: number;
  prices: Money[];
}
export interface MessageTemplate {
  id: string;
  kind: 'template' | 'quick_reply';
  title: string;
  body: string;
  position: number;
}

/** Automatische Nachrichten an neue Mitglieder (B-8). */
export interface WelcomeFlow {
  enabled: boolean;
  messages: { delay_hours: number; text: string }[];
}

/** Schritt einer Automation (ST-8). */
export type AutomationStep = { delay_hours: number } & (
  | { type: 'message'; text: string }
  | {
      type: 'access';
      resource_type: 'tier' | 'post' | 'product';
      resource_id: string;
      /** `null` gilt unbefristet. */
      days: number | null;
    }
);
export interface AutomationInput {
  name: string;
  trigger: Trigger;
  tier_ids: string[];
  item_ids: string[];
  once: boolean;
  enabled: boolean;
  steps: AutomationStep[];
}
export interface Automation extends AutomationInput {
  id: string;
  runs: { done: number; waiting: number; failed: number };
  created_at: string;
}

/** Vorlage eines Alerts je Ereignis (SW-1). */
export interface AlertRule {
  event: AlertEventKind;
  enabled: boolean;
  message_template: string;
  sound_media_id: string | null;
  image_media_id: string | null;
  duration_ms: number;
  min_amounts: Money[];
  /** Untergrenze für verschenkte Abos und für Bits und Kicks. */
  min_count: number;
}
export interface AlertWidget {
  id: string;
  name: string;
  design: AlertDesign;
  rules: AlertRule[];
  last_shown_at: string | null;
  connected: boolean;
}
export interface AlertEvent {
  id: string;
  event: AlertEventKind;
  display_name: string;
  amount: Money | null;
  /** Bei Ereignissen eines verknüpften Kanals (SA-3). */
  platform: Platform | null;
  quantity: number | null;
  message: string | null;
  created_at: string;
}

/** Overlay mit den letzten Unterstützern oder der Bestenliste (SW-2). */
export interface OverlayWidget {
  id: string;
  kind: OverlayKind;
  name: string;
  item_count: number;
  period: OverlayPeriod;
  design: OverlayDesign;
  created_at: string;
}
/** Bezahlte Nachricht, die auf die Freigabe für den Stream wartet (SW-3). */
export interface PendingStreamMessage {
  id: string;
  display_name: string;
  message: string;
  amount: Money;
  created_at: string;
}
export interface StreamMessages {
  settings: { approval: boolean; read_aloud: boolean; min_amounts: Money[]; moderator_link: boolean };
  pending: PendingStreamMessage[];
}

/** Zahlungsart im Konto. */
export interface PaymentMethod extends SavedMethod {
  wallet: 'apple_pay' | 'google_pay' | null;
  currency: string;
  exp_month: number | null;
  exp_year: number | null;
  is_default: boolean;
}
export interface Subscription {
  id: string;
  creator: PublicPage['creator'];
  tier: Tier;
  price: Price;
  status: 'active' | 'past_due' | 'paused' | 'canceled';
  current_period_end: string | null;
  trial_ends_at: string | null;
  resumes_at: string | null;
  cancel_at_period_end: boolean;
  /** Vorgemerkter Wechsel zur nächsten Abbuchung. */
  pending_tier_name: string | null;
  pending_price: Price | null;
  discount: { percent_off: number; ends_at: string } | null;
  payment_method: SavedMethod | null;
  /** Günstigerer Jahrespreis derselben Stufe, nach zwei bezahlten Monaten. */
  annual_offer: { price_id: string; saving: Money } | null;
  /** Abzeichen für die Treue. */
  badges: string[];
  /** Bis dahin bleibt der Zugang trotz offener Zahlung. */
  grace_ends_at: string | null;
}
export interface ChangePreview {
  due_now: Money;
  effective_at: string;
  new_amount: Money;
}
/** Belohnung für so viele Monate Mitgliedschaft (B-5). */
export interface LoyaltyRule {
  id: string;
  months: number;
  message: string | null;
  reward: {
    type: LoyaltyReward;
    badge?: string;
    post_id?: string;
    product_id?: string;
    percent?: number;
    months?: number;
  };
  title: string | null;
  granted: number;
}
/** Angebot an frühere Mitglieder, so viele Tage nach dem Ende. */
export interface WinBackStep {
  days: number;
  percent: number;
  months: number;
}
/** Angebote, die Mitglieder automatisch bekommen. */
export interface RetentionOffers {
  annual: boolean;
}
export interface RetentionOffer {
  feedback_id: string;
  kind: 'pause' | 'lower_tier' | 'discount' | 'annual' | null;
  tier_id: string | null;
  price_id: string | null;
  percent_off: number | null;
  duration_months: number | null;
}
export interface Payment {
  id: string;
  creator: PublicPage['creator'] | null;
  label: string;
  amount: Money;
  status: 'processing' | 'succeeded' | 'failed' | 'partially_refunded' | 'refunded' | 'disputed';
  method: 'card' | 'apple_pay' | 'google_pay' | 'twint' | 'sepa_debit';
  paid_at: string | null;
  receipt_number: string | null;
  /** Code, falls die Zahlung ein Geschenk war. */
  gift_code: string | null;
}

export interface Member {
  user_id: string;
  name: string | null;
  avatar: MemberImage | null;
  /** Fehlt bei Followern, die E-Mails nicht zugestimmt haben. */
  email: string | null;
  tier_id: string | null;
  status: MemberStatus;
  member_since: string;
  months: number;
  /** Seltener da als früher. */
  at_risk: boolean;
  total_spent: Money[];
  note_count: number;
}
export interface MemberNote {
  id: string;
  body: string;
  created_at: string;
}
export interface MemberAccess {
  id: string;
  resource_type: 'tier' | 'post' | 'product' | 'pass';
  resource_id: string;
  title: string;
  source_type: 'subscription' | 'order' | 'gift' | 'loyalty' | 'manual';
  ends_at: string | null;
}
export interface StudioPayment {
  id: string;
  paid_at: string | null;
  kind:
    | 'subscription'
    | 'post'
    | 'product'
    | 'tip'
    | 'wish'
    | 'paid_message'
    | 'message_unlock'
    | 'request'
    | 'booking'
    | 'group_session'
    | 'gift'
    | 'bundle'
    | 'pass'
    | 'question'
    | 'course';
  label: string;
  fan_name: string | null;
  currency: string;
  gross_minor: number;
  tax_minor: number;
  processing_fee_minor: number | null;
  platform_fee_minor: number | null;
  platform_fee_bps: number | null;
  creator_net_minor: number | null;
  refunded_minor: number;
  refund_pending_minor: number;
  /** Betrag der neusten Erstattung, falls sie nicht geklappt hat. */
  refund_failed_minor: number;
  creator_returned_minor: number;
  /** Was davon an andere Seiten geht (P-1, P-3). */
  shared_minor: number;
  status: 'processing' | 'succeeded' | 'failed' | 'partially_refunded' | 'refunded' | 'disputed';
  transfer_status:
    'scheduled' | 'awaiting_delivery' | 'held' | 'sent' | 'reversed' | 'failed' | 'canceled' | null;
  transfer_release_at: string | null;
}
export interface MemberDetail {
  member: Member;
  notes: MemberNote[];
  payments: StudioPayment[];
  events: { type: string; occurred_at: string }[];
  access: MemberAccess[];
  badges: string[];
}
export interface Segment {
  id: string;
  name: string;
  filter: MemberFilter;
  member_count: number;
}

export interface Balance {
  /** Null, wenn Stripe gerade nicht antwortet. */
  available: Money[] | null;
  pending: Money[];
  held: Money[];
  next_release_at: string | null;
}
/** Abrechnung eines Monats in einer Währung. */
export interface Statement {
  id: string;
  period_start: string;
  currency: Money['currency'];
  totals: {
    net_minor: number;
    returned_net_minor: number;
    referral_minor: number;
    /** Fehlt in Abrechnungen von früher. */
    shared_minor?: number;
    received_minor?: number;
  };
}
export interface BankPayout {
  id: string;
  amount: Money;
  status: 'pending' | 'in_transit' | 'paid' | 'failed' | 'canceled';
  arrival_date: string | null;
}

export interface NamedMoney {
  key: string;
  label: string;
  amount: Money[];
}
export interface NamedCount {
  key: string;
  count: number;
}
export interface AnalyticsSummary {
  from: string;
  to: string;
  mrr: Money[];
  churn_bps: number | null;
  new_members: number;
  canceled_members: number;
  recovered_payments: number;
  recovered_amount: Money[];
  recovery_rate_bps: number | null;
  revenue_by_kind: NamedMoney[];
  revenue_by_source: NamedMoney[];
  visits_by_source: NamedCount[];
  top_posts: NamedMoney[];
  cancellation_reasons: NamedCount[];
  series: { day: string; metric: string; value: number; currency: string | null }[];
}
/** Mitglieder mit demselben Eintrittsmonat (ST-7). */
export interface Cohort {
  month: string;
  members: number;
  /** Wer 1, 2, 3 … Monate nach dem Eintritt noch Mitglied war. */
  retained: number[];
  revenue: Money[];
}
export interface PostStats {
  views: number;
  preview_views: number;
  purchases: number;
  conversion_bps: number | null;
  revenue: Money[];
  sources: { source: string; views: number; purchases: number }[];
}

export interface Export {
  id: string;
  kind: string;
  status: 'queued' | 'running' | 'ready' | 'failed' | 'expired';
  expires_at: string | null;
  created_at: string;
}
/** Kasse. */
export interface SavedMethod {
  id: string;
  type: 'card' | 'twint' | 'sepa_debit';
  brand: string | null;
  last4: string | null;
}
export interface CheckoutQuote {
  delivery?: {
    method: string;
    postage: number;
    lines: { qty: number; name: string; label: string; amount: number }[];
  };
  item_label: string;
  total: Money;
  discount: Money | null;
  discount_months: number | null;
  /** Guthaben, das der Kauf verbraucht; in `total` schon abgezogen. */
  credit: Money | null;
  credit_balance: Money | null;
  promo_code: string | null;
  gift_code_id: string | null;
  sale: { name: string; ends_at: string | null } | null;
  /** Miete in Stunden ab der Zahlung. */
  access_hours: RentalHours | PassHours | null;
  trial: { days: number; ends_at: string; then: Money } | null;
  /** Satz der enthaltenen MWST; null ohne MWST. */
  tax_rate_bps: number | null;
  prices: Price[];
  legal_name: string | null;
  legal_address: string | null;
  buyer: { email: string; age_confirmed: boolean } | null;
  saved_methods: SavedMethod[];
}
export interface Checkout {
  checkout_token: string;
  client_secret: string | null;
  total: Money;
}
export interface CheckoutStatus {
  shipping?: boolean;
  status: 'processing' | 'paid' | 'failed' | 'expired';
  kind:
    | 'tier'
    | 'post'
    | 'product'
    | 'tip'
    | 'wish'
    | 'paid_message'
    | 'message_unlock'
    | 'request'
    | 'booking'
    | 'group_session'
    | 'gift'
    | 'bundle'
    | 'pass'
    | 'question'
    | 'course';
  has_access: boolean;
  /** Code eines gekauften Geschenks. */
  gift_code: string | null;
  access_by_email: boolean;
}

export interface ServerStatus {
  warnings: ServerWarning[];
  report: ServerReport | null;
  workers: number;
  queues: { name: QueueName; waiting: number; active: number; failed: number }[];
  payment_issues?: { reference: string; kind: string; since: string }[];
  failed_jobs: { queue: QueueName; name: string; failed_at: string }[];
}

/** Video, in dem sich nach Highlights suchen lässt. */
export interface HighlightSource {
  id: string;
  title: string;
  duration_ms: number;
  poster: ApiImage | null;
  created_at: string;
}
export interface HighlightRun {
  id: string;
  source: HighlightSource;
  status: 'queued' | 'transcribing' | 'choosing' | 'ready' | 'failed';
  /** Das Video wird noch umgewandelt. */
  converting: boolean;
  error: 'no_speech' | 'no_highlights' | 'interrupted' | null;
  progress: Conversion | null;
  clip_count: number;
  created_at: string;
}
export interface HighlightOverview {
  available: boolean;
  usage: {
    limit_minutes: number;
    used_minutes: number;
    resets_at: string;
    renewal: 'renews' | 'ends' | 'unpaid';
  };
  items: HighlightRun[];
}
export interface HighlightClip {
  id: string;
  title: string;
  reason: string;
  post_text: string;
  starts_at_ms: number;
  ends_at_ms: number;
  framing: Framing;
  focus: number;
  show_captions: boolean;
  show_link: boolean;
  captions: CaptionLine[];
  status: 'queued' | 'ready' | 'failed';
  revision: number;
  url: string | null;
}
export interface HighlightRunDetail extends HighlightRun {
  clips: HighlightClip[];
}
/** Auswertung der Foren (FO-20). */
export interface ForumAnalytics {
  from: string;
  to: string;
  active_members: number;
  new_threads: number;
  replies: number;
  asked: number;
  answered_bps: number | null;
  answer_seconds: number | null;
  /** Null, solange eine der Gruppen zu klein ist. */
  retention: Record<'active' | 'others', { members: number; stayed_bps: number }> | null;
  forums: { id: string; name: string; active_members: number; new_threads: number; replies: number }[];
  series: { day: string; active_members: number; new_threads: number; replies: number }[];
}
