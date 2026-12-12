import { supabaseAdmin } from '../../../lib/supabaseAdmin';
import { usuarioDesdeRequest } from '../../../lib/usuarioServidor';
import { rutaDestino, sincronizarCarpeta } from '../../../lib/googleDrive';

// Crea la carpeta de Drive de una captación (si no existe) o la mueve a
// donde corresponde según su estado. Recibe { solicitudId } o { inmuebleId }.
// Es idempotente: se puede llamar las veces que haga falta.
export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Método no permitido' });
    return;
  }
  const usuario = await usuarioDesdeRequest(req);
  if (!usuario) {
    res.status(401).json({ error: 'Sesión no válida.' });
    return;
  }

  const { solicitudId, inmuebleId } = req.body || {};

  try {
    if (inmuebleId) {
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
      if (!inm) {
        res.status(404).json({ error: 'Inmueble no encontrado.' });
        return;
      }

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

      res.status(200).json(resultado);
      return;
    }

    if (solicitudId) {
      const { data: sol } = await supabaseAdmin
        .from('solicitudes_captacion')
        .select(
          `id, estado, nombre_inmueble, ubicacion, dimensiones, dormitorios, banos, garajes,
           descripcion, precio_referencia, carpeta_drive_id,
           tipo_inmueble:tipos_inmueble(nombre), tipo_transaccion:tipos_transaccion(nombre)`
        )
        .eq('id', solicitudId)
        .maybeSingle();
      if (!sol) {
        res.status(404).json({ error: 'Solicitud no encontrada.' });
        return;
      }

      // Si ya se aprobó, la ubicación la manda el estado del inmueble.
      if (sol.estado === 'aprobado') {
        const { data: inm } = await supabaseAdmin
          .from('inmuebles')
          .select('id')
          .eq('solicitud_id', sol.id)
          .maybeSingle();
        if (inm) {
          req.body = { inmuebleId: inm.id };
          return handler(req, res);
        }
      }

      const resultado = await sincronizarCarpeta({
        carpetaIdActual: sol.carpeta_drive_id,
        codigo: `CAP-${String(sol.id).padStart(4, '0')}`,
        destino: rutaDestino({
          transaccion: sol.tipo_transaccion?.nombre,
          tipo: sol.tipo_inmueble?.nombre,
          estadoSolicitud: sol.estado,
        }),
        datos: {
          nombre: sol.nombre_inmueble,
          tipo: sol.tipo_inmueble?.nombre,
          transaccion: sol.tipo_transaccion?.nombre,
          ubicacion: sol.ubicacion,
          dimensiones: sol.dimensiones,
          dormitorios: sol.dormitorios,
          banos: sol.banos,
          garajes: sol.garajes,
          precio: sol.precio_referencia,
          descripcion: sol.descripcion,
        },
      });

      await supabaseAdmin
        .from('solicitudes_captacion')
        .update({ carpeta_drive_id: resultado.id, carpeta_drive_url: resultado.url })
        .eq('id', sol.id);

      res.status(200).json(resultado);
      return;
    }

    res.status(400).json({ error: 'Falta solicitudId o inmuebleId.' });
  } catch (err) {
    console.error('Error con la carpeta de Drive:', err);
    res.status(500).json({ error: err.message || 'Error con Google Drive.' });
  }
}
