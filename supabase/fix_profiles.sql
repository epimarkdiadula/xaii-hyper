-- Create missing profiles for existing auth users
insert into public.profiles (id, name, full_name, employee_id, email, role, status)
select
  u.id,
  coalesce(u.raw_user_meta_data->>'name', split_part(u.email, '@', 1)),
  coalesce(u.raw_user_meta_data->>'full_name', u.raw_user_meta_data->>'name', split_part(u.email, '@', 1)),
  coalesce(u.raw_user_meta_data->>'employee_id', 'EMP-' || substr(u.id::text, 1, 8)),
  u.email,
  coalesce(u.raw_user_meta_data->>'role', 'Staff'),
  'active'
from auth.users u
left join public.profiles p on p.id = u.id
where p.id is null
on conflict (id) do nothing;

-- Ensure the test admin has the Administrator role
update public.profiles
set role = 'Administrator'
where email = 'admin@test.com';

select id, email, role, status from public.profiles;