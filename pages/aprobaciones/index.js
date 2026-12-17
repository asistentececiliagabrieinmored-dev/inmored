import { useEffect, useState } from 'react';
import { useRouter } from 'next/router';
import { supabase } from '../../lib/supabaseClient';
import { useUsuarioActual } from '../../lib/useUsuarioActual';
import { crearCarpetasHistoricos, estadoConexionDrive, iniciarConexionDrive } from '../../lib/driveCliente';

const MENSAJES_DRIVE = {
  conectado: 'Google Drive quedó conectado. Las captaciones nuevas ya crean su carpeta automáticamente.',
  cancelado: 'Se canceló la conexión con Google Drive.',
  'sin-token': 'Google no entregó el permiso permanente. Vuelve a intentar con "Conectar Google Drive".',
  'cuenta-incorrecta': 'Esa no es la cuenta de Google de InmoRed. Conéctate con la cuenta de la empresa.',
  error: 'No se pudo conectar Google Drive. Vuelve a intentarlo.',
};

const ESTADO_LABEL = {
  pendiente: 'Pendiente',
  devuelto: 'Devuelto',
  rechazado: 'Rechazado',
  aprobado: 'Aprobado',
};

export default function Aprobaciones() {
  const router = useRouter();
  const { cargando: cargandoUsuario, sesion, rolNombre } = useUsuarioActual();
  const [solicitudes, setSolicitudes] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [filtro, setFiltro] = useState('pendiente');
  const [drive, setDrive] = useState(null);
  const [conectandoDrive, setConectandoDrive] = useState(false);
  const [historicosPendientes, setHistoricosPendientes] = useState(null);
  const [creandoHistoricos, setCreandoHistoricos] = useState(false);
  const [avanceHistoricos, setAvanceHistoricos] = useState(null); // { creados, errores }

  useEffect(() => {
    if (cargandoUsuario || !sesion || rolNombre !== 'gerente_operaciones') return;
    estadoConexionDrive().then(setDrive);
    crearCarpetasHistoricos({ soloContar: true }).then((r) => setHistoricosPendientes(r.pendientes ?? null));
  }, [cargandoUsuario, sesion, rolNombre]);

  // Crea las carpetas de los históricos que no tienen, de a poco, hasta terminar.
  async function handleCrearCarpetasHistoricos() {
    setCreandoHistoricos(true);
    let creados = 0;
    const errores = [];
    setAvanceHistoricos({ creados, errores });
    for (let vuelta = 0; vuelta < 300; vuelta++) {
      const r = await crearCarpetasHistoricos({ excluir: errores.map((e) => e.id) });
      if (r.error) {
        errores.push({ id: 0, nombre: 'General', error: r.error });
        break;
      }
      creados += r.creados.length;
      errores.push(...r.errores);
      setAvanceHistoricos({ creados, errores: [...errores] });
      setHistoricosPendientes(r.pendientes);
      if (!r.creados.length && !r.errores.length) break;
    }
    setCreandoHistoricos(false);
  }

  async function handleConectarDrive() {
    setConectandoDrive(true);
    const resp = await iniciarConexionDrive();
    if (resp.url) {
      window.location.href = resp.url;
      return;
    }
    setDrive({ ...(drive || {}), error: resp.error });
    setConectandoDrive(false);
  }

  const mensajeDrive = MENSAJES_DRIVE[router.query.drive];

  useEffect(() => {
    if (cargandoUsuario) return;

    if (!sesion) {
      router.replace('/login');
      return;
    }

    if (rolNombre && rolNombre !== 'gerente_operaciones') {
      // No tiene permiso para esta pantalla
      return;
    }

    async function cargar() {
      setCargando(true);
      let query = supabase
        .from('solicitudes_captacion')
        .select(
          `id, estado, fecha_envio, dimensiones, dormitorios, nombre_inmueble,
           tipo_inmueble:tipos_inmueble(nombre),
           tipo_transaccion:tipos_transaccion(nombre),
           propietario:propietarios(nombre),
           asesor:usuarios(nombre, email)`
        )
        .order('fecha_envio', { ascending: false });

      if (filtro !== 'todas') {
        query = query.eq('estado', filtro);
      }

      const { data, error } = await query;
      if (!error) {
        // Marca las que el asesor ya corrigió y reenvió (si la tabla de
        // reenvíos todavía no existe, simplemente no se marca nada).
        const ids = (data || []).map((s) => s.id);
        const { data: reenv } = ids.length
          ? await supabase.from('reenvios_captacion').select('solicitud_id, ronda').in('solicitud_id', ids)
          : { data: [] };
        const rondaPorSolicitud = {};
        (reenv || []).forEach((r) => {
          rondaPorSolicitud[r.solicitud_id] = Math.max(rondaPorSolicitud[r.solicitud_id] || 0, r.ronda);
        });
        setSolicitudes((data || []).map((s) => ({ ...s, rondaReenvio: rondaPorSolicitud[s.id] || null })));
      }
      setCargando(false);
    }

    cargar();
  }, [cargandoUsuario, sesion, rolNombre, filtro, router]);

  if (cargandoUsuario) {
    return (
      <div className="container">
        <p>Cargando...</p>
      </div>
    );
  }

  if (rolNombre && rolNombre !== 'gerente_operaciones') {
    return (
      <div>
        <div className="top-bar">
          <h1>InmoRed</h1>
        </div>
        <div className="container">
          <p>Esta sección es solo para el gerente de operaciones.</p>
          <a href="/inmuebles" className="btn-secondary">
            Volver a inmuebles
          </a>
        </div>
      </div>
    );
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
        <h2>Aprobaciones de captación</h2>

        {mensajeDrive && (
          <div className="success-box" style={{ marginBottom: 16 }}>
            <p style={{ margin: 0 }}>{mensajeDrive}</p>
          </div>
        )}

        {drive && (
          <div className="card" style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <div style={{ flex: 1, minWidth: 200 }}>
              <b style={{ color: '#06416A' }}>Google Drive:</b>{' '}
              {drive.conectado ? (
                <>
                  conectado{drive.cuenta ? ` con ${drive.cuenta}` : ''}
                  {drive.carpetaRaizUrl && (
                    <>
                      {' · '}
                      <a href={drive.carpetaRaizUrl} target="_blank" rel="noreferrer">
                        Abrir Captaciones
                      </a>
                    </>
                  )}
                </>
              ) : (
                'sin conectar (las carpetas de las captaciones no se crean)'
              )}
              {drive.error && <p className="error-text" style={{ margin: '4px 0 0' }}>{drive.error}</p>}
            </div>
            <button
              onClick={handleConectarDrive}
              disabled={conectandoDrive}
              className={drive.conectado ? 'btn-secondary' : undefined}
              style={{ width: 'auto' }}
            >
              {conectandoDrive ? 'Abriendo Google...' : drive.conectado ? 'Reconectar' : 'Conectar Google Drive'}
            </button>
            {drive.conectado && (historicosPendientes > 0 || avanceHistoricos) && (
              <div style={{ flexBasis: '100%' }}>
                {historicosPendientes > 0 && (
                  <button
                    onClick={handleCrearCarpetasHistoricos}
                    disabled={creandoHistoricos}
                    className="btn-secondary"
                    style={{ width: 'auto' }}
                  >
                    {creandoHistoricos
                      ? `Creando carpetas... faltan ${historicosPendientes}`
                      : `Crear carpetas de históricos (${historicosPendientes} sin carpeta)`}
                  </button>
                )}
                {avanceHistoricos && (
                  <p style={{ margin: '6px 0 0' }}>
                    Carpetas creadas: {avanceHistoricos.creados}.
                    {!creandoHistoricos && historicosPendientes === 0 && ' Todos los históricos ya tienen carpeta.'}
                  </p>
                )}
                {avanceHistoricos?.errores.map((e) => (
                  <p key={`${e.id}-${e.error}`} className="error-text" style={{ margin: '4px 0 0' }}>
                    {e.nombre || `Inmueble #${e.id}`}: {e.error}
                  </p>
                ))}
              </div>
            )}
          </div>
        )}

        <div className="chips-scroll" style={{ marginBottom: 16 }}>
          {['pendiente', 'devuelto', 'rechazado', 'aprobado', 'todas'].map((f) => (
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
              {f === 'todas' ? 'Todas' : ESTADO_LABEL[f]}
            </button>
          ))}
        </div>

        {cargando && <p>Cargando...</p>}

        {!cargando && solicitudes.length === 0 && (
          <p>No hay solicitudes en este estado.</p>
        )}

        {solicitudes.map((s) => (
          <a
            key={s.id}
            href={`/aprobaciones/${s.id}`}
            className="card"
            style={{ display: 'block', textDecoration: 'none', color: 'inherit' }}
          >
            <span className="badge">{ESTADO_LABEL[s.estado] || s.estado}</span>
            {s.estado === 'pendiente' && s.rondaReenvio && (
              <span className="badge" style={{ marginLeft: 6, background: '#e1f1e6', color: '#1c6434' }}>
                Corregida · ronda {s.rondaReenvio}
              </span>
            )}
            {s.nombre_inmueble && (
              <p style={{ margin: '8px 0 2px', fontWeight: 700, fontSize: 16,color: '#06416A' }}>
                {s.nombre_inmueble}
              </p>
            )}
            <p style={{ margin: '0 0 4px', fontWeight: 500 }}>
              {s.propietario?.nombre || 'Propietario sin nombre'} —{' '}
              {s.tipo_inmueble?.nombre} en {s.tipo_transaccion?.nombre}
            </p>
            <p style={{ margin: 0, color: '#555', fontSize: 13 }}>
              Asesor: {s.asesor?.nombre || s.asesor?.email} · Enviado:{' '}
              {new Date(s.fecha_envio).toLocaleString('es-BO')}
            </p>
          </a>
        ))}
      </div>
    </div>
  );
}
