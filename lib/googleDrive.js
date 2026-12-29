import crypto from 'crypto';
import { supabaseAdmin } from './supabaseAdmin';

// Integración con Google Drive (solo servidor: pages/api).
//
// La app usa la cuenta de Google de InmoRed, conectada una sola vez por el
// gerente (OAuth). El "refresh token" queda guardado en la tabla
// integracion_google_drive, que tiene RLS sin políticas: solo la lee la
// service role key, nunca el navegador.
//
// Permiso pedido: drive.file. Con ese permiso la app solo ve y toca las
// carpetas y archivos que ELLA MISMA creó (no el resto del Drive). Por eso
// la carpeta "Captaciones" la crea la app la primera vez. La app crea,
// renombra y mueve sus propias carpetas. Lo único que "borra" es la carpeta de
// un inmueble histórico eliminado, y solo la manda a la papelera de Drive (se
// recupera durante 30 días), nunca la borra para siempre.
//
// Estructura:
//   Captaciones/
//     Venta|Alquiler|Anticrético/
//       Casa|Departamento|Terreno|Galpón|Local Comercial/
//         CAP-0012 - Nombre del inmueble/
//           1. Copy/  (documento con el texto para redes)
//           2. Portada/
//           3. Fotos con marca/
//           4. Originales/
//           5. Videos/
//     Históricos/  (carga histórica que no está Disponible ni En proceso)
//     Cerradas/
//       Vendidas/
//       No vendidas/
//       Captación incompleta/

export const SCOPES = ['openid', 'email', 'https://www.googleapis.com/auth/drive.file'];

const CARPETA_MIME = 'application/vnd.google-apps.folder';
const DOC_MIME = 'application/vnd.google-apps.document';
const NOMBRE_RAIZ = 'Captaciones';
const SUBCARPETAS = ['1. Copy', '2. Portada', '3. Fotos con marca', '4. Originales', '5. Videos'];

const NOMBRES_TRANSACCION = {
  venta: 'Venta',
  alquiler: 'Alquiler',
  anticretico: 'Anticrético',
};

const NOMBRES_TIPO = {
  casa: 'Casa',
  departamento: 'Departamento',
  terreno: 'Terreno',
  galpon: 'Galpón',
  local_comercial: 'Local Comercial',
};

function nombreLegible(valor, diccionario) {
  if (!valor) return 'Sin clasificar';
  const clave = valor
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim()
    .replace(/\s+/g, '_');
  if (diccionario[clave]) return diccionario[clave];
  const texto = valor.replace(/_/g, ' ').trim();
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

export function urlCarpeta(id) {
  return `https://drive.google.com/drive/folders/${id}`;
}

// ---------- OAuth ----------

export function redirectUri(req) {
  if (process.env.GOOGLE_REDIRECT_URI) return process.env.GOOGLE_REDIRECT_URI;
  const proto = req.headers['x-forwarded-proto'] || 'https';
  return `${proto}://${req.headers.host}/api/google/callback`;
}

function firmar(texto) {
  return crypto
    .createHmac('sha256', process.env.GOOGLE_CLIENT_SECRET || '')
    .update(texto)
    .digest('base64url');
}

// "state" firmado para que el callback sepa quién inició la conexión, para qué
// ("drive" o "correo") y que el pedido no fue fabricado por otro sitio. Vence en
// 10 minutos.
export function crearState(usuarioId, proposito = 'drive') {
  const cuerpo = `${usuarioId}-${proposito}.${Date.now() + 10 * 60 * 1000}`;
  return `${cuerpo}.${firmar(cuerpo)}`;
}

export function verificarState(state) {
  const partes = (state || '').split('.');
  if (partes.length !== 3) return null;
  const [origen, vence, firma] = partes;
  const esperada = firmar(`${origen}.${vence}`);
  if (
    firma.length !== esperada.length ||
    !crypto.timingSafeEqual(Buffer.from(firma), Buffer.from(esperada))
  ) {
    return null;
  }
  if (Date.now() > Number(vence)) return null;
  const [usuarioId, proposito] = origen.split('-');
  return { usuarioId: Number(usuarioId), proposito };
}

export function urlAutorizacion(req, usuarioId) {
  const params = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID,
    redirect_uri: redirectUri(req),
    response_type: 'code',
    scope: SCOPES.join(' '),
    access_type: 'offline',
    prompt: 'consent',
    include_granted_scopes: 'true',
    state: crearState(usuarioId),
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params}`;
}

export async function canjearCodigo(req, code) {
  const resp = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: process.env.GOOGLE_CLIENT_ID,
      client_secret: process.env.GOOGLE_CLIENT_SECRET,
      redirect_uri: redirectUri(req),
      grant_type: 'authorization_code',
    }),
  });
  const datos = await resp.json();
  if (!resp.ok) throw new Error(datos.error_description || datos.error || 'No se pudo canjear el código de Google.');

  // El id_token llega directo de Google por HTTPS: alcanza con leer el email.
  let email = null;
  if (datos.id_token) {
    const payload = JSON.parse(Buffer.from(datos.id_token.split('.')[1], 'base64url').toString('utf8'));
    email = payload.email || null;
  }
  return { refreshToken: datos.refresh_token, email, permisos: (datos.scope || '').split(' ') };
}

// ---------- Conexión guardada ----------

export async function leerConexion() {
  const { data } = await supabaseAdmin
    .from('integracion_google_drive')
    .select('id, cuenta_email, refresh_token, carpeta_raiz_id, fecha_conexion')
    .eq('id', 1)
    .maybeSingle();
  return data;
}

async function tokenDeAcceso(conexion) {
  const resp = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID,
      client_secret: process.env.GOOGLE_CLIENT_SECRET,
      refresh_token: conexion.refresh_token,
      grant_type: 'refresh_token',
    }),
  });
  const datos = await resp.json();
  if (!resp.ok) {
    if (datos.error === 'invalid_grant') {
      throw new Error('La conexión con Google Drive venció o fue revocada. El gerente tiene que volver a conectarla desde Aprobaciones.');
    }
    throw new Error(datos.error_description || datos.error || 'No se pudo renovar el acceso a Google Drive.');
  }
  return datos.access_token;
}

// ---------- Llamadas a la API de Drive ----------

async function drive(token, ruta, opciones = {}) {
  const resp = await fetch(`https://www.googleapis.com/drive/v3/${ruta}`, {
    ...opciones,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(opciones.body ? { 'Content-Type': 'application/json' } : {}),
      ...(opciones.headers || {}),
    },
  });
  if (resp.status === 404) return null;
  const datos = await resp.json();
  if (!resp.ok) throw new Error(datos.error?.message || `Error de Google Drive (${resp.status}).`);
  return datos;
}

