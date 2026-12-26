-- Neue persönliche Nachrichten liegen ausschliesslich als signierte JWE vor.
-- Die zweite Hülle mit den Dateischlüsseln gehört nur zur bezahlten Freischaltung.
alter table messages
  add column seal text,
  add column file_seal text,
  add column key_id text references inbox_keys(kid) on delete set null,
  add constraint direct_no_cleartext check (seal is null or body is null),
  add constraint direct_no_orphan_seal check (file_seal is null or seal is not null);
alter table reactions
  add column seal text,
  add column key_id text references inbox_keys(kid) on delete set null,
  add constraint direct_no_clear_emoji check (seal is null or (message_id is not null and emoji = ''));
alter table inbox_blobs
  add column conversation_id uuid references conversations(id) on delete set null,
  add column message_id uuid references messages(id) on delete set null,
  add constraint inbox_blob_scope check (num_nonnulls(post_id,message_id) <= 1);
create index inbox_blobs_message_id_idx on inbox_blobs(message_id);
drop index inbox_blobs_pending;
create index inbox_blobs_pending on inbox_blobs(created_at) where post_id is null and message_id is null;
