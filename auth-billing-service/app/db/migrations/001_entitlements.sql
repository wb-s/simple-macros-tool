-- 001_entitlements.sql

-- Enable useful extensions (optional but nice)
create extension if not exists "pgcrypto";

-- ------------- apps -------------
create table if not exists public.apps (
  id uuid primary key default gen_random_uuid(),
  app_key text unique not null,
  name text not null,
  created_at timestamptz not null default now()
);

-- ------------- plans -------------
create table if not exists public.plans (
  id uuid primary key default gen_random_uuid(),
  app_id uuid not null references public.apps(id) on delete cascade,
  plan_key text not null, -- e.g. free, pro, team
  name text not null,
  price_cents integer not null default 0,
  currency text not null default 'usd',
  interval text not null default 'month', -- month/year
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique(app_id, plan_key)
);

-- ------------- user_entitlements -------------
create table if not exists public.user_entitlements (
  id uuid primary key default gen_random_uuid(),

  -- Supabase Auth user id from JWT "sub"
  user_id uuid not null,

  app_id uuid not null references public.apps(id) on delete cascade,
  plan_id uuid references public.plans(id) on delete set null,

  -- effective entitlements (single JSON blob)
  features jsonb not null default '{}'::jsonb,
  limits jsonb not null default '{}'::jsonb,

  -- status fields (for Phase 3 Stripe)
  status text not null default 'active', -- active, past_due, canceled, trialing
  current_period_end timestamptz null,

  -- timestamps
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  unique(user_id, app_id)
);

-- Keep updated_at fresh
create or replace function public.set_updated_at()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

drop trigger if exists trg_user_entitlements_updated_at on public.user_entitlements;
create trigger trg_user_entitlements_updated_at
before update on public.user_entitlements
for each row execute function public.set_updated_at();

-- Indexes for speed
create index if not exists idx_user_entitlements_user_app on public.user_entitlements(user_id, app_id);
create index if not exists idx_plans_app on public.plans(app_id);

-- ------------- seed apps -------------
insert into public.apps (app_key, name)
values
  ('portfolio_metrics', 'Portfolio Metrics Dashboard'),
  ('yield_curve_3d', '3D Yield Curve Dashboard')
on conflict (app_key) do nothing;

-- ------------- seed plans -------------
-- portfolio_metrics plans
insert into public.plans (app_id, plan_key, name, price_cents, currency, interval)
select a.id, 'free', 'Free', 0, 'usd', 'month'
from public.apps a where a.app_key='portfolio_metrics'
on conflict (app_id, plan_key) do nothing;

insert into public.plans (app_id, plan_key, name, price_cents, currency, interval)
select a.id, 'pro', 'Pro', 1900, 'usd', 'month'
from public.apps a where a.app_key='portfolio_metrics'
on conflict (app_id, plan_key) do nothing;

-- yield_curve_3d plans
insert into public.plans (app_id, plan_key, name, price_cents, currency, interval)
select a.id, 'free', 'Free', 0, 'usd', 'month'
from public.apps a where a.app_key='yield_curve_3d'
on conflict (app_id, plan_key) do nothing;

insert into public.plans (app_id, plan_key, name, price_cents, currency, interval)
select a.id, 'pro', 'Pro', 2900, 'usd', 'month'
from public.apps a where a.app_key='yield_curve_3d'
on conflict (app_id, plan_key) do nothing;
