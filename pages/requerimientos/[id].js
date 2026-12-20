import { useEffect, useState } from 'react';
import { useRouter } from 'next/router';
import { supabase } from '../../lib/supabaseClient';
import { useUsuarioActual } from '../../lib/useUsuarioActual';
import { InmueblesParaOfrecer } from '../../components/Coincidencias';
import { normalizarTelefono } from '../../lib/whatsapp';

export default function EditarRequerimiento() {
  const router = useRouter();
  const { id } = router.query;
  const { cargando: cargandoUsuario, sesion, usuario } = useUsuarioActual();

  const [tiposInmueble, setTiposInmueble] = useState([]);
  const [tiposTransaccion, setTiposTransaccion] = useState([]);
  const [zonas, setZonas] = useState([]);

  const [nombreRequerimiento, setNombreRequerimiento] = useState('');
  const [estado, setEstado] = useState('activo');
  const [clienteTelefono, setClienteTelefono] = useState('');
  const [tipoInmuebleId, setTipoInmuebleId] = useState('');
  const [tipoTransaccionId, setTipoTransaccionId] = useState('');
  const [zonasSeleccionadas, setZonasSeleccionadas] = useState([]);
  const [ubicacionReferencia, setUbicacionReferencia] = useState('');
  const [presupuestoMin, setPresupuestoMin] = useState('');
  const [presupuestoMax, setPresupuestoMax] = useState('');
  const [moneda, setMoneda] = useState('usd');
  const [dormitoriosMin, setDormitoriosMin] = useState('');
  const [descripcion, setDescripcion] = useState('');

  const [cargando, setCargando] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');
  const [exito, setExito] = useState(false);
  const [resultado, setResultado] = useState(null);
  const [fechaUltimoCruce, setFechaUltimoCruce] = useState(null);

  useEffect(() => {
    if (!id || cargandoUsuario) return;
    if (!sesion) {
      router.replace('/login');
      return;
    }
    cargarTodo();
  }, [id, cargandoUsuario, sesion]);

  // "Agregar teléfono" en Coincidencias trae hasta acá con #telefono.
  useEffect(() => {
    if (cargando || window.location.hash !== '#telefono') return;
    const campo = document.getElementById('telefono');
    campo?.scrollIntoView({ block: 'center' });
    campo?.focus({ preventScroll: true });
  }, [cargando]);

  async function cargarTodo() {
    setCargando(true);

    const [{ data: tiposInm }, { data: tiposTrans }, { data: zonasData }, { data: req }, { data: zonasFilas }] =
      await Promise.all([
        supabase.from('tipos_inmueble').select('id, nombre').order('id'),
        supabase.from('tipos_transaccion').select('id, nombre').order('id'),
        supabase.from('zonas').select('id, nombre').order('nombre'),
        supabase.from('requerimientos').select('*').eq('id', id).maybeSingle(),
        supabase.from('requerimiento_zonas').select('zona_id').eq('requerimiento_id', id),
      ]);

    setTiposInmueble(tiposInm || []);
    setTiposTransaccion(tiposTrans || []);
    setZonas(zonasData || []);

    if (req) {
      setNombreRequerimiento(req.nombre_requerimiento || '');
      setClienteTelefono(req.cliente_telefono || '');
      setEstado(req.estado || 'activo');
      setTipoInmuebleId(req.tipo_inmueble_id || '');
      setTipoTransaccionId(req.tipo_transaccion_id || '');
      setUbicacionReferencia(req.ubicacion_referencia || '');
      setPresupuestoMin(req.presupuesto_min || '');
      setPresupuestoMax(req.presupuesto_max || '');
      setMoneda(req.moneda || 'usd');
      setFechaUltimoCruce(req.fecha_ultimo_cruce || null);
      setDormitoriosMin(req.dormitorios_min || '');
      setDescripcion(req.descripcion || '');
    }
    setZonasSeleccionadas((zonasFilas || []).map((z) => z.zona_id));

    setCargando(false);
  }

  function toggleZona(zonaId) {
    setZonasSeleccionadas((prev) => (prev.includes(zonaId) ? prev.filter((z) => z !== zonaId) : [...prev, zonaId]));
  }

  async function handleGuardar(e) {
    e.preventDefault();
    setError('');

    if (!nombreRequerimiento.trim()) {
      setError('Ingresá un nombre para el requerimiento.');
      return;
    }

    if (clienteTelefono.trim() && !normalizarTelefono(clienteTelefono)) {
      setError('El teléfono del cliente no parece válido. Ej: 70012345, o +54... si es de otro país.');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    if (zonasSeleccionadas.length === 0) {
      setError('Marcá al menos una zona (podés marcar varias).');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    setGuardando(true);
    setResultado(null);
    try {
      const { error: errorUpdate } = await supabase
        .from('requerimientos')
        .update({
          nombre_requerimiento: nombreRequerimiento,
          cliente_telefono: clienteTelefono.trim() || null,
          estado,
          tipo_inmueble_id: tipoInmuebleId || null,
          tipo_transaccion_id: tipoTransaccionId || null,
          ubicacion_referencia: ubicacionReferencia || null,
          presupuesto_min: presupuestoMin || null,
          presupuesto_max: presupuestoMax || null,
          moneda,
          dormitorios_min: dormitoriosMin || null,
          descripcion: descripcion || null,
        })
        .eq('id', id);

      if (errorUpdate) throw errorUpdate;

      const { error: errorBorrarZonas } = await supabase
        .from('requerimiento_zonas')
        .delete()
        .eq('requerimiento_id', id);
      if (errorBorrarZonas) throw errorBorrarZonas;

      if (zonasSeleccionadas.length > 0) {
        const { error: errorZonas } = await supabase
          .from('requerimiento_zonas')
          .insert(zonasSeleccionadas.map((zonaId) => ({ requerimiento_id: id, zona_id: zonaId })));
        if (errorZonas) throw errorZonas;
      }

      const { data: sesionActual } = await supabase.auth.getSession();
      const respuesta = await fetch('/api/requerimientos/notificar', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${sesionActual?.session?.access_token || ''}`,
        },
        body: JSON.stringify({ requerimientoId: Number(id) }),
      });
      const datos = await respuesta.json();
      setResultado(datos);
      setFechaUltimoCruce(new Date().toISOString());
      setExito(true);
    } catch (err) {
      setError(err.message || 'Ocurrió un error al guardar los cambios.');
    } finally {
      setGuardando(false);
    }
  }

  if (cargandoUsuario || cargando) {
    return (
      <div className="container">
        <p>Cargando...</p>
      </div>
    );
  }

  if (exito) {
    const totalCoincidencias = (resultado?.inmuebles.length || 0) + (resultado?.referencias.length || 0);

    return (
      <div>
        <div className="top-bar">
          <h1>InmoRed</h1>
        </div>
        <div className="container">
          <div className="success-box">
            <h2>Requerimiento actualizado</h2>
            <p>
              {totalCoincidencias > 0
                ? `Encontramos ${totalCoincidencias} coincidencia(s) con los datos actuales.`
                : 'No hay coincidencias con los datos actuales, pero te vamos a avisar apenas aparezca algo.'}
            </p>
          </div>

          <div style={{ marginTop: 16 }}>
            <InmueblesParaOfrecer
              requerimientoId={id}
              sesion={sesion}
              usuarioId={usuario?.id}
              recalcularAlAbrir={false}
            />
          </div>

          <div style={{ display: 'flex', gap: 8, justifyContent: 'center', marginTop: 16 }}>
            <button onClick={() => setExito(false)} style={{ width: 'auto' }}>
              Seguir editando
            </button>
            <a href="/requerimientos" className="btn-secondary">
              Volver al listado
            </a>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="top-bar">
        <h1>InmoRed</h1>
        <a href="/requerimientos" className="logout-link" style={{ color: 'white' }}>
          Volver
        </a>
      </div>

      <div className="container">
        {estado === 'activo' && (
          <InmueblesParaOfrecer
            key={`ofrecer-${id}`}
            requerimientoId={id}
            sesion={sesion}
            usuarioId={usuario?.id}
            // Se recalcula si pasó más de media hora desde el último cruce.
            recalcularAlAbrir={!fechaUltimoCruce || Date.now() - new Date(fechaUltimoCruce).getTime() > 30 * 60 * 1000}
          />
        )}

        <h2>Editar requerimiento</h2>

        {error && <p className="error-text">{error}</p>}

        <form onSubmit={handleGuardar}>
          <div className="card">
            <div className="form-section">
              <h3>Requerimiento</h3>
              <label>Nombre del requerimiento</label>
              <input
                type="text"
                value={nombreRequerimiento}
                onChange={(e) => setNombreRequerimiento(e.target.value)}
                required
              />

              <label htmlFor="telefono">WhatsApp del cliente (opcional)</label>
              <input
                id="telefono"
                type="tel"
                value={clienteTelefono}
                onChange={(e) => setClienteTelefono(e.target.value)}
                placeholder="Ej: 70012345"
              />
              <p className="solo-lectura-nota" style={{ marginTop: -8, marginBottom: 12 }}>
                Se usa para el botón "Ofrecer por WhatsApp". Si es de otro país, con código: +54...
              </p>

              <label>Estado</label>
              <select value={estado} onChange={(e) => setEstado(e.target.value)}>
                <option value="activo">Activo</option>
                <option value="cerrado">Cerrado</option>
              </select>
            </div>

            <div className="form-section">
              <h3>Qué está buscando</h3>
              <div className="form-row">
                <div>
                  <label>Tipo de inmueble</label>
                  <select value={tipoInmuebleId} onChange={(e) => setTipoInmuebleId(e.target.value)}>
                    <option value="">Cualquiera</option>
                    {tiposInmueble.map((t) => (
                      <option key={t.id} value={t.id}>{t.nombre}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label>Tipo de transacción</label>
                  <select value={tipoTransaccionId} onChange={(e) => setTipoTransaccionId(e.target.value)}>
                    <option value="">Cualquiera</option>
                    {tiposTransaccion.map((t) => (
                      <option key={t.id} value={t.id}>{t.nombre}</option>
                    ))}
                  </select>
                </div>
              </div>

              <label>Zonas aceptadas * (obligatorio: marcá al menos una, podés marcar varias)</label>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
                {zonas.map((z) => (
                  <label
                    key={z.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 4,
                      fontWeight: 400,
                      border: '1px solid #ccc',
                      borderRadius: 6,
                      padding: '4px 8px',
                    }}
                  >
                    <input
                      type="checkbox"
                      style={{ width: 'auto' }}
                      checked={zonasSeleccionadas.includes(z.id)}
                      onChange={() => toggleZona(z.id)}
                    />
                    {z.nombre}
                  </label>
                ))}
              </div>

              <label>Ubicación específica (opcional)</label>
              <input
                type="text"
                value={ubicacionReferencia}
                onChange={(e) => setUbicacionReferencia(e.target.value)}
                placeholder='Ej: "avenida Beni", "9no anillo"'
              />
              <p className="solo-lectura-nota" style={{ marginTop: -8, marginBottom: 12 }}>
                Si lo completás, solo se cruzan inmuebles/referencias cuya ubicación mencione este
                texto (además de las zonas y el presupuesto).
              </p>

              <label>Moneda del presupuesto</label>
              <select value={moneda} onChange={(e) => setMoneda(e.target.value)}>
                <option value="usd">Dólares ($us)</option>
                <option value="bob">Bolivianos (Bs)</option>
              </select>

              <div className="form-row">
                <div>
                  <label>Presupuesto mínimo ({moneda === 'bob' ? 'Bs' : '$us'})</label>
                  <input type="number" value={presupuestoMin} onChange={(e) => setPresupuestoMin(e.target.value)} />
                </div>
                <div>
                  <label>Presupuesto máximo ({moneda === 'bob' ? 'Bs' : '$us'})</label>
                  <input type="number" value={presupuestoMax} onChange={(e) => setPresupuestoMax(e.target.value)} />
                </div>
              </div>

              <label>Dormitorios mínimos</label>
              <input type="number" min="0" value={dormitoriosMin} onChange={(e) => setDormitoriosMin(e.target.value)} />

              <label>Otros detalles</label>
              <textarea
                value={descripcion}
                onChange={(e) => setDescripcion(e.target.value)}
                placeholder="Criterios adicionales..."
              />
            </div>
          </div>

          <button type="submit" className="boton-enviar-fijo" disabled={guardando}>
            {guardando ? 'Guardando...' : 'Guardar cambios y revalidar coincidencias'}
          </button>
        </form>
      </div>
    </div>
  );
}
