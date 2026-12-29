begin;

-- 1. Códigos de WhatsApp: tope de envíos por número y en total.
create table if not exists public.otp_envios (
  id bigint generated always as identity primary key,
  phone text not null,
  created_at timestamptz not null default now()
);
create index if not exists otp_envios_fecha on public.otp_envios (created_at);
alter table public.otp_envios enable row level security;
revoke all on public.otp_envios from anon, authenticated;

create or replace function public.limitar_codigos_whatsapp()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform pg_advisory_xact_lock(hashtext('otp:' || new.phone));
  delete from otp_envios where created_at < now() - interval '2 days';
  if exists (select 1 from otp_envios where phone = new.phone and created_at > now() - interval '50 seconds')
     or (select count(*) from otp_envios where phone = new.phone and created_at > now() - interval '1 hour') >= 5
     or (select count(*) from otp_envios where phone = new.phone and created_at > now() - interval '1 day') >= 10
     or (select count(*) from otp_envios where created_at > now() - interval '1 hour') >= 150 then
    raise exception 'otp_limite';
  end if;
  insert into otp_envios (phone) values (new.phone);
  return new;
end;
$$;
drop trigger if exists trg_limitar_codigos on public.otp_tokens;
create trigger trg_limitar_codigos before insert on public.otp_tokens
  for each row execute function public.limitar_codigos_whatsapp();

-- 2. Cierra las sesiones de una cuenta cuando su dueño real la recupera.
create or replace function public.cerrar_sesiones_cuenta(p_id uuid)
returns void language sql security definer set search_path = public as $$
  delete from auth.sessions where user_id = p_id;
$$;
revoke all on function public.cerrar_sesiones_cuenta(uuid) from public, anon, authenticated;
grant execute on function public.cerrar_sesiones_cuenta(uuid) to service_role;

-- 3. Avisos automáticos: cada uno sale una sola vez al día por persona.
create table if not exists public.avisos_enviados (
  clave text primary key,
  created_at timestamptz not null default now()
);
alter table public.avisos_enviados enable row level security;
revoke all on public.avisos_enviados from anon, authenticated;

-- 4. Pagos que aprueba la IA: tope por monto, uno al día por miembro en
--    membresías, y una lista para compararlos con el banco.
create table if not exists public.aprobaciones_ia (
  id bigint generated always as identity primary key,
  tabla text not null,
  registro_id text not null,
  miembro_id uuid,
  monto numeric not null,
  revisado boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.aprobaciones_ia enable row level security;
revoke all on public.aprobaciones_ia from anon, authenticated;
grant select on public.aprobaciones_ia to authenticated;
grant update (revisado) on public.aprobaciones_ia to authenticated;
drop policy if exists "admin_ve_aprobaciones" on public.aprobaciones_ia;
create policy "admin_ve_aprobaciones" on public.aprobaciones_ia
  for select to authenticated using (public.is_admin());
drop policy if exists "admin_marca_aprobaciones" on public.aprobaciones_ia;
create policy "admin_marca_aprobaciones" on public.aprobaciones_ia
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

create or replace function public.limitar_aprobacion_ia()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  tope constant numeric := 60000; -- Hasta este monto puede aprobar sola la IA.
  fila jsonb := to_jsonb(new);
  v_monto numeric := (to_jsonb(new) ->> 'monto')::numeric;
  v_miembro uuid := (to_jsonb(new) ->> 'miembro_id')::uuid;
begin
  if v_monto is null or v_monto > tope then
    raise exception 'Este pago lo revisa una persona: supera el tope de la IA.';
  end if;
  if tg_table_name = 'solicitudes_membresia' then
    perform pg_advisory_xact_lock(hashtext('ia:' || coalesce(v_miembro::text, '')));
    if exists (select 1 from aprobaciones_ia where tabla = tg_table_name
               and miembro_id = v_miembro and created_at > now() - interval '1 day') then
      raise exception 'Este pago lo revisa una persona: ya hubo otro hoy.';
    end if;
  end if;
  insert into aprobaciones_ia (tabla, registro_id, miembro_id, monto)
  values (tg_table_name, fila ->> 'id', v_miembro, v_monto);
  return new;
end;
$$;

do $$
declare t text;
begin
  foreach t in array array['solicitudes_membresia', 'pedidos', 'pedidos_club'] loop
    execute format('drop trigger if exists trg_limitar_aprobacion_ia on public.%I', t);
    execute format('create trigger trg_limitar_aprobacion_ia before update on public.%I
      for each row when (new.aprobado_por = ''ia_automatica'' and old.aprobado_por is distinct from ''ia_automatica'')
      execute function public.limitar_aprobacion_ia()', t);
  end loop;
end $$;

grant all on public.otp_envios, public.avisos_enviados, public.aprobaciones_ia to service_role;

notify pgrst, 'reload schema';
commit;

select tgrelid::regclass::text as tabla, tgname as proteccion, tgenabled as estado
from pg_trigger where tgname in ('trg_limitar_codigos', 'trg_limitar_aprobacion_ia') order by 1;
