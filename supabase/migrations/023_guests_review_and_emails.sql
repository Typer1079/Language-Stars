-- Language Stars 023: try it as a guest, kids' profiles locked when the parent chooses, words that
-- come back for review, and emails to families (from Admin, and next-step emails).
-- Safe to run more than once. Run in Supabase: SQL Editor -> New query -> paste -> Run.
--
-- * Guests: "Try it now" signs in anonymously (Authentication -> Sign In / Providers -> "Allow
--   anonymous sign-ins" must be on; it already is if learner devices are linked). A guest has one
--   learner and can save it later by adding an email (same account, nothing is copied). Guests that
--   never save are removed after 30 days (cleanup_guests, run nightly).
-- * Kids' profiles: until now they needed a two-step or Face ID sign-in from the start. Now a new
--   account can use them right away, and the parent locks them from the safety checklist once
--   Face ID or a code app is set up. Accounts that existed before this update stay locked, exactly
--   as before. Admin, linking a device and deleting an account with kids still need two-step.
-- * Word review: learners.review remembers when each learned word should come back.
-- * Emails: Admin can email one account; next-step emails go out nightly (schedule at the end).
--   Both use the Resend key and sender saved in Admin -> Email alerts (update 022).

-- ---- Word review ----------------------------------------------------------------------------------

alter table public.learners add column if not exists review jsonb not null default '{}'::jsonb;
do $$ begin
  alter table public.learners add constraint learners_review_shape
    check (jsonb_typeof(review) = 'object' and pg_column_size(review) <= 65536);
exception when duplicate_object then null;
end $$;

-- ---- Account settings ----------------------------------------------------------------------------

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
create table if not exists private.applied (name text primary key, at timestamptz not null default now());

create table if not exists public.account_settings (
  user_id           uuid primary key references auth.users (id) on delete cascade,
  kids_locked       boolean not null default false,
  next_step_emails  boolean not null default true,
  unsubscribe_token uuid not null default gen_random_uuid() unique,
  updated_at        timestamptz not null default now()
);
alter table public.account_settings enable row level security;
alter table public.account_settings force row level security;
revoke all on public.account_settings from anon, authenticated, public;

-- Accounts from before this update keep kids' profiles behind two-step (once only).
do $$ begin
  if not exists (select 1 from private.applied where name = '023_kids_locked') then
    insert into public.account_settings (user_id, kids_locked)
    select u.id, true from auth.users u
     where not coalesce(u.is_anonymous, false)
    on conflict (user_id) do update set kids_locked = true;
    insert into private.applied (name) values ('023_kids_locked');
  end if;
end $$;

-- ---- Who is signed in ------------------------------------------------------------------------------

-- A phone or tablet linked to one learner (anonymous sign-in with a learner_devices row).
create or replace function public.is_device_session() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.learner_devices d where d.device_user_id = auth.uid());
$$;
revoke all on function public.is_device_session() from public, anon;
grant execute on function public.is_device_session() to authenticated;

-- "Try it now": an anonymous sign-in that started as a guest (not a device waiting for its code).
create or replace function public.is_guest_session() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false)
     and coalesce((auth.jwt() -> 'user_metadata' ->> 'guest')::boolean, false)
     and not exists (select 1 from public.learner_devices d where d.device_user_id = auth.uid());
$$;
revoke all on function public.is_guest_session() from public, anon;
grant execute on function public.is_guest_session() to authenticated;

-- Signed in with two-step or Face ID (a passkey): the old meaning of is_strong_session (update 004).
create or replace function public.is_two_step_session() returns boolean
language sql stable set search_path = '' as $$
  select coalesce((auth.jwt() ->> 'aal') = 'aal2', false)
      or exists (
           select 1
             from jsonb_array_elements(coalesce(auth.jwt() -> 'amr', '[]'::jsonb)) as m
            where m ->> 'method' in ('passkey', 'webauthn', 'mfa/webauthn')
         );
$$;
revoke all on function public.is_two_step_session() from public, anon;
grant execute on function public.is_two_step_session() to authenticated;

create or replace function public.kids_locked() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select s.kids_locked from public.account_settings s where s.user_id = auth.uid()), false);
$$;
revoke all on function public.kids_locked() from public, anon;
grant execute on function public.kids_locked() to authenticated;

-- Kids' profiles are open with this sign-in: two-step, or the parent hasn't locked them yet.
-- (Every "kind = 'self' or is_strong_session()" rule from earlier updates now follows this.)
create or replace function public.is_strong_session() returns boolean
language sql stable set search_path = '' as $$
  select public.is_two_step_session() or (not public.is_device_session() and not public.kids_locked());
