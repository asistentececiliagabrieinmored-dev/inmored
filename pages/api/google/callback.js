import { supabaseAdmin } from '../../../lib/supabaseAdmin';
import { canjearCodigo, verificarState } from '../../../lib/googleDrive';

// Google redirige acá después de que el gerente autoriza. Se guarda el
// refresh token en la tabla integracion_google_drive (solo legible por el
// servidor) y se vuelve a la pantalla de Aprobaciones.
export default async function handler(req, res) {
  const volver = (resultado) => {
    res.redirect(302, `/aprobaciones?drive=${encodeURIComponent(resultado)}`);
  };

  const { code, state, error } = req.query;
  if (error) return volver('cancelado');

  const usuarioId = verificarState(state);
  if (!usuarioId || !code) return volver('error');

  try {
    const { refreshToken, email } = await canjearCodigo(req, code);
    if (!refreshToken) return volver('sin-token');

    const permitida = (process.env.GOOGLE_CUENTA_PERMITIDA || '').trim().toLowerCase();
    if (permitida && (email || '').toLowerCase() !== permitida) {
      return volver('cuenta-incorrecta');
    }

    const { error: errorGuardar } = await supabaseAdmin.from('integracion_google_drive').upsert({
      id: 1,
      cuenta_email: email,
      refresh_token: refreshToken,
      conectado_por: usuarioId,
      fecha_conexion: new Date().toISOString(),
    });
    if (errorGuardar) throw errorGuardar;

    return volver('conectado');
  } catch (err) {
    console.error('Error al conectar Google Drive:', err);
    return volver('error');
  }
}
