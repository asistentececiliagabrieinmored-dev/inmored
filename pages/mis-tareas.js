import { useEffect, useState } from 'react';
import { useRouter } from 'next/router';
import { supabase } from '../lib/supabaseClient';
import { useUsuarioActual } from '../lib/useUsuarioActual';
import {
  cargarHistorial,
  cargarNombreAprobadora,
  recorridoSolicitud,
  ultimaObservacion,
  formatearFecha,
} from '../lib/historialCaptacion';
import HistorialRevision, { EtiquetaBandeja } from '../components/HistorialRevision';

// Mis tareas pendientes: las solicitudes de captación del usuario que la
// aprobadora DEVOLVIÓ (para corregir y reenviar), las que están en revisión
// (solo lectura) y las rechazadas (solo se muestra el motivo).

const MOTIVOS_INCOMPLETA = {
  falta_documentacion: 'Faltó documentación',
  propietario_no_firmo: 'El propietario no firmó',
  otra_inmobiliaria: 'La captó otra inmobiliaria',
  precio_fuera_mercado: 'Precio fuera de mercado',
  otro: 'Otro',
};

function Titulo({ s }) {
  return (
    <>
      <p style={{ margin: '8px 0 2px', fontWeight: 700, fontSize: 16, color: '#06416A' }}>
        {s.nombre_inmueble || `Solicitud #${s.id}`}
      </p>
      <p style={{ margin: '0 0 6px', color: '#555', fontSize: 13 }}>
        {s.propietario?.nombre || 'Propietario sin nombre'} — {s.tipo_inmueble?.nombre} en {s.tipo_transaccion?.nombre}
      </p>
    </>
  );
}

// Etiqueta "En bandeja de ..." y botón "Ver detalles" que despliega el
// recorrido completo con los días en cada bandeja.
function Detalles({ s, historial, nombreAsesor, nombreAprobadora, abierta, alternar }) {
  const { bandejaActual } = recorridoSolicitud({
    solicitud: s,
    observaciones: historial.observaciones,
    reenvios: historial.reenvios,
    nombreAsesor,
    nombreAprobadora,
  });
  return (
    <>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', margin: '4px 0 8px' }}>
        <EtiquetaBandeja bandeja={bandejaActual} />
        <button
          type="button"
          onClick={alternar}
          className="btn-secondary"
          style={{ width: 'auto', padding: '4px 12px', fontSize: 13, margin: 0 }}
          aria-expanded={abierta}
        >
          {abierta ? 'Ocultar detalles' : 'Ver detalles'}
        </button>
      </div>
      {abierta && (
        <div style={{ background: '#f6f8fa', borderRadius: 10, padding: '12px 12px 4px', margin: '0 0 10px' }}>
          <HistorialRevision
            solicitud={s}
            observaciones={historial.observaciones}
            reenvios={historial.reenvios}
            nombreAsesor={nombreAsesor}
            nombreAprobadora={nombreAprobadora}
          />
        </div>
      )}
    </>
  );
}

function Seccion({ titulo, children }) {
  return (
    <h3 style={{ color: '#06416A', margin: '22px 0 8px', fontSize: 13, textTransform: 'uppercase', letterSpacing: 0.5 }}>
      {titulo} {children}
    </h3>
  );
}