$$;
revoke all on function public.is_strong_session() from public, anon;
grant execute on function public.is_strong_session() to authenticated;

-- These keep needing a real two-step sign-in.
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.app_admins a where a.user_id = auth.uid())
     and public.is_two_step_session();
$$;
revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

create or replace function public.create_pairing_code(learner uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  c text;
  b bytea;
  i int;
begin
  if not exists (select 1 from public.learners l where l.id = learner and l.owner_id = auth.uid()) then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  if not public.account_active() then raise exception 'Not authorized' using errcode = '42501'; end if;
  if not public.is_two_step_session() then
    raise exception 'Linking a device needs a two-step or Face ID sign-in.' using errcode = '42501';
  end if;
  if (select count(*) from public.learner_devices d where d.learner_id = learner) >= 5 then
    raise exception 'This learner already has 5 linked devices. Unlink one first.' using errcode = '22023';
  end if;
  delete from public.pairing_codes where expires_at < now() or (owner_id = auth.uid() and pairing_codes.learner_id = learner);
  b := extensions.gen_random_bytes(10);
  c := '';
  for i in 0..9 loop c := c || substr(alphabet, 1 + (get_byte(b, i) % length(alphabet)), 1); end loop;
  insert into public.pairing_codes (code, learner_id, owner_id, expires_at) values (c, learner, auth.uid(), now() + interval '10 minutes');
  insert into public.audit_log (actor_id, learner_id, action, aal, detail)
  values (auth.uid(), learner, 'device.code_created', auth.jwt() ->> 'aal', '{}'::jsonb);
  return jsonb_build_object('code', c, 'expires_at', now() + interval '10 minutes');
end;
$$;
revoke all on function public.create_pairing_code(uuid) from public, anon;
grant execute on function public.create_pairing_code(uuid) to authenticated;

create or replace function public.delete_my_account(confirm text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  kids integer;
  everyone integer;
begin
  if me is null then raise exception 'Not signed in' using errcode = '42501'; end if;
  if public.is_device_session() then raise exception 'A linked learner device can''t delete the account' using errcode = '42501'; end if;
  if coalesce(confirm, '') <> 'DELETE' then raise exception 'Confirmation text did not match' using errcode = '22023'; end if;
  if exists (select 1 from public.app_admins a where a.user_id = me) then
    raise exception 'Admin accounts can''t be deleted here. Remove the admin role first.' using errcode = '42501';
  end if;
  select count(*) filter (where kind = 'child'), count(*) into kids, everyone from public.learners where owner_id = me;
  if kids > 0 and not public.is_two_step_session() then
    raise exception 'Confirm with Face ID or your two-step code first' using errcode = '42501';
  end if;

  insert into public.audit_log (actor_id, action, aal, detail)
  values (me, 'account.delete', auth.jwt() ->> 'aal', jsonb_build_object('learners', everyone, 'children', kids));

  -- Linked learner devices sign in as their own anonymous users; remove those sign-ins too.
  delete from auth.users u
   where u.id in (select d.device_user_id from public.learner_devices d where d.owner_id = me);
  -- Everything else that belongs to the account goes with it (on delete cascade).
  delete from auth.users where id = me;
end;
$$;
revoke all on function public.delete_my_account(text) from public, anon;
grant execute on function public.delete_my_account(text) to authenticated;


-- ---- Learners: guests may have one ------------------------------------------------------------------

drop policy if exists "own learners: select" on public.learners;
drop policy if exists "own learners: insert" on public.learners;
drop policy if exists "own learners: update" on public.learners;
drop policy if exists "own learners: delete" on public.learners;
create policy "own learners: select" on public.learners for select to authenticated
  using (not (select public.is_device_session()) and (select auth.uid()) = owner_id and (select public.account_active())
         and (kind = 'self' or (select public.is_strong_session())));
create policy "own learners: insert" on public.learners for insert to authenticated
  with check ((not coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) or (select public.is_guest_session()))
              and (select auth.uid()) = owner_id and (select public.account_active())
              and (kind = 'self' or (select public.is_strong_session())));
create policy "own learners: update" on public.learners for update to authenticated
  using (not (select public.is_device_session()) and (select auth.uid()) = owner_id and (select public.account_active())
         and (kind = 'self' or (select public.is_strong_session())))
  with check (not (select public.is_device_session()) and (select auth.uid()) = owner_id and (select public.account_active())
              and (kind = 'self' or (select public.is_strong_session())));
create policy "own learners: delete" on public.learners for delete to authenticated
  using (not (select public.is_device_session()) and (select auth.uid()) = owner_id and (select public.account_active())
         and (kind = 'self' or (select public.is_strong_session())));

create or replace function public.learners_guest_limit() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false)
     and (select count(*) from public.learners where owner_id = new.owner_id) >= 1 then
    raise exception 'Save your progress with an email to add more learners.' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function public.learners_guest_limit() from public, anon, authenticated;
