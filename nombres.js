/* Nombres de miembros por id (autores de reseñas, quién refirió). La vista
   "perfiles_publico" dejaba listar a todos los miembros sin cuenta; queda solo
   de respaldo mientras exista (ver banco-mensajes/proteger-datos.sql). */
import { supabase } from './supabase.js';

export async function nombresMiembros(ids) {
  const { data, error } = await supabase.rpc("nombres_miembros", { p_ids: ids });
  if (!error) return data || [];
  const { data: vieja } = await supabase.from("perfiles_publico").select("id, nombre").in("id", ids);
  return vieja || [];
}
