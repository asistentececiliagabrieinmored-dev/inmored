import { supabaseAdmin } from '../../../lib/supabaseAdmin';
import { usuarioDesdeRequest } from '../../../lib/usuarioServidor';
import {
  buscarCoincidenciasParaRequerimiento,
  criteriosDesdeRequerimiento,
  formatearResumenCoincidencias,
  guardarCoincidenciasDeRequerimiento,
} from '../../../lib/matching';

const TELEGRAM_TOKEN = process.env.TELEGRAM_BOT_TOKEN;

async function enviarMensajeTelegram(chatId, texto) {
  await fetch(`https://api.telegram.org/bot${TELEGRAM_TOKEN}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: chatId, text: texto }),
  });
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Método no permitido' });
    return;
  }

  // Solo usuarios de InmoRed con sesión: la respuesta trae contactos de
  // referencias externas y datos de inmuebles.
  const usuario = await usuarioDesdeRequest(req);
  if (!usuario) {
    res.status(401).json({ error: 'Sesión no válida' });
    return;
  }

  const { requerimientoId } = req.body || {};
  if (!requerimientoId) {
    res.status(400).json({ error: 'Falta requerimientoId' });
    return;
  }

  const { data: requerimiento } = await supabaseAdmin
    .from('requerimientos')
    .select(
      'id, asesor_id, nombre_requerimiento, tipo_inmueble_id, tipo_transaccion_id, ubicacion_referencia, presupuesto_min, presupuesto_max, moneda, dormitorios_min'
    )
    .eq('id', requerimientoId)
    .maybeSingle();

  if (!requerimiento) {
    res.status(404).json({ error: 'Requerimiento no encontrado' });
    return;
  }

  const { data: zonasFilas } = await supabaseAdmin
    .from('requerimiento_zonas')
    .select('zona_id')
    .eq('requerimiento_id', requerimientoId);

  const zonaIds = (zonasFilas || []).map((z) => z.zona_id);

  const { inmuebles, referencias } = await buscarCoincidenciasParaRequerimiento(
    supabaseAdmin,
    criteriosDesdeRequerimiento(requerimiento, zonaIds)
  );

  await guardarCoincidenciasDeRequerimiento(supabaseAdmin, requerimiento.id, { inmuebles, referencias });

  if (inmuebles.length + referencias.length > 0) {
    const { data: asesor } = await supabaseAdmin
      .from('usuarios')
      .select('telegram_chat_id, telegram_activo')
      .eq('id', requerimiento.asesor_id)
      .maybeSingle();

    if (asesor?.telegram_activo && asesor.telegram_chat_id) {
      await enviarMensajeTelegram(
        asesor.telegram_chat_id,
        formatearResumenCoincidencias(requerimiento.nombre_requerimiento, inmuebles, referencias)
      );
    }
  }

  res.status(200).json({ inmuebles, referencias });
}
