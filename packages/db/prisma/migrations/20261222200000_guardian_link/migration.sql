-- Der Link in der E-Mail an die gesetzliche Vertretung gehört zu genau einer Anfrage. [ON-9]
alter table login_tokens add column guardian_consent_id uuid references guardian_consents on delete cascade;
create index on login_tokens (guardian_consent_id) where guardian_consent_id is not null;
