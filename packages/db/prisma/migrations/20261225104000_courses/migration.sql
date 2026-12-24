-- Kurse mit Modulen und Lektionen. [K-1]
create table courses (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null references creators,
  name text not null,
  slug text not null,
  description text,
  cover_media_id uuid,
  status text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  certificate boolean not null default true,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (creator_id, id),
  unique (creator_id, slug),
  check (status <> 'published' or published_at is not null),
  foreign key (creator_id, cover_media_id) references media_assets (creator_id, id)
);
comment on table courses is 'Kurse. Zugang gibt der Kauf, ein Bundle oder eine Stufe aus course_tiers; die Prüfung ist can_access. [K-1, K-4]';
comment on column courses.published_at is 'Erstes Erscheinen. Der Zeitplan der Module zählt frühestens ab hier. [K-3]';
create trigger courses_touch before update on courses for each row execute function touch_updated_at();

-- Stufen, die den Kurs enthalten. [K-4]
create table course_tiers (
  creator_id uuid not null,
  course_id uuid not null,
  tier_id uuid not null,
  primary key (course_id, tier_id),
  foreign key (creator_id, course_id) references courses (creator_id, id) on delete cascade,
  foreign key (creator_id, tier_id) references tiers (creator_id, id)
);
create index on course_tiers (tier_id);

create table modules (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null,
  course_id uuid not null,
  title text not null,
  position integer not null,
  release_days integer check (release_days between 1 and 365),
  release_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (course_id, id),
  check (num_nonnulls(release_days, release_at) <= 1),
  foreign key (creator_id, course_id) references courses (creator_id, id) on delete cascade
);
comment on table modules is 'Module eines Kurses. Ohne release_days und release_at sind sie sofort offen. [K-1, K-3]';
comment on column modules.release_days is 'So viele Tage nach dem Beginn der Person öffnet das Modul. [K-3]';
create trigger modules_touch before update on modules for each row execute function touch_updated_at();

create table lessons (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null,
  course_id uuid not null,
  module_id uuid not null,
  kind text not null check (kind in ('video', 'text', 'file', 'quiz')),
  title text not null,
  position integer not null,
  blocks jsonb not null default '[]',
  media_id uuid,
  quiz jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (course_id, id),
  check ((kind in ('video', 'file')) = (media_id is not null)),
  check ((kind = 'quiz') = (quiz is not null)),
  foreign key (creator_id, course_id) references courses (creator_id, id) on delete cascade,
  foreign key (course_id, module_id) references modules (course_id, id) on delete cascade,
  foreign key (creator_id, media_id) references media_assets (creator_id, id)
);
create index on lessons (module_id, position);
create index on lessons (media_id) where media_id is not null;
comment on table lessons is 'Lektionen. blocks ist formatierter Text, zu jeder Art möglich; quiz enthält Fragen samt Lösung und geht nie ungekürzt an Fans. [K-1]';
create trigger lessons_touch before update on lessons for each row execute function touch_updated_at();

-- Fortschritt. Die Stelle in einem Video steht in content_progress. [K-2]
create table lesson_progress (
  user_id uuid not null references users,
  lesson_id uuid not null,
  course_id uuid not null,
  creator_id uuid not null,
  opened_at timestamptz not null default now(),
  completed_at timestamptz,
  quiz_attempts integer not null default 0,
  quiz_score integer check (quiz_score between 0 and 100),
  primary key (user_id, lesson_id),
  foreign key (creator_id, course_id) references courses (creator_id, id) on delete cascade,
  foreign key (course_id, lesson_id) references lessons (course_id, id) on delete cascade
);
create index on lesson_progress (course_id, user_id);
create index on lesson_progress (user_id, opened_at desc);
comment on column lesson_progress.quiz_score is 'Bestes Ergebnis im Quiz in Prozent.';

create table certificates (
  id uuid primary key default uuid_v7(),
  number text not null unique,
  user_id uuid not null references users,
  creator_id uuid not null,
  course_id uuid not null,
  holder_name text not null,
  course_name text not null,
  creator_name text not null,
  issued_at timestamptz not null default now(),
  unique (user_id, course_id),
  foreign key (creator_id, course_id) references courses (creator_id, id)
);
comment on table certificates is 'Abschluss-Zertifikate mit den Namen vom Tag der Ausstellung. Das PDF entsteht beim Abrufen. [K-2]';

-- Verkauf einzeln und im Bundle, über dieselben Tabellen wie alles andere. [K-4]
create table bundle_courses (
  creator_id uuid not null,
  bundle_id uuid not null,
  course_id uuid not null,
  position integer not null,
  primary key (bundle_id, course_id),
  foreign key (creator_id, bundle_id) references bundles (creator_id, id) on delete cascade,
  foreign key (creator_id, course_id) references courses (creator_id, id)
);
create index on bundle_courses (course_id);

alter table prices
  add column course_id uuid,
  add foreign key (creator_id, course_id) references courses (creator_id, id);
alter table order_items
  add column course_id uuid,
  add column bundle_course_ids uuid[] not null default '{}',
  add foreign key (creator_id, course_id) references courses (creator_id, id),
  drop constraint order_items_bundle_check,
  add constraint order_items_bundle_check
    check ((kind = 'bundle') = (bundle_id is not null)
      and (kind = 'bundle') = (cardinality(bundle_product_ids) + cardinality(bundle_course_ids) > 0)),
  add constraint order_items_course_check check ((kind = 'course') = (course_id is not null));
