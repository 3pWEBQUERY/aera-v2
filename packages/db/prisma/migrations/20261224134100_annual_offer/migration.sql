-- Angebot zum Jahresabo nach zwei bezahlten Monaten. [B-6]
alter table creators add column annual_offer boolean not null default true;
comment on column creators.annual_offer is 'Mitgliedern nach zwei bezahlten Monaten die jährliche Zahlung anbieten. [B-6]';
alter table subscriptions add column annual_offered_at timestamptz;
comment on column subscriptions.annual_offered_at is 'Wann die E-Mail mit dem Jahresangebot eingereiht wurde. Sie kommt nur einmal. [B-6]';
create index on subscriptions (current_period_end) where status = 'active' and annual_offered_at is null;

-- Hängt eine Art an, statt die Liste neu zu schreiben: So geht keine verloren, die ein anderer Zweig ergänzt.
do $$
declare list text;
begin
  select pg_get_constraintdef(oid) into strict list from pg_constraint
    where conname = 'email_messages_kind_check' and conrelid = 'email_messages'::regclass;
  if list not like '%''offer''%' then
    alter table email_messages drop constraint email_messages_kind_check;
    execute 'alter table email_messages add constraint email_messages_kind_check '
      || replace(list, '''sign_in''::text', '''sign_in''::text, ''offer''::text');
  end if;
end $$;
