-- Language Stars 022: feedback from users, and email alerts to the admin.
-- Safe to run more than once. Run in Supabase: SQL Editor -> New query -> paste -> Run.
--
-- * feedback: ideas, problems, praise and questions sent from the app (typed or spoken). Write-only
--   for the app through submit_feedback() (rate-limited, validated). Only an admin can read it.
--   The sender's email is attached only when they tick "You can email me back", and it is read
--   from their own sign-in, never taken from what the app sends.
-- * Email alerts: an email to the admin when someone creates an account and when feedback arrives.
--   Sent with Resend (resend.com, free plan) through Supabase's pg_net extension, so there is no
--   server to deploy. The address and Resend API key are entered in the app (Admin -> Email alerts)
--   and kept in a private schema the app can't read. Anonymous learner-device sign-ins don't alert.
--   A failed email never blocks a sign-up or a feedback message.

create extension if not exists pg_net with schema extensions;

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- ---- settings and send log (private: only the functions below touch them) -------------------

create table if not exists private.alert_settings (
  id          boolean primary key default true check (id),
  to_email    text check (char_length(to_email) <= 200),
  resend_key  text check (char_length(resend_key) <= 200),
  from_email  text not null default 'Language Stars <onboarding@resend.dev>' check (char_length(from_email) <= 200),
  on_signup   boolean not null default true,
  on_feedback boolean not null default true,
  updated_at  timestamptz not null default now()
);
insert into private.alert_settings (id) values (true) on conflict (id) do nothing;

create table if not exists private.alert_log (
  id         bigserial primary key,
  created_at timestamptz not null default now(),
  kind       text not null,
  subject    text,
  request_id bigint,
  error      text
);
create index if not exists alert_log_created_idx on private.alert_log (created_at desc);

-- Queues one email (pg_net sends it a moment later). Never raises.
create or replace function private.send_alert(alert_kind text, subject text, body text, reply_to text default null)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  s private.alert_settings;
  rid bigint;
  msg jsonb;
begin
  select * into s from private.alert_settings where id;
  if s.id is null then return; end if;
  if alert_kind = 'signup' and not s.on_signup then return; end if;
  if alert_kind = 'feedback' and not s.on_feedback then return; end if;
  if coalesce(s.to_email, '') = '' or coalesce(s.resend_key, '') = '' then
    insert into private.alert_log (kind, subject, error) values (alert_kind, left(subject, 200), 'Email alerts are not set up yet');
    return;
  end if;
  -- At most 60 alert emails an hour, so a flood of sign-ups can't run up the email quota.
  if alert_kind <> 'test' and (select count(*) from private.alert_log l
       where l.created_at > now() - interval '1 hour' and l.request_id is not null) >= 60 then
    insert into private.alert_log (kind, subject, error) values (alert_kind, left(subject, 200), 'Skipped: more than 60 alerts this hour');
    return;
  end if;
  msg := jsonb_build_object('from', s.from_email, 'to', jsonb_build_array(s.to_email),
                            'subject', left(subject, 200), 'text', left(body, 8000));
  if coalesce(reply_to, '') <> '' then msg := msg || jsonb_build_object('reply_to', reply_to); end if;
  select net.http_post(
           url := 'https://api.resend.com/emails',
           body := msg,
           headers := jsonb_build_object('Authorization', 'Bearer ' || s.resend_key, 'Content-Type', 'application/json'),
           timeout_milliseconds := 10000)
    into rid;
  insert into private.alert_log (kind, subject, request_id) values (alert_kind, left(subject, 200), rid);
  delete from private.alert_log where created_at < now() - interval '30 days';
exception when others then
  begin
    insert into private.alert_log (kind, subject, error) values (alert_kind, left(subject, 200), left(sqlerrm, 300));
  exception when others then null;
  end;
end;
$$;
revoke all on function private.send_alert(text, text, text, text) from public, anon, authenticated;

-- ---- new account alert -------------------------------------------------------------------------

create or replace function private.alert_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  u jsonb := to_jsonb(new);
  total integer;
begin
  if coalesce((u ->> 'is_anonymous')::boolean, false) then return new; end if;
  select count(*) into total from auth.users x where not coalesce((to_jsonb(x) ->> 'is_anonymous')::boolean, false);
  perform private.send_alert('signup', 'Language Stars: new account (' || coalesce(u ->> 'email', 'no email') || ')',
    'A new Language Stars account was created.' || E'\n\n' ||
    'Email: ' || coalesce(u ->> 'email', '(none)') || E'\n' ||
    'Email confirmed: ' || case when u ->> 'email_confirmed_at' is null then 'not yet' else 'yes' end || E'\n' ||
    'Created: ' || to_char(now() at time zone 'America/Chicago', 'Mon DD, YYYY HH12:MI AM') || ' (Central)' || E'\n' ||
    'Accounts now: ' || total || E'\n\n' ||
    'See more in the app: Admin -> Accounts.');
  return new;