function escaparConsulta(texto) {
  return texto.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

async function obtenerCarpeta(token, id) {
  if (!id) return null;
  const datos = await drive(token, `files/${encodeURIComponent(id)}?fields=id,name,parents,trashed`);
  if (!datos || datos.trashed) return null;
  return datos;
}

async function crearCarpeta(token, nombre, padreId) {
  return drive(token, 'files?fields=id,name,parents', {
    method: 'POST',
    body: JSON.stringify({ name: nombre, mimeType: CARPETA_MIME, parents: padreId ? [padreId] : undefined }),
  });
}

// Busca una carpeta por nombre dentro de otra; si no existe, la crea.
async function asegurarCarpeta(token, nombre, padreId) {
  const q = `name = '${escaparConsulta(nombre)}' and mimeType = '${CARPETA_MIME}' and '${padreId}' in parents and trashed = false`;
  const lista = await drive(token, `files?q=${encodeURIComponent(q)}&fields=files(id,name)&pageSize=1`);
  if (lista?.files?.length) return lista.files[0].id;
  const nueva = await crearCarpeta(token, nombre, padreId);
  return nueva.id;
}

async function asegurarRaiz(token, conexion) {
  const existente = await obtenerCarpeta(token, conexion.carpeta_raiz_id);
  if (existente) return existente.id;
  const nueva = await crearCarpeta(token, NOMBRE_RAIZ, null);
  await supabaseAdmin
    .from('integracion_google_drive')
    .update({ carpeta_raiz_id: nueva.id })
    .eq('id', 1);
  return nueva.id;
}

async function asegurarRuta(token, raizId, ruta) {
  let padre = raizId;
  for (const nombre of ruta) {
    padre = await asegurarCarpeta(token, nombre, padre);
  }
  return padre;
}

async function crearDocumentoCopy(token, carpetaId, titulo, texto) {
  const limite = `inmored${Date.now()}`;
  const cuerpo =
    `--${limite}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n` +
    JSON.stringify({ name: titulo, mimeType: DOC_MIME, parents: [carpetaId] }) +
    `\r\n--${limite}\r\nContent-Type: text/plain; charset=UTF-8\r\n\r\n` +
    texto +
    `\r\n--${limite}--`;
  const resp = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': `multipart/related; boundary=${limite}`,
    },
    body: Buffer.from(cuerpo, 'utf8'),
  });
  if (!resp.ok) {
    const datos = await resp.json().catch(() => ({}));
    throw new Error(datos.error?.message || 'No se pudo crear el documento de copy.');
  }
}

// ---------- Lógica de captaciones ----------

