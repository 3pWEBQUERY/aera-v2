-- Eine Nachricht wartet, bis ihre Videos umgewandelt sind, und geht dann von selbst raus. [D-1]
alter table messages drop constraint messages_status_check;
alter table messages add constraint messages_status_check check (status in ('awaiting_payment', 'preparing', 'sent', 'blocked'));
create index messages_preparing on messages (created_at) where status = 'preparing';
