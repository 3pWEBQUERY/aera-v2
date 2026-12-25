-- Creator-Plattform: Datenbankschema Stufe 1 (PostgreSQL 16 oder neuer)
-- Abgeleitet aus PRD-v2.md. Kennungen in eckigen Klammern verweisen auf Anforderungen im PRD.
-- Grundsätze: UUID v7, Zeiten in UTC (timestamptz), Geld als Ganzzahl in der kleinsten Einheit plus Währung,
-- creator_id auf jeder Tabelle mit Creator-Daten, Kontobuch und Audit-Protokoll nur ergänzbar.

create extension if not exists citext;
create extension if not exists pg_trgm;

create function uuid_v7() returns uuid language sql volatile as $$
  select encode(
    set_bit(set_bit(
      overlay(uuid_send(gen_random_uuid())
        placing substring(int8send((extract(epoch from clock_timestamp()) * 1000)::bigint) from 3)
        from 1 for 6),
      52, 1), 53, 1), 'hex')::uuid
$$;

create domain currency_code as text check (value in ('CHF', 'EUR', 'USD'));
create domain bps as integer check (value between 0 and 10000);

-- ───────────────────────────── Konten ─────────────────────────────

create table users (
  id uuid primary key default uuid_v7(),
  email citext unique,
  email_verified_at timestamptz,
  is_guest boolean not null default false,
  display_name text,
  avatar_media_id uuid,
  birth_date date,
  age_confirmed_at timestamptz,
  locale text not null default 'de' check (locale in ('de', 'en', 'es', 'fr', 'it', 'nl', 'pt')),
  time_zone text not null default 'Europe/Zurich',
  country char(2),
  status text not null default 'active' check (status in ('active', 'suspended', 'deleted')),
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (status = 'deleted' or email is not null)
);
comment on table users is 'Ein Konto für alle Creator. Gäste sind Konten mit is_guest und ohne bestätigte E-Mail. [F-1, F-2, F-7, ON-1, ON-9]';

create table sessions (
  id uuid primary key default uuid_v7(),
  user_id uuid not null references users on delete cascade,
  token_hash bytea not null unique,
  mfa_verified_at timestamptz,
  ip inet,
  user_agent text,
  last_seen_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);
create index on sessions (user_id);
comment on table sessions is 'Sitzungen; das Cookie enthält das Token, die Datenbank nur dessen Hash. [F-1, ON-7]';

