-- Anfragen über das Kontaktformular der Link-Seite. [S-5]
create table link_requests (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null references creators (id),
  form_title text not null,
  name text not null,
  email citext not null,
  phone text,
  message text,
  answers jsonb not null default '[]',
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index on link_requests (creator_id, id desc);
create index on link_requests (creator_id) where read_at is null;
create index on link_requests (email);
create index on link_requests (created_at);
comment on table link_requests is 'Anfragen über das Kontaktformular der Link-Seite. Der Cron löscht sie nach einem Jahr. [S-5]';
comment on column link_requests.form_title is 'Titel des Formulars beim Absenden. Der Baustein selbst kann danach verschwinden.';
comment on column link_requests.answers is 'Fragen des Creators mit den Antworten: [{question, answer}].';

alter table page_sections drop constraint page_sections_kind_check;
alter table page_sections add constraint page_sections_kind_check check (kind in (
  'header', 'about', 'offers', 'posts', 'courses', 'events', 'faq',
  'link', 'heading', 'text', 'socials', 'embed', 'pictures', 'follow', 'dates', 'countdown', 'code', 'contact', 'form'
));

alter table email_messages drop constraint email_messages_kind_check;
alter table email_messages add constraint email_messages_kind_check
  check (kind in ('sign_in', 'receipt', 'new_post', 'message', 'comment_reply', 'payment_failed', 'subscription', 'invite', 'guardian_consent', 'moderation', 'export_ready', 'creator_sales', 'creator_tasks', 'account_deletion', 'link_request'));
