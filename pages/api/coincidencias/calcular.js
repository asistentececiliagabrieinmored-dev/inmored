import { supabaseAdmin } from '../../../lib/supabaseAdmin';
import { usuarioDesdeRequest } from '../../../lib/usuarioServidor';
import {
  buscarCoincidenciasParaRequerimiento,
  buscarRequerimientosCoincidentes,
  criteriosDesdeInmueble,
  criteriosDesdeRequerimiento,
  guardarCoincidenciasDeCandidato,
  guardarCoincidenciasDeRequerimiento,
} from '../../../lib/matching';

// Recalcula y guarda en la tabla coincidencias el cruce de un requerimiento
// (qué inmuebles le aplican) o de un inmueble propio (qué requerimientos le
// aplican). La pantalla después lee lo guardado directo de Supabase.
// Body: { requerimientoId } o { inmuebleId }.
export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Método no permitido' });
    return;
  }

  const usuario = await usuarioDesdeRequest(req);
  if (!usuario) {
    res.status(401).json({ error: 'Sesión no válida' });
    return;
  }

  const { requerimientoId, inmuebleId } = req.body || {};

  try {
    if (requerimientoId) {
      const { data: requerimiento } = await supabaseAdmin
        .from('requerimientos')
        .select('*')
        .eq('id', requerimientoId)
        .maybeSingle();
      if (!requerimiento) {
        res.status(404).json({ error: 'Requerimiento no encontrado' });
        return;
      }
      if (requerimiento.estado !== 'activo') {
        res.status(200).json({ total: 0 });
        return;
      }
      const { data: zonasFilas } = await supabaseAdmin
        .from('requerimiento_zonas')
        .select('zona_id')
        .eq('requerimiento_id', requerimientoId);
      const resultado = await buscarCoincidenciasParaRequerimiento(
        supabaseAdmin,
        criteriosDesdeRequerimiento(requerimiento, (zonasFilas || []).map((z) => z.zona_id))
      );
      await guardarCoincidenciasDeRequerimiento(supabaseAdmin, requerimiento.id, resultado);
      res.status(200).json({ total: resultado.inmuebles.length + resultado.referencias.length });
      return;
    }

    if (inmuebleId) {
      const { data: inmueble } = await supabaseAdmin
        .from('inmuebles')
        .select('id, nombre, descripcion, ubicacion, precio_venta, moneda_precio, dormitorios, zona_id, tipo_inmueble_id, tipo_transaccion_id, estado')
        .eq('id', inmuebleId)
        .maybeSingle();
      if (!inmueble) {
        res.status(404).json({ error: 'Inmueble no encontrado' });
        return;
      }
      const disponible = ['disponible', 'en_proceso'].includes(inmueble.estado);
      const requerimientos = disponible
        ? await buscarRequerimientosCoincidentes(supabaseAdmin, criteriosDesdeInmueble(inmueble))
        : [];
      await guardarCoincidenciasDeCandidato(supabaseAdmin, 'inmueble_id', inmueble.id, requerimientos);
      res.status(200).json({ total: requerimientos.length });
      return;
    }

    res.status(400).json({ error: 'Falta requerimientoId o inmuebleId' });
  } catch (err) {
    console.error('Error calculando coincidencias:', err);
    res.status(500).json({ error: 'No se pudieron calcular las coincidencias' });
  }
}
