import { supabase } from './supabaseClient';

// Llamadas desde el navegador a las rutas de Google Drive del servidor.
// Nunca lanzan error: devuelven { error } para que una falla de Drive no
// frene el flujo principal (guardar la solicitud, aprobar, etc.).
async function llamar(ruta, opciones = {}) {
  try {
    const { data } = await supabase.auth.getSession();
    const token = data?.session?.access_token;
    const resp = await fetch(ruta, {
      ...opciones,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
        ...(opciones.headers || {}),
      },
    });
    const json = await resp.json().catch(() => ({}));
    if (!resp.ok) return { error: json.error || 'Error al comunicarse con Google Drive.' };
    return json;
  } catch (err) {
    return { error: err.message || 'Error al comunicarse con Google Drive.' };
  }
}

// Crea la carpeta de la captación (si no existe) o la mueve a donde
// corresponde según su estado. Pasar { solicitudId } o { inmuebleId }.
export function sincronizarCarpetaDrive(ids) {
  return llamar('/api/drive/carpeta', { method: 'POST', body: JSON.stringify(ids) });
}

export function estadoConexionDrive() {
  return llamar('/api/google/estado');
}

export function iniciarConexionDrive() {
  return llamar('/api/google/conectar', { method: 'POST' });
}

// Manda a la papelera de Drive la carpeta de un histórico ya eliminado.
export function enviarCarpetaAPapelera(carpetaId) {
  return llamar('/api/drive/papelera', { method: 'POST', body: JSON.stringify({ carpetaId }) });
}

// Crea carpetas de históricos que no tienen (de a poco). { soloContar, excluir }
export function crearCarpetasHistoricos(opciones = {}) {
  return llamar('/api/drive/historicos', { method: 'POST', body: JSON.stringify(opciones) });
}
