-- Tarife Premium und Business mit höheren Grenzen und eigenen Vorteilen. [S-7]
alter table plans drop constraint plans_code_check;
alter table plans add constraint plans_code_check check (code in ('standard', 'pro', 'premium', 'business'));
alter table plans
  -- Videos dieses Tarifs kommen beim Umwandeln vor den anderen an die Reihe.
  add column priority_video boolean not null default false,
  -- Beiträge per E-Mail erscheinen nur unter dem Namen des Creators.
  add column own_email_brand boolean not null default false;
insert into plans (code, monthly_price_minor, can_hide_badge, team_roles, public_api, video_storage_minutes, free_video_minutes_per_month, priority_video, own_email_brand)
values
  ('premium', 9900, true, true, true, 6000, 60000, true, true),
  ('business', 14900, true, true, true, 12000, 150000, true, true);
insert into fee_rules (plan_code, item_kind, fee_bps)
select p.code, k.kind, case when k.kind = 'tip' or p.code = 'business' then 0 else 100 end
from plans p cross join unnest(array['subscription','post','product','tip','paid_message','message_unlock']) as k(kind)
where p.code in ('premium', 'business');

alter table creators
  -- Tarif, für den die offene Zahlung gilt.
  add column plan_checkout_code text references plans;
update creators set plan_checkout_code = 'pro' where plan_checkout_session_id is not null;
alter table creator_plans
  -- Kleinerer Tarif, der mit der nächsten Abbuchung gilt.
  add column pending_plan_code text references plans,
  -- Tarif vor dem letzten Wechsel und seit wann der jetzige gilt: Es zählt der Tarif zur Zeit der Zahlung.
  add column previous_plan_code text references plans,
  add column plan_since timestamptz;
comment on table plans is 'Tarife Standard, Pro, Premium und Business. Team-Rollen wirken ab Stufe 2, API ab Stufe 4. free_video_minutes_per_month begrenzt nur das Abspielen ohne bezahltes Zugriffsrecht. [S-7, A-9, I-6]';
