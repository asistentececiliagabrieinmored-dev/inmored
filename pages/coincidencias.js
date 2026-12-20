import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/router';
import { supabase } from '../lib/supabaseClient';
import { useUsuarioActual } from '../lib/useUsuarioActual';
import { TarjetaInmuebleOfrecer, cargarTipoCambio, marcarEstado, ordenar, registrarEnvio } from '../components/Coincidencias';
import { necesitaSeguimiento } from '../lib/whatsapp';

// Página "Coincidencias": todo lo que se puede ofrecer, agrupado por cliente
// (requerimiento), con filtros por estado y por asesor.
const FILTROS_ESTADO = [
  { valor: 'nueva', texto: 'Nuevas' },
  { valor: 'seguimiento', texto: 'Dar seguimiento' },
  { valor: 'le_interesa', texto: 'Le interesa' },
  { valor: 'ofrecido', texto: 'Ofrecidas' },
  { valor: 'todas', texto: 'Todas' },
];

function Chip({ activo, onClick, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="btn-secondary"
      style={{
        width: 'auto',
        fontSize: 13,
        padding: '6px 12px',
        borderRadius: 16,
        whiteSpace: 'nowrap',
        background: activo ? '#06416A' : 'white',
        color: activo ? 'white' : '#06416A',
      }}
    >
      {children}
    </button>
  );
}

