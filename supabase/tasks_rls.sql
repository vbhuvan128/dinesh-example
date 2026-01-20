-- Apply in Supabase SQL Editor (Database -> SQL Editor).
-- This enforces per-user access using Supabase Auth + RLS.

-- 1) Ensure the tasks table exists (skip if already created)
-- create table if not exists public.tasks (
--   id uuid primary key default gen_random_uuid(),
--   title text not null,
--   description text null,
--   created_at timestamptz not null default now()
-- );

-- 2) Add an owner column linked to the authenticated user
alter table public.tasks
  add column if not exists user_id uuid not null default auth.uid();

-- 3) Turn on Row Level Security
alter table public.tasks enable row level security;

-- 4) Policies: users can only see and modify their own rows
do $$
begin
  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'tasks' and policyname = 'tasks_select_own'
  ) then
    create policy "tasks_select_own"
      on public.tasks for select
      using (user_id = auth.uid());
  end if;
end $$;

do $$
begin
  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'tasks' and policyname = 'tasks_insert_own'
  ) then
    create policy "tasks_insert_own"
      on public.tasks for insert
      with check (user_id = auth.uid());
  end if;
end $$;

do $$
begin
  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'tasks' and policyname = 'tasks_update_own'
  ) then
    create policy "tasks_update_own"
      on public.tasks for update
      using (user_id = auth.uid())
      with check (user_id = auth.uid());
  end if;
end $$;

do $$
begin
  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'tasks' and policyname = 'tasks_delete_own'
  ) then
    create policy "tasks_delete_own"
      on public.tasks for delete
      using (user_id = auth.uid());
  end if;
end $$;