comment on column order_items.bundle_course_ids is 'Kurse im Bundle, wie es beim Kauf war. [K-4]';

-- Neue Arten kommen zu den bestehenden dazu, damit Werte anderer Migrationen bleiben.
do $do$
declare
  change record;
  known text;
  extended text;
begin
  for change in
    select c.conname as name, c.conrelid::regclass as target, pg_get_constraintdef(c.oid) as known
    from pg_constraint c
    where c.conname in ('sales_settings_log_target_type_check', 'order_items_kind_check', 'fee_rules_item_kind_check')
  loop
    if position('ARRAY[' in change.known) = 0 then
      raise exception '% sieht anders aus als erwartet', change.name;
    end if;
    execute format('alter table %s drop constraint %I', change.target, change.name);
    execute format('alter table %s add constraint %I %s', change.target, change.name,
      replace(change.known, 'ARRAY[', 'ARRAY[''course''::text, '));
  end loop;

  select pg_get_constraintdef(oid) into strict known from pg_constraint where conname = 'prices_target_check';
  extended := replace(known, 'num_nonnulls(', 'num_nonnulls(course_id, ');
  if extended = known then raise exception 'prices_target_check sieht anders aus als erwartet'; end if;
  execute 'alter table prices drop constraint prices_target_check, add constraint prices_target_check ' || extended;

  known := pg_get_indexdef('prices_one_current'::regclass);
  extended := replace(known, 'COALESCE(', 'COALESCE(course_id, ');
  if extended = known then raise exception 'prices_one_current sieht anders aus als erwartet'; end if;
  drop index prices_one_current;
  execute extended;
end
$do$;

-- Ein Kurs kostet dieselbe Gebühr wie ein Produkt.
insert into fee_rules (plan_code, item_kind, fee_bps, creator_id, valid_from)
select plan_code, 'course', fee_bps, creator_id, valid_from
from fee_rules where item_kind = 'product' and valid_until is null;

-- ───────────────────────────── Zugang ─────────────────────────────

-- Gekauftes bleibt, auch wenn der Creator den Kurs versteckt. Über eine Stufe ist er nur offen, solange er erscheint.
create function course_open(p_user uuid, p_course uuid) returns boolean language sql stable as $$
  select exists (
    select 1 from courses k join creators c on c.id = k.creator_id
    where k.id = p_course and (c.owner_user_id = p_user or (c.status <> 'suspended' and exists (
      select 1 from entitlements e
      where e.user_id = p_user and e.revoked_at is null and e.starts_at <= now() and (e.ends_at is null or e.ends_at > now())
        and (e.resource_type = 'course' and e.resource_id = k.id
          or e.resource_type = 'tier' and k.status = 'published' and c.status = 'published'
            and exists (select 1 from course_tiers t where t.course_id = k.id and t.tier_id = e.resource_id))))))
$$;

-- Beginn einer Person im Kurs: der erste Zugang, frühestens das Erscheinen des Kurses. Eine Pause, ein Wechsel der
-- Stufe oder eine Rückkehr beginnt den Zeitplan nicht von vorn. Ein zurückerstatteter Kauf zählt nicht.
create function course_started(p_user uuid, p_course uuid) returns timestamptz language sql stable as $$
  select greatest(min(e.starts_at), min(k.published_at))
  from courses k join entitlements e on e.creator_id = k.creator_id and e.user_id = p_user and e.starts_at <= now()
    and e.revoke_reason is distinct from 'refund'
    and (e.resource_type = 'course' and e.resource_id = k.id
      or e.resource_type = 'tier' and exists (select 1 from course_tiers t where t.course_id = k.id and t.tier_id = e.resource_id))
  where k.id = p_course
$$;

-- Wann ein Modul für diese Person öffnet; null heisst sofort. [K-3]
create function module_opens_at(p_user uuid, p_module uuid) returns timestamptz language sql stable as $$
  select coalesce(m.release_at, course_started(p_user, m.course_id) + make_interval(days => m.release_days))
  from modules m where m.id = p_module
$$;

create function lesson_open(p_user uuid, p_lesson uuid) returns boolean language sql stable as $$
  select exists (
    select 1 from lessons l join courses k on k.id = l.course_id join creators c on c.id = k.creator_id
    where l.id = p_lesson and (c.owner_user_id = p_user
      or course_open(p_user, k.id) and coalesce(module_opens_at(p_user, l.module_id), '-infinity') <= now()))
$$;

do $do$
declare
  body text := pg_get_functiondef('can_access(uuid, text, uuid)'::regprocedure);
  at integer := length(body) - position(reverse('else false') in reverse(body)) - length('else false') + 2;
begin
  if substr(body, at, length('else false')) <> 'else false' then
    raise exception 'can_access sieht anders aus als erwartet';
  end if;
  execute left(body, at - 1)
    || E'when ''course'' then course_open(p_user, p_id)\n'
    || E'    when ''lesson'' then lesson_open(p_user, p_id)\n    '
    || substr(body, at);
end
$do$;
