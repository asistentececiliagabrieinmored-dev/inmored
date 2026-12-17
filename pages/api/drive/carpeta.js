import { supabaseAdmin } from '../../../lib/supabaseAdmin';
import { usuarioDesdeRequest } from '../../../lib/usuarioServidor';
import { rutaDestino, sincronizarCarpeta } from '../../../lib/googleDrive';
import { sincronizarCarpetaInmueble } from '../../../lib/driveInmueble';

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
      const resultado = await sincronizarCarpetaInmueble(inmuebleId);
      if (!resultado) {
        res.status(404).json({ error: 'Inmueble no encontrado.' });
        return;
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
