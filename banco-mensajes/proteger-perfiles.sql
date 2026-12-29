begin;

create or replace function public.proteger_campos_perfil()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  -- Cambio hecho directamente desde la web por alguien que no es administrador.
  -- Las funciones internas (pagos, referidos, vencimientos) no entran aquí.
  desde_web boolean := current_user in ('anon', 'authenticated') and not coalesce(public.is_admin(), false);
begin
  if tg_op = 'INSERT' then
    -- Nadie se registra como administrador, ni desde la web ni desde Auth.
    if new.rol = 'admin' and (desde_web or session_user = 'supabase_auth_admin') then
      new.rol := 'miembro';
    end if;
    if desde_web then
      if new.rol is null or new.rol not in ('miembro', 'aliado', 'profesional') then
        new.rol := 'miembro';
      end if;
      if new.plan not in ('gratis', 'sin_plan') and not (new.rol = 'profesional' and new.plan = 'premium') then
        new.plan := 'sin_plan';
      end if;
      new.fecha_vencimiento := null;
      new.vitalicia_pendiente := false;
      new.numero_miembro := null;
      new.created_at := now();
    end if;
    return new;
  end if;

  if desde_web then
    -- Registro de un profesional: Auth pudo crear antes su perfil básico.
    if not (new.rol = 'profesional' and old.rol in ('miembro', 'profesional')
            and new.plan is not distinct from 'premium'
            and coalesce(old.created_at > now() - interval '15 minutes', false)) then
      new.rol := old.rol;
      if new.plan is distinct from 'gratis' then
        new.plan := old.plan;
      end if;
    end if;
    new.fecha_vencimiento := old.fecha_vencimiento;
    new.plan_meses := old.plan_meses;
    new.vitalicia_pendiente := old.vitalicia_pendiente;
    new.referido_bonus_otorgado := old.referido_bonus_otorgado;
    new.referido_por := coalesce(old.referido_por, new.referido_por);
    new.numero_miembro := old.numero_miembro;
    new.created_at := old.created_at;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_00_proteger_campos_perfil on public.perfiles;
create trigger trg_00_proteger_campos_perfil
  before insert or update on public.perfiles
  for each row execute function public.proteger_campos_perfil();

commit;

select tgname as trigger_activo, tgenabled as estado
from pg_trigger
where tgrelid = 'public.perfiles'::regclass and tgname = 'trg_00_proteger_campos_perfil';
