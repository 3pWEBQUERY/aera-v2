-- Persönlicher Rabatt im Kündigungsablauf. [B-2]
alter table creators
  add column retention_percent_off bps check (retention_percent_off between 100 and 5000),
  add column retention_months smallint check (retention_months between 1 and 12),
  add constraint creators_retention_check check ((retention_percent_off is null) = (retention_months is null));
comment on column creators.retention_percent_off is 'Rabatt in Basispunkten für Mitglieder, die wegen des Preises kündigen wollen. Leer: kein Rabatt. [B-2]';

alter table cancellation_feedback
  add column offer_id uuid,
  add foreign key (creator_id, offer_id) references offers (creator_id, id);
comment on column cancellation_feedback.offer_id is 'Der gezeigte Rabatt, damit genau dieser gilt, auch wenn der Creator ihn inzwischen ändert. [B-2]';

alter table offers add column ended_at timestamptz;
comment on column offers.ended_at is 'Vorzeitig beendet, etwa beim Wechsel auf jährliche Zahlung. [B-2]';
create index on offers (creator_id, redeemed_subscription_id);