// Dónde debe estar la carpeta según el estado del registro.
export function rutaDestino({ transaccion, tipo, estadoSolicitud, inmueble }) {
  if (inmueble) {
    // Carga histórica (sin solicitud): si no está a la venta, va a Históricos.
    if (!inmueble.solicitud_id && !['disponible', 'en_proceso'].includes(inmueble.estado)) {
      return ['Históricos'];
    }
    if (inmueble.estado === 'cerrado') {
      return inmueble.resultado_cierre === 'no_concretada'
        ? ['Cerradas', 'No vendidas']
        : ['Cerradas', 'Vendidas'];
    }
    if (inmueble.estado === 'historico') return ['Cerradas', 'Vendidas'];
  } else if (estadoSolicitud === 'rechazado') {
    return ['Cerradas', 'Captación incompleta'];
  }
  return [nombreLegible(transaccion, NOMBRES_TRANSACCION), nombreLegible(tipo, NOMBRES_TIPO)];
}

export function nombreCarpeta(codigo, nombre) {
  const limpio = (nombre || 'Sin nombre').replace(/[\\/]/g, '-').trim();
  return `${codigo} - ${limpio}`;
}

function textoCopy(datos) {
  const lineas = [
    datos.nombre || 'Inmueble sin nombre',
    `${nombreLegible(datos.tipo, NOMBRES_TIPO)} en ${nombreLegible(datos.transaccion, NOMBRES_TRANSACCION).toLowerCase()}`,
  ];
  if (datos.ubicacion) lineas.push(`Ubicación: ${datos.ubicacion}`);
  if (datos.dimensiones) lineas.push(`Dimensiones: ${datos.dimensiones}`);
  const ambientes = [
    datos.dormitorios != null ? `${datos.dormitorios} dormitorios` : null,
    datos.banos != null ? `${datos.banos} baños` : null,
    datos.garajes != null ? `${datos.garajes} garajes` : null,
  ].filter(Boolean);
  if (ambientes.length) lineas.push(ambientes.join(' · '));
  if (datos.precio) lineas.push(`Precio: $us ${Number(datos.precio).toLocaleString('es-BO')}`);
  lineas.push('', 'Descripción:', datos.descripcion || '(completar)');
  if (datos.copy) lineas.push('', 'Copy para redes:', datos.copy);
  return lineas.join('\n');
}

// Manda a la papelera de Drive una carpeta creada por la app.
export async function enviarCarpetaAPapelera(carpetaId) {
  const conexion = await leerConexion();
  if (!conexion?.refresh_token) throw new Error('Google Drive no está conectado.');
  const token = await tokenDeAcceso(conexion);
  const actual = await obtenerCarpeta(token, carpetaId);
  if (!actual) return false;
  await drive(token, `files/${encodeURIComponent(carpetaId)}?fields=id`, {
    method: 'PATCH',
    body: JSON.stringify({ trashed: true }),
  });
  return true;
}

// Crea la carpeta de la captación si no existe, o la mueve/renombra para que
// quede donde corresponde según su estado. Devuelve { id, url, creada }.
export async function sincronizarCarpeta({ carpetaIdActual, codigo, datos, destino }) {
  const conexion = await leerConexion();
  if (!conexion?.refresh_token) {
    throw new Error('Google Drive todavía no está conectado. El gerente lo conecta desde la pantalla de Aprobaciones.');
  }
  const token = await tokenDeAcceso(conexion);
  const raizId = await asegurarRaiz(token, conexion);
  const padreId = await asegurarRuta(token, raizId, destino);
  const nombre = nombreCarpeta(codigo, datos.nombre);

  const actual = await obtenerCarpeta(token, carpetaIdActual);
  if (actual) {
    const padresActuales = actual.parents || [];
    const cambios = [];
    if (!padresActuales.includes(padreId) || padresActuales.length !== 1) {
      const quitar = padresActuales.filter((p) => p !== padreId).join(',');
      cambios.push(`addParents=${padreId}`);
      if (quitar) cambios.push(`removeParents=${quitar}`);
    }
    if (cambios.length || actual.name !== nombre) {
      await drive(token, `files/${actual.id}?fields=id&${cambios.join('&')}`, {
        method: 'PATCH',
        body: JSON.stringify(actual.name !== nombre ? { name: nombre } : {}),
      });
    }
    return { id: actual.id, url: urlCarpeta(actual.id), creada: false };
  }

  const carpeta = await crearCarpeta(token, nombre, padreId);
  const idsSub = {};
  for (const sub of SUBCARPETAS) {
    const creada = await crearCarpeta(token, sub, carpeta.id);
    idsSub[sub] = creada.id;
  }
  await crearDocumentoCopy(token, idsSub['1. Copy'], `Copy - ${datos.nombre || codigo}`, textoCopy(datos));
  return { id: carpeta.id, url: urlCarpeta(carpeta.id), creada: true };
}
