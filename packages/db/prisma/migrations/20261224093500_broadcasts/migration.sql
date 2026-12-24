-- Rundnachrichten an einen Teil der Follower und Mitglieder (D-5). Jeder Empfänger erhält eine eigene Nachricht in
-- seinem Gespräch.
create table broadcasts (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null references creators,
  created_by uuid not null references users,
  body text,
  filter jsonb not null default '{}',
  currency currency_code,
  amount_minor bigint check (amount_minor > 0),
  send_as_email boolean not null default true,
  status text not null default 'scheduled' check (status in ('scheduled', 'sending', 'sent', 'failed')),
  send_at timestamptz not null default now(),
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  unique (creator_id, id),
  check ((currency is null) = (amount_minor is null))
);
create index broadcasts_due on broadcasts (send_at) where status in ('scheduled', 'sending');
comment on table broadcasts is 'Rundnachricht an eine Auswahl von Followern und Mitgliedern. [D-5]';

create table broadcast_attachments (
  creator_id uuid not null,
  broadcast_id uuid not null,
  media_id uuid not null references media_assets,
  position int not null,
  primary key (broadcast_id, media_id),
  foreign key (creator_id, broadcast_id) references broadcasts (creator_id, id) on delete cascade
);
create index on broadcast_attachments (media_id);
comment on table broadcast_attachments is 'Anhänge einer Rundnachricht. [D-5]';

alter table messages add column broadcast_id uuid references broadcasts on delete set null;
-- Bricht der Versand ab, geht er danach weiter, ohne jemandem doppelt zu schreiben.
create unique index messages_broadcast on messages (broadcast_id, conversation_id) where broadcast_id is not null;

-- Im Postfach des Creators zählt nur, was im Gespräch selbst geschrieben wurde. Sonst schöbe eine Rundnachricht
-- Hunderte Gespräche ohne Antwort nach oben.
alter table conversations add column creator_last_at timestamptz;
update conversations set creator_last_at = last_message_at;
create index on conversations (creator_id, creator_last_at desc);
create function touch_conversation() returns trigger language plpgsql as $$
begin
  update conversations set creator_last_at = greatest(creator_last_at, new.created_at) where id = new.conversation_id;
  return null;
end $$;
create trigger messages_touch_conversation after insert or update of status on messages for each row
  when (new.status = 'sent' and new.broadcast_id is null) execute function touch_conversation();
