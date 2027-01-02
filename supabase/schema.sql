-- TOEIC 3000 Flashcards PWA — Supabase PostgreSQL Schema & Row Level Security (RLS)
-- Safe to run repeatedly in Supabase SQL Editor (idempotent).

-- 1. User Profile, Preferences, Avatar, Game High Scores, Tombstones & Optional API Keys
create table if not exists public.user_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '',
  settings jsonb not null default '{}'::jsonb,
  custom_avatar text,
  game_stats jsonb not null default '{}'::jsonb,
  deleted_topic_ids text[] not null default '{}',
  sync_api_keys boolean not null default false,
  api_keys jsonb not null default '{}'::jsonb,
  updated_at bigint not null default 0
);

-- 2. Delta Word States (only words reviewed, re-tagged, AI-enriched, edited, or custom-added)
create table if not exists public.user_word_states (
  user_id uuid not null references auth.users(id) on delete cascade,
  word_id text not null,
  word text not null,
  rank integer not null default 0,
  ipa text not null default '',
  ipa_uk text not null default '',
  pos text not null default '',
  topic text not null default 'General',
  topics jsonb not null default '["General"]'::jsonb,
  vi_meaning text not null default '',
  en_definition text not null default '',
  example_en text not null default '',
  example_vi text not null default '',
  mnemonic text not null default '',
  image_query text not null default '',
  image_url text,
  image_source text,
  image_variant_index integer,
  audio_url_us text,
  audio_url_uk text,
  source text not null default 'pdf-v2',
  is_enriched smallint not null default 0,
  enriched_at bigint,
  status text not null default 'new',
  interval double precision not null default 0,
  ease_factor double precision not null default 2.5,
  repetitions integer not null default 0,
  lapses integer not null default 0,
  next_review_date bigint not null default 0,
  last_reviewed_at bigint,
  updated_at bigint not null default 0,
  primary key (user_id, word_id)
);

-- 3. Custom User Topic Tags (with soft-delete tombstone support)
create table if not exists public.user_custom_topics (
  user_id uuid not null references auth.users(id) on delete cascade,
  id text not null,
  name text not null,
  color text not null default 'sky',
  description text,
  created_at bigint not null default 0,
  updated_at bigint not null default 0,
  deleted_at bigint,
  primary key (user_id, id)
);

-- 4. Daily Study Logs & Streaks
create table if not exists public.user_daily_logs (
  user_id uuid not null references auth.users(id) on delete cascade,
  date text not null,
  new_studied integer not null default 0,
  reviewed integer not null default 0,
  again_count integer not null default 0,
  hard_count integer not null default 0,
  good_count integer not null default 0,
  easy_count integer not null default 0,
  updated_at bigint not null default 0,
  primary key (user_id, date)
);

-- 5. Study Review Events Journal (deduplicated by user_id, word_id, timestamp)
create table if not exists public.user_review_events (
  user_id uuid not null references auth.users(id) on delete cascade,
  word_id text not null,
  timestamp bigint not null,
  word text not null,
  topic text not null default 'General',
  rating text not null,
  was_new smallint not null default 0,
  date text not null,
  primary key (user_id, word_id, timestamp)
);

-- Indexes for fast incremental delta sync
create index if not exists idx_user_word_states_user_updated
  on public.user_word_states (user_id, updated_at);

create index if not exists idx_user_review_events_user_ts
  on public.user_review_events (user_id, timestamp);

-- Enable Row Level Security (RLS) on every table
alter table public.user_profiles enable row level security;
alter table public.user_word_states enable row level security;
alter table public.user_custom_topics enable row level security;
alter table public.user_daily_logs enable row level security;
alter table public.user_review_events enable row level security;

-- Required on Supabase projects created after May 2026 (no automatic public table grants)
grant usage on schema public to authenticated;
revoke all on public.user_profiles, public.user_word_states, public.user_custom_topics, public.user_daily_logs, public.user_review_events from anon;
grant select, insert, update, delete on public.user_profiles to authenticated;
grant select, insert, update, delete on public.user_word_states to authenticated;
grant select, insert, update, delete on public.user_custom_topics to authenticated;
grant select, insert, update, delete on public.user_daily_logs to authenticated;
grant select, insert, update, delete on public.user_review_events to authenticated;

-- Strict per-user policies: each authenticated user can only read/write their own rows
drop policy if exists "user_profiles_own_rows" on public.user_profiles;
create policy "user_profiles_own_rows" on public.user_profiles
  for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "user_word_states_own_rows" on public.user_word_states;
create policy "user_word_states_own_rows" on public.user_word_states
  for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "user_custom_topics_own_rows" on public.user_custom_topics;
create policy "user_custom_topics_own_rows" on public.user_custom_topics
  for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "user_daily_logs_own_rows" on public.user_daily_logs;
create policy "user_daily_logs_own_rows" on public.user_daily_logs
  for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "user_review_events_own_rows" on public.user_review_events;
create policy "user_review_events_own_rows" on public.user_review_events
  for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
