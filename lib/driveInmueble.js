import { supabaseAdmin } from './supabaseAdmin';
import { rutaDestino, sincronizarCarpeta } from './googleDrive';

// Crea (si no existe) o mueve/renombra la carpeta de Drive de un inmueble y
// guarda el enlace. Solo servidor. Devuelve null si el inmueble no existe.
export async function sincronizarCarpetaInmueble(inmuebleId) {
  const { data: inm } = await supabaseAdmin
    .from('inmuebles')
    .select(
      `id, solicitud_id, nombre, ubicacion, dimensiones, dormitorios, banos, garajes, descripcion,
       precio_venta, estado, resultado_cierre, carpeta_drive_id,
       tipo_inmueble:tipos_inmueble(nombre), tipo_transaccion:tipos_transaccion(nombre),
       solicitud:solicitudes_captacion(id, carpeta_drive_id)`
    )
    .eq('id', inmuebleId)
    .maybeSingle();
  if (!inm) return null;

  const { data: ultimoCopy } = await supabaseAdmin
    .from('copy_redes')
    .select('texto')
    .eq('inmueble_id', inm.id)
    .order('fecha_carga', { ascending: false })
    .limit(1)
    .maybeSingle();

  const codigo = inm.solicitud_id
    ? `CAP-${String(inm.solicitud_id).padStart(4, '0')}`
    : `INM-${String(inm.id).padStart(4, '0')}`;

  const resultado = await sincronizarCarpeta({
    carpetaIdActual: inm.carpeta_drive_id || inm.solicitud?.carpeta_drive_id || null,
    codigo,
    destino: rutaDestino({
      transaccion: inm.tipo_transaccion?.nombre,
      tipo: inm.tipo_inmueble?.nombre,
      inmueble: inm,
    }),
    datos: {
      nombre: inm.nombre,
      tipo: inm.tipo_inmueble?.nombre,
      transaccion: inm.tipo_transaccion?.nombre,
      ubicacion: inm.ubicacion,
      dimensiones: inm.dimensiones,
      dormitorios: inm.dormitorios,
      banos: inm.banos,
      garajes: inm.garajes,
      precio: inm.precio_venta,
      descripcion: inm.descripcion,
      copy: ultimoCopy?.texto || null,
    },
  });

  await supabaseAdmin
    .from('inmuebles')
    .update({ carpeta_drive_id: resultado.id, carpeta_drive_url: resultado.url })
    .eq('id', inm.id);
  if (inm.solicitud_id) {
    await supabaseAdmin
      .from('solicitudes_captacion')
      .update({ carpeta_drive_id: resultado.id, carpeta_drive_url: resultado.url })
      .eq('id', inm.solicitud_id);
  }
  return resultado;
}
