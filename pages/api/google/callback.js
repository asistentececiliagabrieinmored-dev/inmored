import { supabaseAdmin } from '../../../lib/supabaseAdmin';
import { canjearCodigo, verificarState } from '../../../lib/googleDrive';
import { SCOPE_CORREO } from '../../../lib/correoGoogle';

// Google redirige acá después de que el gerente autoriza. Se guarda el
// refresh token en la tabla integracion_google_drive (solo legible por el
// servidor) y se vuelve a la pantalla de Aprobaciones.
// La misma dirección recibe la conexión del correo de avisos del catálogo, que
// es aparte: se guarda en integracion_correo y no toca la de Drive.
export default async function handler(req, res) {
  const { code, state, error } = req.query;
  const origen = verificarState(state);
  const esCorreo = origen?.proposito === 'correo';
  const volver = (resultado) => {
    const destino = esCorreo ? '/redes-sociales/pdf-solicitados?correo=' : '/aprobaciones?drive=';
    res.redirect(302, `${destino}${encodeURIComponent(resultado)}`);
  };

  if (error) return volver('cancelado');
  if (!origen?.usuarioId || !code) return volver('error');
  const { usuarioId } = origen;

  try {
    const { refreshToken, email, permisos } = await canjearCodigo(req, code);
    if (!refreshToken) return volver('sin-token');

    if (esCorreo) {
      if (!permisos.includes(SCOPE_CORREO)) return volver('sin-permiso');
      const { error: errorCorreo } = await supabaseAdmin.from('integracion_correo').upsert({
        id: 1,
        cuenta_email: email,
        refresh_token: refreshToken,
        conectado_por: usuarioId,
        fecha_conexion: new Date().toISOString(),
      });
      if (errorCorreo) throw errorCorreo;
      return volver('conectado');
    }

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
    console.error('Error al conectar con Google:', err);
    return volver('error');
  }
}
