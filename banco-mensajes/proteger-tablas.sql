begin;

-- 1. Precios, anuncios y marcas aliadas: solo los cambia un administrador.
drop policy if exists "Planes editable por autenticados" on public.planes;
drop policy if exists "planes_admin_edita" on public.planes;
create policy "planes_admin_edita" on public.planes
  for update to authenticated using (is_admin()) with check (is_admin());

drop policy if exists "anuncios_admin_todo" on public.anuncios;
create policy "anuncios_admin_todo" on public.anuncios
  for all to authenticated using (is_admin()) with check (is_admin());
drop policy if exists "anuncios_miembros_leer" on public.anuncios;
create policy "anuncios_miembros_leer" on public.anuncios
  for select to authenticated using (true);

drop policy if exists "admin_todo" on public.marcas_aliadas;
create policy "admin_todo" on public.marcas_aliadas
  for all to authenticated using (is_admin()) with check (is_admin());

-- 2. Pago de membresías: el precio lo pone la base, no el navegador.
create or replace function public.proteger_solicitud_membresia()
returns trigger language plpgsql set search_path = public as $$
declare
  v_precio numeric;
begin
  if current_user not in ('anon', 'authenticated') or coalesce(public.is_admin(), false) then
    return new;
  end if;
  if tg_op = 'UPDATE' then
    new.miembro_id := old.miembro_id;
    new.plan := old.plan;
    new.meses := old.meses;
    new.monto := old.monto;
    new.aprobado_por := old.aprobado_por;
  else
    new.aprobado_por := null;
    new.created_at := now();
  end if;
  new.meses := coalesce(new.meses, 1);
  new.estado := 'pendiente';
  new.verificacion_ia := null;

  select d.precio into v_precio from planes_duraciones d
    where d.plan_slug = new.plan and d.meses = new.meses limit 1;
  if v_precio is null and new.meses = 1 then
    select p.precio into v_precio from planes p where p.slug = new.plan;
  end if;
  if coalesce(v_precio, 0) <= 0 then
    raise exception 'Este plan no se puede pagar por aquí. Escríbenos por WhatsApp.';
  end if;
  new.monto := v_precio;
  return new;
end;
$$;
drop trigger if exists trg_00_proteger_solicitud on public.solicitudes_membresia;
create trigger trg_00_proteger_solicitud before insert or update on public.solicitudes_membresia
  for each row execute function public.proteger_solicitud_membresia();

-- 3. Pedidos de la tienda del Club: siempre nacen sin pagar.
create or replace function public.proteger_pedido_club()
returns trigger language plpgsql set search_path = public as $$
begin
  if current_user in ('anon', 'authenticated') and not coalesce(public.is_admin(), false) then
    new.estado := 'pendiente_pago';
    new.aprobado_por := null;
    new.verificacion_ia := null;
    new.numero_guia := null;
  end if;
  return new;
end;
$$;
drop trigger if exists trg_00_proteger_pedido_club on public.pedidos_club;
create trigger trg_00_proteger_pedido_club before insert on public.pedidos_club
  for each row execute function public.proteger_pedido_club();

-- 4. Aliados: el negocio edita su carta y su tienda, no su aprobación ni su plan.
create or replace function public.proteger_aliado()
returns trigger language plpgsql set search_path = public as $$
begin
  if current_user not in ('anon', 'authenticated') or coalesce(public.is_admin(), false) then
    return new;
  end if;
  if tg_op = 'INSERT' then
    -- Desde la web solo se registran negocios de ContaClub.
    new.contaclub_standalone := true;
    new.destacado := false;
    new.contaclub_implementacion_pagada := false;
    new.contaclub_implementacion_pagada_en := null;
    new.contaclub_activo := not exists (
      select 1 from contaclub_planes c
      where c.id = new.contaclub_plan_id and c.mensualidad is not null);
  else
    new.user_id := old.user_id;
    new.activo := old.activo;
    new.destacado := old.destacado;
    new.orden := old.orden;
    new.planes_visibles := old.planes_visibles;
    new.codigo_aliado := old.codigo_aliado;
    new.fecha_inicio := old.fecha_inicio;
    new.fecha_fin := old.fecha_fin;
    new.contrato_url := old.contrato_url;
    new.contaclub_standalone := old.contaclub_standalone;
    new.contaclub_plan_id := old.contaclub_plan_id;
    new.contaclub_activo := old.contaclub_activo;
    new.contaclub_implementacion_pagada := old.contaclub_implementacion_pagada;
    new.contaclub_implementacion_pagada_en := old.contaclub_implementacion_pagada_en;
  end if;
  return new;
end;
$$;
drop trigger if exists trg_00_proteger_aliado on public.aliados;
create trigger trg_00_proteger_aliado before insert or update on public.aliados
  for each row execute function public.proteger_aliado();

-- 5. Profesionales: solo un administrador los aprueba.
create or replace function public.proteger_profesional()
returns trigger language plpgsql set search_path = public as $$
begin
  if current_user not in ('anon', 'authenticated') or coalesce(public.is_admin(), false) then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.activo := false;
    new.estado := 'pendiente';
    new.es_conductor := false;
  else
    new.user_id := old.user_id;
    new.activo := old.activo;
    new.estado := old.estado;
    new.es_conductor := old.es_conductor;
    new.mostrar_landing := old.mostrar_landing;
    new.mostrar_premium := old.mostrar_premium;
  end if;
  return new;
end;
$$;
drop trigger if exists trg_00_proteger_profesional on public.profesionales;
create trigger trg_00_proteger_profesional before insert or update on public.profesionales
  for each row execute function public.proteger_profesional();

commit;

select tgrelid::regclass::text as tabla, tgname as proteccion, tgenabled as estado
from pg_trigger where tgname like 'trg\_00\_proteger%' order by 1;
