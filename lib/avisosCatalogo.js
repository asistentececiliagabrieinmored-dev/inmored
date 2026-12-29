import { supabaseAdmin } from './supabaseAdmin';
import { enviarCorreo } from './correoGoogle';

// Correos de quienes reciben los avisos: usuarios activos con avisos_catalogo.
// Los usuarios internos sin correo real (@inmored.local) no cuentan.
export async function destinatariosAvisos() {
  const { data, error } = await supabaseAdmin
    .from('usuarios')
    .select('email')
    .eq('avisos_catalogo', true)
    .eq('activo', true);
  if (error) throw error;
  return (data || []).map((u) => (u.email || '').trim()).filter((e) => /^\S+@\S+\.\S+$/.test(e) && !e.endsWith('.local'));
}

// Si algo falla queda en el log y nada más: la solicitud ya está anotada y el
// asesor recibe su PDF igual.
export async function avisarSolicitudPdf({ inmueble, asesor }) {
  try {
    const para = await destinatariosAvisos();
    if (para.length === 0) return;
    const digitos = asesor.telefono.replace(/\D/g, '');
    const sitio = process.env.VERCEL_PROJECT_PRODUCTION_URL;
    await enviarCorreo({
      para,
      asunto: `PDF solicitado: ${inmueble}`,
      texto: [
        `${asesor.nombre} solicitó el PDF de un inmueble del catálogo.`,
        '',
        `Inmueble: ${inmueble}`,
        `Asesor: ${asesor.nombre}`,
        `Teléfono: ${asesor.telefono}`,
        `Inmobiliaria: ${asesor.empresa || 'no indicó'}`,
        `Fecha: ${new Date().toLocaleString('es-BO', { timeZone: 'America/La_Paz', dateStyle: 'long', timeStyle: 'short' })}`,
        ...(digitos.length === 8 ? ['', `Escribirle por WhatsApp: https://wa.me/591${digitos}`] : []),
        ...(sitio ? ['', `Ver todas las solicitudes: https://${sitio}/redes-sociales/pdf-solicitados`] : []),
      ].join('\n'),
    });
  } catch (err) {
    console.error('Aviso de PDF no enviado:', err?.message);
  }
}
