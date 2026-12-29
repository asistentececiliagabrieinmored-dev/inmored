import { useEffect, useState } from 'react';
import { useRouter } from 'next/router';
import { supabase } from '../lib/supabaseClient';
import { useUsuarioActual } from '../lib/useUsuarioActual';
import { Etiqueta } from '../components/Coincidencias';
import { necesitaSeguimiento } from '../lib/whatsapp';
import { Icono } from '../components/Conversaciones';
import { PASOS, cargarConversaciones, estaAtrasada, fechaCercana, textoDe } from '../lib/conversaciones';
import estilosConv from '../styles/Conversaciones.module.css';

// Página de Inicio: resumen del día (coincidencias nuevas, aprobaciones
// pendientes, requerimientos activos, inmuebles disponibles), atajos para
// cargar y lo último que apareció en el cruce.
// El gerente ve los números de todo el equipo; cada asesor, los suyos.

const ATAJOS = [
  { texto: '+ Captación', href: '/inmuebles/nueva-solicitud' },
  { texto: '+ Requerimiento', href: '/requerimientos/nueva' },
  { texto: '+ Referencia', href: '/referencias/nueva' },
];

function Tarjeta({ numero, texto, href, color }) {
  return (
    <a
      href={href}
      className="card"
      style={{ display: 'block', margin: 0, textDecoration: 'none', padding: 14 }}
    >
      <div style={{ fontSize: 28, fontWeight: 800, color: color || '#06416A', lineHeight: 1.1 }}>
        {numero == null ? '…' : numero}
      </div>
      <div style={{ fontSize: 13, color: '#555', marginTop: 4 }}>{texto}</div>
    </a>
  );
}

// Conversaciones con el próximo paso para hoy o atrasado. Cada persona ve las
// suyas; Romano y Cecilia, las de todos (lo decide la base de datos).
function ConversacionesDeHoy({ lista, usuarioId }) {
  const atrasadas = lista.filter((c) => estaAtrasada(c)).length;
  return (
    <div className="card" style={{ padding: 14 }}>
      <div className={estilosConv.fila} style={{ marginBottom: 8 }}>
        <h3 className={estilosConv.titulo}>Conversaciones para hoy</h3>
        {atrasadas > 0 && (
          <span style={{ fontSize: 13, fontWeight: 700, color: '#b3261e', whiteSpace: 'nowrap' }}>
            {atrasadas} {atrasadas === 1 ? 'atrasada' : 'atrasadas'}
          </span>
        )}
      </div>
      {lista.length === 0 && <p className={estilosConv.detalle}>No hay pendientes para hoy.</p>}
      {lista.slice(0, 5).map((c) => (
        <a key={c.id} href={`/conversaciones/${c.id}`} className={`${estilosConv.pendiente} ${estaAtrasada(c) ? estilosConv.pasoAtrasado : ''}`}>
          <Icono nombre={c.proximo_paso} tamano={22} />
          <span>
            <b>{c.nombre}</b>
            <small>
              {textoDe(PASOS, c.proximo_paso)}
              {c.responsable_id !== usuarioId && c.responsable?.nombre ? ` · ${c.responsable.nombre}` : ''}
            </small>
          </span>
          <em>{fechaCercana(c.proximo_paso_fecha)}</em>
        </a>
      ))}
      <div className={estilosConv.botones} style={{ marginTop: 8 }}>
        <a href="/conversaciones" className={estilosConv.boton}>
          {lista.length > 5 ? `Ver las ${lista.length}` : 'Ver todas'}
        </a>
        <a href="/conversaciones/nueva" className={`${estilosConv.boton} ${estilosConv.principal}`}>
          + Nueva
        </a>
      </div>
    </div>
  );
}

