import { usuarioDesdeRequest } from '../../../lib/usuarioServidor';
import { leerConexion, urlCarpeta } from '../../../lib/googleDrive';

// Dice si Google Drive está conectado y con qué cuenta (nunca devuelve el token).
export default async function handler(req, res) {
  const usuario = await usuarioDesdeRequest(req);
  if (!usuario) {
    res.status(401).json({ error: 'Sesión no válida.' });
    return;
  }
  const conexion = await leerConexion();
  res.status(200).json({
    conectado: Boolean(conexion?.refresh_token),
    cuenta: conexion?.cuenta_email || null,
    carpetaRaizUrl: conexion?.carpeta_raiz_id ? urlCarpeta(conexion.carpeta_raiz_id) : null,
  });
}
