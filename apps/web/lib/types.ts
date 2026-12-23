import type { ActionTarget, ModerationKind, ReportCategory, ReportTarget } from '@aera/core/moderation';
import type { TextBlock } from '@aera/core/rich-text';
import type { Feature } from '@aera/core/onboarding';
import type { PageFont, PageMode } from '@aera/core/theme';
import type {
  LinkSectionKind,
  PageEvent,
  PageLayout,
  PageLink,
  Question,
  SectionKind,
} from '@aera/core/page';
import type { DomainProblem } from '@aera/core/domain';

/** Auszug aus docs/spec/openapi.yaml. */
export type ColorMode = 'light' | 'dark' | 'auto';
export interface User {
  id: string;
  email: string;
  display_name: string | null;
  locale: 'de' | 'en';
  color_mode: ColorMode;
  time_zone: string;
  creator_id: string | null;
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
  media_id: string;
  url: string;
  width: number | null;
  height: number | null;
  alt: string | null;
}
export interface Offer {
  kind: 'tier' | 'tips' | 'skip';
  tier_name?: string;
  monthly_price?: { amount_minor: number; currency: string };
}
export type GuardianStatus = 'not_required' | 'required' | 'requested' | 'granted' | 'declined';
export interface Onboarding {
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
  id: string;
  handle: string;
  name: string;
  bio: string | null;
  avatar: ApiImage | null;
  cover: ApiImage | null;
  default_currency: string;
  status: 'draft' | 'published' | 'suspended';
  url: string;
  /** Startwerte für neue Beiträge; leer heisst: für alle. */
  post_defaults: Partial<SalesSettings>;
  preview_defaults: PreviewSettings;
}
export interface SalesSettings {
  access: { kind: string; tier_id?: string | null }[];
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
  'guardian_consent' | 'second_factor' | 'first_post' | 'tiers_ready' | 'payout_account' | 'publish_page';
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
  content: { title?: string; text?: string; items?: (Question | PageEvent)[] };
}
export interface SitePage {
  id: string;
  sections: Section[];
  seo_title: string | null;
  seo_description: string | null;
  og_image: ApiImage | null;
  updated_at: string;
}
export interface LinkSection {
  id?: string;
  kind: LinkSectionKind;
  is_visible: boolean;
  content: { items?: PageLink[] };
}
/** Kompakte Link-Seite (S-5). */
export type LinkPage = Omit<SitePage, 'sections'> & { sections: LinkSection[] };
export interface Price {
  /** Fehlt, solange der Preis erst eingegeben ist. */
  id?: string;
  currency: string;
  model: 'fixed' | 'pay_what_you_want';
  amount_minor: number;
  suggested_minor?: number | null;
  billing_interval: 'once' | 'month' | 'year';
}
export interface Tier {
  id: string;
  name: string;
  description: string | null;
  benefits: string[];
  status: 'draft' | 'published' | 'archived';
  prices: Price[];
}
export interface Product {
  id: string;
  kind: 'file' | 'file_bundle' | 'license_key';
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
  file_count: number;
  file_types: string[];
  total_bytes: number;
  sold_out: boolean;
  owned: boolean;
}
export interface ProductDelivery extends Pick<Product, 'id' | 'kind' | 'name' | 'description' | 'cover'> {
  creator: { name: string; handle: string };
  files: MediaItem[];
  license_keys: string[];
}
export interface MediaItem {
  id: string;
  kind: 'image' | 'video' | 'audio' | 'file';
  file_name: string;
  size_bytes: number;
  duration_ms: number | null;
  width: number | null;
  height: number | null;
  alt_text: string | null;
  /** Nur in Beiträgen: eigener Titel und Cover eines Audios. */
  title?: string | null;
  cover_media_id?: string | null;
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
  tags: string[];
  collection_ids: string[];
  locked_visibility: 'blurred' | 'title_only' | 'hidden';
  lock_message: string | null;
  send_as_email: boolean;
  preview_settings: PreviewSettings | null;
  access: { kind: 'public' | 'follower' | 'tier' | 'purchase'; tier_id: string | null }[];
}
export interface PostView {
  id: string;
  type: PostDraft['type'];
  title: string;
  slug: string;
  published_at: string;
  pinned: boolean;
  has_access: boolean;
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
    blurred_images: { media_id: string; blur?: PreviewSettings['blur'] }[];
    cover_media_id: string | null;
    /** Wie `blur` oben, für das Cover. */
    cover_blur?: PreviewSettings['blur'];
    placeholder_line_lengths: number[];
    hidden_media_count: number;
    duration_ms: number | null;
    files: { name: string | null; size_bytes: number | null }[];
    message: string | null;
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
  author: { name: string; avatar: ApiImage | null; is_creator: boolean };
  body: string;
  pinned: boolean;
  hidden: boolean;
  mine: boolean;
  reactions: ReactionCount[];
  created_at: string;
  edited: boolean;
}
export type CommentPage = Page<Comment> & {
  viewer: { role: 'visitor' | 'fan' | 'creator'; needs_name: boolean };
};
export type CreatorRef = Pick<Creator, 'id' | 'handle' | 'name' | 'avatar'>;
export interface LibraryItem {
  kind: 'post' | 'product';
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
}
export interface LibraryCreator extends CreatorRef {
  online: boolean;
  following: boolean;
  email_opt_in: boolean;
  /** Name der Stufe, falls eine Mitgliedschaft läuft. */
  membership: string | null;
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
}
export interface Money {
  amount_minor: number;
  currency: string;
}
export interface StudioHome {
  revenue_today: Money[];
  revenue_month: Money[];
  new_members_month: number;
  new_followers_month: number;
  tasks: { kind: string; title: string; target_path: string }[];
}
export interface Theme {
  accent_color: string;
  /** Eigener Hintergrund. Ohne ihn gelten die Farben für hell und dunkel. */
  background_color: string | null;
  /** Nur mit eigenem Hintergrund; null wählt die Schrift passend dazu. */
  text_color: string | null;
  font: PageFont;
  logo: ApiImage | null;
  mode: PageMode;
  layout: PageLayout;
}
export interface PublicPage {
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
  tips_enabled: boolean;
  show_platform_badge: boolean;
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
export interface AuditEntry {
  id: string;
  actor_name: string | null;
  action: string;
  target_type: string;
  details: { reason?: string; note?: string; title?: string | null; role?: string };
  created_at: string;
}

/** Kurzlink mit Ergebnis (W-3). */
export interface TrackingLink {
  id: string;
  code: string;
  url: string;
  label: string;
  target_path: string;
  utm_source: string | null;
  utm_medium: string | null;
  utm_campaign: string | null;
  clicks: number;
  purchases: number;
  revenue: Money[];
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
  creator: PublicPage['creator'];
  tier: Tier | null;
  percent_off: number | null;
  duration_months: number | null;
  email_hint: string;
}

/** Zahlungsart im Konto. */
export interface PaymentMethod extends SavedMethod {
  wallet: 'apple_pay' | 'google_pay' | null;
  currency: string;
  exp_month: number | null;
  exp_year: number | null;
  is_default: boolean;
}

/** Kasse. */
export interface SavedMethod {
  id: string;
  type: 'card' | 'twint' | 'sepa_debit';
  brand: string | null;
  last4: string | null;
}
export interface CheckoutQuote {
  item_label: string;
  total: Money;
  discount: Money | null;
  discount_months: number | null;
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
  status: 'processing' | 'paid' | 'failed' | 'expired';
  kind: 'tier' | 'post' | 'product' | 'tip';
  has_access: boolean;
  access_by_email: boolean;
}
