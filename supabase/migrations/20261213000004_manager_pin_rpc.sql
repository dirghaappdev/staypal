create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table if not exists private.manager_config (
  id integer primary key check (id = 1),
  manager_email text not null,
  manager_secret text not null,
  created_at timestamptz not null default now()
);

revoke all on private.manager_config from public, anon, authenticated;

insert into private.manager_config (id, manager_email, manager_secret)
values (
  1,
  'admin@staypal.app',
  replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')
)
on conflict (id) do nothing;

create or replace function public.verify_manager_pin(p_pin text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_expected_pin text;
  v_cfg private.manager_config%rowtype;
begin
  if p_pin is null or p_pin !~ '^\d{6}$' then
    return jsonb_build_object('ok', false, 'error', 'Enter a valid 6-digit PIN.');
  end if;

  v_expected_pin := '5791' || to_char(now() at time zone 'Asia/Kolkata', 'DD');

  if p_pin <> v_expected_pin then
    return jsonb_build_object('ok', false, 'error', 'Invalid manager PIN for today.');
  end if;

  select * into v_cfg from private.manager_config where id = 1;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'Manager configuration missing.');
  end if;

  return jsonb_build_object(
    'ok', true,
    'email', v_cfg.manager_email,
    'secret', v_cfg.manager_secret
  );
end;
$$;

revoke all on function public.verify_manager_pin(text) from public;
grant execute on function public.verify_manager_pin(text) to anon, authenticated;
