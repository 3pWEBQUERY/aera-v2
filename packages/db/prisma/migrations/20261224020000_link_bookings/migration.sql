-- Termine, die Besucher auf der Link-Seite buchen. [S-5]
create table link_bookings (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null references creators (id),
  title text not null,
  place text,
  name text not null,
  email citext not null,
  message text,
  starts_at timestamptz not null,
  ends_at timestamptz not null check (ends_at > starts_at),
  time_zone text not null,
  locale text not null default 'de' check (locale in ('de', 'en')),
  cancel_token_hash bytea unique,
  created_at timestamptz not null default now(),
  canceled_at timestamptz,
  canceled_by text check (canceled_by in ('creator', 'visitor')),
  check ((canceled_at is null) = (canceled_by is null))
);
create index on link_bookings (creator_id, starts_at);
create index on link_bookings (email);
create index on link_bookings (ends_at);
comment on table link_bookings is 'Termine von der Link-Seite. Der Cron löscht sie ein Jahr nach dem Termin. [S-5]';
comment on column link_bookings.time_zone is 'Zeitzone der Person, die gebucht hat. In ihr stehen die Zeiten in ihren E-Mails.';

alter table page_sections drop constraint page_sections_kind_check;
alter table page_sections add constraint page_sections_kind_check check (kind in (
  'header', 'about', 'offers', 'posts', 'courses', 'events', 'faq',
  'link', 'heading', 'text', 'socials', 'embed', 'pictures', 'follow', 'dates', 'countdown', 'code', 'contact', 'form', 'booking'
));

alter table email_messages drop constraint email_messages_kind_check;
alter table email_messages add constraint email_messages_kind_check
  check (kind in ('sign_in', 'receipt', 'new_post', 'message', 'comment_reply', 'payment_failed', 'subscription', 'invite', 'guardian_consent', 'moderation', 'export_ready', 'creator_sales', 'creator_tasks', 'account_deletion', 'link_request', 'link_booking'));
