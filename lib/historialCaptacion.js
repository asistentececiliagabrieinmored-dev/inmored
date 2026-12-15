import { supabase } from './supabaseClient';

// Historial de revisión de solicitudes de captación: devoluciones de la
// aprobadora (observaciones_captacion) y reenvíos del asesor
// (reenvios_captacion). Si la tabla de reenvíos todavía no existe (falta
// correr supabase/captaciones_devueltas_reenvio.sql), devuelve la lista vacía
// para que el resto de la pantalla siga funcionando.
export async function cargarHistorial(solicitudIds) {
  const ids = (Array.isArray(solicitudIds) ? solicitudIds : [solicitudIds]).filter(Boolean);
  if (ids.length === 0) return { observaciones: [], reenvios: [] };

  const [obs, reenv] = await Promise.all([
    supabase
      .from('observaciones_captacion')
      .select('id, solicitud_id, observacion, ronda, fecha, gerente:usuarios(nombre)')
      .in('solicitud_id', ids)
      .order('fecha', { ascending: true }),
    supabase
      .from('reenvios_captacion')
      .select('id, solicitud_id, ronda, comentario, fecha, asesor:usuarios(nombre)')
      .in('solicitud_id', ids)
      .order('fecha', { ascending: true }),
  ]);

  return { observaciones: obs.data || [], reenvios: reenv.error ? [] : reenv.data || [] };
}

// Une devoluciones y reenvíos en una sola línea de tiempo ordenada por fecha.
export function lineaDeTiempo(observaciones, reenvios) {
  return [
    ...(observaciones || []).map((o) => ({ ...o, tipo: 'devolucion' })),
    ...(reenvios || []).map((r) => ({ ...r, tipo: 'reenvio' })),
  ].sort((a, b) => new Date(a.fecha) - new Date(b.fecha));
}

// La última devolución de una solicitud (la que el asesor tiene que corregir).
export function ultimaObservacion(observaciones, solicitudId) {
  const propias = (observaciones || []).filter((o) => o.solicitud_id === solicitudId);
  return propias[propias.length - 1] || null;
}

export function formatearFecha(fecha) {
  return new Date(fecha).toLocaleString('es-BO', { dateStyle: 'short', timeStyle: 'short' });
}
