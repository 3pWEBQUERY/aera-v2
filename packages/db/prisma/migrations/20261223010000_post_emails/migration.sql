-- Beiträge per E-Mail. Der Link zum Abmelden gilt ohne Anmeldung und verfällt nicht. [I-8, F-6]
alter table email_messages add column unsubscribe_token_hash bytea unique;
create index on posts (published_at) where status = 'published' and send_as_email and email_sent_at is null;
