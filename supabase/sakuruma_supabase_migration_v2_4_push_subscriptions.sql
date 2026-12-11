-- Sakuruma Migration v2.4: Web Push Subscriptions (PWA Notifications)
-- Idempotent & tanpa ketergantungan fungsi helper eksternal (langsung query public.profiles)

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  family_id uuid null,
  endpoint text not null unique,
  p256dh text not null,
  auth_secret text not null,
  user_agent text null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_push_subscriptions_user on public.push_subscriptions (user_id);
create index if not exists idx_push_subscriptions_family on public.push_subscriptions (family_id);

alter table public.push_subscriptions enable row level security;

drop policy if exists "push_sub_select_own" on public.push_subscriptions;
create policy "push_sub_select_own"
  on public.push_subscriptions
  for select
  to authenticated
  using (user_id = auth.uid());

drop policy if exists "push_sub_insert_own" on public.push_subscriptions;
create policy "push_sub_insert_own"
  on public.push_subscriptions
  for insert
  to authenticated
  with check (
    user_id = auth.uid()
    and (
      family_id is null
      or exists (
        select 1 from public.profiles p
        where p.id = auth.uid() and p.family_id = push_subscriptions.family_id
      )
    )
  );

drop policy if exists "push_sub_update_own" on public.push_subscriptions;
create policy "push_sub_update_own"
  on public.push_subscriptions
  for update
  to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists "push_sub_delete_own" on public.push_subscriptions;
create policy "push_sub_delete_own"
  on public.push_subscriptions
  for delete
  to authenticated
  using (user_id = auth.uid());
