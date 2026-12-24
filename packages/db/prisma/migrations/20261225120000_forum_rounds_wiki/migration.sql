-- Fragerunden mit bezahlten Fragen (FO-18) und die Wiki-Seite je Forum (FO-19).

create table forum_question_rounds (
  thread_id uuid primary key,
  creator_id uuid not null,
  starts_at timestamptz not null default now(),
  ends_at timestamptz not null,
  foreign key (creator_id, thread_id) references forum_threads (creator_id, id) on delete cascade,
  unique (creator_id, thread_id),
  check (ends_at > starts_at)
);
comment on table forum_question_rounds is 'Zeitraum einer Fragerunde, eines Themas der Art questions. Fragen sind die Antworten der obersten Ebene. [FO-18]';

create table forum_question_prices (
  thread_id uuid not null references forum_question_rounds on delete cascade,
  currency currency_code not null,
  amount_minor bigint not null check (amount_minor > 0),
  primary key (thread_id, currency)
);
comment on table forum_question_prices is 'Preis einer bezahlten Frage je Währung. Ohne Preis nimmt die Runde nur kostenlose Fragen an. [FO-18, E-7]';

create table forum_paid_questions (
  order_id uuid primary key,
  creator_id uuid not null references creators,
  -- Leer, sobald das Thema oder die Frage endgültig gelöscht ist. Bestellung und Zahlung bleiben.
  thread_id uuid references forum_threads on delete set null,
  comment_id uuid unique references forum_comments on delete set null,
  blocks jsonb not null default '[]',
  held boolean not null default false,
  status text not null default 'awaiting_payment' check (status in ('awaiting_payment', 'open', 'answered', 'refunded')),
  answer_due_at timestamptz,
  answer_comment_id uuid references forum_comments on delete set null,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (creator_id, order_id) references orders (creator_id, id),
  check (status = 'awaiting_payment' or answer_due_at is not null)
);
create unique index on forum_paid_questions (creator_id, order_id);
create index on forum_paid_questions (thread_id);
create index on forum_paid_questions (answer_comment_id);
create index forum_paid_questions_open on forum_paid_questions (answer_due_at) where status = 'open';
comment on table forum_paid_questions is 'Bezahlte Frage. Der Text wartet hier auf die Zahlung und wird dann zur Antwort im Thema. Der Transfer folgt mit der Antwort des Creators, sonst wird automatisch erstattet. [FO-18]';

create table forum_wiki_pages (
  forum_id uuid primary key,
  creator_id uuid not null,
  blocks jsonb not null default '[]',
  revision integer not null check (revision > 0),
  updated_by uuid not null references users,
  updated_at timestamptz not null default now(),
  foreign key (creator_id, forum_id) references forums (creator_id, id) on delete cascade,
  unique (creator_id, forum_id)
);
create index on forum_wiki_pages (updated_by);
comment on table forum_wiki_pages is 'Wiki-Seite eines Forums, gepflegt von Creator und Moderation. Leer heisst: für Besucher nicht da. [FO-19]';

create table forum_wiki_revisions (
  forum_id uuid not null references forum_wiki_pages on delete cascade,
  revision integer not null,
  blocks jsonb not null,
  user_id uuid not null references users,
  created_at timestamptz not null default now(),
  primary key (forum_id, revision)
);
create index on forum_wiki_revisions (user_id);
comment on table forum_wiki_revisions is 'Fassungen einer Wiki-Seite samt der heutigen, damit sich Änderungen zurücknehmen lassen. [FO-19]';

-- Die neuen Werte kommen zu den bestehenden dazu, damit Werte anderer Migrationen bleiben.
do $do$
declare
  change record;
begin
  for change in
    select v.name, v.added, c.conrelid::regclass as target, pg_get_constraintdef(c.oid) as known
    from (values
      ('forum_threads_type_check', array['questions']),
      ('community_notices_kind_check', array['question']),
      ('order_items_kind_check', array['question']),
      ('fee_rules_item_kind_check', array['question']),
      ('refunds_reason_check', array['question_unanswered', 'question_removed'])
    ) as v (name, added) join pg_constraint c on c.conname = v.name
  loop
    if position('ARRAY[' in change.known) = 0 then
      raise exception '% sieht anders aus als erwartet', change.name;
    end if;
    execute format('alter table %s drop constraint %I', change.target, change.name);
    execute format('alter table %s add constraint %I %s', change.target, change.name, replace(change.known, 'ARRAY[',
      'ARRAY[' || (select string_agg(quote_literal(value) || '::text, ', '') from unnest(change.added) as value)));
  end loop;
end;
$do$;

-- Dieselbe Gebühr wie für bezahlte Nachrichten, auch wo sie für einen Tarif oder Creator schon geändert wurde.
insert into fee_rules (plan_code, creator_id, item_kind, fee_bps, valid_from, valid_until)
select plan_code, creator_id, 'question', fee_bps, valid_from, valid_until from fee_rules where item_kind = 'paid_message';
