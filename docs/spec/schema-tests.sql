-- Prüft die Regeln des Schemas. Läuft in einer Transaktion und hinterlässt nichts.
-- Aufruf auf einer leeren Datenbank nach schema.sql: psql -v ON_ERROR_STOP=1 -f schema-tests.sql
begin;

create function pg_temp.must_fail(p_sql text, p_name text) returns void language plpgsql as $$
begin
  begin
    execute p_sql;
    set constraints all immediate;
  exception when others then
    set constraints all deferred;
    raise notice 'ok   %  (%)', p_name, sqlerrm;
    return;
  end;
  raise exception 'FEHLER: % wurde nicht verhindert', p_name;
end $$;
create function pg_temp.must_be(p_actual anyelement, p_expected anyelement, p_name text) returns void language plpgsql as $$
begin
  if p_actual is distinct from p_expected then raise exception 'FEHLER: %: % statt %', p_name, p_actual, p_expected; end if;
  raise notice 'ok   %', p_name;
end $$;

insert into users (id, email) values
  ('00000000-0000-7000-8000-000000000001', 'creator-a@example.com'),
  ('00000000-0000-7000-8000-000000000002', 'creator-b@example.com'),
  ('00000000-0000-7000-8000-000000000003', 'fan@example.com'),
  ('00000000-0000-7000-8000-000000000004', 'admin@example.com');
insert into creators (id, owner_user_id, handle, name, status) values
  ('00000000-0000-7000-8000-00000000000a', '00000000-0000-7000-8000-000000000001', 'creator-a', 'A', 'published'),
  ('00000000-0000-7000-8000-00000000000b', '00000000-0000-7000-8000-000000000002', 'creator-b', 'B', 'published');
insert into tiers (id, creator_id, name, rank, status) values
  ('00000000-0000-7000-8000-0000000000a1', '00000000-0000-7000-8000-00000000000a', 'Stufe A', 1, 'published'),
  ('00000000-0000-7000-8000-0000000000b1', '00000000-0000-7000-8000-00000000000b', 'Stufe B', 1, 'published');
insert into posts (id, creator_id, type, title, slug, status, published_at) values
  ('00000000-0000-7000-8000-0000000000f1', '00000000-0000-7000-8000-00000000000a', 'text', 'Einzelkauf', 'einzelkauf', 'published', now()),
  ('00000000-0000-7000-8000-0000000000f2', '00000000-0000-7000-8000-00000000000a', 'text', 'Früher Zugang', 'frueh', 'published', now());
insert into post_access_rules (creator_id, post_id, kind) values
  ('00000000-0000-7000-8000-00000000000a', '00000000-0000-7000-8000-0000000000f1', 'purchase');
insert into post_access_rules (creator_id, post_id, kind, tier_id, available_from) values
  ('00000000-0000-7000-8000-00000000000a', '00000000-0000-7000-8000-0000000000f2', 'tier', '00000000-0000-7000-8000-0000000000a1', null),
  ('00000000-0000-7000-8000-00000000000a', '00000000-0000-7000-8000-0000000000f2', 'public', null, now() + interval '7 days');

-- Abnahme 4: Einzelpreis sperrt Nicht-Käufer; frühere Freigabe wirkt je Regel (I-4)
select pg_temp.must_be(can_access('00000000-0000-7000-8000-000000000003', 'post', '00000000-0000-7000-8000-0000000000f1'), false, 'Nicht-Käufer ist gesperrt');
select pg_temp.must_be(can_access(null, 'post', '00000000-0000-7000-8000-0000000000f1'), false, 'Besucher ist gesperrt');
select pg_temp.must_be(can_access(null, 'post', '00000000-0000-7000-8000-0000000000f2'), false, 'Öffentlich erst in 7 Tagen');
select pg_temp.must_be(can_access('00000000-0000-7000-8000-000000000001', 'post', '00000000-0000-7000-8000-0000000000f1'), true, 'Creator sieht eigenen Beitrag');

insert into orders (id, creator_id, user_id, status, currency, total_minor) values
  ('00000000-0000-7000-8000-0000000000d1', '00000000-0000-7000-8000-00000000000a', '00000000-0000-7000-8000-000000000003', 'paid', 'EUR', 1000);
insert into entitlements (user_id, creator_id, resource_type, resource_id, source_type, source_id) values
  ('00000000-0000-7000-8000-000000000003', '00000000-0000-7000-8000-00000000000a', 'post', '00000000-0000-7000-8000-0000000000f1', 'order', '00000000-0000-7000-8000-0000000000d1');
insert into entitlements (user_id, creator_id, resource_type, resource_id, source_type, source_id, ends_at) values
  ('00000000-0000-7000-8000-000000000003', '00000000-0000-7000-8000-00000000000a', 'tier', '00000000-0000-7000-8000-0000000000a1', 'subscription', gen_random_uuid(), now() + interval '37 days');
