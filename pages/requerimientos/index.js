import { useEffect, useState } from 'react';
import { useRouter } from 'next/router';
import { supabase } from '../../lib/supabaseClient';
import { useUsuarioActual } from '../../lib/useUsuarioActual';
import { cargarTipoCambio, formatearMonto, recalcularCoincidencias } from '../../components/Coincidencias';

// Los requerimientos activos cuyo cruce tiene más de estas horas se
// recalculan solos (de a pocos) al abrir el listado, para que los
// contadores estén al día sin gastar de más.
const HORAS_PARA_RECALCULAR = 12;
const MAXIMO_RECALCULOS_POR_VISITA = 10;

export default function Requerimientos() {
  const router = useRouter();
  const { cargando: cargandoUsuario, sesion, rolNombre } = useUsuarioActual();
  const [requerimientos, setRequerimientos] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [filtro, setFiltro] = useState('activo');
  const [conteos, setConteos] = useState({});
  const [actualizando, setActualizando] = useState(false);
  const [tipoCambio, setTipoCambio] = useState(null);

  useEffect(() => {
    if (cargandoUsuario) return;
    if (!sesion) {
      router.replace('/login');
      return;
    }
    cargarRequerimientos();
  }, [cargandoUsuario, sesion, filtro]);

  async function cargarRequerimientos() {
    setCargando(true);
    let query = supabase
      .from('requerimientos')
      .select(
        `id, nombre_requerimiento, ubicacion_referencia, presupuesto_min, presupuesto_max, moneda, dormitorios_min, estado,
         fecha_creacion, fecha_ultimo_cruce,
         tipo_inmueble:tipos_inmueble(nombre),
         tipo_transaccion:tipos_transaccion(nombre),
         asesor:usuarios(nombre)`
      )
      .order('fecha_creacion', { ascending: false });

    if (filtro !== 'todos') {
      query = query.eq('estado', filtro);
    }

    const { data, error } = await query;
    const lista = error ? [] : data || [];
    setRequerimientos(lista);
    setCargando(false);
    cargarTipoCambio().then(setTipoCambio);
    await cargarConteos(lista);
    actualizarViejos(lista);
  }

  // Cuántos inmuebles le aplican a cada requerimiento y cuántos son nuevos
  // (todavía no marcados como ofrecidos/descartados).
  async function cargarConteos(lista) {
    const ids = lista.filter((r) => r.estado === 'activo').map((r) => r.id);
    if (ids.length === 0) {
      setConteos({});
      return;
    }
    const { data } = await supabase
      .from('coincidencias')
      .select('requerimiento_id, estado')
      .eq('vigente', true)
      .in('requerimiento_id', ids);
    const nuevos = {};
    (data || []).forEach((c) => {
      if (!nuevos[c.requerimiento_id]) nuevos[c.requerimiento_id] = { total: 0, nuevos: 0 };
      nuevos[c.requerimiento_id].total += 1;
      if (c.estado === 'nueva') nuevos[c.requerimiento_id].nuevos += 1;
    });
    setConteos(nuevos);
  }

  async function actualizarViejos(lista) {
    const limite = Date.now() - HORAS_PARA_RECALCULAR * 60 * 60 * 1000;
    const viejos = lista
      .filter((r) => r.estado === 'activo')
      .filter((r) => !r.fecha_ultimo_cruce || new Date(r.fecha_ultimo_cruce).getTime() < limite)
      .slice(0, MAXIMO_RECALCULOS_POR_VISITA);
    if (viejos.length === 0) return;
    setActualizando(true);
    // De a dos por vez para no saturar el servidor.
    for (let i = 0; i < viejos.length; i += 2) {
      await Promise.all(viejos.slice(i, i + 2).map((r) => recalcularCoincidencias(sesion, { requerimientoId: r.id })));
      await cargarConteos(lista);
    }
    setActualizando(false);
  }

  async function handleCambiarTipoCambio() {
    const texto = window.prompt('¿Cuántos bolivianos vale un dólar?', Number(tipoCambio || 11.9).toFixed(2).replace('.', ','));
    if (texto == null) return;
    const valor = Number(texto.replace(',', '.'));
    if (!(valor > 0)) {
      window.alert('Ingresá un número válido, por ejemplo 11,90.');
      return;
    }
    const { data, error } = await supabase
      .from('configuracion_sistema')
      .update({ valor: String(valor), fecha_actualizacion: new Date().toISOString() })
      .eq('clave', 'tipo_cambio_bob_usd')
      .select('valor');
    if (error || !data || data.length === 0) {
      window.alert('No se pudo guardar el tipo de cambio.');
      return;
    }
    setTipoCambio(valor);
    // Los cruces se recalculan con el valor nuevo la próxima vez que se abran.
    await supabase.from('requerimientos').update({ fecha_ultimo_cruce: null }).eq('estado', 'activo');
  }

  async function handleCerrar(id) {
    await supabase
      .from('requerimientos')
      .update({ estado: 'cerrado', fecha_cierre: new Date().toISOString() })
      .eq('id', id);
    cargarRequerimientos();
  }

  async function handleEliminar(id, nombre) {
    if (!window.confirm(`¿Eliminar el requerimiento "${nombre}"? Esta acción no se puede deshacer.`)) return;
    await supabase.from('requerimientos').delete().eq('id', id);
    cargarRequerimientos();
  }

  return (
    <div>
      <div className="top-bar">
        <h1>InmoRed</h1>
        <a href="/inmuebles" className="logout-link" style={{ color: 'white' }}>
          Volver
        </a>
      </div>

      <div className="container">
        <div className="top-actions">
          <h2 style={{ margin: 0 }}>Requerimientos</h2>
          <div>
            <a href="/referencias" className="btn-secondary">
              Referencias externas
            </a>
            <a href="/requerimientos/nueva" className="btn-secondary">
              + Nuevo requerimiento
            </a>
          </div>
        </div>

        <div style={{ marginBottom: 16 }}>
          {['activo', 'cerrado', 'todos'].map((f) => (
            <button
              key={f}
              onClick={() => setFiltro(f)}
              className="btn-secondary"
              style={{
                marginRight: 8,
                width: 'auto',
                background: filtro === f ? '#06416A' : 'white',
                color: filtro === f ? 'white' : '#06416A',
              }}
            >
              {f === 'todos' ? 'Todos' : f === 'activo' ? 'Activos' : 'Cerrados'}
            </button>
          ))}
        </div>

        <p style={{ margin: '0 0 12px', color: '#666', fontSize: 13 }}>
          Tipo de cambio para comparar precios:{' '}
          {tipoCambio ? `${Number(tipoCambio).toFixed(2).replace('.', ',')} Bs por dólar` : '…'}
          {rolNombre === 'gerente_operaciones' && tipoCambio && (
            <>
              {' · '}
              <button
                type="button"
                onClick={handleCambiarTipoCambio}
                style={{
                  background: 'none',
                  border: 'none',
                  padding: 0,
                  width: 'auto',
                  color: '#06416A',
                  textDecoration: 'underline',
                  cursor: 'pointer',
                  fontSize: 13,
                }}
              >
                Cambiar
              </button>
            </>
          )}
          {actualizando && ' · Actualizando coincidencias…'}
        </p>

        {cargando && <p>Cargando...</p>}
        {!cargando && requerimientos.length === 0 && <p>No hay requerimientos en este estado.</p>}

        {requerimientos.map((r) => (
          <div key={r.id} className="card" style={{ position: 'relative' }}>
            <div style={{ position: 'absolute', top: 10, right: 12, display: 'flex', gap: 4 }}>
              <a
                href={`/requerimientos/${r.id}`}
                title="Editar"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  width: 30,
                  height: 30,
                  color: '#666',
                }}
              >
                <svg
                  viewBox="0 0 24 24"
                  width="17"
                  height="17"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M12 20h9" />
                  <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4Z" />
                </svg>
              </a>
              <button
                onClick={() => handleEliminar(r.id, r.nombre_requerimiento)}
                title="Eliminar"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  width: 30,
                  height: 30,
                  background: 'none',
                  border: 'none',
                  padding: 0,
                  cursor: 'pointer',
                  color: '#b3261e',
                }}
              >
                <svg
                  viewBox="0 0 24 24"
                  width="17"
                  height="17"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <polyline points="3 6 5 6 21 6" />
                  <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                  <line x1="10" y1="11" x2="10" y2="17" />
                  <line x1="14" y1="11" x2="14" y2="17" />
                </svg>
              </button>
            </div>
            <p style={{ margin: '0 0 2px', fontWeight: 700, fontSize: 16, color: '#06416A', paddingRight: 72 }}>
              {r.nombre_requerimiento}
            </p>
            {r.estado === 'activo' && (
              <a
                href={`/requerimientos/${r.id}`}
                style={{
                  display: 'inline-block',
                  margin: '2px 0 6px',
                  fontSize: 12,
                  fontWeight: 600,
                  padding: '3px 9px',
                  borderRadius: 10,
                  textDecoration: 'none',
                  ...(conteos[r.id]?.nuevos
                    ? { color: '#1c6434', background: '#e1f1e6' }
                    : { color: '#666', background: '#eee' }),
                }}
              >
                {conteos[r.id]?.nuevos
                  ? `${conteos[r.id].nuevos} ${conteos[r.id].nuevos === 1 ? 'nuevo' : 'nuevos'} para ofrecer`
                  : conteos[r.id]?.total
                  ? `${conteos[r.id].total} para ofrecer (ya vistos)`
                  : '0 para ofrecer'}
              </a>
            )}
            <p style={{ margin: '0 0 4px', fontWeight: 500 }}>
              {r.tipo_inmueble?.nombre || 'Cualquier tipo'} en {r.tipo_transaccion?.nombre || 'cualquier transacción'}
              {r.dormitorios_min ? ` · ${r.dormitorios_min}+ dormitorios` : ''}
            </p>
            <p style={{ margin: 0, color: '#555', fontSize: 13 }}>
              Presupuesto: {formatearMonto(r.presupuesto_min, r.moneda) || 'sin mínimo'} —{' '}
              {formatearMonto(r.presupuesto_max, r.moneda) || 'sin máximo'}
            </p>
            {r.ubicacion_referencia && (
              <p style={{ margin: '2px 0 0', color: '#555', fontSize: 13 }}>
                Ubicación: {r.ubicacion_referencia}
              </p>
            )}
            <p style={{ margin: '4px 0 0', color: '#888', fontSize: 12 }}>
              Asesor: {r.asesor?.nombre || '—'} · Cargado: {new Date(r.fecha_creacion).toLocaleDateString('es-BO')}
            </p>
            {r.estado === 'activo' && (
              <button onClick={() => handleCerrar(r.id)} className="btn-secondary" style={{ marginTop: 8, width: 'auto' }}>
                Marcar como cerrado
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
