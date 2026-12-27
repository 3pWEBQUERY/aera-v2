-- Standardmässig nur persönliche Mitteilungen und explizit gefolgte Themen.
alter table forum_members add column notifications text not null default 'personal'
  check (notifications in ('personal','announcements','topics','all'));
alter table community_notices drop constraint community_notices_kind_check,
  add constraint community_notices_kind_check check (
    kind in ('reply','mention','approved','removed','question','post_comment','topic','announcement')
  );