select pg_temp.must_be(can_access('00000000-0000-7000-8000-000000000003', 'post', '00000000-0000-7000-8000-0000000000f1'), true, 'Käufer hat Zugriff');
select pg_temp.must_be(can_access('00000000-0000-7000-8000-000000000003', 'post', '00000000-0000-7000-8000-0000000000f2'), true, 'Mitglied hat früheren Zugang');
update posts set status = 'archived' where id = '00000000-0000-7000-8000-0000000000f1';
select pg_temp.must_be(can_access('00000000-0000-7000-8000-000000000003', 'post', '00000000-0000-7000-8000-0000000000f1'), true, 'Käufer behält archivierten Beitrag');

-- Abnahme 8: Rechenbeispiel aus PRD Abschnitt 9 (EUR 10, 0.59 Zahlungsgebühr, 0.50 Plattformgebühr, 8.91 netto)
insert into payments (id, creator_id, user_id, order_id, status, method, currency, gross_minor, processing_fee_minor, platform_fee_bps, platform_fee_minor, creator_net_minor, stripe_charge_id)
values ('00000000-0000-7000-8000-0000000000e1', '00000000-0000-7000-8000-00000000000a', '00000000-0000-7000-8000-000000000003', '00000000-0000-7000-8000-0000000000d1', 'succeeded', 'card', 'EUR', 1000, 59, 500, 50, 891, 'ch_1');
insert into ledger_transactions (id, kind, payment_id, source_key) values ('00000000-0000-7000-8000-0000000000c1', 'payment', '00000000-0000-7000-8000-0000000000e1', 'ch_1');
insert into ledger_entries (transaction_id, creator_id, account, currency, amount_minor) values
  ('00000000-0000-7000-8000-0000000000c1', null, 'gross', 'EUR', 1000),
  ('00000000-0000-7000-8000-0000000000c1', null, 'processing_fee', 'EUR', -59),
  ('00000000-0000-7000-8000-0000000000c1', null, 'platform_fee', 'EUR', -50),
  ('00000000-0000-7000-8000-0000000000c1', '00000000-0000-7000-8000-00000000000a', 'creator_balance', 'EUR', -891);
set constraints all immediate;
set constraints all deferred;
select pg_temp.must_be((select sum(amount_minor)::int from ledger_entries where transaction_id = '00000000-0000-7000-8000-0000000000c1'), 0, 'Buchung ergibt null');
select pg_temp.must_fail($$insert into ledger_entries (transaction_id, account, currency, amount_minor) values ('00000000-0000-7000-8000-0000000000c1', 'gross', 'EUR', 1)$$, 'Unausgeglichene Buchung');
select pg_temp.must_fail($$insert into ledger_transactions (kind, source_key) values ('adjustment', 'leer')$$, 'Buchung ohne Einträge');
select pg_temp.must_fail($$insert into ledger_transactions (kind, source_key) values ('payment', 'ch_1')$$, 'Abnahme 10: zweite Buchung derselben Zahlung');
select pg_temp.must_fail($$update ledger_entries set amount_minor = 5$$, 'Kontobuch ändern');
select pg_temp.must_fail($$delete from ledger_entries$$, 'Kontobuch löschen');
select pg_temp.must_fail($$update payments set creator_net_minor = 900$$, 'Netto passt nicht zu Brutto und Gebühren');

-- Abnahme 9: Erstattung entzieht den Zugriff
update entitlements set revoked_at = now(), revoke_reason = 'refund' where source_id = '00000000-0000-7000-8000-0000000000d1';
select pg_temp.must_be(can_access('00000000-0000-7000-8000-000000000003', 'post', '00000000-0000-7000-8000-0000000000f1'), false, 'Abnahme 9: Zugriff nach Erstattung entzogen');

-- Abnahme 13: Sperre wirkt sofort
update posts set status = 'blocked' where id = '00000000-0000-7000-8000-0000000000f2';
select pg_temp.must_be(can_access('00000000-0000-7000-8000-000000000003', 'post', '00000000-0000-7000-8000-0000000000f2'), false, 'Abnahme 13: Sperre wirkt sofort');
insert into audit_log (actor_kind, action, target_type) values ('admin', 'post.block', 'post');
select pg_temp.must_fail($$delete from audit_log$$, 'Audit-Protokoll löschen');

-- Abnahme 10: doppelter Webhook
insert into webhook_events (provider, event_id, type, payload) values ('stripe', 'evt_1', 'charge.succeeded', '{}');
select pg_temp.must_fail($$insert into webhook_events (provider, event_id, type, payload) values ('stripe', 'evt_1', 'charge.succeeded', '{}')$$, 'Doppelter Webhook');

