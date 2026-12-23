-- Wer sich auf der Seite eines Creators registriert, folgt ihm, sobald der Link aus der E-Mail eingelöst ist. [F-12]
alter table login_tokens
  add column follow_creator_id uuid references creators on delete cascade,
  add column follow_email_opt_in boolean not null default false;
create index on login_tokens (follow_creator_id) where follow_creator_id is not null;
