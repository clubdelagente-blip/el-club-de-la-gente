begin;

-- Nadie puede ver la lista de archivos ni tocar los que no subió.
-- Las fotos se siguen viendo igual: su enlace directo no pasa por estas reglas.
drop policy if exists "club_archivos_ver" on storage.objects;
create policy "club_archivos_ver" on storage.objects
  as restrictive for select to anon, authenticated
  using (
    bucket_id <> 'contenido'
    or owner_id = auth.uid()::text
    or owner = auth.uid()
    or public.is_admin()
    -- Quien pide desde una carta no tiene cuenta: solo mientras se sube.
    or (auth.uid() is null and owner_id is null and created_at >= now())
  );

drop policy if exists "club_archivos_cambiar" on storage.objects;
create policy "club_archivos_cambiar" on storage.objects
  as restrictive for update to anon, authenticated
  using (bucket_id <> 'contenido' or owner_id = auth.uid()::text or owner = auth.uid() or public.is_admin());

drop policy if exists "club_archivos_borrar" on storage.objects;
create policy "club_archivos_borrar" on storage.objects
  as restrictive for delete to anon, authenticated
  using (bucket_id <> 'contenido' or owner_id = auth.uid()::text or owner = auth.uid() or public.is_admin());

commit;

select policyname as regla, cmd as accion, permissive as tipo
from pg_policies
where schemaname = 'storage' and tablename = 'objects' and policyname like 'club_archivos%'
order by 1;
