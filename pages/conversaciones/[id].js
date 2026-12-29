import { useEffect, useState } from 'react';
import { useRouter } from 'next/router';
import { supabase } from '../../lib/supabaseClient';
import { useUsuarioActual } from '../../lib/useUsuarioActual';
import { BotonChat, FormularioConversacion, HojaAvance, HojaConvertir, Icono, ProximoPaso } from '../../components/Conversaciones';
import {
  ETAPAS,
  NECESIDADES,
  ORIGENES,
  cargarAvances,
  cargarConversacion,
  fechaCercana,
  mensajeDeError,
  textoAvance,
  textoDe,
} from '../../lib/conversaciones';
import { normalizarTelefono } from '../../lib/whatsapp';
import estilos from '../../styles/Conversaciones.module.css';

const ESTADOS_SOLICITUD = { pendiente: 'En revisión', devuelto: 'Devuelta para corregir', rechazado: 'Rechazada', aprobado: 'Aprobada' };

export default function FichaConversacion() {
  const router = useRouter();
  const { id, editar } = router.query;
  const { cargando: cargandoUsuario, sesion, usuario } = useUsuarioActual();
  const [c, setC] = useState(null);
  const [avances, setAvances] = useState([]);
  const [requerimiento, setRequerimiento] = useState(null);
  const [solicitud, setSolicitud] = useState(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');
  const [hoja, setHoja] = useState(null); // 'avance' | 'escribi' | 'convertir'

  useEffect(() => {
    if (!id || cargandoUsuario) return;
    if (!sesion) {
      router.replace('/login');
      return;
    }
    cargar();
  }, [id, cargandoUsuario, sesion]);

  async function cargar() {
    const { conversacion, error: errorCarga } = await cargarConversacion(id);
    setError(errorCarga ? mensajeDeError(errorCarga) : '');
    setC(conversacion);
    if (conversacion) {
      const [historial, req, nuevas, sol] = await Promise.all([
        cargarAvances(id),
        conversacion.requerimiento_id
          ? supabase.from('requerimientos').select('id, nombre_requerimiento, estado').eq('id', conversacion.requerimiento_id).maybeSingle()
          : { data: null },
        conversacion.requerimiento_id
          ? supabase
              .from('coincidencias')
              .select('id', { count: 'exact', head: true })
              .eq('requerimiento_id', conversacion.requerimiento_id)
              .eq('vigente', true)
              .eq('estado', 'nueva')
          : { count: 0 },
        conversacion.solicitud_id
          ? supabase.from('solicitudes_captacion').select('id, nombre_inmueble, estado').eq('id', conversacion.solicitud_id).maybeSingle()
          : { data: null },
      ]);
      setAvances(historial);
      setRequerimiento(req.data ? { ...req.data, nuevas: nuevas.count || 0 } : null);
      setSolicitud(sol.data);
    }
    setCargando(false);
  }

  const volverAFicha = () => router.replace(`/conversaciones/${id}`, undefined, { shallow: true });
  const indiceEtapa = c ? ETAPAS.findIndex((e) => e.valor === c.etapa) : 0;
  const numero = normalizarTelefono(c?.telefono);
  const puedeConvertir = c && (!c.requerimiento_id || !c.solicitud_id) && c.etapa !== 'cerrado';
  const yaConvertida = c && (c.requerimiento_id || c.solicitud_id);

  return (
    <div>
      <div className="top-bar">
        <h1>InmoRed</h1>
        <a href={editar ? `/conversaciones/${id}` : '/conversaciones'} className="logout-link" style={{ color: 'white' }}>
          Volver
        </a>
      </div>

      <div className="container" style={{ maxWidth: 600 }}>
        {cargando && <p>Cargando...</p>}
        {error && <p className="error-text" role="alert">{error}</p>}
        {!cargando && !error && !c && (
          <div className="card">
            <p style={{ margin: 0 }}>Esta conversación no existe o la atiende otra persona.</p>
          </div>
        )}

        {c && editar && (
          <>
            <h2 style={{ marginTop: 0 }}>Corregir datos</h2>
            <FormularioConversacion
              usuario={usuario}
              conversacion={c}
              onGuardado={async () => {
                // Si pasó a otra persona, puede que ya no la vea.
                const { conversacion } = await cargarConversacion(id);
                if (!conversacion) {
                  router.push('/conversaciones');
                  return;
                }
                await cargar();
                volverAFicha();
              }}
            />
          </>
        )}

        {c && !editar && (
          <>
            <div className={`card ${estilos.bloque}`}>
              <div>
                <div className={estilos.fila}>
                  <h2 style={{ margin: 0, overflowWrap: 'anywhere' }}>{c.nombre}</h2>
                  <a href={`/conversaciones/${c.id}?editar=1`} style={{ fontSize: 14, fontWeight: 700, color: '#06416a', padding: '10px 0' }}>
                    Editar
                  </a>
                </div>
                <p className={estilos.detalle} style={{ fontSize: 14 }}>
                  {c.detalle || textoDe(NECESIDADES, c.necesidad)}
                </p>
                <p className={estilos.detalle} style={{ fontSize: 14 }}>
                  {[c.telefono, textoDe(ORIGENES, c.origen), c.responsable?.nombre].filter(Boolean).join(' · ')}
                </p>
              </div>
              <ol className={estilos.progreso} aria-label="Etapa">
                {ETAPAS.map((e, i) => (
                  <li
                    key={e.valor}
                    aria-current={i === indiceEtapa ? 'step' : undefined}
                    className={`${i <= indiceEtapa ? estilos.hecha : ''} ${i === indiceEtapa ? estilos.actual : ''}`}
                  >
                    {e.texto}
                  </li>
                ))}
              </ol>
              <div className={numero ? estilos.botones : ''}>
                <BotonChat c={c} onEscribir={() => setHoja('escribi')} />
                {numero && (
                  <a href={`tel:+${numero}`} className={estilos.boton}>
                    <Icono nombre="llamar" />
                    Llamar
                  </a>
                )}
              </div>
            </div>

            <div className={`card ${estilos.bloque}`}>
              <h3 className={estilos.titulo}>Próximo paso</h3>
              <ProximoPaso c={c} />
              <button type="button" onClick={() => setHoja('avance')}>
                {c.etapa === 'cerrado' ? 'Volver a abrir' : 'Anotar avance'}
              </button>
            </div>

            {requerimiento && (
              <div className={`card ${estilos.bloque}`}>
                <h3 className={estilos.titulo}>Requerimiento</h3>
                <p className={estilos.detalle} style={{ fontSize: 14 }}>
                  {requerimiento.nombre_requerimiento}
                  {requerimiento.estado === 'cerrado' ? ' · Cerrado' : ''}
                  {requerimiento.nuevas > 0 && (
                    <b style={{ display: 'block', color: '#1c6434' }}>
                      {requerimiento.nuevas} {requerimiento.nuevas === 1 ? 'inmueble nuevo' : 'inmuebles nuevos'} por ofrecer
                    </b>
                  )}
                </p>
                <a href={`/requerimientos/${requerimiento.id}`} className={estilos.boton}>
                  Ver coincidencias
                </a>
              </div>
            )}
            {solicitud && (
              <div className={`card ${estilos.bloque}`}>
                <h3 className={estilos.titulo}>Captación</h3>
                <p className={estilos.detalle} style={{ fontSize: 14 }}>
                  {solicitud.nombre_inmueble || `Solicitud ${solicitud.id}`} · {ESTADOS_SOLICITUD[solicitud.estado] || solicitud.estado}
                </p>
              </div>
            )}
            {puedeConvertir && (
              <div className={`card ${estilos.bloque}`}>
                <h3 className={estilos.titulo}>{yaConvertida ? 'También necesita' : 'Siguiente etapa'}</h3>
                <p className={estilos.detalle} style={{ fontSize: 14 }}>
                  {yaConvertida
                    ? `Si además ${c.requerimiento_id ? 'quiere vender o alquilar el suyo, pásalo a captación' : 'busca un inmueble, pásalo a requerimiento'}.`
                    : 'Cuando tengas claro qué necesita, pásalo a captación o requerimiento.'}
                </p>
                <button type="button" className={estilos.boton} onClick={() => setHoja('convertir')}>
                  Convertir
                </button>
              </div>
            )}

            <div className={`card ${estilos.bloque}`} style={{ gap: 4 }}>
              <h3 className={estilos.titulo}>Historial</h3>
              {avances.map((a) => (
                <div key={a.id} className={estilos.avance}>
                  {textoAvance(a)}
                  <span>
                    {a.usuario?.nombre || 'Sistema'} · {fechaCercana(a.fecha)} · {textoDe(ETAPAS, a.etapa)}
                  </span>
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      {c && (hoja === 'avance' || hoja === 'escribi') && (
        <HojaAvance
          c={c.etapa === 'cerrado' ? { ...c, etapa: 'buscando' } : c}
          accionInicial={hoja === 'escribi' ? 'escribi' : ''}
          onCerrar={() => setHoja(null)}
          onGuardado={() => {
            setHoja(null);
            cargar();
          }}
        />
      )}
      {c && hoja === 'convertir' && <HojaConvertir c={c} onCerrar={() => setHoja(null)} />}
    </div>
  );
}
