import { supabaseAdmin } from './supabaseAdmin';

// Identifica al usuario de InmoRed que llama a una ruta de servidor (pages/api)
// a partir del token de sesión de Supabase que manda el navegador en el
// encabezado "Authorization: Bearer <token>". Devuelve la fila de "usuarios"
// con el nombre del rol, o null si no hay sesión válida.
export async function usuarioDesdeRequest(req) {
  const encabezado = req.headers.authorization || '';
  const token = encabezado.startsWith('Bearer ') ? encabezado.slice(7) : null;
  if (!token) return null;

  const { data, error } = await supabaseAdmin.auth.getUser(token);
  if (error || !data?.user?.email) return null;

  const { data: fila } = await supabaseAdmin
    .from('usuarios')
    .select('id, nombre, email, rol:roles(nombre)')
    .eq('email', data.user.email)
    .maybeSingle();
  if (!fila) return null;

  return { ...fila, rolNombre: fila.rol?.nombre || null };
}
