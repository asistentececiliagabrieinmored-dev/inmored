import { supabaseAdmin } from '../../../lib/supabaseAdmin';
import { usuarioDesdeRequest } from '../../../lib/usuarioServidor';
import { enviarCarpetaAPapelera } from '../../../lib/googleDrive';

// Manda a la papelera de Drive la carpeta de un inmueble histórico que ya se
// eliminó. Recibe { carpetaId }. Solo para quien puede eliminar inmuebles, y
// solo si ningún inmueble ni solicitud sigue usando esa carpeta.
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
  const { data: permiso } = await supabaseAdmin
    .from('usuarios')
    .select('puede_eliminar_inmuebles, activo')
    .eq('id', usuario.id)
    .maybeSingle();
  if (!permiso?.puede_eliminar_inmuebles || !permiso.activo) {
    res.status(403).json({ error: 'No tienes permiso para eliminar inmuebles.' });
    return;
  }

  const { carpetaId } = req.body || {};
  if (!carpetaId || typeof carpetaId !== 'string') {
    res.status(400).json({ error: 'Falta la carpeta.' });
    return;
  }

  const [{ count: enInmuebles }, { count: enSolicitudes }] = await Promise.all([
    supabaseAdmin.from('inmuebles').select('id', { count: 'exact', head: true }).eq('carpeta_drive_id', carpetaId),
    supabaseAdmin.from('solicitudes_captacion').select('id', { count: 'exact', head: true }).eq('carpeta_drive_id', carpetaId),
  ]);
  if (enInmuebles || enSolicitudes) {
    res.status(409).json({ error: 'Esa carpeta todavía pertenece a un inmueble o solicitud.' });
    return;
  }

  try {
    const enviada = await enviarCarpetaAPapelera(carpetaId);
    res.status(200).json({ enviada });
  } catch (err) {
    console.error('Error al mandar la carpeta a la papelera:', err);
    res.status(500).json({ error: err.message || 'Error con Google Drive.' });
  }
}
