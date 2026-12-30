/* ============================================================
   EL CLUB DE LA GENTE — Archivos privados
   ============================================================
   Comprobantes, facturas, contratos y documentos van a una carpeta que no
   se abre con solo tener el enlace. En la base se guarda la dirección del
   archivo; al tocarla, se pide un permiso de 5 minutos y se abre.

   ContaClub usa estos mismos archivos con otro proyecto de Supabase, que no
   tiene esa carpeta: allá se sigue guardando como siempre. */

const RUTA = "/storage/v1/object/authenticated/privado/";
const PROYECTO_CLUB = "egwaedadpqfwnbfosiao";

export const esPrivado = (url) => String(url || "").includes(RUTA);

const extension = (file) => ((file.name || "").match(/\.(\w{2,5})$/)?.[1] || (file.type || "").split("/")[1] || "jpg").toLowerCase();
const azar = () => `${Date.now()}-${crypto.randomUUID()}`;

/* carpeta: "membresia/<miembro>", "carta/<negocio>", "factura/<negocio>"…
   Devuelve la dirección que se guarda en la base. */
export async function subirPrivado(supabase, carpeta, file) {
  if (!String(supabase.supabaseUrl).includes(PROYECTO_CLUB)) {
    const path = `${carpeta.replace(/\//g, "-")}-${azar()}.${extension(file)}`;
    const { error } = await supabase.storage.from("contenido").upload(path, file);
    if (error) throw error;
    return supabase.storage.from("contenido").getPublicUrl(path).data.publicUrl;
  }
  const path = `${carpeta}/${azar()}.${extension(file)}`;
  const { error } = await supabase.storage.from("privado").upload(path, file);
  if (error) throw error;
  return supabase.supabaseUrl + RUTA + path;
}

let conectado = false;
export function abrirPrivados(supabase) {
  if (conectado) return;
  conectado = true;
  document.addEventListener("click", async (e) => {
    const a = e.target.closest?.("a[href]");
    if (!a || !esPrivado(a.href)) return;
    e.preventDefault();
    // La pestaña se abre ya: después de esperar, el navegador la bloquearía.
    const pestana = window.open("", "_blank");
    const path = decodeURIComponent(a.href.split(RUTA)[1].split("?")[0]);
    const { data, error } = await supabase.storage.from("privado").createSignedUrl(path, 300)
      .catch((err) => ({ error: err }));
    if (error || !data?.signedUrl) {
      pestana?.close();
      alert("No pudimos abrir el archivo. Revisa tu conexión e intenta de nuevo.");
      return;
    }
    if (pestana) { pestana.opener = null; pestana.location.replace(data.signedUrl); }
    else location.href = data.signedUrl;
  });
}
