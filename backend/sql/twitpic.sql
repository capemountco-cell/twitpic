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
-- twitpic coins (bought with Stripe) and the daily TwitterAPI.io credit guard. Service role only.
create table if not exists public.twitpic_wallets (
  device_id text primary key check (device_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
  balance integer not null default 0 check (balance >= 0),
  updated_at timestamptz not null default now()
);
create table if not exists public.twitpic_coin_ledger (
  id bigserial primary key,
  device_id text not null,
  delta integer not null,
  reason text not null,
  ref text unique,
  created_at timestamptz not null default now()
);
create index if not exists twitpic_coin_ledger_device on public.twitpic_coin_ledger (device_id, created_at desc);
create table if not exists public.twitpic_credit_spend (
  day date primary key,
  credits integer not null default 0
);
alter table public.twitpic_wallets enable row level security;
alter table public.twitpic_coin_ledger enable row level security;
alter table public.twitpic_credit_spend enable row level security;

-- Takes p_amount coins; returns the new balance, or -1 if the balance is too low (nothing taken).
create or replace function public.twitpic_spend_coins(p_device text, p_amount integer, p_reason text)
returns integer language plpgsql security definer set search_path = public as $$
declare b integer;
begin
  update twitpic_wallets set balance = balance - p_amount, updated_at = now()
    where device_id = p_device and balance >= p_amount
    returning balance into b;
  if b is null then return -1; end if;
  insert into twitpic_coin_ledger (device_id, delta, reason) values (p_device, -p_amount, p_reason);
  return b;
end $$;

-- Adds coins once per ref (a Stripe Checkout session id, or a refund id). Returns the balance.
create or replace function public.twitpic_grant_coins(p_device text, p_amount integer, p_reason text, p_ref text)
returns integer language plpgsql security definer set search_path = public as $$
declare b integer;
begin
  if p_ref is not null then
    insert into twitpic_coin_ledger (device_id, delta, reason, ref) values (p_device, p_amount, p_reason, p_ref)
      on conflict (ref) do nothing;
    if not found then
      select balance into b from twitpic_wallets where device_id = p_device;
      return coalesce(b, 0);
    end if;
  else
    insert into twitpic_coin_ledger (device_id, delta, reason) values (p_device, p_amount, p_reason);
  end if;
  insert into twitpic_wallets (device_id, balance) values (p_device, p_amount)
    on conflict (device_id) do update set balance = twitpic_wallets.balance + excluded.balance, updated_at = now()
    returning balance into b;
  return b;
end $$;

-- Adds TwitterAPI.io credits spent today (UTC); returns today's total.
create or replace function public.twitpic_add_credits(p_credits integer)
returns integer language plpgsql security definer set search_path = public as $$
declare t integer;
begin
  insert into twitpic_credit_spend (day, credits) values ((now() at time zone 'utc')::date, p_credits)
    on conflict (day) do update set credits = twitpic_credit_spend.credits + excluded.credits
    returning credits into t;
  return t;
end $$;

revoke all on function public.twitpic_spend_coins(text, integer, text) from public, anon, authenticated;
revoke all on function public.twitpic_grant_coins(text, integer, text, text) from public, anon, authenticated;
revoke all on function public.twitpic_add_credits(integer) from public, anon, authenticated;
