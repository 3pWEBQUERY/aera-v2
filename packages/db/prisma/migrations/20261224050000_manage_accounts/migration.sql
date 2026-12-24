-- Konten im Admin-Bereich verwalten. [A-12]
-- Eine Löschung, die ein Admin veranlasst hat, kann die Person nicht selbst zurückziehen.
alter table deletion_requests add column by_staff boolean not null default false;

alter table email_messages drop constraint email_messages_kind_check;
alter table email_messages add constraint email_messages_kind_check
  check (kind in ('sign_in', 'receipt', 'new_post', 'message', 'comment_reply', 'payment_failed', 'subscription', 'invite', 'guardian_consent', 'moderation', 'export_ready', 'creator_sales', 'creator_tasks', 'account_deletion', 'link_request', 'link_booking', 'account'));
