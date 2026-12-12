import { usuarioDesdeRequest } from '../../../lib/usuarioServidor';
import { urlAutorizacion } from '../../../lib/googleDrive';

// Devuelve la URL de Google para que el gerente autorice a la app a crear
// carpetas en el Drive de InmoRed. Solo el gerente de operaciones.
export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Método no permitido' });
    return;
  }
  const usuario = await usuarioDesdeRequest(req);
  if (!usuario || usuario.rolNombre !== 'gerente_operaciones') {
    res.status(403).json({ error: 'Solo el gerente de operaciones puede conectar Google Drive.' });
    return;
  }
  if (!process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET) {
    res.status(500).json({ error: 'Faltan GOOGLE_CLIENT_ID y GOOGLE_CLIENT_SECRET en las variables de entorno de Vercel.' });
    return;
  }
  res.status(200).json({ url: urlAutorizacion(req, usuario.id) });
}
