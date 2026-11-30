-- MediGuide-XAI: Fix Activity Logs permission error
-- Run this in the Supabase SQL Editor.

-- 1. Inspect current grants (optional)
select table_schema, table_name, grantee, privilege_type
from information_schema.role_table_grants
where table_schema = 'public'
  and table_name = 'activity_logs'
order by grantee, privilege_type;

-- 2. Inspect current policies (optional)
select policyname, cmd, roles, qual, with_check
from pg_policies
where schemaname = 'public'
  and tablename = 'activity_logs';

-- 3. Ensure schema usage
grant usage on schema public to anon, authenticated;

-- 4. Reset table privileges for activity_logs
revoke all on public.activity_logs from anon;
revoke all on public.activity_logs from authenticated;
grant select, insert on public.activity_logs to authenticated;

-- 5. Ensure the admin helper is executable
grant execute on function public.is_admin() to anon, authenticated;

-- 6. Ensure RLS is enabled
alter table public.activity_logs enable row level security;

-- 7. Recreate policies (idempotent)
drop policy if exists "Authenticated users can insert activity logs" on public.activity_logs;
create policy "Authenticated users can insert activity logs"
  on public.activity_logs for insert
  to authenticated
  with check (auth.role() = 'authenticated');

drop policy if exists "Admins can view activity logs" on public.activity_logs;
create policy "Admins can view activity logs"
  on public.activity_logs for select
  to authenticated
  using (public.is_admin());

drop policy if exists "Users can view own activity logs" on public.activity_logs;
create policy "Users can view own activity logs"
  on public.activity_logs for select
  to authenticated
  using (auth.uid() = user_id);

-- 8. Verification query (run while logged in as an admin via the app, not SQL Editor)
-- select count(*) from public.activity_logs;