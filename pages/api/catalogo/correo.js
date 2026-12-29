import { supabaseAdmin } from '../../../lib/supabaseAdmin';
import { usuarioDesdeRequest } from '../../../lib/usuarioServidor';
import { enviarCorreo, leerConexionCorreo, urlAutorizacionCorreo } from '../../../lib/correoGoogle';
import { destinatariosAvisos } from '../../../lib/avisosCatalogo';

// Correo de avisos del catálogo: estado (GET), conectar la cuenta o mandar una
// prueba (POST). Solo para quienes reciben los avisos.
export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const usuario = await usuarioDesdeRequest(req);
  if (!usuario) {
    res.status(401).json({ error: 'Sesión no válida.' });
    return;
  }

  try {
    const { data: fila, error } = await supabaseAdmin
      .from('usuarios')
      .select('avisos_catalogo, activo')
      .eq('id', usuario.id)
      .maybeSingle();
    if (error) throw error;
    if (!fila?.avisos_catalogo || !fila.activo) {
      res.status(403).json({ error: 'No tienes permiso para configurar los avisos.' });
      return;
    }

    if (req.method === 'GET') {
      const conexion = await leerConexionCorreo();
      res.status(200).json({ cuenta: conexion?.cuenta_email || null, destinatarios: await destinatariosAvisos() });
      return;
    }
    if (req.method !== 'POST') {
      res.status(405).json({ error: 'Método no permitido' });
      return;
    }

    if (req.body?.accion === 'conectar') {
      if (!process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET) {
        res.status(500).json({ error: 'Falta configurar Google en Vercel.' });
        return;
      }
      res.status(200).json({ url: urlAutorizacionCorreo(req, usuario.id) });
      return;
    }
    if (req.body?.accion === 'probar') {
      const para = await destinatariosAvisos();
      if (para.length === 0) {
        res.status(400).json({ error: 'No hay nadie elegido para recibir los avisos.' });
        return;
      }
      await enviarCorreo({
        para,
        asunto: 'Prueba de avisos del catálogo',
        texto: 'Los avisos funcionan. Cada vez que alguien solicite un PDF del catálogo llegará un correo como este.',
      });
      res.status(200).json({ ok: true, destinatarios: para });
      return;
    }
    res.status(400).json({ error: 'Acción no válida.' });
  } catch (err) {
    console.error('Correo del catálogo:', err?.message);
    res.status(500).json({ error: err?.message || 'Error inesperado.' });
  }
}