drop trigger if exists learners_guest_limit on public.learners;
create trigger learners_guest_limit before insert on public.learners
  for each row execute function public.learners_guest_limit();

-- Guests accept the Terms on the "Try it now" screen (linked devices still can't).
create or replace function public.accept_terms(version text, is_adult boolean, is_guardian boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or public.is_device_session()
     or (coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) and not public.is_guest_session()) then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  if not coalesce(is_adult, false) then raise exception 'The account holder must be an adult (18+).' using errcode = '22023'; end if;
  insert into public.terms_acceptance (user_id, version, is_adult, is_guardian) values (auth.uid(), version, is_adult, coalesce(is_guardian, false));
  insert into public.audit_log (actor_id, action, aal, detail)
  values (auth.uid(), 'terms.accept', auth.jwt() ->> 'aal', jsonb_build_object('version', version, 'guardian', coalesce(is_guardian, false), 'guest', public.is_guest_session()));
end;
$$;
revoke all on function public.accept_terms(text, boolean, boolean) from public, anon;
grant execute on function public.accept_terms(text, boolean, boolean) to authenticated;

drop function if exists public.my_account_status();
create function public.my_account_status() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  dev public.learner_devices;
  since timestamptz;
  flag public.account_flags;
  pl public.account_plans;
begin
  if uid is null then return null; end if;

  -- A linked learner device: it counts as activity on the parent's account.
  select * into dev from public.learner_devices where device_user_id = uid;
  if dev.device_user_id is not null then
    update public.learner_devices set last_seen_at = now() where device_user_id = uid;
    insert into public.account_activity (user_id, last_seen_at) values (dev.owner_id, now())
      on conflict (user_id) do update set last_seen_at = greatest(account_activity.last_seen_at, now());
    return jsonb_build_object('device', true, 'learner_id', dev.learner_id,
      'archived', exists (select 1 from public.account_flags f where f.user_id = dev.owner_id));
  end if;
  -- An anonymous sign-in is a learner device waiting for its code, unless it started as a guest.
  if coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) and not public.is_guest_session() then
    return jsonb_build_object('device', true, 'learner_id', null, 'archived', false);
  end if;

  select f.* into flag from public.account_flags f where f.user_id = uid;
  if flag.user_id is null then
    since := public.inactive_since(uid);
    if since is not null and since < now() - interval '90 days' and not public.is_paying(uid) then
      insert into public.account_flags (user_id, kind, reason) values (uid, 'inactive', 'No activity for 90 days')
        on conflict (user_id) do nothing;
      insert into public.audit_log (actor_id, action, aal, detail)
      values (uid, 'account.auto_archived', auth.jwt() ->> 'aal', jsonb_build_object('inactive_since', since));
      select f.* into flag from public.account_flags f where f.user_id = uid;
    else
      insert into public.account_activity (user_id, last_seen_at) values (uid, now())
        on conflict (user_id) do update set last_seen_at = now();
      -- Back again: the next quiet spell gets fresh reminders.
      delete from public.inactivity_notices where user_id = uid;
    end if;
  end if;

  select p.* into pl from public.account_plans p where p.user_id = uid;
  return jsonb_build_object(
    'device', false,
    'archived', flag.user_id is not null,
    'archive_kind', flag.kind,
    'paying', public.is_paying(uid),
    'plan', case when pl.user_id is null then null else jsonb_build_object('plan', pl.plan, 'status', pl.status, 'current_period_end', pl.current_period_end) end,
    'terms_version', (select t.version from public.terms_acceptance t where t.user_id = uid order by t.accepted_at desc limit 1),
    'guest', public.is_guest_session(),
    'kids_locked', public.kids_locked(),
    'next_step_emails', coalesce((select s.next_step_emails from public.account_settings s where s.user_id = uid), true));
end;
$$;
revoke all on function public.my_account_status() from public, anon;
grant execute on function public.my_account_status() to authenticated;