exception when others then
  return new; -- an alert problem must never stop a sign-up
end;
$$;
revoke all on function private.alert_new_user() from public, anon, authenticated;

drop trigger if exists language_stars_new_user_alert on auth.users;
create trigger language_stars_new_user_alert after insert on auth.users
  for each row execute function private.alert_new_user();

-- ---- feedback ----------------------------------------------------------------------------------

create table if not exists public.feedback (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid references auth.users (id) on delete set null,
  kind        text not null default 'other' check (kind in ('idea', 'problem', 'praise', 'question', 'other')),
  message     text not null check (char_length(message) between 1 and 4000),
  spoken      boolean not null default false,
  reply_to    text check (char_length(reply_to) <= 200),
  page        text check (char_length(page) <= 80),
  device      text check (char_length(device) <= 120),
  app_version text check (char_length(app_version) <= 80),
  created_at  timestamptz not null default now(),
  read_at     timestamptz
);
create index if not exists feedback_created_idx on public.feedback (created_at desc);
create index if not exists feedback_user_idx on public.feedback (user_id, created_at desc);

alter table public.feedback enable row level security;
alter table public.feedback force row level security;
revoke all on public.feedback from anon, authenticated, public;
-- (no policies: only the functions below touch it)

create or replace function public.submit_feedback(f jsonb) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
declare
  msg text := btrim(coalesce(f ->> 'message', ''));
  k text := f ->> 'kind';
  reply text;
begin
  if auth.uid() is null then raise exception 'Not signed in' using errcode = '42501'; end if;
  if char_length(msg) < 2 then raise exception 'Please write a little more.' using errcode = '22023'; end if;
  -- At most 10 messages an hour from one sign-in.
  if (select count(*) from public.feedback x where x.user_id = auth.uid() and x.created_at > now() - interval '1 hour') >= 10 then
    raise exception 'Thanks! That’s a lot of feedback for one hour. Please try again later.' using errcode = '54000';
  end if;
  if coalesce((f ->> 'reply')::boolean, false) and not public.is_anonymous_session() then
    select u.email into reply from auth.users u where u.id = auth.uid();
  end if;
  insert into public.feedback (user_id, kind, message, spoken, reply_to, page, device, app_version)
  values (auth.uid(),
          case when k in ('idea', 'problem', 'praise', 'question', 'other') then k else 'other' end,
          left(msg, 4000), coalesce((f ->> 'spoken')::boolean, false), left(reply, 200),
          left(f ->> 'page', 80), left(f ->> 'device', 120), left(f ->> 'app_version', 80));
  return true;
end;
$$;
revoke all on function public.submit_feedback(jsonb) from public, anon;
grant execute on function public.submit_feedback(jsonb) to authenticated;

create or replace function private.alert_feedback() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  label text := case new.kind when 'idea' then '💡 Idea' when 'problem' then '🐞 Problem' when 'praise' then '💖 Praise'
                              when 'question' then '❓ Question' else '💬 Feedback' end;
begin
  perform private.send_alert('feedback',
    'Language Stars feedback: ' || label || ' — ' || left(regexp_replace(new.message, '\s+', ' ', 'g'), 60),
    label || coalesce(case when new.spoken then ' (spoken)' end, '') || E'\n\n' ||
    new.message || E'\n\n' ||
    '—' || E'\n' ||
    'From: ' || coalesce(new.reply_to, 'no reply wanted') ||
      case when new.user_id is null then '' else ' · user ' || left(replace(new.user_id::text, '-', ''), 6) end || E'\n' ||
    'Where: ' || coalesce(new.page, '—') || E'\n' ||
    'Device: ' || coalesce(new.device, '—') || ' · app ' || coalesce(new.app_version, '—') || E'\n' ||
    'Sent: ' || to_char(new.created_at at time zone 'America/Chicago', 'Mon DD, YYYY HH12:MI AM') || ' (Central)' ||
    case when new.reply_to is not null then E'\n\nReply to this email to answer them.' else '' end,
    new.reply_to);
  return new;
exception when others then
  return new;
end;
$$;
revoke all on function private.alert_feedback() from public, anon, authenticated;

drop trigger if exists feedback_alert on public.feedback;
create trigger feedback_alert after insert on public.feedback
  for each row execute function private.alert_feedback();

-- Admin list for the last `days` days (1-365).
create or replace function public.admin_feedback(days integer default 30, include_read boolean default true) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  n integer := least(greatest(coalesce(days, 30), 1), 365);
  result jsonb;
