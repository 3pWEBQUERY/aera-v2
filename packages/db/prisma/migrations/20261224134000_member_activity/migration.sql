-- An welchen Tagen ein Mitglied da war, für den Hinweis bei sinkender Aktivität. [B-7]
create table member_activity (
  creator_id uuid not null references creators,
  user_id uuid not null references users,
  day date not null,
  primary key (creator_id, user_id, day)
);
create index on member_activity (user_id);
create index on member_activity (day);
comment on table member_activity is 'Nur Tage, nicht was jemand ansah, und nur solange eine Mitgliedschaft läuft. Nach 90 Tagen gelöscht. [B-7]';
