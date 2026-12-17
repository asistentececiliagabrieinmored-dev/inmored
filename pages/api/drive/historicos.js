import { supabaseAdmin } from '../../../lib/supabaseAdmin';
import { usuarioDesdeRequest } from '../../../lib/usuarioServidor';
import { sincronizarCarpetaInmueble } from '../../../lib/driveInmueble';

// Crea las carpetas de Drive de los inmuebles de carga histórica que todavía
// no tienen. Va de a poco (LOTE por llamada) para no pasar el tiempo límite
// del servidor: la pantalla la llama una y otra vez hasta que no quedan.
// Recibe { soloContar } para saber cuántos faltan sin crear nada.
const LOTE = 3;

async function contarPendientes() {
  const { count } = await supabaseAdmin
    .from('inmuebles')
    .select('id', { count: 'exact', head: true })
    .is('solicitud_id', null)
    .is('carpeta_drive_id', null);
  return count || 0;
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Método no permitido' });
    return;
  }
  const usuario = await usuarioDesdeRequest(req);
  if (!usuario || usuario.rolNombre !== 'gerente_operaciones') {
    res.status(403).json({ error: 'Solo el gerente de operaciones puede hacer esto.' });
    return;
  }

  try {
    if (req.body?.soloContar) {
      res.status(200).json({ pendientes: await contarPendientes() });
      return;
    }

    // Se saltean los que ya fallaron en esta tanda (excluir) para no trabarse.
    const excluir = Array.isArray(req.body?.excluir) ? req.body.excluir.map(Number).filter(Boolean) : [];
    let query = supabaseAdmin
      .from('inmuebles')
      .select('id, nombre')
      .is('solicitud_id', null)
      .is('carpeta_drive_id', null)
      .order('id')
      .limit(LOTE);
    if (excluir.length) query = query.not('id', 'in', `(${excluir.join(',')})`);
    const { data: lote } = await query;

    const creados = [];
    const errores = [];
    for (const inm of lote || []) {
      try {
        await sincronizarCarpetaInmueble(inm.id);
        creados.push(inm.id);
      } catch (err) {
        errores.push({ id: inm.id, nombre: inm.nombre, error: err.message || 'Error con Google Drive.' });
      }
    }

    res.status(200).json({ creados, errores, pendientes: await contarPendientes() });
  } catch (err) {
    console.error('Error creando carpetas de históricos:', err);
    res.status(500).json({ error: err.message || 'Error con Google Drive.' });
  }
}
