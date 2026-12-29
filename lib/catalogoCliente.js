import { supabase } from './supabaseClient';

// Llamadas de las páginas internas a la configuración del correo de avisos.
async function llamar(opciones = {}) {
  try {
    const { data } = await supabase.auth.getSession();
    const resp = await fetch('/api/catalogo/correo', {
      ...opciones,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data?.session?.access_token}` },
    });
    const json = await resp.json().catch(() => ({}));
    if (!resp.ok) return { error: json.error || 'No se pudo completar.', sinPermiso: resp.status === 403 };
    return json;
  } catch {
    return { error: 'No hay conexión. Intenta de nuevo.' };
  }
}

export const estadoCorreo = () => llamar();
export const conectarCorreo = () => llamar({ method: 'POST', body: JSON.stringify({ accion: 'conectar' }) });
export const probarCorreo = () => llamar({ method: 'POST', body: JSON.stringify({ accion: 'probar' }) });
