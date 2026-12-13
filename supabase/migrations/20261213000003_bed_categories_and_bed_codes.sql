create table public.bed_categories (
  id bigint generated always as identity primary key,
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  code text not null,
  name text not null,
  description text,
  default_rent numeric(10, 2) not null check (default_rent > 0),
  color text not null default 'teal',
  created_at timestamptz not null default now(),
  unique (owner_id, code)
);

create index bed_categories_owner_id_idx on public.bed_categories (owner_id);

revoke all on public.bed_categories from anon, public;
grant select, insert, update, delete on public.bed_categories to authenticated;
grant usage, select on all sequences in schema public to authenticated;

alter table public.bed_categories enable row level security;

create policy "Owners can view their bed categories" on public.bed_categories for select to authenticated using ((select auth.uid()) = owner_id);
create policy "Owners can insert their bed categories" on public.bed_categories for insert to authenticated with check ((select auth.uid()) = owner_id);
create policy "Owners can update their bed categories" on public.bed_categories for update to authenticated using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);
create policy "Owners can delete their bed categories" on public.bed_categories for delete to authenticated using ((select auth.uid()) = owner_id);

alter table public.beds
  add column bed_code text,
  add column category_id bigint references public.bed_categories(id) on delete set null;

create index beds_category_id_idx on public.beds (category_id);
alter table public.beds add constraint beds_owner_bed_code_key unique (owner_id, bed_code);
