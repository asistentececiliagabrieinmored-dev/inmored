import { createHash } from 'crypto';
import { supabaseAdmin } from '../../../lib/supabaseAdmin';
import { validarAsesor } from '../../../lib/catalogo';
import { inmueblesDelCatalogo } from '../../../lib/catalogoServidor';
import { avisarSolicitudPdf } from '../../../lib/avisosCatalogo';

// Ruta PÚBLICA a propósito (no pide sesión): la usa /catalogo. Solo permite
// anotar una solicitud; no devuelve ningún dato guardado.

export const config = { api: { bodyParser: { sizeLimit: '4kb' } } };

const MAX_POR_ORIGEN_HORA = 40; // una oficina entera puede compartir la misma conexión
const MAX_TOTAL_HORA = 300;
const MINUTOS_REPETIDO = 10;

const haceMinutos = (m) => new Date(Date.now() - m * 60 * 1000).toISOString();

async function contarUltimaHora(origen) {
  let consulta = supabaseAdmin
    .from('solicitudes_pdf')
    .select('id', { count: 'exact', head: true })
    .gte('fecha', haceMinutos(60));
  if (origen) consulta = consulta.eq('origen', origen);
  const { count, error } = await consulta;
  if (error) throw error;
  return count || 0;
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Método no permitido' });
    return;
  }

  const cuerpo = req.body && typeof req.body === 'object' ? req.body : {};
  const inmuebleId = Number(cuerpo.inmuebleId);
  const { asesor, errores, valido } = validarAsesor(cuerpo);
  if (!valido || !Number.isSafeInteger(inmuebleId) || inmuebleId <= 0) {
    res.status(400).json({ error: 'Revisa los datos.', errores });
    return;
  }

  try {
    const [inmueble] = await inmueblesDelCatalogo(inmuebleId);
    if (!inmueble) {
      res.status(404).json({ error: 'Este inmueble ya no está disponible.' });
      return;
    }

    // La conexión se guarda como huella irreversible, solo para frenar abusos.
    const ip = String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '').split(',')[0].trim();
    const origen = createHash('sha256')
      .update(`${process.env.SUPABASE_SERVICE_ROLE_KEY}|${ip}`)
      .digest('hex')
      .slice(0, 32);

    // Si repite el mismo pedido enseguida (se cortó la descarga, doble toque),
    // no se anota ni se avisa dos veces.
    const { data: repetida, error: errorRepetida } = await supabaseAdmin
      .from('solicitudes_pdf')
      .select('id')
      .eq('material_id', inmueble.id)
      .eq('telefono', asesor.telefono)
      .eq('nombre', asesor.nombre)
      .gte('fecha', haceMinutos(MINUTOS_REPETIDO))
      .limit(1);
    if (errorRepetida) throw errorRepetida;
    if (repetida.length > 0) {
      res.status(200).json({ ok: true });
      return;
    }

    const [delOrigen, total] = await Promise.all([contarUltimaHora(origen), contarUltimaHora()]);
    if (delOrigen >= MAX_POR_ORIGEN_HORA || total >= MAX_TOTAL_HORA) {
      res.status(429).json({ error: 'Hubo muchas solicitudes seguidas. Intenta de nuevo en una hora.' });
      return;
    }

    const { error: errorInsert } = await supabaseAdmin.from('solicitudes_pdf').insert({
      material_id: inmueble.id,
      inmueble_nombre: inmueble.nombre,
      nombre: asesor.nombre,
      telefono: asesor.telefono,
      empresa: asesor.empresa || null,
      origen,
    });
    if (errorInsert) throw errorInsert;

    await avisarSolicitudPdf({ inmueble: inmueble.nombre, asesor });
    res.status(200).json({ ok: true });
  } catch (err) {
    console.error('Error en solicitar-pdf:', err?.code || '', err?.message);
    res.status(500).json({ error: 'No se pudo generar el PDF. Intenta de nuevo.' });
  }
}
