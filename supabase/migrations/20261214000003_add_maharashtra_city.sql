-- Add optional city column to tenants and pg_settings for Maharashtra Tier 1 / 2 / 3 city tracking
alter table public.tenants
  add column if not exists city text;

alter table public.pg_settings
  add column if not exists city text;