begin
  if not public.is_admin() then raise exception 'Not authorized' using errcode = '42501'; end if;
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', x.id, 'kind', x.kind, 'message', x.message, 'spoken', x.spoken, 'reply_to', x.reply_to,
           'page', x.page, 'device', x.device, 'app_version', x.app_version, 'created_at', x.created_at, 'read_at', x.read_at,
           'user', case when x.user_id is null then null else left(replace(x.user_id::text, '-', ''), 6) end
         ) order by x.created_at desc), '[]'::jsonb)
    into result
    from (select * from public.feedback
           where created_at >= now() - make_interval(days => n) and (include_read or read_at is null)
           order by created_at desc limit 500) x;
  insert into public.audit_log (actor_id, action, aal, detail)
  values (auth.uid(), 'admin.feedback.view', auth.jwt() ->> 'aal', jsonb_build_object('days', n));
  return result;
end;
$$;
revoke all on function public.admin_feedback(integer, boolean) from public, anon;
grant execute on function public.admin_feedback(integer, boolean) to authenticated;

create or replace function public.admin_mark_feedback(ids uuid[], is_read boolean default true) returns integer
language plpgsql volatile security definer set search_path = '' as $$
declare
  changed integer;
begin
  if not public.is_admin() then raise exception 'Not authorized' using errcode = '42501'; end if;
  update public.feedback set read_at = case when is_read then coalesce(read_at, now()) else null end
   where id = any (ids[1:500]);
  get diagnostics changed = row_count;
  return changed;
end;
$$;
revoke all on function public.admin_mark_feedback(uuid[], boolean) from public, anon;
grant execute on function public.admin_mark_feedback(uuid[], boolean) to authenticated;

-- ---- admin: email alert settings ---------------------------------------------------------------

-- Settings (the API key is never sent back, only whether one is saved) and the last 10 emails.
create or replace function public.admin_alert_settings() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  s private.alert_settings;
  recent jsonb;
begin
  if not public.is_admin() then raise exception 'Not authorized' using errcode = '42501'; end if;
  select * into s from private.alert_settings where id;
  select coalesce(jsonb_agg(jsonb_build_object(
           'kind', l.kind, 'subject', l.subject, 'created_at', l.created_at,
           'status', r.status_code,
           'error', coalesce(l.error, r.error_msg, case when r.status_code >= 300 then left(r.content, 300) end),
           'pending', l.request_id is not null and r.id is null and l.created_at > now() - interval '5 minutes'
         ) order by l.created_at desc), '[]'::jsonb)
    into recent
    from (select * from private.alert_log order by created_at desc limit 10) l
    left join net._http_response r on r.id = l.request_id;
  return jsonb_build_object(
    'to_email', s.to_email, 'has_key', coalesce(s.resend_key, '') <> '', 'from_email', s.from_email,
    'on_signup', coalesce(s.on_signup, true), 'on_feedback', coalesce(s.on_feedback, true), 'recent', recent);
end;
$$;
revoke all on function public.admin_alert_settings() from public, anon;
grant execute on function public.admin_alert_settings() to authenticated;

-- Save settings. resend_key: null keeps the saved key, '' removes it.
create or replace function public.admin_set_alerts(to_email text, resend_key text, on_signup boolean, on_feedback boolean) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Not authorized' using errcode = '42501'; end if;
  if coalesce(to_email, '') <> '' and to_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'That email address doesn’t look right.' using errcode = '22023';
  end if;
  if coalesce(resend_key, '') <> '' and resend_key !~ '^re_[A-Za-z0-9_]{8,}$' then
    raise exception 'A Resend API key starts with re_ (copy it from resend.com -> API Keys).' using errcode = '22023';
  end if;
  insert into private.alert_settings (id) values (true) on conflict (id) do nothing;
  update private.alert_settings s
     set to_email = nullif(btrim(admin_set_alerts.to_email), ''),
         resend_key = case when admin_set_alerts.resend_key is null then s.resend_key else nullif(btrim(admin_set_alerts.resend_key), '') end,
         on_signup = coalesce(admin_set_alerts.on_signup, s.on_signup),
         on_feedback = coalesce(admin_set_alerts.on_feedback, s.on_feedback),
         updated_at = now()
   where s.id;
  insert into public.audit_log (actor_id, action, aal, detail)
  values (auth.uid(), 'admin.alerts.update', auth.jwt() ->> 'aal',
          jsonb_build_object('on_signup', on_signup, 'on_feedback', on_feedback, 'key_changed', resend_key is not null));
end;
$$;
revoke all on function public.admin_set_alerts(text, text, boolean, boolean) from public, anon;
grant execute on function public.admin_set_alerts(text, text, boolean, boolean) to authenticated;

create or replace function public.admin_test_alert() returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Not authorized' using errcode = '42501'; end if;
  perform private.send_alert('test', 'Language Stars: test email',
    'Email alerts are working. You''ll get an email like this when someone creates an account or sends feedback.' || E'\n\n' ||
    'Sent: ' || to_char(now() at time zone 'America/Chicago', 'Mon DD, YYYY HH12:MI AM') || ' (Central)');
end;
$$;
revoke all on function public.admin_test_alert() from public, anon;
grant execute on function public.admin_test_alert() to authenticated;