create table login_tokens (
  id uuid primary key default uuid_v7(),
  email citext not null,
  token_hash bytea not null unique,
  purpose text not null check (purpose in ('sign_in', 'verify_email', 'guest_access', 'guardian_consent', 'guardian_payout')),
  redirect_path text,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
create index on login_tokens (email, created_at);
comment on table login_tokens is 'Einmal-Links per E-Mail für Anmeldung, Gastzugang und Einwilligung. [F-1, F-2, ON-1, ON-9]';

create table oauth_accounts (
  id uuid primary key default uuid_v7(),
  user_id uuid not null references users on delete cascade,
  provider text not null check (provider in ('apple', 'google')),
  subject text not null,
  created_at timestamptz not null default now(),
  unique (provider, subject)
);
create index on oauth_accounts (user_id);
comment on table oauth_accounts is 'Anmeldung mit Apple oder Google. [F-1, ON-1]';

create table passkeys (
  id uuid primary key default uuid_v7(),
  user_id uuid not null references users on delete cascade,
  credential_id bytea not null unique,
  public_key bytea not null,
  sign_count bigint not null default 0,
  label text,
  last_used_at timestamptz,
  created_at timestamptz not null default now()
);
create index on passkeys (user_id);
comment on table passkeys is 'Passkeys für die Anmeldung; gelten zugleich als zweiter Faktor. [F-1]';

create table mfa_factors (
  id uuid primary key default uuid_v7(),
  user_id uuid not null references users on delete cascade,
  kind text not null check (kind in ('totp', 'recovery_codes')),
  secret_encrypted bytea not null,
  confirmed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (user_id, kind)
);
comment on table mfa_factors is 'Zweiter Faktor, Pflicht für Creator und Admins (PRD Abschnitt 12). [F-1, A-10]';

create table platform_roles (
  user_id uuid not null references users on delete cascade,
  role text not null check (role in ('moderator', 'admin')),
  granted_by uuid references users,
  created_at timestamptz not null default now(),
  primary key (user_id, role)
);
comment on table platform_roles is 'Rollen Plattform-Moderation und Plattform-Admin. [A-3, A-4, A-9]';

create table stripe_customers (
  user_id uuid not null references users,
  currency currency_code not null,
  stripe_customer_id text not null unique,
  created_at timestamptz not null default now(),
  primary key (user_id, currency)
);
comment on table stripe_customers is 'Ein Stripe-Kunde je Fan und Währung, weil ein Stripe-Kunde keine aktiven Abos in zwei Währungen haben kann. [F-3, E-7]';

create table payment_methods (
  id uuid primary key default uuid_v7(),
  user_id uuid not null references users,
  currency currency_code not null,
  type text not null check (type in ('card', 'twint', 'sepa_debit')),
  wallet text check (wallet in ('apple_pay', 'google_pay')),
  stripe_payment_method_id text not null unique,
  stripe_mandate_id text,
  brand text,
  last4 char(4),
  exp_month smallint,
  exp_year smallint,
  is_default boolean not null default false,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (user_id, currency) references stripe_customers (user_id, currency),
  check (type <> 'twint' or currency = 'CHF'),
  check (type <> 'sepa_debit' or currency = 'EUR')
);
create unique index payment_methods_one_twint on payment_methods (user_id) where type = 'twint' and revoked_at is null;
create unique index payment_methods_one_default on payment_methods (user_id, currency) where is_default and revoked_at is null;
comment on table payment_methods is 'Gespeicherte Zahlungsarten. Höchstens eine aktive TWINT-Ermächtigung je Fan, genutzt für alle Creator. [F-3, B-1]';

-- ───────────────────────────── Creator und Seite ─────────────────────────────

create table plans (
  code text primary key check (code in ('standard', 'pro')),
  monthly_price_minor bigint not null check (monthly_price_minor >= 0),
  currency currency_code not null default 'CHF',
  can_hide_badge boolean not null,
  team_roles boolean not null,
  public_api boolean not null,
  video_storage_minutes integer not null check (video_storage_minutes > 0),
  free_video_minutes_per_month integer not null check (free_video_minutes_per_month > 0),
  highlight_minutes_per_month integer not null default 0,
  updated_at timestamptz not null default now()
);
comment on table plans is 'Tarife Standard und Pro. Team-Rollen wirken ab Stufe 2, API ab Stufe 4. free_video_minutes_per_month begrenzt nur das Abspielen ohne bezahltes Zugriffsrecht. [S-7, A-9, I-6]';
insert into plans (code, monthly_price_minor, can_hide_badge, team_roles, public_api, video_storage_minutes, free_video_minutes_per_month)
values ('standard', 0, false, false, false, 300, 5000), ('pro', 3900, true, true, true, 2400, 20000);

create table creators (
  id uuid primary key default uuid_v7(),
  owner_user_id uuid not null unique references users,
  handle citext not null unique check (handle ~ '^[a-z0-9]([a-z0-9-]{1,38}[a-z0-9])$'),
  name text not null,
  bio text,
  creator_types text[] not null default '{}'
    check (creator_types <@ array['streamer','video','podcast','music','art','photography','writing','gaming','education','coaching','fitness','community','other']),
  avatar_media_id uuid,
  cover_media_id uuid,
  default_currency currency_code not null default 'CHF',
  locale text not null default 'de' check (locale in ('de', 'en', 'es', 'fr', 'it', 'nl', 'pt')),
  status text not null default 'draft' check (status in ('draft', 'published', 'suspended', 'deleted')),
  onboarding_step smallint not null default 1 check (onboarding_step between 1 and 6),
  onboarding_data jsonb not null default '{}',
  onboarding_completed_at timestamptz,
  published_at timestamptz,
  post_defaults jsonb not null default '{}',
  preview_defaults jsonb not null default '{"blur": "medium", "teaser_length": 280, "show": ["title", "date", "media_count", "duration", "comment_count"]}',
  review_status text not null default 'pending' check (review_status in ('pending', 'approved', 'rejected')),
  reviewed_by uuid references users,
  reviewed_at timestamptz,
  payouts_held_at timestamptz,
  transfer_delay_days smallint not null default 7 check (transfer_delay_days between 0 and 90),
  max_payment_minor bigint check (max_payment_minor > 0),
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index on creators (id, avatar_media_id);
create unique index on creators (id, cover_media_id);
create index on creators (review_status) where review_status = 'pending';
comment on table creators is 'Creator mit Adresse, Onboarding-Stand, Vorgaben für Beiträge und Milchglas, Prüfstatus und Auszahlungssperre. onboarding_step 6 = abgeschlossen. [S-1, ST-1, ON-2, ON-3, ON-5, ON-7, ON-8, ON-10, V-6, M-7, MB-1, MB-8, A-1, A-4]';

create table guardian_consents (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null references creators,
  guardian_name text not null,
  guardian_email citext not null,
  status text not null default 'requested' check (status in ('requested', 'granted', 'declined', 'revoked')),
  identity_verified_at timestamptz,
  identity_reference text,
  terms_version text,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  check (status <> 'granted' or (identity_verified_at is not null and decided_at is not null))
);
create unique index guardian_consents_one_open on guardian_consents (creator_id) where status in ('requested', 'granted');
comment on table guardian_consents is 'Einwilligung der gesetzlichen Vertretung für Creator unter 18, Pflicht vor der Veröffentlichung. [ON-9, MB-8]';

create table creator_plans (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null references creators,
  plan_code text not null references plans,
  status text not null check (status in ('active', 'past_due', 'canceled')),
  stripe_subscription_id text unique,
  current_period_end timestamptz,
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  check (plan_code = 'standard' or stripe_subscription_id is not null)
);
create unique index creator_plans_one_current on creator_plans (creator_id) where ended_at is null;
comment on table creator_plans is 'Tarif eines Creators im Zeitverlauf. Kein Eintrag = Standard. [S-7]';

create table creator_features (
  creator_id uuid not null references creators,
  feature text not null check (feature in ('posts','memberships','shop','tips','inbox','stream_tools','forum','courses')),
  enabled boolean not null,
  updated_at timestamptz not null default now(),
  primary key (creator_id, feature)
);
comment on table creator_features is 'Eingeschaltete Bereiche. Abschalten blendet nur aus und löscht nichts. [ON-4, SN-1, SN-2, SN-3]';

create table payout_accounts (
  creator_id uuid primary key references creators,
  stripe_account_id text not null unique,
  account_type text not null check (account_type in ('express', 'standard')),
  holder text not null default 'creator' check (holder in ('creator', 'guardian')),
  country char(2) not null,
  payout_currency currency_code not null,
  charges_enabled boolean not null default false,
  payouts_enabled boolean not null default false,
  requirements_due jsonb not null default '[]',
  payout_interval text not null default 'weekly' check (payout_interval in ('daily', 'weekly', 'monthly')),
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table payout_accounts is 'Stripe-Connect-Konto. Ohne payouts_enabled bleiben bezahlte Angebote verborgen, die Seite darf live gehen. [ON-10, MB-5, MB-8, ST-5, A-1]';

create table onboarding_events (
  id uuid primary key default uuid_v7(),
  creator_id uuid references creators,
  step smallint not null check (step between 1 and 5),
  event text not null check (event in ('entered', 'saved', 'skipped', 'completed')),
  occurred_at timestamptz not null default now()
);
create index on onboarding_events (step, event, occurred_at);
comment on table onboarding_events is 'Messung von Abbruchquote je Schritt und Zeit bis zum Entwurf, nur mit Einwilligung. [ON-11]';

create table themes (
  creator_id uuid primary key references creators,
  accent_color text not null default '#3b5bdb' check (accent_color ~ '^#[0-9a-f]{6}$'),
  background_color text check (background_color ~ '^#[0-9a-f]{6}$'),
  text_color text check (text_color ~ '^#[0-9a-f]{6}$'),
  font text not null default 'system',
  logo_media_id uuid,
  mode text not null default 'auto' check (mode in ('light', 'dark', 'auto')),
  hide_platform_badge boolean not null default false,
  updated_at timestamptz not null default now()
);
create unique index on themes (creator_id, logo_media_id);
comment on table themes is 'Farben, Schrift, Logo, heller und dunkler Modus. hide_platform_badge wirkt nur im Pro-Tarif. [S-4, S-7, ON-5]';

create table pages (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null references creators,
  kind text not null check (kind in ('home', 'links')),
  seo_title text,
  seo_description text,
  og_image_media_id uuid,
  updated_at timestamptz not null default now(),
  unique (creator_id, kind),
  unique (creator_id, id)
);
comment on table pages is 'Hauptseite und kompakte Link-Seite, mit Angaben für Suchmaschinen. [S-1, S-5, S-6]';

create table page_sections (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null,
  page_id uuid not null,
  kind text not null check (kind in ('header', 'about', 'offers', 'posts', 'courses', 'events', 'faq', 'links')),
  position integer not null,
  is_visible boolean not null default true,
  content jsonb not null default '{}',
  updated_at timestamptz not null default now(),
  foreign key (creator_id, page_id) references pages (creator_id, id) on delete cascade,
  unique (page_id, position) deferrable initially deferred
);
comment on table page_sections is 'Abschnitte des Baukastens in frei wählbarer Reihenfolge. [S-3, S-5, MB-2, MB-7]';

create table custom_domains (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null references creators,
  hostname citext not null unique,
  status text not null default 'pending_dns' check (status in ('pending_dns', 'issuing_certificate', 'active', 'failed')),
  verification_token text not null,
  provider_reference text,
  failure_reason text,
  is_primary boolean not null default false,
  checked_at timestamptz,
  activated_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index custom_domains_one_primary on custom_domains (creator_id) where is_primary;
comment on table custom_domains is 'Eigene Domain mit Prüfung des DNS-Eintrags und Zertifikatsstatus. [S-2]';

-- ───────────────────────────── Medien ─────────────────────────────

create table media_assets (
  id uuid primary key default uuid_v7(),
  creator_id uuid references creators,
  uploaded_by uuid not null references users,
  kind text not null check (kind in ('image', 'video', 'audio', 'file')),
  purpose text not null check (purpose in ('content', 'public_image', 'product', 'message', 'alert_sound', 'export')),
  status text not null default 'awaiting_upload' check (status in ('awaiting_upload', 'processing', 'ready', 'blocked', 'failed')),
  storage_key text unique,
  video_provider_id text unique,
  file_name text not null,
  mime_type text not null,
  size_bytes bigint not null check (size_bytes > 0),
  checksum_sha256 text,
  width integer,
  height integer,
  duration_ms bigint,
  alt_text text,
  chapters jsonb not null default '[]',
  preview_seconds smallint check (preview_seconds between 1 and 120),
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  unique (creator_id, id)
);
create index on media_assets (creator_id, created_at desc);
create index on media_assets (deleted_at) where deleted_at is not null;
comment on table media_assets is 'Hochgeladene Dateien. Video liegt beim Video-Dienst, alles andere im privaten Bucket. preview_seconds = freier Ausschnitt. [I-1, I-6, M-4, E-6, A-2]';

alter table users add foreign key (avatar_media_id) references media_assets;
alter table creators add foreign key (id, avatar_media_id) references media_assets (creator_id, id);
alter table creators add foreign key (id, cover_media_id) references media_assets (creator_id, id);
alter table themes add foreign key (creator_id, logo_media_id) references media_assets (creator_id, id);
alter table pages add foreign key (creator_id, og_image_media_id) references media_assets (creator_id, id);

create table media_variants (
  id uuid primary key default uuid_v7(),
  media_id uuid not null references media_assets on delete cascade,
  kind text not null check (kind in ('thumbnail', 'display', 'blur_light', 'blur_medium', 'blur_strong', 'poster', 'og_image', 'preview_clip')),
  storage_key text not null unique,
  mime_type text not null,
  width integer,
  height integer,
  created_at timestamptz not null default now(),
  unique (media_id, kind)
);
comment on table media_variants is 'Vom Worker erzeugte Fassungen, darunter drei Stärken Milchglas in kleiner Auflösung. [M-1, M-3, M-4, M-7, S-6]';

create table media_captions (
  id uuid primary key default uuid_v7(),
  media_id uuid not null references media_assets on delete cascade,
  language text not null,
  label text not null,
  storage_key text not null unique,
  created_at timestamptz not null default now(),
  unique (media_id, language)
);
comment on table media_captions is 'Untertitel-Dateien je Sprache. [I-6]';

create table content_scans (
  id uuid primary key default uuid_v7(),
  media_id uuid references media_assets on delete cascade,
  target_type text check (target_type in ('post', 'comment', 'message', 'product', 'page_section')),
  target_id uuid,
  kind text not null check (kind in ('virus', 'prohibited_content', 'manual_sample')),
  result text not null default 'pending' check (result in ('pending', 'clean', 'flagged', 'error')),
  labels jsonb not null default '[]',
  reviewed_by uuid references users,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  check ((media_id is not null) <> (target_id is not null)),
  check ((target_id is null) = (target_type is null))
);
create index on content_scans (result, created_at);
create unique index content_scans_automatic_key on content_scans (media_id, kind) where kind <> 'manual_sample';
comment on table content_scans is 'Automatische Prüfung jedes Uploads und Stichproben von Hand. [A-2]';

-- ───────────────────────────── Inhalte ─────────────────────────────

create table tiers (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null references creators,
  name text not null,
  description text,
  benefits text[] not null default '{}',
  rank integer not null,
  member_limit integer check (member_limit > 0),
  status text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (creator_id, id),
  unique (creator_id, rank) deferrable initially deferred
);
comment on table tiers is 'Bezahlte Mitgliedschaftsstufen mit Platzlimit und Vorteilsliste. Kostenlose Follower stehen in follows. [E-1, ON-6, MB-5]';

create table posts (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null references creators,
  type text not null check (type in ('text', 'image', 'video', 'audio', 'file', 'poll', 'link')),
  title text not null,
  slug text not null,
  excerpt text,
  link_url text check (link_url ~ '^https?://'),
  status text not null default 'draft' check (status in ('draft', 'scheduled', 'published', 'archived', 'blocked')),
  publish_at timestamptz,
  published_at timestamptz,
  pinned_at timestamptz,
  comments_enabled boolean not null default true,
  send_as_email boolean not null default false,
  email_sent_at timestamptz,
  locked_visibility text not null default 'blurred' check (locked_visibility in ('blurred', 'title_only', 'hidden')),
  preview_settings jsonb,
  lock_message text,
  seo_title text,
  seo_description text,
  search_text text not null default '',
  search_vector tsvector generated always as (to_tsvector('simple', coalesce(title, '') || ' ' || search_text)) stored,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (creator_id, id),
  unique (creator_id, slug),
  check (status <> 'scheduled' or publish_at is not null),
  check (type <> 'link' or link_url is not null)
);
create index on posts (creator_id, published_at desc) where status = 'published' and deleted_at is null;
create index on posts (publish_at) where status = 'scheduled';
create index on posts using gin (search_vector);
comment on table posts is 'Beiträge. Archivierte Beiträge sind nirgends mehr gelistet, bleiben aber für Einzelkäufer zugänglich. search_text enthält nur frei lesbaren Text, damit die Suche nichts Gesperrtes verrät. preview_settings überschreibt die Vorgabe des Creators. [I-1, I-4, I-5, I-7, I-8, M-6, M-7, M-8, M-9, M-11, S-6]';

create table post_blocks (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null,
  post_id uuid not null,
  position integer not null,
  kind text not null check (kind in ('paragraph', 'heading', 'list', 'quote', 'code', 'divider', 'media', 'paywall_start', 'paywall_end')),
  content jsonb not null default '{}',
  is_locked boolean not null default false,
  char_count integer not null default 0,
  foreign key (creator_id, post_id) references posts (creator_id, id) on delete cascade,
  unique (post_id, position) deferrable initially deferred
);
comment on table post_blocks is 'Text in Blöcken mit Paywall-Marken. is_locked wird beim Speichern aus den Marken berechnet; char_count steuert die Länge der Platzhalterzeilen. [I-1, V-3, M-1, M-2, M-12]';

create table post_media (
  creator_id uuid not null,
  post_id uuid not null,
  media_id uuid not null,
  position integer not null,
  is_locked boolean not null default true,
  show_file_details boolean not null default true,
  primary key (post_id, media_id),
  foreign key (creator_id, post_id) references posts (creator_id, id) on delete cascade,
  foreign key (creator_id, media_id) references media_assets (creator_id, id)
);
create index on post_media (media_id);
comment on table post_media is 'Medien eines Beitrags, einzeln frei oder gesperrt. [I-1, V-4, M-3, M-5, M-6]';

create table post_access_rules (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null,
  post_id uuid not null,
  kind text not null check (kind in ('public', 'follower', 'tier', 'purchase')),
  tier_id uuid,
  available_from timestamptz,
  created_at timestamptz not null default now(),
  foreign key (creator_id, post_id) references posts (creator_id, id) on delete cascade,
  foreign key (creator_id, tier_id) references tiers (creator_id, id),
  check ((kind = 'tier') = (tier_id is not null))
);
create unique index post_access_rules_unique on post_access_rules (post_id, kind, coalesce(tier_id, '00000000-0000-0000-0000-000000000000'));
comment on table post_access_rules is 'Zugangswege eines Beitrags; mehrere Regeln gelten als «oder». available_from ermöglicht früheren Zugang für höhere Stufen. [I-2, I-3, I-4, V-1, V-5, E-3]';

create table pricing_templates (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null references creators,
  name text not null,
  settings jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (creator_id, name)
);
comment on table pricing_templates is 'Speicherbare Vorlagen für Zugang und Preis. [V-6]';

create table sales_settings_log (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null references creators,
  target_type text not null check (target_type in ('post', 'product', 'tier')),
  target_id uuid not null,
  changed_by uuid not null references users,
  before jsonb,
  after jsonb not null,
  created_at timestamptz not null default now()
);
create index on sales_settings_log (target_type, target_id, created_at desc);
comment on table sales_settings_log is 'Protokoll jeder Änderung an Zugang und Preis mit Zeitpunkt. [V-7]';

create table collections (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null references creators,
  kind text not null default 'collection' check (kind in ('collection', 'series')),
  title text not null,
  slug text not null,
  description text,
  cover_media_id uuid,
  position integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (creator_id, id),
  unique (creator_id, slug),
  foreign key (creator_id, cover_media_id) references media_assets (creator_id, id)
);
comment on table collections is 'Sammlungen und Serien. [I-5]';

create table collection_posts (
  creator_id uuid not null,
  collection_id uuid not null,
  post_id uuid not null,
  position integer not null,
  primary key (collection_id, post_id),
  foreign key (creator_id, collection_id) references collections (creator_id, id) on delete cascade,
  foreign key (creator_id, post_id) references posts (creator_id, id) on delete cascade
);
create index on collection_posts (post_id);
comment on table collection_posts is 'Beiträge einer Sammlung oder Serie in fester Reihenfolge. [I-5]';

create table tags (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null references creators,
  name citext not null,
  unique (creator_id, name),
  unique (creator_id, id)
);
comment on table tags is 'Schlagworte je Creator. [I-5]';

create table post_tags (
  creator_id uuid not null,
  post_id uuid not null,
  tag_id uuid not null,
  primary key (post_id, tag_id),
  foreign key (creator_id, post_id) references posts (creator_id, id) on delete cascade,
  foreign key (creator_id, tag_id) references tags (creator_id, id) on delete cascade
);
create index on post_tags (tag_id);
comment on table post_tags is 'Schlagworte eines Beitrags. [I-5]';

create table comments (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null,
  post_id uuid not null,
  user_id uuid not null references users,
  parent_id uuid references comments,
  body text not null,
  pinned_at timestamptz,
  status text not null default 'visible' check (status in ('visible', 'hidden', 'blocked')),
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (creator_id, post_id) references posts (creator_id, id) on delete cascade
);
create index on comments (post_id, created_at);
comment on table comments is 'Kommentare mit einer Antwortebene, anpinnbar. [I-7]';

create table reactions (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null references creators,
  user_id uuid not null references users,
  post_id uuid references posts on delete cascade,
  comment_id uuid references comments on delete cascade,
  emoji text not null,
  created_at timestamptz not null default now(),
  message_id uuid references messages on delete cascade,
  check (num_nonnulls(post_id, comment_id, message_id) = 1)
);
create unique index reactions_post on reactions (user_id, post_id, emoji) where post_id is not null;
create unique index reactions_comment on reactions (user_id, comment_id, emoji) where comment_id is not null;
create unique index reactions_message on reactions (message_id, user_id) where message_id is not null;
create index on reactions (post_id);
create index on reactions (comment_id);
comment on table reactions is 'Reaktionen auf Beiträge, Kommentare und Nachrichten. [I-7, D-1]';

create table polls (
  post_id uuid primary key,
  creator_id uuid not null,
  question text not null,
  multiple_choice boolean not null default false,
  closes_at timestamptz,
  foreign key (creator_id, post_id) references posts (creator_id, id) on delete cascade
);
create unique index on polls (creator_id, post_id);
comment on table polls is 'Umfrage als Beitragstyp. [I-1]';

create table poll_options (
  id uuid primary key default uuid_v7(),
  post_id uuid not null references polls on delete cascade,
  label text not null,
  position integer not null,
  unique (post_id, id),
  unique (post_id, position) deferrable initially deferred
);
comment on table poll_options is 'Antworten einer Umfrage. [I-1]';

create table poll_votes (
  post_id uuid not null,
  option_id uuid not null,
  user_id uuid not null references users,
  created_at timestamptz not null default now(),
  primary key (option_id, user_id),
  foreign key (post_id, option_id) references poll_options (post_id, id) on delete cascade
);
create index on poll_votes (post_id, user_id);
comment on table poll_votes is 'Stimmen; bei einfacher Auswahl prüft die API, dass nur eine Stimme je Person besteht. [I-1]';

-- ───────────────────────────── Angebote ─────────────────────────────

create table products (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null references creators,
  kind text not null check (kind in ('file', 'file_bundle', 'license_key')),
  name text not null,
  slug text not null,
  description text,
  cover_media_id uuid,
  status text not null default 'draft' check (status in ('draft', 'published', 'archived', 'blocked')),
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (creator_id, id),
  unique (creator_id, slug),
  foreign key (creator_id, cover_media_id) references media_assets (creator_id, id)
);
comment on table products is 'Digitale Produkte: Datei, Dateipaket, Lizenzschlüssel. [E-6, E-4]';

create table product_files (
  creator_id uuid not null,
  product_id uuid not null,
  media_id uuid not null,
  position integer not null,
  primary key (product_id, media_id),
  foreign key (creator_id, product_id) references products (creator_id, id) on delete cascade,
  foreign key (creator_id, media_id) references media_assets (creator_id, id)
);
create index on product_files (media_id);
comment on table product_files is 'Dateien eines Produkts. [E-6]';

create table prices (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null,
  tier_id uuid,
  product_id uuid,
  post_id uuid,
  currency currency_code not null,
  billing_interval text not null check (billing_interval in ('once', 'month', 'year')),
  model text not null default 'fixed' check (model in ('fixed', 'pay_what_you_want')),
  amount_minor bigint not null check (amount_minor >= 0),
  suggested_minor bigint,
  stripe_price_id text unique,
  valid_from timestamptz not null default now(),
  valid_until timestamptz,
  created_by uuid references users,
  foreign key (creator_id, tier_id) references tiers (creator_id, id),
  foreign key (creator_id, product_id) references products (creator_id, id),
  foreign key (creator_id, post_id) references posts (creator_id, id),
  unique (creator_id, id),
  check (num_nonnulls(tier_id, product_id, post_id) = 1),
  check ((tier_id is not null) = (billing_interval <> 'once')),
  check (tier_id is null or model = 'fixed'),
  check (model = 'pay_what_you_want' or amount_minor > 0),
  check (suggested_minor is null or (model = 'pay_what_you_want' and suggested_minor >= amount_minor)),
  check (valid_until is null or valid_until > valid_from)
);
create unique index prices_one_current on prices (coalesce(tier_id, product_id, post_id), currency, billing_interval) where valid_until is null;
create index on prices (creator_id);
comment on table prices is 'Preise je Währung und Zeitraum. Ein Preis wird nie geändert: neue Zeile anlegen, alte mit valid_until schliessen. Bei freier Preiswahl ist amount_minor der Mindestpreis. [E-1, E-3, E-4, E-7, V-2, V-7]';

create table fx_rates (
  base currency_code not null,
  quote currency_code not null,
  rate numeric(18, 8) not null check (rate > 0),
  source text not null,
  as_of date not null,
  primary key (base, quote, as_of)
);
comment on table fx_rates is 'Tageskurse für den Umrechnungsvorschlag. [E-7]';

create table follows (
  creator_id uuid not null references creators,
  user_id uuid not null references users,
  email_opt_in_at timestamptz,
  source text not null default 'page' check (source in ('page', 'checkout', 'import')),
  created_at timestamptz not null default now(),
  unfollowed_at timestamptz,
  primary key (creator_id, user_id)
);
create index on follows (user_id);
comment on table follows is 'Kostenlose Follower-Stufe und E-Mail-Liste. [E-2, I-8, V-1]';

-- ───────────────────────────── Käufe und Zugriff ─────────────────────────────

create table tracking_links (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null references creators,
  code citext not null unique,
  label text not null,
  target_path text not null default '/',
  utm_source text,
  utm_medium text,
  utm_campaign text,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  unique (creator_id, id)
);
comment on table tracking_links is 'Kurzlinks mit UTM-Angaben. [W-3]';

create table orders (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null references creators,
  user_id uuid not null references users,
  status text not null default 'pending' check (status in ('pending', 'paid', 'failed', 'expired', 'refunded', 'partially_refunded', 'disputed')),
  currency currency_code not null,
  total_minor bigint not null check (total_minor >= 0),
  checkout_token_hash bytea unique,
  stripe_payment_intent_id text unique,
  withdrawal_waiver_at timestamptz,
  terms_version text,
  tracking_link_id uuid,
  utm jsonb,
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  unique (creator_id, id),
  foreign key (creator_id, tracking_link_id) references tracking_links (creator_id, id)
);
create index on orders (user_id, created_at desc);
create index on orders (creator_id, created_at desc);
comment on table orders is 'Einzelkäufe über den gemeinsamen Checkout, auch als Gast. withdrawal_waiver_at hält die Zustimmung zum sofortigen Beginn fest. [F-2, F-3, E-3, E-5, E-6, D-2, D-3, W-3]';

create table subscriptions (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null,
  user_id uuid not null references users,
  tier_id uuid not null,
  price_id uuid not null,
  currency currency_code not null,
  status text not null check (status in ('incomplete', 'active', 'past_due', 'paused', 'canceled')),
  stripe_subscription_id text not null unique,
  checkout_token_hash bytea unique,
  payment_method_id uuid references payment_methods,
  current_period_start timestamptz,
  current_period_end timestamptz,
  paused_at timestamptz,
  resumes_at timestamptz,
  pending_tier_id uuid,
  pending_price_id uuid,
  cancel_at_period_end boolean not null default false,
  canceled_at timestamptz,
  ended_at timestamptz,
  tracking_link_id uuid,
  utm jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (creator_id, id),
  foreign key (creator_id, tier_id) references tiers (creator_id, id),
  foreign key (creator_id, pending_tier_id) references tiers (creator_id, id),
  foreign key (creator_id, price_id) references prices (creator_id, id),
  foreign key (creator_id, pending_price_id) references prices (creator_id, id),
  foreign key (creator_id, tracking_link_id) references tracking_links (creator_id, id),
  check (status <> 'paused' or (paused_at is not null and resumes_at is not null
         and resumes_at <= paused_at + interval '3 months 1 day'))
);
create unique index subscriptions_one_live on subscriptions (creator_id, user_id) where ended_at is null and status <> 'incomplete';
create index on subscriptions (user_id);
create index on subscriptions (resumes_at) where status = 'paused';
comment on table subscriptions is 'Mitgliedschaften, gespiegelt aus Stripe Billing. Je Fan und Creator höchstens eine laufende. [E-1, F-5, B-2, B-3, W-3, ST-4]';

create table subscription_events (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null,
  subscription_id uuid not null,
  type text not null check (type in ('started', 'renewed', 'upgraded', 'downgraded', 'interval_changed', 'paused', 'resumed', 'payment_failed', 'payment_recovered', 'cancel_scheduled', 'cancel_reverted', 'canceled', 'retention_accepted')),
  data jsonb not null default '{}',
  mrr_delta_minor bigint not null default 0,
  occurred_at timestamptz not null default now(),
  foreign key (creator_id, subscription_id) references subscriptions (creator_id, id)
);
create index on subscription_events (creator_id, type, occurred_at);
create index on subscription_events (subscription_id);
comment on table subscription_events is 'Verlauf jeder Mitgliedschaft, Grundlage für Kündigungsrate, wiederkehrenden Umsatz und gerettete Zahlungen. [ST-2, ST-3, B-1, B-2, B-3]';

create table dunning_cases (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null,
  subscription_id uuid not null,
  stripe_invoice_id text not null unique,
  status text not null default 'open' check (status in ('open', 'recovered', 'lost')),
  attempts smallint not null default 1,
  failure_code text,
  next_attempt_at timestamptz,
  grace_ends_at timestamptz not null,
  notices_sent smallint not null default 0,
  opened_at timestamptz not null default now(),
  closed_at timestamptz,
  foreign key (creator_id, subscription_id) references subscriptions (creator_id, id)
);
create index on dunning_cases (next_attempt_at) where status = 'open';
create index on dunning_cases (grace_ends_at) where status = 'open';
comment on table dunning_cases is 'Zahlungsrettung: Wiederholversuche, Nachrichten und 7 Tage Karenz. [B-1, ST-3]';

create table cancellation_feedback (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null,
  subscription_id uuid not null,
  reason text not null check (reason in ('too_expensive', 'not_enough_content', 'not_using', 'temporary', 'technical', 'other')),
  comment text,
  offered text check (offered in ('pause', 'lower_tier', 'discount', 'annual')),
  accepted boolean not null default false,
  created_at timestamptz not null default now(),
  foreign key (creator_id, subscription_id) references subscriptions (creator_id, id)
);
create index on cancellation_feedback (creator_id, created_at);
comment on table cancellation_feedback is 'Kündigungsgrund und das dazu gezeigte Angebot. [B-2]';

create table offers (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null references creators,
  kind text not null check (kind in ('retention', 'switch_from_patreon')),
  user_id uuid references users,
  tier_id uuid,
  percent_off bps not null check (percent_off > 0),
  duration_months smallint not null check (duration_months between 1 and 12),
  stripe_coupon_id text,
  expires_at timestamptz,
  redeemed_subscription_id uuid,
  redeemed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (creator_id, id),
  foreign key (creator_id, tier_id) references tiers (creator_id, id),
  foreign key (creator_id, redeemed_subscription_id) references subscriptions (creator_id, id)
);
create index on offers (user_id);
comment on table offers is 'Persönliche Rabatte im Kündigungsablauf und für den Wechsel von Patreon. Rabattcodes folgen in Stufe 2. percent_off in Basispunkten. [B-2, W-1]';

create table entitlements (
  id uuid primary key default uuid_v7(),
  user_id uuid not null references users,
  creator_id uuid not null references creators,
  resource_type text not null check (resource_type in ('tier', 'post', 'product', 'message_unlock', 'course', 'live_event', 'pass', 'forum_thread')),
  resource_id uuid not null,
  source_type text not null check (source_type in ('subscription', 'order', 'gift', 'loyalty', 'manual')),
  source_id uuid,
  starts_at timestamptz not null default now(),
  ends_at timestamptz,
  revoked_at timestamptz,
  revoke_reason text check (revoke_reason in ('refund', 'dispute', 'moderation', 'manual', 'ended')),
  created_at timestamptz not null default now(),
  check (source_type = 'manual' or source_id is not null),
  check (ends_at is null or ends_at > starts_at),
  check ((revoked_at is null) = (revoke_reason is null))
);
create unique index entitlements_source on entitlements (source_type, source_id, resource_type, resource_id) where revoked_at is null and source_id is not null;
create index entitlements_lookup on entitlements (user_id, resource_type, resource_id) where revoked_at is null;
create index on entitlements (creator_id);
comment on table entitlements is 'Jedes Zugriffsrecht. Laufende Abos tragen ends_at = Periodenende plus Karenz. Die Typen course, live_event, pass und forum_thread sind für spätere Stufen reserviert. [I-2, F-4, V-7, M-10, D-3, ST-4]';

create table content_progress (
  user_id uuid not null references users on delete cascade,
  media_id uuid not null references media_assets on delete cascade,
  post_id uuid references posts on delete cascade,
  position_ms bigint not null check (position_ms >= 0),
  completed_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (user_id, media_id)
);
comment on table content_progress is 'Fortsetzen an letzter Stelle in der Bibliothek. [F-4]';

-- ───────────────────────────── Direktkontakt ─────────────────────────────

create table inbox_settings (
  creator_id uuid primary key references creators,
  who_can_write text not null default 'followers' check (who_can_write in ('everyone', 'followers', 'members', 'paid_only', 'nobody')),
  paid_messages_enabled boolean not null default false,
  reply_deadline_days smallint not null default 7 check (reply_deadline_days between 1 and 30),
  updated_at timestamptz not null default now()
);
comment on table inbox_settings is 'Wer schreiben darf und Antwortfrist für bezahlte Nachrichten. [D-1, D-2]';

create table inbox_prices (
  creator_id uuid not null references inbox_settings,
  currency currency_code not null,
  amount_minor bigint not null check (amount_minor > 0),
  primary key (creator_id, currency)
);
comment on table inbox_prices is 'Preis einer bezahlten Nachricht je Währung. [D-2, E-7]';

create table conversations (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null references creators,
  user_id uuid not null references users,
  last_message_at timestamptz,
  creator_read_at timestamptz,
  user_read_at timestamptz,
  archived_at timestamptz,
  blocked_at timestamptz,
  created_at timestamptz not null default now(),
  unique (creator_id, user_id),
  unique (creator_id, id)
);
create index on conversations (creator_id, last_message_at desc);
create index on conversations (user_id, last_message_at desc);
comment on table conversations is 'Ein Gespräch je Creator und Fan. [D-1, D-4]';

create table messages (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null,
  conversation_id uuid not null,
  sender_user_id uuid not null references users,
  from_creator boolean not null,
  body text,
  status text not null default 'sent' check (status in ('awaiting_payment', 'preparing', 'sent', 'blocked')),
  reply_to_id uuid references messages,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  unique (creator_id, id),
  foreign key (creator_id, conversation_id) references conversations (creator_id, id)
);
create index on messages (conversation_id, created_at);
create index messages_preparing on messages (created_at) where status = 'preparing';
comment on table messages is 'Nachrichten im Postfach. [D-1]';

create table paid_messages (
  message_id uuid primary key,
  creator_id uuid not null,
  order_id uuid not null unique,
  status text not null default 'awaiting_reply' check (status in ('awaiting_reply', 'answered', 'refunded')),
  reply_due_at timestamptz not null,
  answered_message_id uuid,
  resolved_at timestamptz,
  foreign key (creator_id, message_id) references messages (creator_id, id),
  foreign key (creator_id, answered_message_id) references messages (creator_id, id),
  foreign key (creator_id, order_id) references orders (creator_id, id),
  check ((status = 'answered') = (answered_message_id is not null))
);
create index on paid_messages (reply_due_at) where status = 'awaiting_reply';
create unique index on paid_messages (creator_id, message_id);
create unique index on paid_messages (creator_id, order_id);
comment on table paid_messages is 'Bezahlte Nachricht mit Antwortfrist. Der Transfer folgt nach der Antwort, sonst wird automatisch erstattet. [D-2, D-4, ST-2]';

create table message_unlocks (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null,
  message_id uuid not null unique,
  currency currency_code not null,
  amount_minor bigint not null check (amount_minor > 0),
  created_at timestamptz not null default now(),
  foreign key (creator_id, message_id) references messages (creator_id, id)
);
create unique index on message_unlocks (creator_id, message_id);
comment on table message_unlocks is 'Preis eines gesperrten Anhangs. Die Freischaltung selbst ist ein Eintrag in entitlements (message_unlock). [D-3]';

create table message_attachments (
  creator_id uuid not null,
  message_id uuid not null,
  media_id uuid not null,
  position integer not null,
  primary key (message_id, media_id),
  foreign key (creator_id, message_id) references messages (creator_id, id) on delete cascade,
  foreign key (media_id) references media_assets
);
create index on message_attachments (media_id);
comment on table message_attachments is 'Anhänge; gesperrt, wenn zur Nachricht ein Eintrag in message_unlocks besteht. [D-3]';

create table message_templates (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null references creators,
  kind text not null default 'template' check (kind in ('template', 'quick_reply')),
  title text not null,
  body text not null,
  position integer not null default 0,
  updated_at timestamptz not null default now()
);
create index on message_templates (creator_id);
comment on table message_templates is 'Vorlagen und Schnellantworten. [D-4]';

create table order_items (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null,
  order_id uuid not null,
  kind text not null check (kind in ('post', 'product', 'tip', 'paid_message', 'message_unlock')),
  post_id uuid,
  product_id uuid,
  message_unlock_id uuid references message_unlocks,
  price_id uuid,
  amount_minor bigint not null check (amount_minor > 0),
  tip_message text,
  foreign key (creator_id, order_id) references orders (creator_id, id) on delete cascade,
  foreign key (creator_id, post_id) references posts (creator_id, id),
  foreign key (creator_id, product_id) references products (creator_id, id),
  foreign key (creator_id, price_id) references prices (creator_id, id),
  check ((kind = 'post') = (post_id is not null)),
  check ((kind = 'product') = (product_id is not null)),
  check ((kind = 'message_unlock') = (message_unlock_id is not null)),
  check (tip_message is null or kind = 'tip')
);
create index on order_items (order_id);
create index on order_items (post_id) where post_id is not null;
comment on table order_items is 'Positionen einer Bestellung, auch Trinkgeld mit Nachricht. [E-3, E-4, E-5, E-6, D-2, D-3, ST-3, V-8]';

create table license_keys (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null,
  product_id uuid not null,
  key_encrypted bytea not null,
  key_hash bytea not null,
  order_item_id uuid unique references order_items,
  assigned_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (creator_id, product_id) references products (creator_id, id),
  unique (product_id, key_hash)
);
create index license_keys_free on license_keys (product_id) where order_item_id is null;
comment on table license_keys is 'Vorrat an Lizenzschlüsseln; jeder wird höchstens einmal vergeben. [E-6]';

-- ───────────────────────────── Geld ─────────────────────────────

create table fee_rules (
  id uuid primary key default uuid_v7(),
  plan_code text not null references plans,
  item_kind text not null check (item_kind in ('subscription', 'post', 'product', 'tip', 'paid_message', 'message_unlock')),
  fee_bps bps not null,
  creator_id uuid references creators,
  valid_from timestamptz not null default now(),
  valid_until timestamptz,
  created_by uuid references users
);
create unique index fee_rules_one_current on fee_rules (plan_code, item_kind, coalesce(creator_id, '00000000-0000-0000-0000-000000000000')) where valid_until is null;
comment on table fee_rules is 'Plattformgebühr je Tarif und Erlösart, wahlweise je Creator. Änderungen gelten nur für neue Zahlungen. [A-9, ST-5]';
insert into fee_rules (plan_code, item_kind, fee_bps)
select p.code, k.kind, case when k.kind = 'tip' then 0 when p.code = 'pro' then 200 else 500 end
from plans p cross join unnest(array['subscription','post','product','tip','paid_message','message_unlock']) as k(kind);

create table payments (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null references creators,
  user_id uuid not null references users,
  order_id uuid,
  subscription_id uuid,
  item_name text,
  status text not null check (status in ('processing', 'succeeded', 'failed', 'partially_refunded', 'refunded', 'disputed')),
  method text not null check (method in ('card', 'apple_pay', 'google_pay', 'twint', 'sepa_debit')),
  currency currency_code not null,
  gross_minor bigint not null check (gross_minor > 0),
  tax_minor bigint not null default 0 check (tax_minor >= 0),
  processing_fee_minor bigint check (processing_fee_minor >= 0),
  platform_fee_bps bps,
  platform_fee_minor bigint check (platform_fee_minor >= 0),
  creator_net_minor bigint,
  settlement_currency text,
  settlement_rate numeric(18, 8),
  stripe_charge_id text unique,
  stripe_invoice_id text unique,
  is_recovered boolean not null default false,
  risk_level text check (risk_level in ('normal', 'elevated', 'highest')),
  receipt_number text unique,
  receipt_storage_key text,
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  unique (creator_id, id),
  foreign key (creator_id, order_id) references orders (creator_id, id),
  foreign key (creator_id, subscription_id) references subscriptions (creator_id, id),
  check (num_nonnulls(order_id, subscription_id) = 1),
  check (tax_minor <= gross_minor),
  check (status in ('processing', 'failed') or
         gross_minor = tax_minor + processing_fee_minor + platform_fee_minor + creator_net_minor),
  check (method <> 'twint' or (currency = 'CHF' and gross_minor between 50 and 500000)),
  check (method <> 'sepa_debit' or currency = 'EUR')
);
create index on payments (creator_id, paid_at desc);
create index on payments (user_id, paid_at desc);
create index on payments (subscription_id);
create index on payments (risk_level) where risk_level in ('elevated', 'highest');
comment on table payments is 'Jede Abbuchung, einmalig oder wiederkehrend, mit Brutto, Steuer, beiden Gebühren und Netto. Beleg als PDF. [F-3, F-5, ST-3, ST-5, A-6, B-1]';

create table ledger_transactions (
  id uuid primary key default uuid_v7(),
  kind text not null check (kind in ('payment', 'refund', 'dispute', 'dispute_won', 'transfer', 'transfer_reversal', 'referral_share', 'adjustment')),
  payment_id uuid references payments,
  source_key text not null unique,
  created_at timestamptz not null default now()
);
create index on ledger_transactions (payment_id);
comment on table ledger_transactions is 'Klammer um zusammengehörige Buchungen. source_key, etwa die Stripe-ID, verhindert Doppelbuchungen. [ST-5]';

create table ledger_entries (
  id uuid primary key default uuid_v7(),
  transaction_id uuid not null references ledger_transactions,
  creator_id uuid references creators,
  account text not null check (account in ('gross', 'processing_fee', 'platform_fee', 'tax', 'creator_balance', 'creator_transferred', 'referral_share', 'platform_cost')),
  currency currency_code not null,
  amount_minor bigint not null check (amount_minor <> 0),
  created_at timestamptz not null default now(),
  check (account not in ('creator_balance', 'creator_transferred') or creator_id is not null)
);
create index on ledger_entries (transaction_id);
create index on ledger_entries (creator_id, account, currency, created_at);
comment on table ledger_entries is 'Kontobuch, nur ergänzbar. Je Buchung und Währung ergeben die Einträge null. Brutto positiv, Anteile negativ. [ST-5, ST-3, A-8, W-2]';

create table transfers (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null references creators,
  payment_id uuid references payments,
  kind text not null check (kind in ('sale', 'referral_share')),
  currency currency_code not null,
  amount_minor bigint not null check (amount_minor > 0),
  reversed_minor bigint not null default 0,
  status text not null default 'scheduled' check (status in ('scheduled', 'awaiting_delivery', 'held', 'sent', 'reversed', 'failed', 'canceled')),
  release_at timestamptz,
  stripe_transfer_id text unique,
  created_at timestamptz not null default now(),
  check (reversed_minor between 0 and amount_minor),
  check (kind <> 'sale' or payment_id is not null)
);
create index on transfers (release_at) where status = 'scheduled';
create index on transfers (creator_id);
comment on table transfers is 'Überweisung an das Stripe-Konto: verzögert bei neuen Creatorn, bei bezahlten Nachrichten erst nach der Antwort, angehalten bei Sperre. [ST-5, D-2, A-1, A-4, W-2]';

create table payouts (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null references creators,
  stripe_payout_id text not null unique,
  currency currency_code not null,
  amount_minor bigint not null,
  status text not null check (status in ('pending', 'in_transit', 'paid', 'failed', 'canceled')),
  arrival_date date,
  failure_reason text,
  created_at timestamptz not null default now()
);
create index on payouts (creator_id, created_at desc);
comment on table payouts is 'Auszahlungen von Stripe auf das Bankkonto. [ST-5]';

create table refunds (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null,
  payment_id uuid not null,
  amount_minor bigint not null check (amount_minor > 0),
  reason text not null check (reason in ('requested', 'message_unanswered', 'moderation', 'duplicate', 'fraud', 'withdrawal')),
  status text not null default 'pending' check (status in ('pending', 'succeeded', 'failed')),
  initiated_by uuid references users,
  stripe_refund_id text unique,
  created_at timestamptz not null default now(),
  foreign key (creator_id, payment_id) references payments (creator_id, id)
);
create index on refunds (payment_id);
comment on table refunds is 'Erstattungen; initiated_by leer = automatisch. [A-6, D-2, ST-5]';

create table disputes (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null,
  payment_id uuid not null,
  stripe_dispute_id text not null unique,
  amount_minor bigint not null check (amount_minor > 0),
  reason text,
  status text not null check (status in ('needs_response', 'under_review', 'won', 'lost')),
  evidence_due_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (creator_id, payment_id) references payments (creator_id, id)
);
create index on disputes (payment_id);
comment on table disputes is 'Rückbuchungen, auch SEPA-Rückgaben. [A-6]';

create table tax_records (
  id uuid primary key default uuid_v7(),
  payment_id uuid not null references payments,
  country char(2) not null,
  region text,
  rate_bps bps not null,
  taxable_minor bigint not null,
  tax_minor bigint not null,
  currency currency_code not null,
  stripe_tax_transaction_id text,
  vat_number text,
  created_at timestamptz not null default now()
);
create index on tax_records (payment_id);
comment on table tax_records is 'Steuer je Zahlung und Land des Fans. [F-5, ST-5]';

create table creator_statements (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null references creators,
  period_start date not null,
  currency currency_code not null,
  totals jsonb not null,
  storage_key text,
  created_at timestamptz not null default now(),
  unique (creator_id, period_start, currency)
);
comment on table creator_statements is 'Monatliche Abrechnung über Anteile und Gebühren. [ST-5]';

create table webhook_events (
  id uuid primary key default uuid_v7(),
  provider text not null check (provider in ('stripe', 'video', 'email')),
  event_id text not null,
  type text not null,
  payload jsonb not null,
  status text not null default 'received' check (status in ('received', 'processed', 'failed')),
  attempts smallint not null default 0,
  last_error text,
  received_at timestamptz not null default now(),
  processed_at timestamptz,
  unique (provider, event_id)
);
create index on webhook_events (status, received_at) where status <> 'processed';
comment on table webhook_events is 'Eingehende Ereignisse, je Ereignis-ID nur einmal gespeichert und verarbeitet. [F-3, B-1, I-6, I-8]';

create table idempotency_keys (
  user_id uuid not null references users on delete cascade,
  key text not null,
  route text not null,
  request_hash bytea not null,
  response_status smallint,
  response_body jsonb,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '24 hours',
  primary key (user_id, key)
);
create index on idempotency_keys (expires_at);
comment on table idempotency_keys is 'Verhindert doppelte Zahlungsanfragen. Gäste erhalten vor dem Checkout ein Gastkonto. [F-2]';

-- ───────────────────────────── Streaming, Wachstum ─────────────────────────────

create table integration_accounts (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null references creators,
  platform text not null check (platform in ('twitch', 'youtube', 'kick')),
  external_id text not null,
  login text not null,
  title text not null,
  access_token_encrypted bytea,
  refresh_token_encrypted bytea,
  access_token_expires_at timestamptz,
  scopes text[] not null default '{}',
  status text not null default 'active' check (status in ('active', 'disconnected')),
  show_live boolean not null default true,
  notify_fans boolean not null default true,
  chat_enabled boolean not null default false,
  chat_command text not null,
  chat_text text not null,
  live_started_at timestamptz,
  live_title text,
  live_video_id text,
  live_checked_at timestamptz,
  notified_at timestamptz,
  synced_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (platform, external_id)
);
create index on integration_accounts (creator_id);
comment on table integration_accounts is 'Verknüpfte Kanäle mit verschlüsselten Tokens. Ein Kanal gehört zu höchstens einer Seite. live_started_at ist gesetzt, solange der Kanal sendet. [SA-1 bis SA-5]';

create table integration_events (
  id uuid primary key default uuid_v7(),
  platform text not null check (platform in ('twitch', 'kick')),
  event_id text not null,
  account_id uuid not null references integration_accounts on delete cascade,
  type text not null,
  payload jsonb not null,
  processed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (platform, event_id)
);
create index on integration_events (account_id);
create index on integration_events (created_at);
comment on table integration_events is 'Meldungen der Plattformen, je Ereignis-ID einmal verarbeitet und nach 14 Tagen gelöscht. payload enthält nur, was der Alert braucht. [SA-2 bis SA-5]';

create table alert_widgets (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null references creators,
  name text not null,
  token_hash bytea not null unique,
  design jsonb not null default '{}',
  last_shown_at timestamptz,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (creator_id, id)
);
comment on table alert_widgets is 'Browser-Quelle für OBS und Streamlabs; der geheime Link enthält das Token. [SW-1]';

create table alert_rules (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null,
  widget_id uuid not null,
  event text not null check (event in ('tip', 'new_member', 'purchase', 'channel_follow', 'channel_sub', 'channel_gift', 'channel_cheer')),
  enabled boolean not null default true,
  message_template text not null,
  sound_media_id uuid,
  image_media_id uuid,
  duration_ms integer not null default 6000 check (duration_ms between 1000 and 60000),
  min_amounts jsonb not null default '{}',
  min_count integer not null default 1 check (min_count between 1 and 1000000),
  foreign key (creator_id, widget_id) references alert_widgets (creator_id, id) on delete cascade,
  foreign key (creator_id, sound_media_id) references media_assets (creator_id, id),
  foreign key (creator_id, image_media_id) references media_assets (creator_id, id),
  unique (widget_id, event)
);
comment on table alert_rules is 'Text, Ton, Bild und Mindestbetrag je Währung für jede Ereignisart. [SW-1]';

create table alert_events (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null references creators,
  event text not null check (event in ('tip', 'new_member', 'purchase', 'channel_follow', 'channel_sub', 'channel_gift', 'channel_cheer')),
  payment_id uuid unique references payments,
  display_name text not null,
  amount_minor bigint,
  currency currency_code,
  message text,
  is_test boolean not null default false,
  released_at timestamptz default now(),
  shown_at timestamptz,
  platform text check (platform in ('twitch', 'kick')),
  quantity integer,
  integration_event_id uuid unique references integration_events on delete set null,
  created_at timestamptz not null default now(),
  check ((platform is not null) = (event like 'channel\_%'))
);
create index on alert_events (creator_id, created_at desc);
comment on table alert_events is 'Ausgelöste Alerts, wiederholbar nach einem Verbindungsabbruch. [SW-1]';

-- Highlights: kurze Clips im Hochformat aus einem langen Video.
create table highlight_runs (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null references creators,
  media_id uuid not null references media_assets,
  created_by uuid references users,
  status text not null default 'queued' check (status in ('queued', 'transcribing', 'choosing', 'ready', 'failed')),
  error text check (error in ('no_speech', 'no_highlights', 'interrupted')),
  source_ms bigint not null check (source_ms > 0),
  words jsonb,
  created_at timestamptz not null default now(),
  finished_at timestamptz,
  deleted_at timestamptz
);
create index on highlight_runs (creator_id, id desc);
create index on highlight_runs (media_id);
comment on table highlight_runs is 'Suche nach Highlights in einem Video. Gelöschte bleiben ohne Inhalt stehen, weil ihre Länge zum Verbrauch des Monats zählt.';
comment on column highlight_runs.words is 'Gesprochene Wörter mit Beginn und Ende in Millisekunden.';

create table highlight_clips (
  id uuid primary key default uuid_v7(),
  run_id uuid not null references highlight_runs on delete cascade,
  creator_id uuid not null references creators,
  position int not null,
  title text not null check (title <> ''),
  reason text not null default '',
  post_text text not null default '',
  starts_at_ms int not null check (starts_at_ms >= 0),
  ends_at_ms int not null,
  words jsonb not null default '[]',
  framing text not null default 'follow' check (framing in ('follow', 'fill', 'fit')),
  focus int not null default 50 check (focus between 0 and 100),
  show_captions boolean not null default true,
  show_link boolean not null default true,
  status text not null default 'queued' check (status in ('queued', 'ready', 'failed')),
  revision int not null default 1,
  storage_key text,
  size_bytes bigint,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at_ms > starts_at_ms),
  unique (run_id, position)
);
create index on highlight_clips (creator_id);
comment on table highlight_clips is 'Ein Clip aus einem Video. Jede Änderung am Bild erhöht revision; der Worker verwirft, was er für eine ältere geschnitten hat.';
comment on column highlight_clips.focus is 'Welcher Teil eines breiten Bildes zu sehen ist: 0 ganz links, 100 ganz rechts. Folgt der Ausschnitt den Personen, gilt es dort, wo niemand zu sehen ist.';

create table funding_goals (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null references creators,
  title text not null check (title <> ''),
  text text not null default '',
  currency currency_code not null,
  target_minor bigint not null check (target_minor > 0),
  counts text not null default 'tips' check (counts in ('tips', 'all')),
  starts_at timestamptz not null default now(),
  ends_at timestamptz check (ends_at > starts_at),
  closed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index on funding_goals (creator_id) where closed_at is null;
create index on funding_goals (creator_id, id desc);
comment on table funding_goals is 'Finanzierungsziel eines Creators. Der Stand ergibt sich aus den Zahlungen seit dem Start; höchstens eines ist offen. [E-11]';

create table overlay_widgets (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null references creators,
  kind text not null check (kind in ('recent', 'top', 'goal')),
  name text not null,
  token_hash bytea not null unique,
  design jsonb not null default '{}',
  item_count integer not null default 5 check (item_count between 1 and 10),
  period text not null default 'month' check (period in ('day', 'week', 'month', 'all')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on overlay_widgets (creator_id);
comment on table overlay_widgets is 'Dauerhafte Einblendung im Stream: letzte Unterstützer, Bestenliste oder Finanzierungsziel. Der geheime Link enthält das Token. [SW-2, E-11]';

create table stream_message_settings (
  creator_id uuid primary key references creators,
  approval boolean not null default false,
  read_aloud boolean not null default false,
  min_amounts jsonb not null default '{}',
  moderator_token_hash bytea unique,
  updated_at timestamptz not null default now()
);
comment on table stream_message_settings is 'Nachrichten zum Trinkgeld im Stream: Freigabe, Vorlesen und Mindestbetrag je Währung. Wer den Link mit dem Token hat, darf freigeben. [SW-3]';

create table stream_messages (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null references creators,
  alert_event_id uuid not null unique references alert_events on delete cascade,
  status text not null check (status in ('pending', 'approved', 'rejected')),
  read_aloud boolean not null,
  decided_by text check (decided_by in ('creator', 'moderator')),
  decided_at timestamptz,
  created_at timestamptz not null default now()
);
create index on stream_messages (creator_id, id) where status = 'pending';
comment on table stream_messages is 'Bezahlte Nachricht im Stream mit Freigabe. Text, Name und Betrag stehen im Alert. [SW-3]';

create table referral_links (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null references creators,
  code citext not null unique,
  kind text not null default 'creator' check (kind in ('creator', 'fan')),
  created_at timestamptz not null default now()
);
create index on referral_links (creator_id);
comment on table referral_links is 'Empfehlungslinks. In Stufe 1 nur Creator wirbt Creator. [W-2]';

create table referral_conversions (
  id uuid primary key default uuid_v7(),
  referral_link_id uuid not null references referral_links,
  referred_creator_id uuid not null unique references creators,
  share_bps bps not null,
  starts_at timestamptz not null default now(),
  ends_at timestamptz not null default now() + interval '12 months',
  check (ends_at > starts_at)
);
create index on referral_conversions (referral_link_id);
comment on table referral_conversions is 'Geworbene Creator mit Anteil an der Plattformgebühr während 12 Monaten. [W-2]';

create table imports (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null references creators,
  source text not null check (source in ('patreon_api', 'patreon_csv')),
  status text not null default 'uploaded' check (status in ('uploaded', 'parsing', 'needs_mapping', 'ready', 'inviting', 'done', 'failed')),
  file_media_id uuid,
  access_token_encrypted bytea,
  discount_percent smallint check (discount_percent between 1 and 100),
  discount_months smallint check (discount_months between 1 and 12),
  consent_confirmed_at timestamptz,
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (creator_id, id),
  foreign key (creator_id, file_media_id) references media_assets (creator_id, id)
);
comment on table imports is 'Umzug von Patreon mit Wechselrabatt. consent_confirmed_at: der Creator bestätigt, dass er die Mitglieder anschreiben darf. [W-1, ON-2]';

create table import_tiers (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null,
  import_id uuid not null,
  external_id text not null,
  name text not null,
  amount_minor bigint,
  currency text,
  tier_id uuid,
  unique (import_id, external_id),
  unique (import_id, id),
  foreign key (creator_id, import_id) references imports (creator_id, id) on delete cascade,
  foreign key (creator_id, tier_id) references tiers (creator_id, id)
);
comment on table import_tiers is 'Zuordnung der Patreon-Stufen zu eigenen Stufen. [W-1]';

create table import_members (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null,
  import_id uuid not null,
  import_tier_id uuid,
  email citext not null,
  name text,
  member_since date,
  invite_token_hash bytea unique,
  offer_id uuid,
  invited_at timestamptz,
  opened_at timestamptz,
  joined_subscription_id uuid,
  unsubscribed_at timestamptz,
  unique (import_id, email),
  foreign key (creator_id, import_id) references imports (creator_id, id) on delete cascade,
  foreign key (import_id, import_tier_id) references import_tiers (import_id, id),
  foreign key (creator_id, offer_id) references offers (creator_id, id),
  foreign key (creator_id, joined_subscription_id) references subscriptions (creator_id, id)
);
comment on table import_members is 'Übernommene Mitglieder mit persönlichem Einladungslink. [W-1]';

-- ───────────────────────────── Mitglieder, Mitteilungen, Auswertung ─────────────────────────────

create table member_notes (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null references creators,
  user_id uuid not null references users,
  author_user_id uuid not null references users,
  body text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on member_notes (creator_id, user_id);
comment on table member_notes is 'Interne Notizen zu Mitgliedern. [ST-4]';

create table member_segments (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null references creators,
  name text not null,
  filter jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (creator_id, name)
);
comment on table member_segments is 'Gespeicherte Filter als Segmente. [ST-4]';

create table notification_prefs (
  id uuid primary key default uuid_v7(),
  user_id uuid not null references users on delete cascade,
  creator_id uuid references creators,
  kind text not null check (kind in ('new_post', 'live', 'message', 'comment_reply', 'offer', 'creator_sales', 'creator_tasks')),
  email_enabled boolean not null default true,
  updated_at timestamptz not null default now()
);
create unique index notification_prefs_unique on notification_prefs (user_id, kind, coalesce(creator_id, '00000000-0000-0000-0000-000000000000'));
comment on table notification_prefs is 'E-Mail-Einstellungen je Creator und Art. creator_id leer = Vorgabe für alle. Belege und Zahlungsprobleme gehen immer hinaus. [F-6]';

create table email_messages (
  id uuid primary key default uuid_v7(),
  creator_id uuid references creators,
  user_id uuid references users,
  to_email citext not null,
  kind text not null check (kind in ('sign_in', 'receipt', 'new_post', 'live', 'message', 'comment_reply', 'payment_failed', 'subscription', 'invite', 'guardian_consent', 'moderation', 'export_ready', 'creator_sales', 'creator_tasks', 'account_deletion')),
  post_id uuid references posts,
  status text not null default 'queued' check (status in ('queued', 'sent', 'delivered', 'bounced', 'complained', 'failed')),
  provider_message_id text unique,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);
create unique index email_messages_post_once on email_messages (post_id, user_id) where kind = 'new_post';
create index on email_messages (user_id, created_at desc);
comment on table email_messages is 'Versand und Zustellstatus; jeder Beitrag geht höchstens einmal an jeden Fan. [I-8, F-6, B-1, W-1]';

create table email_suppressions (
  email citext primary key,
  reason text not null check (reason in ('bounce', 'complaint')),
  created_at timestamptz not null default now()
);
comment on table email_suppressions is 'Adressen, die nach Rückläufer oder Beschwerde keine E-Mail mehr erhalten. [I-8]';

create table privacy_consents (
  id uuid primary key default uuid_v7(),
  user_id uuid references users on delete cascade,
  anonymous_id uuid,
  analytics boolean not null,
  policy_version text not null,
  created_at timestamptz not null default now(),
  check (num_nonnulls(user_id, anonymous_id) >= 1)
);
create index on privacy_consents (user_id, created_at desc);
comment on table privacy_consents is 'Einwilligung in die Messung des Nutzerverhaltens (PRD Abschnitt 12). [ON-11, W-3]';

create table analytics_daily (
  id uuid primary key default uuid_v7(),
  creator_id uuid references creators,
  day date not null,
  metric text not null,
  dimension text not null default '',
  currency currency_code,
  value bigint not null
);
create unique index analytics_daily_unique on analytics_daily (coalesce(creator_id, '00000000-0000-0000-0000-000000000000'), day, metric, dimension, coalesce(currency, ''));
comment on table analytics_daily is 'Tageswerte je Creator oder für die Plattform (creator_id leer), ohne Personenbezug. [ST-2, ST-3, W-3, A-8, MB-9, ON-11]';

create table post_stats_daily (
  creator_id uuid not null,
  post_id uuid not null,
  day date not null,
  source text not null default 'direct',
  views integer not null default 0,
  preview_views integer not null default 0,
  purchases integer not null default 0,
  primary key (post_id, day, source),
  foreign key (creator_id, post_id) references posts (creator_id, id) on delete cascade
);
comment on table post_stats_daily is 'Aufrufe, Vorschau-Besuche und Käufe je Beitrag und Herkunft; Umsatz kommt aus payments. [V-8, ST-3]';

create table video_usage_monthly (
  creator_id uuid not null references creators,
  month date not null check (extract(day from month) = 1),
  free_seconds bigint not null default 0 check (free_seconds >= 0),
  paid_seconds bigint not null default 0 check (paid_seconds >= 0),
  warned_at timestamptz,
  limit_reached_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (creator_id, month)
);
comment on table video_usage_monthly is 'Abgespielte Videosekunden je Creator und Monat. Nur free_seconds zählt gegen die Grenze des Tarifs; paid_seconds dient der Kostenkontrolle. [I-6, S-7]';

create table export_jobs (
  id uuid primary key default uuid_v7(),
  requested_by uuid not null references users,
  creator_id uuid references creators,
  kind text not null check (kind in ('creator_full', 'members', 'content', 'revenue', 'accounting', 'personal_data')),
  period_start date,
  period_end date,
  status text not null default 'queued' check (status in ('queued', 'running', 'ready', 'failed', 'expired')),
  storage_key text,
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  check ((kind = 'personal_data') = (creator_id is null))
);
create index on export_jobs (requested_by, created_at desc);
comment on table export_jobs is 'Exporte für Creator und Datenexport für Fans. [ST-5, ST-6, F-7]';

create table deletion_requests (
  id uuid primary key default uuid_v7(),
  user_id uuid not null references users,
  status text not null default 'scheduled' check (status in ('scheduled', 'canceled', 'completed')),
  execute_at timestamptz not null,
  created_at timestamptz not null default now(),
  completed_at timestamptz,
  check (execute_at <= created_at + interval '30 days')
);
create unique index deletion_requests_one_open on deletion_requests (user_id) where status = 'scheduled';
comment on table deletion_requests is 'Kontolöschung innert 30 Tagen. Das Konto wird anonymisiert; Buchungen bleiben für die Aufbewahrungspflicht. [F-7]';

-- ───────────────────────────── Betrieb und Moderation ─────────────────────────────

create table reports (
  id uuid primary key default uuid_v7(),
  creator_id uuid references creators,
  reporter_user_id uuid references users,
  reporter_email citext,
  target_type text not null check (target_type in ('creator', 'post', 'comment', 'message', 'product', 'media')),
  target_id uuid not null,
  category text not null check (category in ('illegal', 'adult', 'harassment', 'fraud', 'copyright', 'minor_safety', 'spam', 'other')),
  description text,
  copyright_claim jsonb,
  status text not null default 'open' check (status in ('open', 'in_review', 'actioned', 'dismissed')),
  assigned_to uuid references users,
  due_at timestamptz not null,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  check (num_nonnulls(reporter_user_id, reporter_email) >= 1),
  check (category <> 'copyright' or copyright_claim is not null)
);
create index on reports (status, due_at);
create index on reports (target_type, target_id);
comment on table reports is 'Meldungen mit Frist, Urheberrecht als eigene Kategorie mit Pflichtangaben. [A-3, A-5]';

create table moderation_actions (
  id uuid primary key default uuid_v7(),
  report_id uuid references reports,
  creator_id uuid references creators,
  target_type text not null check (target_type in ('creator', 'user', 'post', 'comment', 'message', 'product', 'media')),
  target_id uuid not null,
  action text not null check (action in ('block_content', 'suspend_account', 'hold_payouts', 'lift')),
  reason text not null,
  notified_at timestamptz,
  lifts_action_id uuid references moderation_actions,
  created_by uuid references users,
  created_at timestamptz not null default now(),
  check ((action = 'lift') = (lifts_action_id is not null))
);
create index on moderation_actions (target_type, target_id);
comment on table moderation_actions is 'Massnahmen mit Begründung an den Betroffenen. [A-4, A-5]';

create table support_access_sessions (
  id uuid primary key default uuid_v7(),
  admin_user_id uuid not null references users,
  subject_user_id uuid not null references users,
  reason text not null,
  started_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '30 minutes',
  ended_at timestamptz
);
create index on support_access_sessions (subject_user_id);
comment on table support_access_sessions is 'Nur lesende Support-Ansicht; jede Sitzung und jeder Abruf stehen zusätzlich in audit_log. [A-7]';

create table feature_flags (
  key text primary key,
  description text not null,
  enabled boolean not null default false,
  rules jsonb not null default '{}',
  updated_by uuid references users,
  updated_at timestamptz not null default now()
);
comment on table feature_flags is 'Schalter für Funktionen. [A-9]';

create table system_messages (
  id uuid primary key default uuid_v7(),
  audience text not null check (audience in ('all', 'creators', 'fans')),
  severity text not null check (severity in ('info', 'warning', 'critical')),
  body_de text not null,
  body_en text not null,
  starts_at timestamptz not null default now(),
  ends_at timestamptz,
  created_by uuid not null references users
);
comment on table system_messages is 'Systemmeldungen in beiden Oberflächensprachen. [A-9]';

create table audit_log (
  id uuid primary key default uuid_v7(),
  actor_user_id uuid,
  actor_kind text not null check (actor_kind in ('admin', 'moderator', 'creator', 'system')),
  creator_id uuid,
  action text not null,
  target_type text not null,
  target_id text,
  details jsonb not null default '{}',
  ip inet,
  created_at timestamptz not null default now()
);
create index on audit_log (created_at desc);
create index on audit_log (target_type, target_id);
comment on table audit_log is 'Unveränderbares Protokoll aller Admin-Aktionen. [A-10, A-7, A-4]';

-- ───────────────────────────── Regeln in der Datenbank ─────────────────────────────

create function forbid_change() returns trigger language plpgsql as $$
begin
  raise exception '% ist nur ergänzbar', tg_table_name using errcode = 'restrict_violation';
end $$;
create trigger ledger_entries_append_only before update or delete or truncate on ledger_entries for each statement execute function forbid_change();
create trigger ledger_transactions_append_only before update or delete or truncate on ledger_transactions for each statement execute function forbid_change();
create trigger audit_log_append_only before update or delete or truncate on audit_log for each statement execute function forbid_change();

create function check_ledger_balanced() returns trigger language plpgsql as $$
declare tx uuid := coalesce(to_jsonb(new) ->> 'transaction_id', to_jsonb(new) ->> 'id')::uuid;
begin
  if not exists (select 1 from ledger_entries where transaction_id = tx) then
    raise exception 'Buchung % hat keine Einträge', tx using errcode = 'check_violation';
  end if;
  if exists (select 1 from ledger_entries where transaction_id = tx group by currency having sum(amount_minor) <> 0) then
    raise exception 'Buchung % ergibt nicht null', tx using errcode = 'check_violation';
  end if;
  return null;
end $$;
create constraint trigger ledger_entries_balanced after insert on ledger_entries deferrable initially deferred for each row execute function check_ledger_balanced();
create constraint trigger ledger_transactions_not_empty after insert on ledger_transactions deferrable initially deferred for each row execute function check_ledger_balanced();

create function touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;
do $$ declare t text; begin
  for t in select c.table_name from information_schema.columns c join information_schema.tables b using (table_schema, table_name)
           where c.table_schema = 'public' and c.column_name = 'updated_at' and b.table_type = 'BASE TABLE' loop
    execute format('create trigger %I before update on %I for each row execute function touch_updated_at()', t || '_touch', t);
  end loop;
end $$;

-- Die eine Zugriffsprüfung (PRD Abschnitt 11). API, Medien-Links und Postfach rufen nur diese Funktion auf.
-- p_user ist null für Besucher ohne Konto.
create function can_access(p_user uuid, p_type text, p_id uuid) returns boolean language sql stable as $$
  select case p_type
    when 'post' then exists (
      select 1 from posts p join creators c on c.id = p.creator_id
      where p.id = p_id and (
        c.owner_user_id = p_user
        or (p.status in ('published', 'archived') and p.deleted_at is null and c.status = 'published' and (
          exists (select 1 from post_access_rules r where r.post_id = p.id and p.status = 'published'
                    and (r.available_from is null or r.available_from <= now())
                    and (r.kind = 'public'
                      or (r.kind = 'follower' and (
                            exists (select 1 from follows f where f.creator_id = p.creator_id and f.user_id = p_user and f.unfollowed_at is null)
                         or exists (select 1 from entitlements e where e.creator_id = p.creator_id and e.user_id = p_user and e.resource_type = 'tier'
                                      and e.revoked_at is null and e.starts_at <= now() and (e.ends_at is null or e.ends_at > now()))))
                      or (r.kind = 'tier' and exists (
                            select 1 from entitlements e where e.user_id = p_user and e.resource_type = 'tier' and e.resource_id = r.tier_id
                              and e.revoked_at is null and e.starts_at <= now() and (e.ends_at is null or e.ends_at > now())))))
          or exists (select 1 from entitlements e where e.user_id = p_user and e.resource_type = 'post' and e.resource_id = p.id
                       and e.revoked_at is null and e.starts_at <= now() and (e.ends_at is null or e.ends_at > now()))))))
    when 'message_unlock' then exists (
      select 1 from message_unlocks u join messages m on m.id = u.message_id join creators c on c.id = u.creator_id
      where u.id = p_id and m.status = 'sent' and (c.owner_user_id = p_user or c.status <> 'suspended' and exists (
        select 1 from entitlements e where e.user_id = p_user and e.resource_type = 'message_unlock' and e.resource_id = u.id
          and e.revoked_at is null and e.starts_at <= now() and (e.ends_at is null or e.ends_at > now()))))
    when 'product' then exists (
      select 1 from products p join creators c on c.id = p.creator_id
      where p.id = p_id and (c.owner_user_id = p_user or (p.status <> 'blocked' and p.deleted_at is null and c.status <> 'suspended' and exists (
        select 1 from entitlements e where e.user_id = p_user and e.resource_type = 'product' and e.resource_id = p.id
          and e.revoked_at is null and e.starts_at <= now() and (e.ends_at is null or e.ends_at > now())))))
    else false
  end
$$;
comment on function can_access is 'Einzige Zugriffsprüfung für Beiträge, Produkte und gesperrte Anhänge.';
