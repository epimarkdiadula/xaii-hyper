-- MediGuide-XAI Supabase (PostgreSQL) schema
-- Run this in your Supabase project's SQL Editor.

-- Profiles linked to Supabase Auth users
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null,
  full_name text,
  employee_id text unique,
  email text unique not null,
  role text not null default 'Staff',
  status text not null default 'active',
  created_at timestamptz not null default now()
);

-- Auto-create a profile when a new auth user signs up
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, name, full_name, employee_id, email, role, status)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'name', split_part(new.email, '@', 1)),
    coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name', split_part(new.email, '@', 1)),
    nullif(new.raw_user_meta_data->>'employee_id', ''),
    new.email,
    coalesce(new.raw_user_meta_data->>'role', 'Staff'),
    'active'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Assessments
create table if not exists public.assessments (
  id text primary key,
  patient_id text,
  full_name text,
  age integer,
  sex text,
  encounter_at timestamptz,
  clinician text,
  classification text,
  risk_score numeric,
  confidence numeric,
  triage text,
  input_json jsonb,
  saved_at timestamptz not null default now()
);

-- Activity logs
create table if not exists public.activity_logs (
  id text primary key,
  user_id uuid references auth.users(id) on delete set null,
  user_name text,
  activity text not null,
  activity_type text,
  status text not null default 'success',
  created_at timestamptz not null default now()
);

-- Helper: is the current user an administrator?
create or replace function public.is_admin()
returns boolean
language sql
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'Administrator'
  );
$$;

-- Enable RLS
alter table public.profiles enable row level security;
alter table public.assessments enable row level security;
alter table public.activity_logs enable row level security;

-- Profiles policies
drop policy if exists "Users can view own profile" on public.profiles;
create policy "Users can view own profile"
  on public.profiles for select
  using (auth.uid() = id);

drop policy if exists "Admins can view all profiles" on public.profiles;
create policy "Admins can view all profiles"
  on public.profiles for select
  using (public.is_admin());

drop policy if exists "Admins can insert profiles" on public.profiles;
create policy "Admins can insert profiles"
  on public.profiles for insert
  with check (public.is_admin());

drop policy if exists "Users can insert own profile" on public.profiles;
create policy "Users can insert own profile"
  on public.profiles for insert
  with check (auth.uid() = id);

drop policy if exists "Admins can update profiles" on public.profiles;
create policy "Admins can update profiles"
  on public.profiles for update
  using (public.is_admin());

drop policy if exists "Admins can delete profiles" on public.profiles;
create policy "Admins can delete profiles"
  on public.profiles for delete
  using (public.is_admin());

-- Assessments policies (any authenticated user)
drop policy if exists "Authenticated users can view assessments" on public.assessments;
create policy "Authenticated users can view assessments"
  on public.assessments for select
  using (auth.role() = 'authenticated');

drop policy if exists "Authenticated users can insert assessments" on public.assessments;
create policy "Authenticated users can insert assessments"
  on public.assessments for insert
  with check (auth.role() = 'authenticated');

drop policy if exists "Authenticated users can update assessments" on public.assessments;
create policy "Authenticated users can update assessments"
  on public.assessments for update
  using (auth.role() = 'authenticated');

-- Activity logs policies
drop policy if exists "Authenticated users can insert activity logs" on public.activity_logs;
create policy "Authenticated users can insert activity logs"
  on public.activity_logs for insert
  with check (auth.role() = 'authenticated');

drop policy if exists "Admins can view activity logs" on public.activity_logs;
create policy "Admins can view activity logs"
  on public.activity_logs for select
  using (public.is_admin());

-- Optional: allow users to view their own logs
drop policy if exists "Users can view own activity logs" on public.activity_logs;
create policy "Users can view own activity logs"
  on public.activity_logs for select
  using (auth.uid() = user_id);

-- Table-level grants (required in addition to RLS)
grant usage on schema public to anon, authenticated;

revoke all on public.profiles from anon, authenticated;
grant select, insert, update, delete on public.profiles to authenticated;

revoke all on public.assessments from anon, authenticated;
grant select, insert, update on public.assessments to authenticated;

revoke all on public.activity_logs from anon, authenticated;
grant select, insert on public.activity_logs to authenticated;

grant execute on function public.is_admin() to anon, authenticated;