-- Abnahme 3: genau eine TWINT-Ermächtigung je Fan, zwei Abos bei zwei Creatorn
insert into stripe_customers (user_id, currency, stripe_customer_id) values
  ('00000000-0000-7000-8000-000000000003', 'CHF', 'cus_chf'), ('00000000-0000-7000-8000-000000000003', 'EUR', 'cus_eur');
insert into payment_methods (id, user_id, currency, type, stripe_payment_method_id) values
  ('00000000-0000-7000-8000-0000000000aa', '00000000-0000-7000-8000-000000000003', 'CHF', 'twint', 'pm_1');
insert into prices (id, creator_id, tier_id, currency, billing_interval, amount_minor) values
  ('00000000-0000-7000-8000-0000000000a2', '00000000-0000-7000-8000-00000000000a', '00000000-0000-7000-8000-0000000000a1', 'CHF', 'month', 500),
  ('00000000-0000-7000-8000-0000000000b2', '00000000-0000-7000-8000-00000000000b', '00000000-0000-7000-8000-0000000000b1', 'CHF', 'month', 900);
insert into subscriptions (creator_id, user_id, tier_id, price_id, currency, status, stripe_subscription_id, payment_method_id) values
  ('00000000-0000-7000-8000-00000000000a', '00000000-0000-7000-8000-000000000003', '00000000-0000-7000-8000-0000000000a1', '00000000-0000-7000-8000-0000000000a2', 'CHF', 'active', 'sub_1', '00000000-0000-7000-8000-0000000000aa'),
  ('00000000-0000-7000-8000-00000000000b', '00000000-0000-7000-8000-000000000003', '00000000-0000-7000-8000-0000000000b1', '00000000-0000-7000-8000-0000000000b2', 'CHF', 'active', 'sub_2', '00000000-0000-7000-8000-0000000000aa');
select pg_temp.must_be((select count(*)::int from subscriptions where payment_method_id = '00000000-0000-7000-8000-0000000000aa' and status = 'active'), 2, 'Abnahme 3: zwei Abos teilen eine Ermächtigung');
select pg_temp.must_fail($$insert into payment_methods (user_id, currency, type, stripe_payment_method_id) values ('00000000-0000-7000-8000-000000000003', 'CHF', 'twint', 'pm_2')$$, 'Zweite TWINT-Ermächtigung');
select pg_temp.must_fail($$insert into payment_methods (user_id, currency, type, stripe_payment_method_id) values ('00000000-0000-7000-8000-000000000003', 'EUR', 'twint', 'pm_3')$$, 'TWINT in EUR');
select pg_temp.must_fail($$update subscriptions set status = 'paused', paused_at = now(), resumes_at = now() + interval '4 months' where stripe_subscription_id = 'sub_1'$$, 'Pause länger als 3 Monate');
select pg_temp.must_fail($$insert into prices (creator_id, tier_id, currency, billing_interval, amount_minor) values ('00000000-0000-7000-8000-00000000000a', '00000000-0000-7000-8000-0000000000a1', 'CHF', 'month', 700)$$, 'Zweiter gültiger Preis derselben Stufe');

-- Abnahme 15: keine Verknüpfung über Creator hinweg
select pg_temp.must_fail($$insert into post_access_rules (creator_id, post_id, kind, tier_id) values ('00000000-0000-7000-8000-00000000000a', '00000000-0000-7000-8000-0000000000f1', 'tier', '00000000-0000-7000-8000-0000000000b1')$$, 'Fremde Stufe in Zugangsregel');
select pg_temp.must_fail($$insert into prices (creator_id, post_id, currency, billing_interval, amount_minor) values ('00000000-0000-7000-8000-00000000000b', '00000000-0000-7000-8000-0000000000f1', 'CHF', 'once', 700)$$, 'Preis auf fremdem Beitrag');

-- Tarife und Gebühren wie entschieden
select pg_temp.must_be((select array_agg(fee_bps::int order by plan_code desc) from fee_rules where item_kind = 'subscription'), array[500, 200, 100, 0], 'Gebühr 5 % Standard, 2 % Pro, 1 % Premium, 0 % Business');
select pg_temp.must_be((select max(fee_bps::int) from fee_rules where item_kind = 'tip'), 0, 'Trinkgeld ohne Plattformgebühr');
select pg_temp.must_be((select array_agg(video_storage_minutes order by code desc) from plans), array[300, 2400, 6000, 12000], 'Video: 5, 40, 100 und 200 Stunden');
select pg_temp.must_be((select array_agg(free_video_minutes_per_month order by code desc) from plans), array[5000, 20000, 60000, 150000], 'Kostenloses Abspielen: 5000, 20000, 60000 und 150000 Minuten');

rollback;
