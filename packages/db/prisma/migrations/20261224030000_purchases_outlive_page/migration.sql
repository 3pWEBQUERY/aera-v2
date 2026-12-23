-- Was Fans einzeln gekauft haben, bleibt offen, auch wenn der Creator sein Konto löscht (F-7, AN-14). Produkte und
-- Anhänge waren es schon, für Beiträge zählte bisher nur eine veröffentlichte Seite.
create or replace function can_access(p_user uuid, p_type text, p_id uuid) returns boolean language sql stable as $$
  select case p_type
    when 'post' then exists (
      select 1 from posts p join creators c on c.id = p.creator_id
      where p.id = p_id and (
        c.owner_user_id = p_user
        or (p.status in ('published', 'archived') and p.deleted_at is null and c.status in ('published', 'deleted') and (
          exists (select 1 from post_access_rules r where r.post_id = p.id and p.status = 'published' and c.status = 'published'
                    and (r.available_from is null or r.available_from <= now())
                    and (r.kind = 'public'
                      or (r.kind = 'follower' and (
                            exists (select 1 from follows f where f.creator_id = p.creator_id and f.user_id = p_user and f.unfollowed_at is null)
                         or exists (select 1 from entitlements e where e.creator_id = p.creator_id and e.user_id = p_user and e.resource_type = 'tier'
                                      and e.revoked_at is null and e.starts_at <= now() and (e.ends_at is null or e.ends_at > now()))))
                      or (r.kind = 'tier' and exists (
                            select 1 from entitlements e where e.user_id = p_user and e.resource_type = 'tier' and e.resource_id = r.tier_id
                              and e.revoked_at is null and e.starts_at <= now() and (e.ends_at is null or e.ends_at > now())))))
          or exists (select 1 from entitlements e where e.user_id = p_user and e.resource_type = 'post' and e.resource_id = p.id
                       and e.revoked_at is null and e.starts_at <= now() and (e.ends_at is null or e.ends_at > now()))))))
    when 'message_unlock' then exists (
      select 1 from message_unlocks u join messages m on m.id = u.message_id join creators c on c.id = u.creator_id
      where u.id = p_id and m.status = 'sent' and (c.owner_user_id = p_user or c.status <> 'suspended' and exists (
        select 1 from entitlements e where e.user_id = p_user and e.resource_type = 'message_unlock' and e.resource_id = u.id
          and e.revoked_at is null and e.starts_at <= now() and (e.ends_at is null or e.ends_at > now()))))
    when 'product' then exists (
      select 1 from products p join creators c on c.id = p.creator_id
      where p.id = p_id and (c.owner_user_id = p_user or (p.status <> 'blocked' and p.deleted_at is null and c.status <> 'suspended' and exists (
        select 1 from entitlements e where e.user_id = p_user and e.resource_type = 'product' and e.resource_id = p.id
          and e.revoked_at is null and e.starts_at <= now() and (e.ends_at is null or e.ends_at > now())))))
    else false
  end
$$;

-- Eine Seite mit Mitgliedern wartet, bis deren bezahlte Zeit um ist. Das kann länger dauern als 30 Tage.
alter table deletion_requests drop constraint deletion_requests_check;
