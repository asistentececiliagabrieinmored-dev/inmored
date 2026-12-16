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

// Nombre de quien aprueba (usuarios con rol gerente_operaciones), para decir
// "En bandeja de Cecilia". Si no se puede leer, un texto genérico.
export async function cargarNombreAprobadora() {
  const { data } = await supabase
    .from('usuarios')
    .select('nombre, rol:roles!inner(nombre)')
    .eq('rol.nombre', 'gerente_operaciones');
  const nombres = (data || []).map((u) => u.nombre).filter(Boolean);
  return nombres.length ? nombres.join(' / ') : 'Gerente de operaciones';
}

// Las columnas de fecha de Supabase son "timestamp" sin zona horaria y se
// guardan en hora UTC (now() del servidor). Se interpretan como UTC para que
// el navegador las muestre en hora de Bolivia.
export function parseFecha(fecha) {
  if (!fecha) return null;
  if (fecha instanceof Date) return fecha;
  const texto = String(fecha);
  const tieneZona = /[zZ]|[+-]\d\d:?\d\d$/.test(texto);
  const esSoloDia = /^\d{4}-\d\d-\d\d$/.test(texto);
  return new Date(tieneZona || esSoloDia ? texto : `${texto.replace(' ', 'T')}Z`);
}

export function formatearFecha(fecha) {
  const d = parseFecha(fecha);
  return d ? d.toLocaleString('es-BO', { dateStyle: 'short', timeStyle: 'short' }) : '—';
}

const MS_DIA = 24 * 60 * 60 * 1000;

export function diasEntre(desde, hasta) {
  const a = parseFecha(desde);
  const b = parseFecha(hasta);
  if (!a || !b) return null;
  return Math.max(0, Math.floor((b - a) / MS_DIA));
}

// "hoy", "1 día", "N días"
export function textoDias(n) {
  if (n == null) return '';
  if (n === 0) return 'hoy';
  return n === 1 ? '1 día' : `${n} días`;
}

// Une devoluciones y reenvíos en una sola línea de tiempo ordenada por fecha.
export function lineaDeTiempo(observaciones, reenvios) {
  return [
    ...(observaciones || []).map((o) => ({ ...o, tipo: 'devolucion' })),
    ...(reenvios || []).map((r) => ({ ...r, tipo: 'reenvio' })),
  ].sort((a, b) => parseFecha(a.fecha) - parseFecha(b.fecha));
}

// La última devolución de una solicitud (la que el asesor tiene que corregir).
export function ultimaObservacion(observaciones, solicitudId) {
  const propias = (observaciones || []).filter((o) => o.solicitud_id === solicitudId);
  return propias[propias.length - 1] || null;
}

// Recorrido completo de una solicitud: eventos (enviada, devuelta, reenviada,
// aprobada/rechazada) y, entre ellos, cuántos días estuvo en cada bandeja.
//   solicitud: { id, estado, fecha_envio }
//   nombreAsesor, nombreAprobadora: textos para "En bandeja de ..."
//   fechaCierre: fecha de aprobación/rechazo si se conoce (si no, se muestra
//     el cierre sin contar días del último tramo)
// Devuelve { pasos, bandejaActual } donde cada paso es
//   { clase: 'evento', tipo, fecha, ... } o { clase: 'tramo', quien, dias, actual }
export function recorridoSolicitud({ solicitud, observaciones, reenvios, nombreAsesor, nombreAprobadora, fechaCierre, ahora }) {
  const hoy = ahora || new Date();
  const propiasObs = (observaciones || []).filter((o) => !o.solicitud_id || o.solicitud_id === solicitud.id);
  const propiosReenv = (reenvios || []).filter((r) => !r.solicitud_id || r.solicitud_id === solicitud.id);
  const eventos = [
    { clase: 'evento', tipo: 'envio', fecha: solicitud.fecha_envio, quien: nombreAsesor },
    ...lineaDeTiempo(propiasObs, propiosReenv).map((e) => ({ ...e, clase: 'evento' })),
  ];

  const pasos = [];
  let bandejaActual = null;
  eventos.forEach((ev, i) => {
    pasos.push(ev);
    // Después de enviar o reenviar, la solicitud está en la bandeja de la
    // aprobadora; después de una devolución, en la del asesor.
    const quien = ev.tipo === 'devolucion' ? nombreAsesor : nombreAprobadora;
    const siguiente = eventos[i + 1];
    if (siguiente) {
      pasos.push({ clase: 'tramo', quien, dias: diasEntre(ev.fecha, siguiente.fecha), actual: false });
      return;
    }
    // Último tramo: abierto (hasta hoy) o cerrado por aprobación/rechazo.
    if (solicitud.estado === 'pendiente' || solicitud.estado === 'devuelto') {
      const dias = diasEntre(ev.fecha, hoy);
      bandejaActual = { quien, dias, desde: ev.fecha };
      pasos.push({ clase: 'tramo', quien, dias, actual: true });
    } else {
      pasos.push({ clase: 'tramo', quien, dias: fechaCierre ? diasEntre(ev.fecha, fechaCierre) : null, actual: false });
      pasos.push({ clase: 'evento', tipo: solicitud.estado, fecha: fechaCierre || null });
    }
  });

  return { pasos, bandejaActual };
}
