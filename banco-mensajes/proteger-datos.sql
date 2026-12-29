begin;

-- 1. Miembros: sin el código de la ClubCard solo se ve nombre y plan.
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as firma from pg_proc p
           where p.pronamespace = 'public'::regnamespace
             and p.proname = 'perfil_publico_por_id' loop
    execute 'drop function ' || f.firma;
  end loop;
end $$;
create function public.perfil_publico_por_id(p_id uuid)
returns table (id uuid, nombre text, rol text, plan text)
language sql stable security definer set search_path = public as $$
  select p.id, p.nombre::text, p.rol::text, p.plan::text from perfiles p where p.id = p_id;
$$;

create or replace function public.perfil_verificado(p_miembro_id uuid, p_codigo text)
returns table (id uuid, nombre text, rol text, plan text, whatsapp text, fecha_nacimiento date)
language plpgsql volatile security definer set search_path = public as $$
begin
  if public.verificar_codigo_miembro(p_miembro_id, p_codigo) is distinct from 'ok' then
    return;
  end if;
  return query select p.id, p.nombre::text, p.rol::text, p.plan::text, p.whatsapp::text, p.fecha_nacimiento::date
    from perfiles p where p.id = p_miembro_id;
end;
$$;

-- Nombres para las reseñas: solo de los miembros que se piden, sin lista.
create or replace function public.nombres_miembros(p_ids uuid[])
returns table (id uuid, nombre text)
language sql stable security definer set search_path = public as $$
  select p.id, p.nombre::text from perfiles p where p.id = any (p_ids[1:200]);
$$;
revoke select on public.perfiles_publico from anon, authenticated;

-- 2. Aliados y profesionales: el público solo lee las vistas públicas.
alter view public.aliados_publico set (security_invoker = false);
alter view public.profesionales_publico set (security_invoker = false);
drop policy if exists "aliados_publico_leer" on public.aliados;

create or replace function public.profesional_activo(p_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from profesionales where id = p_id and activo);
$$;
drop policy if exists "Insertar solo si el profesional es real y esta activo" on public.servicios_aplicados;
create policy "Insertar solo si el profesional es real y esta activo" on public.servicios_aplicados
  for insert to anon, authenticated with check (public.profesional_activo(profesional_id));
drop policy if exists "profesionales_publico_leer" on public.profesionales;
drop policy if exists "Cualquiera ve profesionales activos" on public.profesionales;

-- 3. Clientes de las cartas: solo los ve su negocio.
create or replace function public.registrar_cliente_carta(p_negocio_id uuid, p_whatsapp text, p_nombre text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if coalesce(trim(p_nombre), '') = '' or coalesce(trim(p_whatsapp), '') = ''
     or length(p_nombre) > 80 or length(p_whatsapp) > 25 then
    raise exception 'Escribe tu nombre y un WhatsApp válido.';
  end if;
  insert into negocio_carta_clientes (negocio_id, whatsapp, nombre)
  values (p_negocio_id, trim(p_whatsapp), trim(p_nombre))
  on conflict (negocio_id, whatsapp) do update set nombre = excluded.nombre;
end;
$$;
create or replace function public.nombre_cliente_carta(p_negocio_id uuid, p_whatsapp text)
returns text language sql stable security definer set search_path = public as $$
  select nombre::text from negocio_carta_clientes
  where negocio_id = p_negocio_id and whatsapp = trim(p_whatsapp) limit 1;
$$;
drop policy if exists "cualquiera se registra" on public.negocio_carta_clientes;
drop policy if exists "cualquiera consulta por whatsapp" on public.negocio_carta_clientes;
drop policy if exists "cualquiera actualiza su nombre" on public.negocio_carta_clientes;
drop policy if exists "dueno_lee_clientes" on public.negocio_carta_clientes;
create policy "dueno_lee_clientes" on public.negocio_carta_clientes
  for select to authenticated using (es_dueno_negocio(negocio_id) or is_admin());

-- 4. Asistencia a talleres: el público solo cuenta cupos, no ve quién va.
revoke select on public.confirmaciones_evento from anon;
grant select (evento_id) on public.confirmaciones_evento to anon;

grant execute on function public.perfil_publico_por_id(uuid), public.perfil_verificado(uuid, text),
  public.nombres_miembros(uuid[]), public.profesional_activo(uuid),
  public.registrar_cliente_carta(uuid, text, text), public.nombre_cliente_carta(uuid, text)
  to anon, authenticated;

notify pgrst, 'reload schema';
commit;

select 'Datos protegidos' as resultado;