-- ---- Settings the parent changes -----------------------------------------------------------------

-- Lock kids' profiles behind two-step (needs Face ID or a code app first). Unlocking needs a
-- two-step sign-in, so a password alone can never open them again.
create or replace function public.set_kids_locked(locked boolean) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null or coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then
    raise exception 'Save your progress with an email first' using errcode = '42501';
  end if;
  if not public.is_two_step_session() then
    raise exception 'Confirm with Face ID or your two-step code first' using errcode = '42501';
  end if;
  insert into public.account_settings (user_id, kids_locked) values (uid, locked)
    on conflict (user_id) do update set kids_locked = excluded.kids_locked, updated_at = now();
  insert into public.audit_log (actor_id, action, aal, detail)
  values (uid, case when locked then 'kids.locked' else 'kids.unlocked' end, auth.jwt() ->> 'aal', '{}'::jsonb);
  return locked;
end;
$$;
revoke all on function public.set_kids_locked(boolean) from public, anon;
grant execute on function public.set_kids_locked(boolean) to authenticated;

create or replace function public.set_next_step_emails(wanted boolean) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
begin
  if auth.uid() is null or coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  insert into public.account_settings (user_id, next_step_emails) values (auth.uid(), wanted)
    on conflict (user_id) do update set next_step_emails = excluded.next_step_emails, updated_at = now();
  return wanted;
end;
$$;
revoke all on function public.set_next_step_emails(boolean) from public, anon;
grant execute on function public.set_next_step_emails(boolean) to authenticated;

-- The unsubscribe link in every next-step email (works without signing in).
create or replace function public.unsubscribe_emails(token uuid) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
begin
  update public.account_settings set next_step_emails = false, updated_at = now() where unsubscribe_token = token;
  return found;
end;
$$;
revoke all on function public.unsubscribe_emails(uuid) from public;
grant execute on function public.unsubscribe_emails(uuid) to anon, authenticated;

-- Guests that never saved their progress: removed after 30 days (with their learner and history).
create or replace function public.cleanup_guests() returns integer
language plpgsql volatile security definer set search_path = '' as $$
declare
  n integer;
begin
  delete from auth.users u
   where coalesce(u.is_anonymous, false)
     and coalesce((u.raw_user_meta_data ->> 'guest')::boolean, false)
     and u.created_at < now() - interval '30 days'
     and not exists (select 1 from public.learner_devices d where d.device_user_id = u.id);
  get diagnostics n = row_count;
  return n;
end;
$$;
revoke all on function public.cleanup_guests() from public, anon, authenticated;
grant execute on function public.cleanup_guests() to service_role;

-- ---- Emails to families ------------------------------------------------------------------------------

create table if not exists public.sent_emails (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid references auth.users (id) on delete cascade,
  email       text not null,
  kind        text not null check (kind in ('admin', 'next_step')),
  step        text check (step is null or char_length(step) <= 40),
  subject     text not null check (char_length(subject) <= 200),
  body        text not null check (char_length(body) <= 8000),
  sent_by     uuid,
  request_id  bigint,
  error       text,
  sent_at     timestamptz not null default now()
);
create index if not exists sent_emails_user_idx on public.sent_emails (user_id, sent_at desc);
alter table public.sent_emails enable row level security;
alter table public.sent_emails force row level security;
revoke all on public.sent_emails from anon, authenticated, public;

-- Sends one email through Resend (key and sender from Admin -> Email alerts) and records it.
create or replace function private.send_family_email(target uuid, to_email text, email_kind text, email_step text,
                                                     subject text, body text, sender uuid, reply_to text default null)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare
  s private.alert_settings;
  rid bigint;
  msg jsonb;
  new_id uuid;
begin
  select * into s from private.alert_settings where id;
  if s.id is null or coalesce(s.resend_key, '') = '' then
    raise exception 'Email isn''t set up yet: add the Resend key in Admin -> Email alerts.' using errcode = '22023';
  end if;
  msg := jsonb_build_object('from', s.from_email, 'to', jsonb_build_array(to_email),
                            'subject', left(subject, 200), 'text', left(body, 8000));
  if coalesce(reply_to, '') <> '' then msg := msg || jsonb_build_object('reply_to', reply_to); end if;
  select net.http_post(
           url := 'https://api.resend.com/emails',
           body := msg,
           headers := jsonb_build_object('Authorization', 'Bearer ' || s.resend_key, 'Content-Type', 'application/json'),
           timeout_milliseconds := 10000)
    into rid;
  insert into public.sent_emails (user_id, email, kind, step, subject, body, sent_by, request_id)
  values (target, to_email, email_kind, email_step, left(subject, 200), left(body, 8000), sender, rid)
  returning id into new_id;
  return new_id;
