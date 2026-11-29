-- Language Stars 021: family goals.
-- Safe to run more than once. Run in Supabase: SQL Editor -> New query -> paste -> Run.
--
-- A parent can set one shared goal for the family ("Movie night at 2,000 stars"). Every star any of
-- their learners earns from then on counts toward it. Linked learner devices can see the goal and
-- progress (not other learners' details).

create table if not exists public.family_goals (
  owner_id    uuid primary key references auth.users (id) on delete cascade,
  title       text not null check (char_length(btrim(title)) between 1 and 60),
  target      integer not null check (target between 10 and 1000000),
  -- Family lifetime stars when the goal was set; progress is everything earned since.
  baseline    bigint not null default 0 check (baseline >= 0),
  created_at  timestamptz not null default now()
);
alter table public.family_goals enable row level security;
revoke all on public.family_goals from anon, authenticated;

-- The caller's family: their own account, or the account a linked learner device belongs to.
create or replace function public.family_owner() returns uuid
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select l.owner_id from public.learners l where l.id = public.device_learner()),
    auth.uid())
$$;
revoke all on function public.family_owner() from public, anon, authenticated;

create or replace function public.family_stars(owner uuid) returns bigint
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(l.lifetime_stars), 0)::bigint from public.learners l where l.owner_id = owner
$$;
revoke all on function public.family_stars(uuid) from public, anon, authenticated;

-- The family goal with progress, or null when there is none.
create or replace function public.family_goal() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('title', g.title, 'target', g.target,
                            'progress', greatest(0, public.family_stars(g.owner_id) - g.baseline),
                            'created_at', g.created_at)
    from public.family_goals g
   where auth.uid() is not null and g.owner_id = public.family_owner()
$$;
revoke all on function public.family_goal() from public, anon;
grant execute on function public.family_goal() to authenticated;

-- Parents only (not linked learner devices): set a new goal (starting from today's stars) or clear it.
create or replace function public.set_family_goal(goal_title text, goal_target integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or public.device_learner() is not null then
    raise exception 'Only a parent account can set the family goal' using errcode = '42501';
  end if;
  if goal_title is null then
    delete from public.family_goals where owner_id = auth.uid();
    return null;
  end if;
  insert into public.family_goals (owner_id, title, target, baseline)
  values (auth.uid(), btrim(goal_title), goal_target, public.family_stars(auth.uid()))
  on conflict (owner_id) do update set title = excluded.title, target = excluded.target, baseline = excluded.baseline, created_at = now();
  return public.family_goal();
end;
$$;
revoke all on function public.set_family_goal(text, integer) from public, anon;
grant execute on function public.set_family_goal(text, integer) to authenticated;