export default function MisTareas() {
  const router = useRouter();
  const { cargando: cargandoUsuario, sesion, usuario } = useUsuarioActual();
  const [solicitudes, setSolicitudes] = useState([]);
  const [historial, setHistorial] = useState({ observaciones: [], reenvios: [] });
  const [cargando, setCargando] = useState(true);
  const [nombreAprobadora, setNombreAprobadora] = useState('Gerente de operaciones');
  const [abiertas, setAbiertas] = useState({});
  const alternar = (id) => setAbiertas((a) => ({ ...a, [id]: !a[id] }));

  useEffect(() => {
    if (cargandoUsuario) return;
    if (!sesion) {
      router.replace('/login');
      return;
    }
    if (!usuario?.id) {
      setCargando(false);
      return;
    }
    cargar();
  }, [cargandoUsuario, sesion, usuario]);

  async function cargar() {
    setCargando(true);
    const { data } = await supabase
      .from('solicitudes_captacion')
      .select(
        `id, estado, fecha_envio, nombre_inmueble, motivo_rechazo, motivo_cierre,
         tipo_inmueble:tipos_inmueble(nombre),
         tipo_transaccion:tipos_transaccion(nombre),
         propietario:propietarios(nombre)`
      )
      .eq('asesor_id', usuario.id)
      .in('estado', ['devuelto', 'pendiente', 'rechazado'])
      .order('fecha_envio', { ascending: false });
    const lista = data || [];
    setSolicitudes(lista);
    const [hist, aprobadora] = await Promise.all([
      cargarHistorial(lista.map((s) => s.id)),
      cargarNombreAprobadora(),
    ]);
    setHistorial(hist);
    setNombreAprobadora(aprobadora);
    setCargando(false);
  }

  const devueltas = solicitudes.filter((s) => s.estado === 'devuelto');
  const enRevision = solicitudes.filter((s) => s.estado === 'pendiente');
  const rechazadas = solicitudes.filter((s) => s.estado === 'rechazado');

  return (
    <div>
      <div className="top-bar">
        <h1>InmoRed</h1>
        <a href="/inicio" className="logout-link" style={{ color: 'white' }}>
          Volver
        </a>
      </div>

      <div className="container">
        <h2 style={{ marginBottom: 2 }}>Mis tareas pendientes</h2>
        <p style={{ marginTop: 0, color: '#666', fontSize: 14 }}>
          Tus solicitudes de captación que necesitan algo de ti o están esperando revisión.
        </p>

        {cargando && <p>Cargando...</p>}

        {!cargando && !usuario?.id && (
          <p>Tu usuario todavía no está vinculado en la base de datos. Avísale a Romano.</p>
        )}

        {!cargando && usuario?.id && (
          <>
            <Seccion titulo="Para corregir">({devueltas.length})</Seccion>
            {devueltas.length === 0 && (
              <div className="card">
                <p style={{ margin: 0, color: '#555' }}>No tienes captaciones devueltas. ¡Todo al día!</p>
              </div>
            )}
            {devueltas.map((s) => {
              const obs = ultimaObservacion(historial.observaciones, s.id);
              return (
                <div key={s.id} className="card" style={{ borderLeft: '4px solid #b58900' }}>
                  <span className="badge" style={{ background: '#fff0c2', color: '#6b5000' }}>
                    Devuelta para corregir
                  </span>
                  <Titulo s={s} />
                  <Detalles
                    s={s}
                    historial={historial}
                    nombreAsesor={usuario.nombre || 'ti'}
                    nombreAprobadora={nombreAprobadora}
                    abierta={!!abiertas[s.id]}
                    alternar={() => alternar(s.id)}
                  />
                  {obs && (
                    <div style={{ background: '#fff8e5', borderRadius: 10, padding: 10, margin: '6px 0 10px' }}>
                      <div style={{ fontSize: 12, color: '#6b5000', marginBottom: 4 }}>
                        Observación de {obs.gerente?.nombre || 'la aprobadora'} · {formatearFecha(obs.fecha)} · ronda{' '}
                        {obs.ronda}
                      </div>
                      <div style={{ whiteSpace: 'pre-wrap', fontSize: 14 }}>{obs.observacion}</div>
                    </div>
                  )}
                  <a
                    href={`/inmuebles/corregir/${s.id}`}
                    className="btn-secondary"
                    style={{ display: 'block', textAlign: 'center', background: '#06416A', color: 'white' }}
                  >
                    Corregir y reenviar
                  </a>
                </div>
              );
            })}

            <Seccion titulo="En revisión">({enRevision.length})</Seccion>
            {enRevision.length === 0 && (
              <div className="card">
                <p style={{ margin: 0, color: '#555' }}>No tienes solicitudes esperando revisión.</p>
              </div>
            )}
            {enRevision.map((s) => {
              const reenvios = historial.reenvios.filter((r) => r.solicitud_id === s.id);
              const ultimoReenvio = reenvios[reenvios.length - 1];
              return (
                <div key={s.id} className="card">
                  <span className="badge">Esperando aprobación</span>
                  <Titulo s={s} />
                  <p style={{ margin: '0 0 4px', color: '#555', fontSize: 13 }}>
                    {ultimoReenvio
                      ? `Reenviada el ${formatearFecha(ultimoReenvio.fecha)} (ronda ${ultimoReenvio.ronda})`
                      : `Enviada el ${formatearFecha(s.fecha_envio)}`}
                  </p>
                  <Detalles
                    s={s}
                    historial={historial}
                    nombreAsesor={usuario.nombre || 'ti'}
                    nombreAprobadora={nombreAprobadora}
                    abierta={!!abiertas[s.id]}
                    alternar={() => alternar(s.id)}
                  />
                </div>
              );
            })}

            {rechazadas.length > 0 && (
              <>
                <Seccion titulo="Rechazadas">({rechazadas.length})</Seccion>
                {rechazadas.map((s) => (
                  <div key={s.id} className="card">
                    <span className="badge" style={{ background: '#fbe3e1', color: '#b3261e' }}>
                      Rechazada
                    </span>
                    <Titulo s={s} />
                    {s.motivo_cierre && (
                      <p style={{ margin: '0 0 2px', fontSize: 13 }}>
                        <b>{MOTIVOS_INCOMPLETA[s.motivo_cierre] || s.motivo_cierre}</b>
                      </p>
                    )}
                    {s.motivo_rechazo && (
                      <p style={{ margin: 0, fontSize: 13, color: '#555', whiteSpace: 'pre-wrap' }}>
                        {s.motivo_rechazo}
                      </p>
                    )}
                    <div style={{ marginTop: 8 }}>
                      <Detalles
                    s={s}
                    historial={historial}
                    nombreAsesor={usuario.nombre || 'ti'}
                    nombreAprobadora={nombreAprobadora}
                    abierta={!!abiertas[s.id]}
                    alternar={() => alternar(s.id)}
                  />
                    </div>
                  </div>
                ))}
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}
