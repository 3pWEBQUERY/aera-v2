-- Reaktionen auf Nachrichten, höchstens eine je Person und Nachricht. [D-1]
alter table reactions add column message_id uuid references messages on delete cascade;
alter table reactions drop constraint reactions_check;
alter table reactions add constraint reactions_check check (num_nonnulls(post_id, comment_id, message_id) = 1);
create unique index reactions_message on reactions (message_id, user_id) where message_id is not null;
