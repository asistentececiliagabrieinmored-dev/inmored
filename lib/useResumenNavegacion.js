import { useEffect, useState } from 'react';
import { supabase } from './supabaseClient';
import { contarParaHoy } from './conversaciones';

// Datos que muestran las barras de navegación (celular y computadora):
// email y rol del usuario, aprobaciones pendientes (solo gerente) y
// solicitudes propias devueltas (Mis tareas), coincidencias nuevas por ofrecer (el gerente ve las de todos; cada asesor,
// las de sus clientes). Se recarga al cambiar de página.
export function useResumenNavegacion(activa, ruta) {
  const [datos, setDatos] = useState({ email: '', esGerente: false, pendientes: 0, nuevas: 0, devueltas: 0, conversaciones: 0 });

  useEffect(() => {
    if (!activa) return;
    let vigente = true;

    async function cargar() {
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session || !vigente) return;
      const email = sessionData.session.user.email;

      const { data: usuarioFila } = await supabase
        .from('usuarios')
        .select('id, rol:roles(nombre)')
        .eq('email', email)
        .maybeSingle();
      const esGerente = usuarioFila?.rol?.nombre === 'gerente_operaciones';

      let consultaNuevas = supabase
        .from('coincidencias')
        .select('id, requerimiento:requerimientos!inner(asesor_id, estado)', { count: 'exact', head: true })
        .eq('vigente', true)
        .eq('estado', 'nueva')
        .eq('requerimiento.estado', 'activo');
      if (!esGerente && usuarioFila?.id) consultaNuevas = consultaNuevas.eq('requerimiento.asesor_id', usuarioFila.id);

      const [{ count: nuevas }, pendientes, devueltas, conversaciones] = await Promise.all([
        consultaNuevas,
        esGerente
          ? supabase.from('solicitudes_captacion').select('id', { count: 'exact', head: true }).eq('estado', 'pendiente')
          : Promise.resolve({ count: 0 }),
        // Mis tareas: solicitudes propias devueltas por la aprobadora.
        usuarioFila?.id
          ? supabase
              .from('solicitudes_captacion')
              .select('id', { count: 'exact', head: true })
              .eq('asesor_id', usuarioFila.id)
              .eq('estado', 'devuelto')
          : Promise.resolve({ count: 0 }),
        // Conversaciones con el próximo paso para hoy o atrasado.
        contarParaHoy(),
      ]);

      if (vigente) setDatos({ email, esGerente, pendientes: pendientes.count || 0, nuevas: nuevas || 0, devueltas: devueltas.count || 0, conversaciones });
    }

    cargar();
    return () => {
      vigente = false;
    };
  }, [activa, ruta]);

  return datos;
}
