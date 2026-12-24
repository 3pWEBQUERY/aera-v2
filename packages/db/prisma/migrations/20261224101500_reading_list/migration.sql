-- Leseliste (F-8): gemerkte Beiträge, die auch ohne Verbindung zu lesen sind.
create table reading_list_items (
  user_id uuid not null references users (id) on delete cascade,
  post_id uuid not null references posts (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, post_id)
);
create index on reading_list_items (post_id);