export default function Inicio() {
  const router = useRouter();
  const { cargando: cargandoUsuario, sesion, usuario, rolNombre } = useUsuarioActual();
  const esGerente = rolNombre === 'gerente_operaciones';

  const [numeros, setNumeros] = useState({});
  const [ultimas, setUltimas] = useState([]);
  const [conversaciones, setConversaciones] = useState(null); // null: cargando o sin activar

  useEffect(() => {
    if (cargandoUsuario) return;
    if (!sesion) {
      router.replace('/login');
      return;
    }
    cargar();
  }, [cargandoUsuario, sesion]);

  async function cargar() {
    cargarConversaciones({ soloHoy: true }).then(({ lista, error }) => setConversaciones(error ? null : lista));

    const mios = !esGerente && usuario?.id;

    let consultaCoincidencias = supabase
      .from('coincidencias')
      .select(
        `id, estado, precio_arriba, fecha_deteccion,
         requerimiento:requerimientos!inner(id, nombre_requerimiento, asesor_id, estado, asesor:usuarios(nombre)),
         inmueble:inmuebles(id, nombre, ubicacion),
         referencia:referencias_externas(id, ubicacion, descripcion)`
      )
      .eq('vigente', true)
      .eq('estado', 'nueva')
      .eq('requerimiento.estado', 'activo')
      .order('fecha_deteccion', { ascending: false });
    if (mios) consultaCoincidencias = consultaCoincidencias.eq('requerimiento.asesor_id', usuario.id);

    // Ofrecidas sin respuesta: se avisa a los DIAS_SEGUIMIENTO días.
    let consultaOfrecidas = supabase
      .from('coincidencias')
      .select('id, estado, fecha_estado, fecha_ultimo_envio, requerimiento:requerimientos!inner(asesor_id, estado)')
      .eq('vigente', true)
      .eq('estado', 'ofrecido')
      .eq('requerimiento.estado', 'activo');
    if (mios) consultaOfrecidas = consultaOfrecidas.eq('requerimiento.asesor_id', usuario.id);

    let consultaRequerimientos = supabase
      .from('requerimientos')
      .select('id', { count: 'exact', head: true })
      .eq('estado', 'activo');
    if (mios) consultaRequerimientos = consultaRequerimientos.eq('asesor_id', usuario.id);

    const [{ data: nuevas }, { count: requerimientosActivos }, { count: disponibles }, pendientes, misSolicitudes, { data: ofrecidas }] = await Promise.all([
      consultaCoincidencias,
      consultaRequerimientos,
      supabase.from('inmuebles').select('id', { count: 'exact', head: true }).eq('estado', 'disponible'),
      esGerente
        ? supabase
            .from('solicitudes_captacion')
            .select('id', { count: 'exact', head: true })
            .eq('estado', 'pendiente')
        : Promise.resolve({ count: null }),
      // Mis tareas: solicitudes propias devueltas o en revisión (también para el gerente).
      usuario?.id
        ? supabase
            .from('solicitudes_captacion')
            .select('id, estado')
            .eq('asesor_id', usuario.id)
            .in('estado', ['devuelto', 'pendiente'])
        : Promise.resolve({ data: [] }),
      consultaOfrecidas,
    ]);
    const propias = misSolicitudes.data || [];

    const nuevasValidas = (nuevas || []).filter((c) => c.inmueble || c.referencia);
    setNumeros({
      nuevas: nuevasValidas.length,
      seguimiento: (ofrecidas || []).filter((c) => necesitaSeguimiento(c)).length,
      requerimientos: requerimientosActivos || 0,
      disponibles: disponibles || 0,
      pendientes: pendientes.count || 0,
      devueltas: propias.filter((s) => s.estado === 'devuelto').length,
      enRevision: propias.filter((s) => s.estado === 'pendiente').length,
    });
    setUltimas(nuevasValidas.slice(0, 5));
  }

  const nombre = (usuario?.nombre || '').split(' ')[0];

  return (
    <div>
      <div className="top-bar">
        <h1>InmoRed</h1>
      </div>

      <div className="container">
        <h2 style={{ marginTop: 0, marginBottom: 2 }}>¡Hola{nombre ? `, ${nombre}` : ''}!</h2>
        <p style={{ marginTop: 0, color: '#666', fontSize: 14 }}>
          Resumen del día{esGerente ? ' de todo el equipo' : ''}.
        </p>

        {numeros.devueltas > 0 && (
          <a
            href="/mis-tareas"
            className="card"
            style={{
              display: 'block',
              textDecoration: 'none',
              background: '#fff6dc',
              borderLeft: '4px solid #b58900',
              padding: 14,
            }}
          >
            <b style={{ color: '#6b5000', fontSize: 15 }}>
              {numeros.devueltas === 1
                ? 'Tienes 1 captación devuelta para corregir'
                : `Tienes ${numeros.devueltas} captaciones devueltas para corregir`}
            </b>
            <div style={{ fontSize: 13, color: '#6b5000', marginTop: 3 }}>
              Mira la observación de la aprobadora, corrige y reenvía →
            </div>
          </a>
        )}

        {conversaciones && <ConversacionesDeHoy lista={conversaciones} usuarioId={usuario?.id} />}

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10 }}>
          <Tarjeta
            numero={numeros.devueltas == null ? null : numeros.devueltas + numeros.enRevision}
            texto={
              numeros.devueltas
                ? `Mis tareas pendientes (${numeros.devueltas} por corregir)`
                : 'Mis tareas pendientes (en revisión)'
            }
            href="/mis-tareas"
            color={numeros.devueltas ? '#8a5300' : undefined}
          />
          <Tarjeta
            numero={numeros.nuevas}
            texto="Coincidencias nuevas por ofrecer"
            href="/coincidencias"
            color="#1c6434"
          />
          <Tarjeta
            numero={numeros.seguimiento}
            texto="Ofertas para dar seguimiento"
            href="/coincidencias?filtro=seguimiento"
            color={numeros.seguimiento ? '#8a5300' : undefined}
          />
          {esGerente && (
            <Tarjeta
              numero={numeros.pendientes}
              texto="Aprobaciones pendientes"
              href="/aprobaciones"
              color={numeros.pendientes ? '#8a5300' : undefined}
            />
          )}
          <Tarjeta numero={numeros.requerimientos} texto="Requerimientos activos" href="/requerimientos" />
          <Tarjeta numero={numeros.disponibles} texto="Inmuebles disponibles" href="/inmuebles" />
        </div>

        <h3 style={{ color: '#06416A', margin: '22px 0 8px', fontSize: 13, textTransform: 'uppercase', letterSpacing: 0.5 }}>
          Atajos
        </h3>
        <div style={{ display: 'flex', gap: 8 }}>
          {ATAJOS.map((a) => (
            <a
              key={a.href}
              href={a.href}
              className="btn-secondary"
              style={{ flex: 1, textAlign: 'center', fontSize: 14, padding: '10px 4px', whiteSpace: 'nowrap' }}
            >
              {a.texto}
            </a>
          ))}
        </div>

        <h3 style={{ color: '#06416A', margin: '22px 0 8px', fontSize: 13, textTransform: 'uppercase', letterSpacing: 0.5 }}>
          Lo último que aplica
        </h3>
        {numeros.nuevas === 0 && (
          <div className="card">
            <p style={{ margin: 0, color: '#555' }}>No hay coincidencias nuevas por ofrecer.</p>
          </div>
        )}
        {ultimas.map((c) => {
          const titulo = c.inmueble
            ? c.inmueble.nombre || c.inmueble.ubicacion || `Inmueble #${c.inmueble.id}`
            : c.referencia.ubicacion || c.referencia.descripcion?.slice(0, 60) || 'Referencia';
          return (
            <a
              key={c.id}
              href={`/requerimientos/${c.requerimiento.id}`}
              className="card"
              style={{ display: 'block', textDecoration: 'none', padding: 12, marginBottom: 8 }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <b style={{ color: '#06416A', fontSize: 15 }}>
                  {titulo}
                  {c.referencia ? ' (ref.)' : ''}
                </b>
                <Etiqueta c={c} etiquetaNueva="Aplica" />
              </div>
              <div style={{ fontSize: 13, color: '#666', marginTop: 3 }}>
                Para: {c.requerimiento.nombre_requerimiento} · {c.requerimiento.asesor?.nombre || '—'}
              </div>
            </a>
          );
        })}
        {numeros.nuevas > ultimas.length && (
          <a href="/coincidencias" className="btn-secondary" style={{ display: 'block', textAlign: 'center' }}>
            Ver todas las coincidencias ({numeros.nuevas})
          </a>
        )}
      </div>
    </div>
  );
}
