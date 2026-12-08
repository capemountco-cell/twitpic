-- twitpic schema, applied to the "fillsign" Supabase project (qxicmbqqyedtggaowvrr) as migration twitpic_init.
-- Kept here for reference; it is not a Lovable-managed migration. All tables are service-role only
-- (RLS on, no client policies); the twitpic-api edge function is the only reader/writer.

create table if not exists public.twitpic_videos (
  tweet_id text primary key,
  tweet_url text not null,
  text text not null default '',
  author_handle text not null default '',
  author_name text not null default '',
  author_avatar text,
  author_verified boolean not null default false,
  video_url text not null,
  poster_url text,
  duration_ms integer,
  width integer,
  height integer,
  like_count bigint not null default 0,
  retweet_count bigint not null default 0,
  reply_count bigint not null default 0,
  quote_count bigint not null default 0,
  view_count bigint not null default 0,
  bookmark_count bigint not null default 0,
  lang text,
  sensitive boolean not null default false,
  tweeted_at timestamptz not null,
  first_seen_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists twitpic_videos_tweeted_at_idx on public.twitpic_videos (tweeted_at desc);
create index if not exists twitpic_videos_likes_idx on public.twitpic_videos (like_count desc);
create index if not exists twitpic_videos_first_seen_idx on public.twitpic_videos (first_seen_at desc);
alter table public.twitpic_videos enable row level security;

create table if not exists public.twitpic_fetches (
  fetch_key text primary key,
  tweet_ids text[] not null default '{}',
  fetched_at timestamptz not null default now(),
  error text
);
alter table public.twitpic_fetches enable row level security;

create table if not exists public.twitpic_usage (
  caller text not null,
  day date not null default current_date,
  calls integer not null default 0,
  primary key (caller, day)
);
alter table public.twitpic_usage enable row level security;

create or replace function public.twitpic_bump_usage(p_caller text)
returns integer language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  insert into twitpic_usage (caller, day, calls) values (p_caller, current_date, 1)
  on conflict (caller, day) do update set calls = twitpic_usage.calls + 1
  returning calls into n;
  return n;
end $$;
revoke all on function public.twitpic_bump_usage(text) from public, anon, authenticated;

-- migration twitpic_votes: thumbs-up votes (one per install per video)
alter table public.twitpic_videos add column if not exists vote_count integer not null default 0;

create table if not exists public.twitpic_votes (
  tweet_id text not null references public.twitpic_videos(tweet_id) on delete cascade,
  voter text not null,
  created_at timestamptz not null default now(),
  primary key (tweet_id, voter)
);
alter table public.twitpic_votes enable row level security;

create or replace function public.twitpic_vote(p_tweet_id text, p_voter text, p_on boolean)
returns integer language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  if p_on then
    insert into twitpic_votes (tweet_id, voter) values (p_tweet_id, p_voter) on conflict do nothing;
  else
    delete from twitpic_votes where tweet_id = p_tweet_id and voter = p_voter;
  end if;
  select count(*) into n from twitpic_votes where tweet_id = p_tweet_id;
  update twitpic_videos set vote_count = n where tweet_id = p_tweet_id;
  return n;
end $$;
revoke all on function public.twitpic_vote(text, text, boolean) from public, anon, authenticated;
