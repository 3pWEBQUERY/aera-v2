begin;

-- Eine Zeile je abgelaufenem Tarif. Am Wechselzeitpunkt selbst gilt schon der neue Tarif.
create table creator_plan_history (
  creator_plan_id uuid not null references creator_plans(id) on delete cascade,
  valid_until timestamptz not null,
  plan_code text not null references plans(code),
  primary key (creator_plan_id, valid_until)
);

-- Auch während des Rollouts schreiben alte und neue Worker in dieselbe Tabelle.
create function remember_creator_plan() returns trigger language plpgsql as $$
begin
  if new.plan_code is distinct from old.plan_code then
    if new.plan_since is null or new.plan_since is not distinct from old.plan_since then
      new.plan_since := clock_timestamp();
    end if;
    insert into creator_plan_history (creator_plan_id, valid_until, plan_code)
    values (old.id, new.plan_since, old.plan_code);
  end if;
  return new;
end;
$$;

create trigger creator_plan_change before update of plan_code on creator_plans
  for each row execute function remember_creator_plan();

-- Vor dieser Migration ist nur der jeweils letzte Wechsel bekannt.
insert into creator_plan_history (creator_plan_id, valid_until, plan_code)
select id, plan_since, previous_plan_code from creator_plans
where previous_plan_code is not null and plan_since is not null;

commit;
