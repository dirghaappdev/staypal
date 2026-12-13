create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create table public.rooms (
  id bigint generated always as identity primary key,
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  room_number text not null,
  floor text not null default 'Ground',
  flat_type text not null default 'other' check (flat_type in ('studio', '1bhk', '2bhk', 'other')),
  flat_type_label text,
  sharing_type text not null default 'double' check (sharing_type in ('single', 'double', 'triple', 'quad', 'five', 'custom')),
  total_beds integer not null default 2 check (total_beds >= 1 and total_beds <= 20),
  monthly_rent numeric(10, 2) not null check (monthly_rent > 0),
  security_deposit numeric(10, 2) not null default 0 check (security_deposit >= 0),
  amenities text[] not null default '{}',
  notes text,
  created_at timestamptz not null default now(),
  unique (owner_id, room_number)
);

create index rooms_owner_id_idx on public.rooms (owner_id);

create table public.beds (
  id bigint generated always as identity primary key,
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  room_id bigint not null references public.rooms(id) on delete cascade,
  bed_label text not null,
  monthly_rent numeric(10, 2) check (monthly_rent is null or monthly_rent > 0),
  status text not null default 'available' check (status in ('available', 'occupied', 'maintenance'))
);

create index beds_owner_id_idx on public.beds (owner_id);
create index beds_room_id_idx on public.beds (room_id);

create table public.tenants (
  id bigint generated always as identity primary key,
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  full_name text not null,
  phone text not null,
  email text,
  gender text not null default 'male' check (gender in ('male', 'female', 'other')),
  date_of_birth date,
  occupation text,
  company_or_college text,
  emergency_contact_name text,
  emergency_contact_phone text,
  permanent_address text,
  room_id bigint references public.rooms(id) on delete set null,
  bed_id bigint references public.beds(id) on delete set null,
  room_snapshot text,
  move_in_date date not null,
  move_out_date date,
  monthly_rent numeric(10, 2) not null check (monthly_rent > 0),
  security_deposit numeric(10, 2) not null default 0 check (security_deposit >= 0),
  deposit_paid boolean not null default false,
  status text not null default 'active' check (status in ('active', 'notice_period', 'checked_out')),
  kyc_verified boolean not null default false,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index tenants_owner_id_idx on public.tenants (owner_id);
create index tenants_room_id_idx on public.tenants (room_id);
create index tenants_bed_id_idx on public.tenants (bed_id);
create index tenants_owner_status_idx on public.tenants (owner_id, status);

create trigger tenants_set_updated_at
  before update on public.tenants
  for each row execute function public.set_updated_at();

create table public.tenant_documents (
  id bigint generated always as identity primary key,
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  tenant_id bigint not null references public.tenants(id) on delete cascade,
  doc_type text not null check (doc_type in ('aadhaar', 'pan', 'passport', 'voter_id', 'driving_license', 'photo', 'other')),
  doc_number text,
  file_name text not null,
  storage_path text not null,
  content_type text not null,
  file_size integer not null check (file_size >= 0),
  uploaded_at timestamptz not null default now()
);

create index tenant_documents_owner_id_idx on public.tenant_documents (owner_id);
create index tenant_documents_tenant_id_idx on public.tenant_documents (tenant_id);

create table public.rent_payments (
  id bigint generated always as identity primary key,
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  tenant_id bigint not null references public.tenants(id) on delete cascade,
  billing_month text not null check (billing_month ~ '^\d{4}-\d{2}$'),
  payment_type text not null default 'rent' check (payment_type in ('rent', 'deposit', 'maintenance', 'other')),
  amount_due numeric(10, 2) not null check (amount_due > 0),
  amount_paid numeric(10, 2) not null default 0 check (amount_paid >= 0),
  due_date date,
  payment_date date,
  payment_method text check (payment_method is null or payment_method in ('upi', 'cash', 'bank_transfer', 'card', 'other')),
  status text not null default 'pending' check (status in ('pending', 'partial', 'paid', 'overdue')),
  reference_number text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index rent_payments_owner_id_idx on public.rent_payments (owner_id);
create index rent_payments_tenant_id_idx on public.rent_payments (tenant_id);
create index rent_payments_owner_month_status_idx on public.rent_payments (owner_id, billing_month, status);

create trigger rent_payments_set_updated_at
  before update on public.rent_payments
  for each row execute function public.set_updated_at();

create table public.pg_settings (
  owner_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  upi_id text not null default '',
  payee_name text not null default 'PGNest',
  updated_at timestamptz not null default now()
);

create trigger pg_settings_set_updated_at
  before update on public.pg_settings
  for each row execute function public.set_updated_at();

revoke all on public.rooms, public.beds, public.tenants, public.tenant_documents, public.rent_payments, public.pg_settings from anon, public;
grant select, insert, update, delete on public.rooms, public.beds, public.tenants, public.tenant_documents, public.rent_payments, public.pg_settings to authenticated;
grant usage, select on all sequences in schema public to authenticated;

alter table public.rooms enable row level security;
alter table public.beds enable row level security;
alter table public.tenants enable row level security;
alter table public.tenant_documents enable row level security;
alter table public.rent_payments enable row level security;
alter table public.pg_settings enable row level security;

create policy "Owners can view their rooms" on public.rooms for select to authenticated using ((select auth.uid()) = owner_id);
create policy "Owners can insert their rooms" on public.rooms for insert to authenticated with check ((select auth.uid()) = owner_id);
create policy "Owners can update their rooms" on public.rooms for update to authenticated using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);
create policy "Owners can delete their rooms" on public.rooms for delete to authenticated using ((select auth.uid()) = owner_id);

create policy "Owners can view their beds" on public.beds for select to authenticated using ((select auth.uid()) = owner_id);
create policy "Owners can insert their beds" on public.beds for insert to authenticated with check ((select auth.uid()) = owner_id);
create policy "Owners can update their beds" on public.beds for update to authenticated using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);
create policy "Owners can delete their beds" on public.beds for delete to authenticated using ((select auth.uid()) = owner_id);

