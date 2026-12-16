// Cruce requerimientos ↔ inmuebles: tarjetas de coincidencias con su estado
// (Aplica / 10 % arriba / Ofrecido / Le interesa / No le sirve) y botones
// para marcarlas. Se usa en la ficha del inmueble ("Clientes que buscan algo
// así") y en el requerimiento ("Inmuebles para ofrecer").
//
// Las coincidencias se leen de la tabla `coincidencias`; el cálculo (que
// puede usar IA) lo hace /api/coincidencias/calcular en el servidor.
import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabaseClient';

const TIPO_CAMBIO_DEFECTO = 11.9;

const ORDEN_ESTADO = { nueva: 0, le_interesa: 1, ofrecido: 2, no_le_sirve: 3 };

const COLORES = {
  verde: { color: '#1c6434', background: '#e1f1e6' },
  ambar: { color: '#8a5300', background: '#fdf0d5' },
  azul: { color: '#06416a', background: '#e3eef6' },
  gris: { color: '#666', background: '#eee' },
};

export async function cargarTipoCambio() {
  const { data } = await supabase
    .from('configuracion_sistema')
    .select('valor')
    .eq('clave', 'tipo_cambio_bob_usd')
    .maybeSingle();
  const valor = Number(String(data?.valor || '').replace(',', '.'));
  return valor > 0 ? valor : TIPO_CAMBIO_DEFECTO;
}

export function formatearMonto(monto, moneda) {
  if (monto == null || monto === '') return null;
  const numero = Math.round(Number(monto)).toLocaleString('es-BO');
  return `${moneda === 'bob' ? 'Bs' : '$us'} ${numero}`;
}

// "Bs 1.600.000 (≈ $us 134.454)" para montos en bolivianos.
export function montoConEquivalente(monto, moneda, tipoCambio) {
  const texto = formatearMonto(monto, moneda);
  if (!texto) return null;
  if (moneda !== 'bob' || !tipoCambio) return texto;
  return `${texto} (≈ ${formatearMonto(Number(monto) / tipoCambio, 'usd')})`;
}