export default function Coincidencias() {
  const router = useRouter();
  const { cargando: cargandoUsuario, sesion, usuario, rolNombre } = useUsuarioActual();
  const [lista, setLista] = useState([]);
  const [tipoCambio, setTipoCambio] = useState(null);
  const [cargando, setCargando] = useState(true);
  const [filtroEstado, setFiltroEstado] = useState('nueva');
  const [soloMios, setSoloMios] = useState(null); // se decide según el rol
  const [guardandoId, setGuardandoId] = useState(null);

  useEffect(() => {
    if (cargandoUsuario) return;
    if (!sesion) {
      router.replace('/login');
      return;
    }
    // El gerente ve por defecto las de todos; cada asesor, las de sus clientes.
    if (soloMios === null) setSoloMios(rolNombre !== 'gerente_operaciones');
    cargar();
  }, [cargandoUsuario, sesion]);

  async function cargar() {
    setCargando(true);
    const [{ data }, tc] = await Promise.all([
      supabase
        .from('coincidencias')
        .select(
          `id, estado, precio_arriba, fecha_estado, fecha_ultimo_envio, fecha_deteccion,
           requerimiento:requerimientos(id, nombre_requerimiento, asesor_id, estado, cliente_telefono, asesor:usuarios(nombre)),
           inmueble:inmuebles(id, nombre, ubicacion, precio_venta, moneda_precio, dormitorios, banos, captador:usuarios(nombre, telefono), tipo:tipos_inmueble(nombre), transaccion:tipos_transaccion(nombre), zona:zonas(nombre)),
           referencia:referencias_externas(id, ubicacion, descripcion, precio, moneda, dormitorios,
             contacto_nombre, contacto_telefono, tipo:tipos_inmueble(nombre), transaccion:tipos_transaccion(nombre), zona:zonas(nombre))`
        )
        .eq('vigente', true),
      cargarTipoCambio(),
    ]);
    setLista(
      (data || []).filter((c) => c.requerimiento && c.requerimiento.estado === 'activo' && (c.inmueble || c.referencia))
    );
    setTipoCambio(tc);
    setCargando(false);
  }

  async function cambiarEstado(c, estado) {
    setGuardandoId(c.id);
    const ok = await marcarEstado(c, estado, usuario?.id);
    if (ok) {
      setLista((prev) =>
        prev.map((x) =>
          x.id === c.id ? { ...x, estado, fecha_estado: estado === 'nueva' ? null : new Date().toISOString() } : x
        )
      );
    } else {
      window.alert('No se pudo guardar. Probá de nuevo.');
    }
    setGuardandoId(null);
  }

  async function marcarEnviado(c) {
    setGuardandoId(c.id);
    const cambios = await registrarEnvio(c, usuario?.id);
    if (cambios) setLista((prev) => prev.map((x) => (x.id === c.id ? { ...x, ...cambios } : x)));
    else window.alert('No se pudo guardar. Probá de nuevo.');
    setGuardandoId(null);
    return Boolean(cambios);
  }

  // Los avisos de Inicio llegan con ?filtro=seguimiento.
  useEffect(() => {
    if (FILTROS_ESTADO.some((f) => f.valor === router.query.filtro)) setFiltroEstado(router.query.filtro);
  }, [router.query.filtro]);

  const pasaFiltro = (c, filtro) =>
    filtro === 'todas' || (filtro === 'seguimiento' ? necesitaSeguimiento(c) : c.estado === filtro);

  const delAsesor = useMemo(
    () => lista.filter((c) => !soloMios || c.requerimiento.asesor_id === usuario?.id),
    [lista, soloMios, usuario]
  );
  const contarEstado = (estado) => delAsesor.filter((c) => pasaFiltro(c, estado)).length;
  const visibles = delAsesor.filter((c) => pasaFiltro(c, filtroEstado));

  // Agrupa por requerimiento; primero los clientes con más coincidencias nuevas.
  const grupos = useMemo(() => {
    const mapa = new Map();
    visibles.forEach((c) => {
      const id = c.requerimiento.id;
      if (!mapa.has(id)) mapa.set(id, { requerimiento: c.requerimiento, items: [] });
      mapa.get(id).items.push(c);
    });
    return [...mapa.values()]
      .map((g) => ({ ...g, items: ordenar(g.items) }))
      .sort((a, b) => {
        const nuevas = (g) => g.items.filter((c) => c.estado === 'nueva').length;
        return nuevas(b) - nuevas(a) || a.requerimiento.nombre_requerimiento.localeCompare(b.requerimiento.nombre_requerimiento);
      });
  }, [visibles]);

  return (
    <div>
      <div className="top-bar">
        <h1>InmoRed</h1>
        <a href="/inicio" className="logout-link" style={{ color: 'white' }}>
          Inicio
        </a>
      </div>

      <div className="container">
        <h2 style={{ marginTop: 0, marginBottom: 4 }}>Coincidencias</h2>
        <p style={{ marginTop: 0, color: '#666', fontSize: 14 }}>Todo lo que se puede ofrecer, por cliente.</p>

        <div className="chips-scroll" style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
          {FILTROS_ESTADO.map((f) => (
            <Chip key={f.valor} activo={filtroEstado === f.valor} onClick={() => setFiltroEstado(f.valor)}>
              {f.texto}
              {f.valor !== 'todas' ? ` (${contarEstado(f.valor)})` : ''}
            </Chip>
          ))}
        </div>
        <div style={{ display: 'flex', gap: 6, marginBottom: 16 }}>
          <Chip activo={soloMios === true} onClick={() => setSoloMios(true)}>
            Mis clientes
          </Chip>
          <Chip activo={soloMios === false} onClick={() => setSoloMios(false)}>
            Todos los asesores
          </Chip>
        </div>

        {cargando && <p>Cargando...</p>}
        {!cargando && grupos.length === 0 && (
          <div className="card">
            <p style={{ margin: 0, color: '#555' }}>
              {filtroEstado === 'nueva'
                ? 'No hay coincidencias nuevas por ofrecer. Te avisamos apenas aparezca algo.'
                : filtroEstado === 'seguimiento'
                ? 'No hay clientes esperando seguimiento.'
                : 'No hay coincidencias con este filtro.'}
            </p>
          </div>
        )}

        {grupos.map((g) => (
          <div key={g.requerimiento.id} className="card">
            <a
              href={`/requerimientos/${g.requerimiento.id}`}
              style={{ textDecoration: 'none', fontWeight: 700, fontSize: 16, color: '#06416A' }}
            >
              {g.requerimiento.nombre_requerimiento}
            </a>
            <p style={{ margin: '2px 0 0', color: '#888', fontSize: 12 }}>
              Asesor: {g.requerimiento.asesor?.nombre || '—'} · {g.items.length}{' '}
              {g.items.length === 1 ? 'inmueble' : 'inmuebles'}
            </p>
            {g.items.map((c) => (
              <TarjetaInmuebleOfrecer
                key={c.id}
                c={c}
                tipoCambio={tipoCambio}
                onCambiar={cambiarEstado}
                onEnviado={marcarEnviado}
                guardando={guardandoId === c.id}
                etiquetaNueva="Aplica"
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
