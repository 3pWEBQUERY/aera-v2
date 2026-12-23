-- Bestätigung per E-Mail, wenn jemand die Löschung des Kontos beantragt. [F-7]
alter table email_messages drop constraint email_messages_kind_check;
alter table email_messages add constraint email_messages_kind_check
  check (kind in ('sign_in', 'receipt', 'new_post', 'message', 'comment_reply', 'payment_failed', 'subscription', 'invite', 'guardian_consent', 'moderation', 'export_ready', 'creator_sales', 'creator_tasks', 'account_deletion'));
create index on deletion_requests (execute_at) where status = 'scheduled';
