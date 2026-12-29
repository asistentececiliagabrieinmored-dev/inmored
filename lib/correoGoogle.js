import { supabaseAdmin } from './supabaseAdmin';
import { crearState, redirectUri } from './googleDrive';

// Envío de correos con una cuenta de Gmail conectada por OAuth (solo servidor).
// Es una conexión separada de la de Google Drive: si una se corta, la otra sigue.
// El permiso gmail.send solo deja ENVIAR; la app no puede leer la casilla.

export const SCOPE_CORREO = 'https://www.googleapis.com/auth/gmail.send';

export function urlAutorizacionCorreo(req, usuarioId) {
  const params = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID,
    redirect_uri: redirectUri(req),
    response_type: 'code',
    scope: ['openid', 'email', SCOPE_CORREO].join(' '),
    access_type: 'offline',
    prompt: 'consent select_account',
    state: crearState(usuarioId, 'correo'),
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params}`;
}

export async function leerConexionCorreo() {
  const { data, error } = await supabaseAdmin
    .from('integracion_correo')
    .select('cuenta_email, refresh_token')
    .eq('id', 1)
    .maybeSingle();
  if (error) throw error;
  return data;
}

// Encabezados con tildes: RFC 2047, en trozos cortos sin partir letras.
function codificarAsunto(texto) {
  const trozos = [];
  let actual = '';
  for (const letra of texto) {
    if (Buffer.byteLength(actual + letra) > 42) {
      trozos.push(actual);
      actual = '';
    }
    actual += letra;
  }
  if (actual) trozos.push(actual);
  return trozos.map((t) => `=?UTF-8?B?${Buffer.from(t).toString('base64')}?=`).join('\r\n ');
}

export function armarMensaje({ para, asunto, texto }) {
  const cuerpo = Buffer.from(texto, 'utf8').toString('base64').replace(/.{76}/g, '$&\r\n');
  return [
    `To: ${para.map((p) => p.replace(/[\r\n,<>]/g, '')).join(', ')}`,
    `Subject: ${codificarAsunto(asunto)}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    cuerpo,
  ].join('\r\n');
}

export async function enviarCorreo(mensaje) {
  const conexion = await leerConexionCorreo();
  if (!conexion?.refresh_token) throw new Error('El correo de avisos todavía no está conectado.');

  const respToken = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID,
      client_secret: process.env.GOOGLE_CLIENT_SECRET,
      refresh_token: conexion.refresh_token,
      grant_type: 'refresh_token',
    }),
    signal: AbortSignal.timeout(4000),
  });
  const token = await respToken.json();
  if (!respToken.ok) {
    throw new Error(
      token.error === 'invalid_grant'
        ? 'La conexión del correo venció. Vuelve a conectarlo.'
        : 'Google no permitió renovar el acceso al correo.'
    );
  }

  const resp = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token.access_token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ raw: Buffer.from(armarMensaje(mensaje), 'utf8').toString('base64url') }),
    signal: AbortSignal.timeout(5000),
  });
  if (!resp.ok) {
    const datos = await resp.json().catch(() => ({}));
    throw new Error(`Gmail no envió el correo (${resp.status}): ${datos.error?.message || 'sin detalle'}`);
  }
}
