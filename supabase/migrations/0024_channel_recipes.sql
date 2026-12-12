-- "Make clips like this channel" (v0.4 round 2): what works on a tracked account, and 5 ideas for one of the user's
-- products. One row per account and product, so each product keeps its own ideas. Posts stay in the shared cache.
create table if not exists public.channel_recipes (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  platform text not null check (platform in ('tiktok', 'youtube', 'instagram')),
  handle text not null check (char_length(handle) between 1 and 100),
  product_id uuid not null references public.products (id) on delete cascade,
  -- What lib/channel-recipe.ts stores: summary, points and ideas, each with the posts it comes from.
  recipe jsonb not null,
  made_at timestamptz not null default now(),
  primary key (user_id, platform, handle, product_id)
);
create index if not exists channel_recipes_product_idx on public.channel_recipes (product_id);
alter table public.channel_recipes enable row level security;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'channel_recipes' and policyname = 'own recipes') then
    create policy "own recipes" on public.channel_recipes for all to authenticated
      using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
  end if;
end $$;
