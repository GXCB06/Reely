-- The feed (v0.4 round 1): what is trending this week, shared by every user. One row per Thai day and tab, so opening
-- the page again (or another person opening it) costs nothing.
create table if not exists public.trend_feeds (
  day date not null,
  kind text not null check (kind in ('trending', 'ai')),
  -- Clips found by the paid step; kept apart from `items` so a failed AI step is retried without paying again.
  candidates bigint[] not null default '{}',
  -- Clips the AI picked, best first: { videoId, topic, use: { th, en } }.
  items jsonb not null default '[]',
  -- Set when the AI step finished.
  rated_at timestamptz,
  -- Who is building right now: a step is claimed by moving this forward, so two visitors never pay twice.
  claimed_at timestamptz not null default now(),
  attempts smallint not null default 1,
  primary key (day, kind)
);
alter table public.trend_feeds enable row level security;

-- Shared cache: read for signed-in users, written only by the service role (no insert or update policy).
do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'trend_feeds' and policyname = 'read trend feeds') then
    create policy "read trend feeds" on public.trend_feeds for select to authenticated using (true);
  end if;
end $$;
