-- Make employee_id nullable (safe if already nullable)
alter table public.profiles alter column employee_id drop not null;

-- Ensure self-insert policy exists
drop policy if exists "Users can insert own profile" on public.profiles;
create policy "Users can insert own profile"
  on public.profiles for insert
  with check (auth.uid() = id);

select 'Migration complete.' as message;