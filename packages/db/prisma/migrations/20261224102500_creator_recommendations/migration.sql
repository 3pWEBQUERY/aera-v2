-- Zwei Creator empfehlen sich gegenseitig auf ihren Seiten. [W-5]
create table creator_recommendations (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null references creators,
  partner_id uuid not null references creators,
  status text not null default 'pending' check (status in ('pending', 'active', 'declined', 'ended')),
  creator_note text,
  partner_note text,
  created_at timestamptz not null default now(),
  answered_at timestamptz,
  ended_at timestamptz,
  check (creator_id <> partner_id)
);
create unique index creator_recommendations_one_live on creator_recommendations (least(creator_id, partner_id), greatest(creator_id, partner_id))
  where status in ('pending', 'active');
create index on creator_recommendations (creator_id, status);
create index on creator_recommendations (partner_id, status);
comment on table creator_recommendations is 'Gegenseitige Empfehlung. creator_id fragt an; erst nach der Zusage erscheint jede Seite auf der anderen. [W-5]';
comment on column creator_recommendations.creator_note is 'Satz, mit dem creator_id auf der eigenen Seite partner_id empfiehlt; partner_note umgekehrt.';

do $$
declare def text := (select pg_get_constraintdef(oid) from pg_constraint where conname = 'email_messages_kind_check');
begin
  alter table email_messages drop constraint email_messages_kind_check;
  execute 'alter table email_messages add constraint email_messages_kind_check '
    || replace(def, 'ARRAY[', 'ARRAY[''recommendation''::text, ');
end $$;
