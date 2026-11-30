-- Remove profiles that do not match any auth user by ID
delete from public.profiles
where id not in (select id from auth.users);

-- Remove duplicate/mismatched profiles by email (keep only the one matching auth user id)
delete from public.profiles p
where exists (
  select 1 from auth.users u
  where u.email = p.email and u.id <> p.id
);

-- Create missing profiles with the correct auth user ID
insert into public.profiles (id, name, full_name, employee_id, email, role, status)
select
  u.id,
  coalesce(u.raw_user_meta_data->>'name', split_part(u.email, '@', 1)),
  coalesce(u.raw_user_meta_data->>'full_name', u.raw_user_meta_data->>'name', split_part(u.email, '@', 1)),
  coalesce(u.raw_user_meta_data->>'employee_id', null),
  u.email,
  coalesce(u.raw_user_meta_data->>'role', 'Staff'),
  'active'
from auth.users u
left join public.profiles p on p.id = u.id
where p.id is null
on conflict (id) do nothing;

-- Ensure the admin account has the correct role
update public.profiles
set role = 'Administrator', status = 'active'
where email = 'admin@test.com';

-- Recreate the self-read policy (idempotent)
drop policy if exists "Users can view own profile" on public.profiles;
create policy "Users can view own profile"
  on public.profiles for select
  using (auth.uid() = id);

-- Show result
select u.id as auth_id, u.email, p.id as profile_id, p.role, p.status
from auth.users u
left join public.profiles p on p.id = u.id
where u.email = 'admin@test.com';