end;
$$;
revoke all on function private.send_family_email(uuid, text, text, text, text, text, uuid, text) from public, anon, authenticated;

-- Admin -> Accounts -> Email: one account at a time, replies go to the admin's own address.
create or replace function public.admin_send_email(target uuid, subject text, body text) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare
  to_email text;
  me text;
  sent uuid;
begin
  if not public.is_admin() then raise exception 'Not authorized' using errcode = '42501'; end if;
  if char_length(btrim(coalesce(subject, ''))) = 0 or char_length(btrim(coalesce(body, ''))) = 0 then
    raise exception 'Write a subject and a message.' using errcode = '22023';
  end if;
  if (select count(*) from public.sent_emails e where e.kind = 'admin' and e.sent_at > now() - interval '1 hour') >= 30 then
    raise exception 'That''s 30 emails this hour. Try again later.' using errcode = '22023';
  end if;
  select u.email into to_email from auth.users u where u.id = target and u.email is not null;
  if to_email is null then raise exception 'That account has no email address.' using errcode = '22023'; end if;
  select u.email into me from auth.users u where u.id = auth.uid();
  sent := private.send_family_email(target, to_email, 'admin', null, btrim(subject), btrim(body), auth.uid(), me);
  insert into public.audit_log (actor_id, action, aal, detail)
  values (auth.uid(), 'admin.email_sent', auth.jwt() ->> 'aal', jsonb_build_object('to', target, 'subject', left(subject, 80)));
  return sent;
end;
$$;
revoke all on function public.admin_send_email(uuid, text, text) from public, anon;
grant execute on function public.admin_send_email(uuid, text, text) to authenticated;

-- Emails sent to one account (or all, newest first), with Resend's answer when there is one.
create or replace function public.admin_sent_emails(target uuid default null, days integer default 90) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Not authorized' using errcode = '42501'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', e.id, 'user_id', e.user_id, 'email', e.email, 'kind', e.kind, 'step', e.step,
             'subject', e.subject, 'body', e.body, 'sent_at', e.sent_at,
             'status', (select r.status_code from net._http_response r where r.id = e.request_id),
             'error', coalesce(e.error, (select left(r.content, 300) from net._http_response r where r.id = e.request_id and r.status_code >= 300)))
             order by e.sent_at desc)
      from public.sent_emails e
     where (target is null or e.user_id = target)
       and e.sent_at > now() - make_interval(days => greatest(1, least(days, 730)))), '[]'::jsonb);
end;
$$;
revoke all on function public.admin_sent_emails(uuid, integer) from public, anon;
grant execute on function public.admin_sent_emails(uuid, integer) to authenticated;