create policy "Owners can view their tenants" on public.tenants for select to authenticated using ((select auth.uid()) = owner_id);
create policy "Owners can insert their tenants" on public.tenants for insert to authenticated with check ((select auth.uid()) = owner_id);
create policy "Owners can update their tenants" on public.tenants for update to authenticated using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);
create policy "Owners can delete their tenants" on public.tenants for delete to authenticated using ((select auth.uid()) = owner_id);

create policy "Owners can view their tenant documents" on public.tenant_documents for select to authenticated using ((select auth.uid()) = owner_id);
create policy "Owners can insert their tenant documents" on public.tenant_documents for insert to authenticated with check ((select auth.uid()) = owner_id);
create policy "Owners can update their tenant documents" on public.tenant_documents for update to authenticated using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);
create policy "Owners can delete their tenant documents" on public.tenant_documents for delete to authenticated using ((select auth.uid()) = owner_id);

create policy "Owners can view their rent payments" on public.rent_payments for select to authenticated using ((select auth.uid()) = owner_id);
create policy "Owners can insert their rent payments" on public.rent_payments for insert to authenticated with check ((select auth.uid()) = owner_id);
create policy "Owners can update their rent payments" on public.rent_payments for update to authenticated using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);
create policy "Owners can delete their rent payments" on public.rent_payments for delete to authenticated using ((select auth.uid()) = owner_id);

create policy "Owners can view their pg settings" on public.pg_settings for select to authenticated using ((select auth.uid()) = owner_id);
create policy "Owners can insert their pg settings" on public.pg_settings for insert to authenticated with check ((select auth.uid()) = owner_id);
create policy "Owners can update their pg settings" on public.pg_settings for update to authenticated using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);
create policy "Owners can delete their pg settings" on public.pg_settings for delete to authenticated using ((select auth.uid()) = owner_id);
