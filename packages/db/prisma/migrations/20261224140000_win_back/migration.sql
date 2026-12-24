-- Rückgewinnung: automatische Angebote nach dem Ende einer Mitgliedschaft. [B-4]
create table win_back_steps (
  creator_id uuid not null references creators,
  days smallint not null check (days in (30, 60, 90)),
  percent_off bps not null check (percent_off between 100 and 5000),
  duration_months smallint not null check (duration_months between 1 and 12),
  primary key (creator_id, days)
);
comment on table win_back_steps is 'So viele Tage nach dem Ende bekommt ein früheres Mitglied dieses Angebot. Fehlt eine Zeile, kommt dann keines. [B-4]';

alter table offers
  add column token_hash bytea unique,
  add column won_back_from uuid,
  add column win_back_days smallint,
  add foreign key (creator_id, won_back_from) references subscriptions (creator_id, id),
  add unique (won_back_from, win_back_days),
  add constraint offers_win_back_check check ((kind = 'win_back') = (won_back_from is not null and win_back_days is not null));
comment on column offers.token_hash is 'Persönlicher Link aus der E-Mail. [B-4]';
comment on column offers.won_back_from is 'Beendete Mitgliedschaft, nach der das Angebot kam, mit dem Abstand in win_back_days. [B-4]';
create index on subscriptions (ended_at) where status = 'canceled';

-- Hängt eine Art an, statt die Liste neu zu schreiben: So geht keine verloren, die ein anderer Zweig ergänzt.
do $$
declare list text;
begin
  select pg_get_constraintdef(oid) into strict list from pg_constraint
    where conname = 'offers_kind_check' and conrelid = 'offers'::regclass;
  if list not like '%''win_back''%' then
    alter table offers drop constraint offers_kind_check;
    execute 'alter table offers add constraint offers_kind_check '
      || replace(list, '''retention''::text', '''retention''::text, ''win_back''::text');
  end if;
end $$;
