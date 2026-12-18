// Enlace de video de un inmueble. La app no guarda archivos de video: se suben
// a YouTube (no listado) y acá se guarda solo el enlace. También se aceptan
// enlaces de Drive, TikTok, Instagram, Facebook, etc.

export const MENSAJE_FALTA_COLUMNA_VIDEO =
  'Todavía no se puede guardar el video: falta correr supabase/redes_sociales_video.sql en Supabase.';

// Devuelve { url } con el enlace listo para guardar (null si está vacío) o { error }.
export function normalizarEnlaceVideo(texto) {
  const limpio = (texto || '').trim();
  if (!limpio) return { url: null };
  // "youtu.be/abc" sin https:// también vale.
  const conProtocolo = /^[a-z][a-z0-9+.-]*:/i.test(limpio) ? limpio : `https://${limpio}`;
  const url = enlaceSeguro(conProtocolo);
  if (!url) return { error: 'El enlace del video no es válido. Debe empezar con https:// (por ejemplo, https://youtu.be/...).' };
  return { url };
}

// Solo http(s): evita mostrar como enlace algo tipo "javascript:...".
export function enlaceSeguro(texto) {
  if (!texto || /\s/.test(texto)) return null;
  try {
    const url = new URL(texto);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    return url.hostname.includes('.') ? url.href : null;
  } catch {
    return null;
  }
}

// ID del video si el enlace es de YouTube (watch, youtu.be, shorts, live, embed); si no, null.
export function idYoutube(enlace) {
  const seguro = enlaceSeguro(enlace);
  if (!seguro) return null;
  const url = new URL(seguro);
  const host = url.hostname.replace(/^(www|m|music)\./, '');
  const partes = url.pathname.split('/').filter(Boolean);
  let id = null;
  if (host === 'youtu.be') id = partes[0];
  else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    id = ['shorts', 'live', 'embed'].includes(partes[0]) ? partes[1] : url.searchParams.get('v');
  }
  return id && /^[\w-]{11}$/.test(id) ? id : null;
}

// true si el error de Supabase es porque la columna video_url aún no existe.
export function faltaColumnaVideo(error) {
  return Boolean(error) && ['PGRST204', '42703'].includes(error.code) && /video_url/.test(error.message || '');
}