-- ---- Next-step emails -------------------------------------------------------------------------------
-- One email per step, sent only while the step isn't done, at most one every 2 days, only to
-- accounts made after this update (older families aren't sent a welcome out of the blue).

create or replace function public.next_step_due() returns table (user_id uuid, email text, step text, learner text, detail integer, token uuid)
language sql stable security definer set search_path = '' as $$
  with since as (select coalesce((select a.at from private.applied a where a.name = '023_kids_locked'), now()) as at),
  accounts as (
    select u.id, u.email, u.email_confirmed_at, s.unsubscribe_token as token,
           (select count(*) from public.practice_rounds p where p.owner_id = u.id) as rounds,
           (select max(p.created_at) from public.practice_rounds p where p.owner_id = u.id) as last_round,
           (select min(p.created_at) from public.practice_rounds p where p.owner_id = u.id) as first_round,
           (select count(*) from public.learners l where l.owner_id = u.id) as learners,
           (select l.display_name from public.learners l where l.owner_id = u.id order by l.lifetime_stars desc, l.created_at limit 1) as top_learner,
           exists (select 1 from auth.mfa_factors f where f.user_id = u.id and f.status = 'verified') as two_step,
           coalesce(s.kids_locked, false) as locked
      from auth.users u
      join public.account_settings s on s.user_id = u.id
     where not coalesce(u.is_anonymous, false) and u.email is not null and u.email_confirmed_at is not null
       and s.next_step_emails
       and u.created_at >= (select at from since) - interval '1 day'
       and not exists (select 1 from public.account_flags f where f.user_id = u.id)
       and not exists (select 1 from public.sent_emails e where e.user_id = u.id and e.kind = 'next_step' and e.sent_at > now() - interval '2 days')
  ),
  close_to_level as (
    select l.owner_id, l.display_name,
           8 - coalesce(jsonb_array_length(case when jsonb_typeof(l.mastered -> (l.reading_level::text)) = 'array' then l.mastered -> (l.reading_level::text) end), 0) as left_words
      from public.learners l
     where l.mode = 'reading' and l.reading_level < 100
  ),
  steps as (
    select a.id, a.email, a.token, x.step, x.learner, x.detail, x.priority
      from accounts a
      cross join lateral (values
        ('welcome', a.top_learner, null::integer, 1, true),
        ('round2', a.top_learner, null, 2, a.rounds = 1 and a.first_round < now() - interval '1 day'),
        ('safety', a.top_learner, null, 3, a.learners > 0 and a.email_confirmed_at < now() - interval '3 days' and not (a.two_step and a.locked)),
        ('level_close', (select c.display_name from close_to_level c where c.owner_id = a.id and c.left_words between 1 and 3 order by c.left_words limit 1),
                        (select min(c.left_words) from close_to_level c where c.owner_id = a.id and c.left_words between 1 and 3)::integer, 4,
                        a.last_round < now() - interval '2 days' and exists (select 1 from close_to_level c where c.owner_id = a.id and c.left_words between 1 and 3)),
        ('second_learner', a.top_learner, null, 5, a.learners = 1 and a.rounds >= 3 and a.email_confirmed_at < now() - interval '7 days'),
        ('come_back', a.top_learner, null, 6, a.last_round < now() - interval '14 days' and a.last_round > now() - interval '45 days')
      ) as x(step, learner, detail, priority, due)
     where x.due
       and not exists (select 1 from public.sent_emails e where e.user_id = a.id and e.kind = 'next_step' and e.step = x.step)
  )
  select distinct on (s.id) s.id, s.email, s.step, s.learner, s.detail, s.token
    from steps s
   order by s.id, s.priority;
$$;
revoke all on function public.next_step_due() from public, anon, authenticated;
grant execute on function public.next_step_due() to service_role;

-- The nightly function writes each email's words, then sends it through here.
create or replace function public.send_next_step(target uuid, step text, subject text, body text) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare
  to_email text;
begin
  select u.email into to_email from auth.users u where u.id = target and u.email is not null;
  if to_email is null then return null; end if;
  if exists (select 1 from public.sent_emails e where e.user_id = target and e.kind = 'next_step' and e.step = send_next_step.step) then
    return null;
  end if;
  return private.send_family_email(target, to_email, 'next_step', step, subject, body, null, null);
end;
$$;
revoke all on function public.send_next_step(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.send_next_step(uuid, text, text, text) to service_role;

-- Admin -> Emails: how each next-step email is doing.
create or replace function public.admin_next_step_stats() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Not authorized' using errcode = '42501'; end if;
  return coalesce((
    select jsonb_object_agg(x.step, jsonb_build_object('sent', x.sent, 'last', x.last))
      from (select e.step, count(*) as sent, max(e.sent_at) as last
              from public.sent_emails e where e.kind = 'next_step' group by e.step) x), '{}'::jsonb)
    || jsonb_build_object('_unsubscribed', (select count(*) from public.account_settings s where not s.next_step_emails));
end;
$$;
revoke all on function public.admin_next_step_stats() from public, anon;
grant execute on function public.admin_next_step_stats() to authenticated;

-- New accounts get a settings row (and so an unsubscribe link) as soon as they confirm an email.
create or replace function private.ensure_settings() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.email is not null and not coalesce(new.is_anonymous, false) then
    insert into public.account_settings (user_id) values (new.id) on conflict (user_id) do nothing;
  end if;
  return new;
exception when others then
  return new;
end;
$$;
revoke all on function private.ensure_settings() from public, anon, authenticated;
drop trigger if exists language_stars_settings on auth.users;
create trigger language_stars_settings after insert or update of email, is_anonymous on auth.users
  for each row execute function private.ensure_settings();
insert into public.account_settings (user_id)
select u.id from auth.users u where u.email is not null and not coalesce(u.is_anonymous, false)
on conflict (user_id) do nothing;

-- Next-step emails and guest clean-up run from the nightly inactivity-notices function (deploy its
-- new version). Nothing else to schedule.
