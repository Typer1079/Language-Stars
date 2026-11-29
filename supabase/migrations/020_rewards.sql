-- Language Stars 020: quests, badges and day streaks.
-- Safe to run more than once. Run in Supabase: SQL Editor -> New query -> paste -> Run.
--
-- Adds learners.rewards: which quests and badges have been paid out (so stars are never paid
-- twice), the day streak, and streak shields. Until this is run, quests and badges still show but
-- aren't paid out or remembered.

alter table public.learners add column if not exists rewards jsonb not null default '{}'::jsonb;

do $$ begin
  alter table public.learners add constraint learners_rewards_shape
    check (jsonb_typeof(rewards) = 'object' and pg_column_size(rewards) <= 16384);
exception when duplicate_object then null;
end $$;
