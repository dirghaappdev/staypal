create table if not exists private.manager_sessions (
  token text primary key,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
revoke all on private.manager_sessions from public, anon, authenticated;

create table if not exists private.pin_attempts (
  id bigint generated always as identity primary key,
  attempted_at timestamptz not null default now(),
  succeeded boolean not null default false
);
revoke all on private.pin_attempts from public, anon, authenticated;

create or replace function private.has_valid_manager_session()
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_headers_raw text;
  v_token text;
begin
  v_headers_raw := current_setting('request.headers', true);
  if v_headers_raw is null or v_headers_raw = '' then
    return false;
  end if;

  v_token := v_headers_raw::json->>'x-staypal-session';
  if v_token is null or length(v_token) < 32 then
    return false;
  end if;

  return exists (
    select 1
    from private.manager_sessions s
    where s.token = v_token
      and s.expires_at > now()
  );
end;
$$;

revoke all on function private.has_valid_manager_session() from public;
grant execute on function private.has_valid_manager_session() to anon, authenticated;

create or replace function public.verify_manager_pin(p_pin text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_expected_pin text;
  v_recent_failures integer;
  v_token text;
  v_expires_at timestamptz;
begin
  select count(*) into v_recent_failures
  from private.pin_attempts
  where succeeded = false
    and attempted_at > now() - interval '5 minutes';

  if v_recent_failures >= 15 then
    return jsonb_build_object('ok', false, 'error', 'Too many failed attempts. Wait 5 minutes and try again.');
  end if;

  if p_pin is null or p_pin !~ '^\d{6}$' then
    return jsonb_build_object('ok', false, 'error', 'Enter a valid 6-digit PIN.');
  end if;

  v_expected_pin := '5791' || to_char(now() at time zone 'Asia/Kolkata', 'DD');

  if p_pin <> v_expected_pin then
    insert into private.pin_attempts (succeeded) values (false);
    return jsonb_build_object('ok', false, 'error', 'Invalid manager PIN for today.');
  end if;

  insert into private.pin_attempts (succeeded) values (true);
  delete from private.manager_sessions where expires_at <= now();

  v_token := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  v_expires_at := now() + interval '24 hours';

  insert into private.manager_sessions (token, expires_at)
  values (v_token, v_expires_at);

  return jsonb_build_object(
    'ok', true,
    'token', v_token,
    'expires_at', v_expires_at
  );
end;
$$;

revoke all on function public.verify_manager_pin(text) from public;
grant execute on function public.verify_manager_pin(text) to anon, authenticated;

create or replace function public.validate_manager_session()
returns boolean
language sql
security definer
set search_path = ''
as $$
  select private.has_valid_manager_session();
$$;

revoke all on function public.validate_manager_session() from public;
grant execute on function public.validate_manager_session() to anon, authenticated;

create or replace function public.logout_manager_session()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_headers_raw text;
  v_token text;
begin
  v_headers_raw := current_setting('request.headers', true);
  if v_headers_raw is not null and v_headers_raw <> '' then
    v_token := v_headers_raw::json->>'x-staypal-session';
    if v_token is not null and v_token <> '' then
      delete from private.manager_sessions where token = v_token;
    end if;
  end if;
end;
$$;

revoke all on function public.logout_manager_session() from public;
grant execute on function public.logout_manager_session() to anon, authenticated;

alter table public.rooms drop constraint if exists rooms_owner_id_fkey;
alter table public.rooms alter column owner_id set default '00000000-0000-0000-0000-000000000000'::uuid;

alter table public.beds drop constraint if exists beds_owner_id_fkey;
alter table public.beds alter column owner_id set default '00000000-0000-0000-0000-000000000000'::uuid;

alter table public.bed_categories drop constraint if exists bed_categories_owner_id_fkey;
alter table public.bed_categories alter column owner_id set default '00000000-0000-0000-0000-000000000000'::uuid;

alter table public.tenants drop constraint if exists tenants_owner_id_fkey;
alter table public.tenants alter column owner_id set default '00000000-0000-0000-0000-000000000000'::uuid;

alter table public.tenant_documents drop constraint if exists tenant_documents_owner_id_fkey;
alter table public.tenant_documents alter column owner_id set default '00000000-0000-0000-0000-000000000000'::uuid;

alter table public.rent_payments drop constraint if exists rent_payments_owner_id_fkey;
alter table public.rent_payments alter column owner_id set default '00000000-0000-0000-0000-000000000000'::uuid;

alter table public.pg_settings drop constraint if exists pg_settings_owner_id_fkey;
alter table public.pg_settings alter column owner_id set default '00000000-0000-0000-0000-000000000000'::uuid;

create table if not exists public.tenant_document_files (
  document_id bigint primary key references public.tenant_documents(id) on delete cascade,
  data_url text not null,
  created_at timestamptz not null default now()
);
alter table public.tenant_document_files enable row level security;

grant select, insert, update, delete on public.rooms, public.beds, public.bed_categories, public.tenants, public.tenant_documents, public.tenant_document_files, public.rent_payments, public.pg_settings to anon, authenticated;
grant usage, select on all sequences in schema public to anon, authenticated;

drop policy if exists "Owners can view their rooms" on public.rooms;
drop policy if exists "Owners can insert their rooms" on public.rooms;
drop policy if exists "Owners can update their rooms" on public.rooms;
drop policy if exists "Owners can delete their rooms" on public.rooms;
create policy "Manager session access rooms" on public.rooms for all to anon, authenticated
  using ((select private.has_valid_manager_session()))
  with check ((select private.has_valid_manager_session()));

drop policy if exists "Owners can view their beds" on public.beds;
drop policy if exists "Owners can insert their beds" on public.beds;
drop policy if exists "Owners can update their beds" on public.beds;
drop policy if exists "Owners can delete their beds" on public.beds;
create policy "Manager session access beds" on public.beds for all to anon, authenticated
  using ((select private.has_valid_manager_session()))
  with check ((select private.has_valid_manager_session()));

drop policy if exists "Owners can view their bed categories" on public.bed_categories;
drop policy if exists "Owners can insert their bed categories" on public.bed_categories;
drop policy if exists "Owners can update their bed categories" on public.bed_categories;
drop policy if exists "Owners can delete their bed categories" on public.bed_categories;
create policy "Manager session access bed categories" on public.bed_categories for all to anon, authenticated
  using ((select private.has_valid_manager_session()))
  with check ((select private.has_valid_manager_session()));

drop policy if exists "Owners can view their tenants" on public.tenants;
drop policy if exists "Owners can insert their tenants" on public.tenants;
drop policy if exists "Owners can update their tenants" on public.tenants;
drop policy if exists "Owners can delete their tenants" on public.tenants;
create policy "Manager session access tenants" on public.tenants for all to anon, authenticated
  using ((select private.has_valid_manager_session()))
  with check ((select private.has_valid_manager_session()));

drop policy if exists "Owners can view their tenant documents" on public.tenant_documents;
drop policy if exists "Owners can insert their tenant documents" on public.tenant_documents;
drop policy if exists "Owners can update their tenant documents" on public.tenant_documents;
drop policy if exists "Owners can delete their tenant documents" on public.tenant_documents;
create policy "Manager session access tenant documents" on public.tenant_documents for all to anon, authenticated
  using ((select private.has_valid_manager_session()))
  with check ((select private.has_valid_manager_session()));

create policy "Manager session access tenant document files" on public.tenant_document_files for all to anon, authenticated
  using ((select private.has_valid_manager_session()))
  with check ((select private.has_valid_manager_session()));

drop policy if exists "Owners can view their rent payments" on public.rent_payments;
drop policy if exists "Owners can insert their rent payments" on public.rent_payments;
drop policy if exists "Owners can update their rent payments" on public.rent_payments;
drop policy if exists "Owners can delete their rent payments" on public.rent_payments;
create policy "Manager session access rent payments" on public.rent_payments for all to anon, authenticated
  using ((select private.has_valid_manager_session()))
  with check ((select private.has_valid_manager_session()));

drop policy if exists "Owners can view their pg settings" on public.pg_settings;
drop policy if exists "Owners can insert their pg settings" on public.pg_settings;
drop policy if exists "Owners can update their pg settings" on public.pg_settings;
drop policy if exists "Owners can delete their pg settings" on public.pg_settings;
create policy "Manager session access pg settings" on public.pg_settings for all to anon, authenticated
  using ((select private.has_valid_manager_session()))
  with check ((select private.has_valid_manager_session()));