function fechaCorta(fecha) {
  if (!fecha) return '';
  const d = new Date(fecha);
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function Etiqueta({ c, etiquetaNueva }) {
  let texto;
  let colores;
  if (c.estado === 'ofrecido') {
    texto = `Ofrecido ${fechaCorta(c.fecha_estado)}`;
    colores = COLORES.azul;
  } else if (c.estado === 'le_interesa') {
    texto = 'Le interesa';
    colores = COLORES.verde;
  } else if (c.estado === 'no_le_sirve') {
    texto = 'No le sirve';
    colores = COLORES.gris;
  } else if (c.precio_arriba) {
    texto = '10 % arriba';
    colores = COLORES.ambar;
  } else {
    texto = etiquetaNueva;
    colores = COLORES.verde;
  }
  return (
    <span
      style={{
        ...colores,
        fontSize: 12,
        fontWeight: 600,
        padding: '3px 9px',
        borderRadius: 10,
        whiteSpace: 'nowrap',
      }}
    >
      {texto}
    </span>
  );
}

function BotonesEstado({ c, textos, onCambiar, guardando }) {
  const opciones = [
    { estado: 'ofrecido', texto: textos.ofrecido },
    { estado: 'le_interesa', texto: 'Le interesa' },
    { estado: 'no_le_sirve', texto: textos.descartar },
  ];
  return (
    <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
      {opciones.map((o) => {
        const activo = c.estado === o.estado;
        return (
          <button
            key={o.estado}
            type="button"
            disabled={guardando}
            // Tocar de nuevo el estado marcado lo deja como estaba (nueva).
            onClick={() => onCambiar(c, activo ? 'nueva' : o.estado)}
            className="btn-secondary"
            style={{
              width: 'auto',
              flex: '1 1 auto',
              minWidth: 0,
              whiteSpace: 'nowrap',
              fontSize: 12,
              padding: '7px 6px',
              minHeight: 0,
              background: activo ? '#06416A' : 'white',
              color: activo ? 'white' : '#06416A',
            }}
          >
            {o.texto}
          </button>
        );
      })}
    </div>
  );
}

export function ordenar(lista) {
  return [...lista].sort((a, b) => {
    const porEstado = ORDEN_ESTADO[a.estado] - ORDEN_ESTADO[b.estado];
    if (porEstado !== 0) return porEstado;
    return Number(a.precio_arriba) - Number(b.precio_arriba);
  });
}

export async function marcarEstado(c, estado, usuarioId) {
  const { error } = await supabase
    .from('coincidencias')
    .update({
      estado,
      fecha_estado: estado === 'nueva' ? null : new Date().toISOString(),
      usuario_estado_id: usuarioId || null,
    })
    .eq('id', c.id);
  return !error;
}

export async function recalcularCoincidencias(sesion, cuerpo) {
  try {
    const respuesta = await fetch('/api/coincidencias/calcular', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${sesion?.access_token || ''}`,
      },
      body: JSON.stringify(cuerpo),
    });
    return respuesta.ok;
  } catch (err) {
    return false;
  }
}

function useListaCoincidencias({ cargar, recalcular, usuarioId }) {
  const [lista, setLista] = useState([]);
  const [tipoCambio, setTipoCambio] = useState(TIPO_CAMBIO_DEFECTO);
  const [cargando, setCargando] = useState(true);
  const [actualizando, setActualizando] = useState(false);
  const [guardandoId, setGuardandoId] = useState(null);

  async function refrescar() {
    const datos = await cargar();
    setLista(ordenar(datos));
  }

  useEffect(() => {
    let cancelado = false;
    (async () => {
      setCargando(true);
      const [tc] = await Promise.all([cargarTipoCambio(), refrescar()]);
      if (cancelado) return;
      setTipoCambio(tc);
      setCargando(false);
      if (recalcular) {
        setActualizando(true);
        const ok = await recalcular();
        if (!cancelado && ok) await refrescar();
        if (!cancelado) setActualizando(false);
      }
    })();
    return () => {
      cancelado = true;
    };
  }, []);

  async function cambiarEstado(c, estado) {
    setGuardandoId(c.id);
    const ok = await marcarEstado(c, estado, usuarioId);
    if (ok) {
      setLista((prev) =>
        ordenar(
          prev.map((x) =>
            x.id === c.id ? { ...x, estado, fecha_estado: estado === 'nueva' ? null : new Date().toISOString() } : x
          )
        )
      );
    } else {
      window.alert('No se pudo guardar. Probá de nuevo.');
    }
    setGuardandoId(null);
  }

  return { lista, tipoCambio, cargando, actualizando, guardandoId, cambiarEstado };
}

const estiloTitulo = { margin: 0, fontWeight: 700, fontSize: 15, color: '#06416A' };
const estiloDetalle = { margin: '3px 0 0', color: '#555', fontSize: 13 };
const estiloTarjeta = (c) => ({
  border: '1px solid #dde4ea',
  borderRadius: 10,
  padding: 10,
  marginTop: 8,
  opacity: c.estado === 'no_le_sirve' ? 0.55 : 1,
});

function Cabecera({ titulo, cantidad, actualizando }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}>
      <h3 style={{ color: '#06416A', margin: 0 }}>
        {titulo} ({cantidad})
      </h3>
      {actualizando && <span style={{ fontSize: 12, color: '#888' }}>Actualizando…</span>}
    </div>
  );
}

// Ficha del inmueble: qué requerimientos (clientes) le aplican.
export function ClientesQueBuscan({ inmuebleId, sesion, usuarioId }) {
  const { lista, tipoCambio, cargando, actualizando, guardandoId, cambiarEstado } = useListaCoincidencias({
    usuarioId,
    cargar: async () => {
      const { data } = await supabase
        .from('coincidencias')
        .select(
          `id, estado, precio_arriba, fecha_estado,
           requerimiento:requerimientos(id, nombre_requerimiento, presupuesto_min, presupuesto_max, moneda,
             dormitorios_min, estado, asesor:usuarios(nombre))`
        )
        .eq('inmueble_id', inmuebleId)
        .eq('vigente', true);
      return (data || []).filter((c) => c.requerimiento && c.requerimiento.estado === 'activo');
    },
    recalcular: () => recalcularCoincidencias(sesion, { inmuebleId: Number(inmuebleId) }),
  });

  return (
    <div className="card">
      <Cabecera titulo="Clientes que buscan algo así" cantidad={lista.length} actualizando={actualizando} />
      {cargando && <p style={estiloDetalle}>Cargando...</p>}
      {!cargando && lista.length === 0 && !actualizando && (
        <p style={estiloDetalle}>Por ahora ningún requerimiento activo coincide con este inmueble.</p>
      )}
      {lista.map((c) => {
        const r = c.requerimiento;
        const presupuesto = [
          r.presupuesto_min ? `Desde ${montoConEquivalente(r.presupuesto_min, r.moneda, tipoCambio)}` : null,
          r.presupuesto_max ? `Hasta ${montoConEquivalente(r.presupuesto_max, r.moneda, tipoCambio)}` : null,
        ]
          .filter(Boolean)
          .join(' · ');
        return (
          <div key={c.id} style={estiloTarjeta(c)}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <a href={`/requerimientos/${r.id}`} style={{ ...estiloTitulo, textDecoration: 'none' }}>
                {r.nombre_requerimiento}
              </a>
              <Etiqueta c={c} etiquetaNueva="Aplica" />
            </div>
            <p style={estiloDetalle}>
              {[presupuesto || 'Sin presupuesto', r.dormitorios_min ? `${r.dormitorios_min}+ dorm.` : null]
                .filter(Boolean)
                .join(' · ')}
              {` · Asesor: ${r.asesor?.nombre || '—'}`}
            </p>
            <BotonesEstado
              c={c}
              textos={{ ofrecido: 'Marcar ofrecido', descartar: 'Descartar' }}
              onCambiar={cambiarEstado}
              guardando={guardandoId === c.id}
            />
          </div>
        );
      })}
    </div>
  );
}

// Requerimiento: qué inmuebles (propios y referencias externas) ofrecerle.
export function InmueblesParaOfrecer({ requerimientoId, sesion, usuarioId, recalcularAlAbrir }) {
  const { lista, tipoCambio, cargando, actualizando, guardandoId, cambiarEstado } = useListaCoincidencias({
    usuarioId,
    cargar: async () => {
      const { data } = await supabase
        .from('coincidencias')
        .select(
          `id, estado, precio_arriba, fecha_estado,
           inmueble:inmuebles(id, nombre, ubicacion, precio_venta, moneda_precio, dormitorios, banos, captador:usuarios(nombre, telefono)),
           referencia:referencias_externas(id, ubicacion, descripcion, precio, moneda, dormitorios,
             contacto_nombre, contacto_telefono)`
        )
        .eq('requerimiento_id', requerimientoId)
        .eq('vigente', true);
      return (data || []).filter((c) => c.inmueble || c.referencia);
    },
    recalcular: recalcularAlAbrir
      ? () => recalcularCoincidencias(sesion, { requerimientoId: Number(requerimientoId) })
      : null,
  });

  return (
    <div className="card">
      <Cabecera titulo="Inmuebles para ofrecer" cantidad={lista.length} actualizando={actualizando} />
      {cargando && <p style={estiloDetalle}>Cargando...</p>}
      {!cargando && lista.length === 0 && !actualizando && (
        <p style={estiloDetalle}>Todavía no hay inmuebles que coincidan. Te avisamos apenas aparezca algo.</p>
      )}
      {lista.map((c) => (
        <TarjetaInmuebleOfrecer
          key={c.id}
          c={c}
          tipoCambio={tipoCambio}
          onCambiar={cambiarEstado}
          guardando={guardandoId === c.id}
        />
      ))}
    </div>
  );
}

// Tarjeta de un inmueble (propio o referencia) para ofrecer a un cliente.
// La usan el requerimiento y la página Coincidencias.
export function TarjetaInmuebleOfrecer({ c, tipoCambio, onCambiar, guardando, etiquetaNueva = 'Nuevo' }) {
        const i = c.inmueble;
        const r = c.referencia;
        const titulo = i
          ? `${i.nombre || i.ubicacion || `Inmueble #${i.id}`} (propio)`
          : `${r.ubicacion || r.descripcion?.slice(0, 60) || 'Sin ubicación'} (referencia)`;
        const precio = i
          ? montoConEquivalente(i.precio_venta, i.moneda_precio || 'usd', tipoCambio)
          : montoConEquivalente(r.precio, r.moneda, tipoCambio);
        const ambientes = [
          (i || r).dormitorios ? `${(i || r).dormitorios} dorm.` : null,
          i?.banos ? `${i.banos} baños` : null,
        ];
        const contacto = i
          ? `Asesor: ${i.captador?.nombre || '—'}${i.captador?.telefono ? ` · ${i.captador.telefono}` : ''}`
          : `Contacto: ${r.contacto_nombre || '—'}${r.contacto_telefono ? ` · ${r.contacto_telefono}` : ''}`;
        return (
          <div style={estiloTarjeta(c)}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              {i ? (
                <a href={`/inmuebles/${i.id}`} style={{ ...estiloTitulo, textDecoration: 'none' }}>
                  {titulo}
                </a>
              ) : (
                <a href={`/referencias/${r.id}`} style={{ ...estiloTitulo, textDecoration: 'none' }}>
                  {titulo}
                </a>
              )}
              <Etiqueta c={c} etiquetaNueva={etiquetaNueva} />
            </div>
            <p style={estiloDetalle}>
              {[precio || 'Precio no informado', ...ambientes].filter(Boolean).join(' · ')}
            </p>
            <p style={estiloDetalle}>{contacto}</p>
            <BotonesEstado
              c={c}
              textos={{ ofrecido: 'Ofrecido', descartar: 'No le sirve' }}
              onCambiar={onCambiar}
              guardando={guardando}
            />
          </div>
        );
}
