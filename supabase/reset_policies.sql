-- Run this if schema.sql fails because policies already exist.
drop policy if exists "Users can view own profile" on public.profiles;
drop policy if exists "Admins can view all profiles" on public.profiles;
drop policy if exists "Admins can insert profiles" on public.profiles;
drop policy if exists "Admins can update profiles" on public.profiles;
drop policy if exists "Admins can delete profiles" on public.profiles;
drop policy if exists "Authenticated users can view assessments" on public.assessments;
drop policy if exists "Authenticated users can insert assessments" on public.assessments;
drop policy if exists "Authenticated users can update assessments" on public.assessments;
drop policy if exists "Authenticated users can insert activity logs" on public.activity_logs;
drop policy if exists "Admins can view activity logs" on public.activity_logs;
drop policy if exists "Users can view own activity logs" on public.activity_logs;
select 'Policies dropped. You can now run schema.sql again.' as message;