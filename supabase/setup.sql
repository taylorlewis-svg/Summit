-- Summit sync: one private row per account. Paste into Supabase > SQL Editor and click Run.
create table if not exists public.summit_data (
  user_id uuid primary key default auth.uid() references auth.users on delete cascade,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

grant select, insert, update, delete on public.summit_data to authenticated;
alter table public.summit_data enable row level security;

create policy "Read own data" on public.summit_data for select to authenticated using ((select auth.uid()) = user_id);
create policy "Add own data" on public.summit_data for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Change own data" on public.summit_data for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "Delete own data" on public.summit_data for delete to authenticated using ((select auth.uid()) = user_id);
