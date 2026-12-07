-- Language Stars 024: see how guests get on. Safe to run more than once.
-- Run in Supabase: SQL Editor -> New query -> paste -> Run.
--
-- * Problem reports gain a kind 'left': a guest left in the middle of a round (sent with the round's
--   log, so you can see where they stopped and what the microphone heard).
-- * Admin -> Problems marks reports from guests.
-- * Admin -> Guests: every guest who started in the last days, how far they got (rounds, words,
--   saved or not), when they were last active, and their problem reports.

alter table public.problem_reports drop constraint if exists problem_reports_kind_check;
alter table public.problem_reports add constraint problem_reports_kind_check
  check (kind in ('error', 'stuck', 'skipped', 'gave_up', 'mic', 'left'));

create or replace function public.report_problem(r jsonb) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  lid uuid;
  h text[];
begin
  if auth.uid() is null then return; end if;
  if (select count(*) from public.problem_reports p
       where p.reporter_id = auth.uid() and p.created_at > now() - interval '1 hour') >= 40 then
    return;
  end if;
  begin lid := nullif(r ->> 'learner_id', '')::uuid; exception when others then lid := null; end;
  if lid is not null and not public.can_view_learner(lid) then lid := null; end if;
  select coalesce(array_agg(left(x, 300)), '{}') into h
    from (select jsonb_array_elements_text(case when jsonb_typeof(r -> 'heard') = 'array' then r -> 'heard' else '[]'::jsonb end) as x limit 12) s;
  insert into public.problem_reports (reporter_id, learner_id, kind, mode, level, item, heard, seconds, detail, log, device, app_version)
  values (
    auth.uid(), lid,
    case when r ->> 'kind' in ('error', 'stuck', 'skipped', 'gave_up', 'mic', 'left') then r ->> 'kind' else 'error' end,
    (select s.id from public.subjects s where s.id = r ->> 'mode'),
    case when (r ->> 'level') ~ '^\d{1,3}$' and (r ->> 'level')::int between 1 and 100 then (r ->> 'level')::smallint end,
    left(r ->> 'item', 400), h,
    case when (r ->> 'seconds') ~ '^\d{1,5}$' then least((r ->> 'seconds')::int, 86400) end,
    left(r ->> 'detail', 2000), left(r ->> 'log', 8000), left(r ->> 'device', 120), left(r ->> 'app_version', 80));
end;
$$;
revoke all on function public.report_problem(jsonb) from public, anon;
grant execute on function public.report_problem(jsonb) to authenticated;

create or replace function public.admin_problems(days integer default 7, include_resolved boolean default false) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  n integer := least(greatest(coalesce(days, 7), 1), 90);
  result jsonb;
begin
  if not public.is_admin() then raise exception 'Not authorized' using errcode = '42501'; end if;
  delete from public.problem_reports where created_at < now() - interval '90 days';
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', p.id, 'kind', p.kind, 'mode', p.mode, 'level', p.level, 'item', p.item,
           'heard', to_jsonb(p.heard), 'seconds', p.seconds, 'detail', p.detail, 'log', p.log,
           'device', p.device, 'app_version', p.app_version, 'created_at', p.created_at,
           'resolved_at', p.resolved_at,
           'learner', case when p.learner_id is null then null else left(replace(p.learner_id::text, '-', ''), 6) end,
           'learner_kind', l.kind,
           'reporter', case when p.reporter_id is null then null else left(replace(p.reporter_id::text, '-', ''), 6) end,
           'guest', coalesce((select coalesce((u.raw_user_meta_data ->> 'guest')::boolean, false) from auth.users u where u.id = p.reporter_id), false),
           'guest_saved', coalesce((select not coalesce(u.is_anonymous, false) from auth.users u where u.id = p.reporter_id and coalesce((u.raw_user_meta_data ->> 'guest')::boolean, false)), false)
         ) order by p.created_at desc), '[]'::jsonb)
    into result
    from (select * from public.problem_reports
           where created_at >= now() - make_interval(days => n)
             and (include_resolved or resolved_at is null)
           order by created_at desc limit 1000) p
    left join public.learners l on l.id = p.learner_id;
  insert into public.audit_log (actor_id, action, aal, detail)
  values (auth.uid(), 'admin.problems.view', auth.jwt() ->> 'aal', jsonb_build_object('days', n));
  return result;
end;
$$;
revoke all on function public.admin_problems(integer, boolean) from public, anon;
grant execute on function public.admin_problems(integer, boolean) to authenticated;

-- Guests who started in the last `days` days (1-90), newest first. No names or emails.
create or replace function public.admin_guests(days integer default 14) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  n integer := least(greatest(coalesce(days, 14), 1), 90);
begin
  if not public.is_admin() then raise exception 'Not authorized' using errcode = '42501'; end if;
  return coalesce((
    select jsonb_agg(g order by g ->> 'started_at' desc)
      from (
        select jsonb_build_object(
                 'id', left(replace(u.id::text, '-', ''), 6),
                 'started_at', u.created_at,
                 'saved', not coalesce(u.is_anonymous, false),
                 'mode', (select l.mode from public.learners l where l.owner_id = u.id order by l.created_at limit 1),
                 'level', (select l.reading_level from public.learners l where l.owner_id = u.id order by l.created_at limit 1),
                 'stars', coalesce((select sum(l.lifetime_stars) from public.learners l where l.owner_id = u.id), 0),
                 'rounds', (select count(*) from public.practice_rounds p where p.owner_id = u.id),
                 'words', coalesce((select sum(p.clean + p.coached) from public.practice_rounds p where p.owner_id = u.id), 0),
                 'minutes', coalesce((select round(sum(p.seconds) / 60.0) from public.practice_rounds p where p.owner_id = u.id), 0),
                 'last_active', greatest(u.created_at,
                                         (select max(p.created_at) from public.practice_rounds p where p.owner_id = u.id),
                                         (select max(r.created_at) from public.problem_reports r where r.reporter_id = u.id)),
                 'reports', (select count(*) from public.problem_reports r where r.reporter_id = u.id),
                 'kinds', coalesce((select jsonb_agg(distinct r.kind) from public.problem_reports r where r.reporter_id = u.id), '[]'::jsonb),
                 'last_report', (select jsonb_build_object('kind', r.kind, 'detail', left(r.detail, 300), 'item', r.item, 'at', r.created_at)
                                   from public.problem_reports r where r.reporter_id = u.id order by r.created_at desc limit 1),
                 'device', (select r.device from public.problem_reports r where r.reporter_id = u.id and r.device is not null order by r.created_at desc limit 1)
               ) as g
          from auth.users u
         where coalesce((u.raw_user_meta_data ->> 'guest')::boolean, false)
           and u.created_at >= now() - make_interval(days => n)
         limit 500
      ) x), '[]'::jsonb);
end;
$$;
revoke all on function public.admin_guests(integer) from public, anon;
grant execute on function public.admin_guests(integer) to authenticated;
