# MediGuide-XAI Supabase Setup Guide

## 1. Create a Supabase project
1. Go to https://supabase.com and sign in.
2. Click **New Project**.
3. Choose a name, database password, and region.
4. Wait for the project to be created.

## 2. Get your API credentials
1. Open **Project Settings -> API**.
2. Copy:
   - **Project URL**
   - **anon / public key**
3. Paste them into `js/supabase-config.js`.

## 3. Create the database tables
1. Open **SQL Editor** in Supabase.
2. Paste the contents of `supabase/schema.sql`.
3. Run the script.

## 4. Add the Supabase client to your HTML pages
Add before your app scripts:

```html
<script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2"></script>
<script src="js/supabase-config.js"></script>
```

## 5. Next migration steps
- Replace `api/auth_login.php` / `auth_session.php` with `supabase.auth.signInWithPassword()` and `supabase.auth.getSession()`.
- Replace `api/users.php` with Supabase table queries + RLS.
- Replace `api/activity_logs.php` with Supabase table queries + RLS.
- Replace `api/assessments.php` with Supabase table queries.
- Remove or stop using the PHP backend when deploying to Vercel.

## Notes
- Supabase uses PostgreSQL, not MySQL.
- Enable Row Level Security (RLS) on every table.
- Never expose the `service_role` key in frontend code.
- The anon key is safe to use in the browser.