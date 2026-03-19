-- 002_yield_curve_app_and_admin.sql
-- Adds yield_curve_app and admin plan

-- ------------- Add yield_curve_app -------------
insert into public.apps (app_key, name)
values ('yield_curve_app', 'Yield Curve Application')
on conflict (app_key) do nothing;

-- ------------- Add plans for yield_curve_app -------------
-- Free plan
insert into public.plans (app_id, plan_key, name, price_cents, currency, interval)
select a.id, 'free', 'Free', 0, 'usd', 'month'
from public.apps a where a.app_key='yield_curve_app'
on conflict (app_id, plan_key) do nothing;

-- Pro plan (future)
insert into public.plans (app_id, plan_key, name, price_cents, currency, interval)
select a.id, 'pro', 'Pro', 1900, 'usd', 'month'
from public.apps a where a.app_key='yield_curve_app'
on conflict (app_id, plan_key) do nothing;

-- Admin plan (full access + security stats)
insert into public.plans (app_id, plan_key, name, price_cents, currency, interval)
select a.id, 'admin', 'Admin', 0, 'usd', 'month'
from public.apps a where a.app_key='yield_curve_app'
on conflict (app_id, plan_key) do nothing;

-- ------------- Grant yourself admin access -------------
-- IMPORTANT: Replace 'YOUR_EMAIL_HERE' with your actual Supabase auth email
-- This will assign admin to the first matching user

-- First, let's create a helper to assign admin by email
-- You'll run this manually after finding your user_id
