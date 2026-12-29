import { useEffect, useState } from 'react';
import { useRouter } from 'next/router';
import { supabase } from '../../lib/supabaseClient';
import { useUsuarioActual } from '../../lib/useUsuarioActual';
import { InmueblesParaOfrecer } from '../../components/Coincidencias';
import { normalizarTelefono } from '../../lib/whatsapp';
import { cargarConversacion, vincularConversacion } from '../../lib/conversaciones';

export default function NuevoRequerimiento() {
  const router = useRouter();
  const { cargando: cargandoUsuario, sesion, usuario } = useUsuarioActual();

  const [tiposInmueble, setTiposInmueble] = useState([]);
  const [tiposTransaccion, setTiposTransaccion] = useState([]);
  const [zonas, setZonas] = useState([]);

  const [nombreRequerimiento, setNombreRequerimiento] = useState('');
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

  // Cuando viene de "Convertir" en una conversación (?conversacion=ID).
  const [conversacion, setConversacion] = useState(null);
  const [avisoVinculo, setAvisoVinculo] = useState('');

  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState('');
  const [exito, setExito] = useState(false);
  const [resultado, setResultado] = useState(null);
  const [requerimientoGuardadoId, setRequerimientoGuardadoId] = useState(null);

  useEffect(() => {
    if (cargandoUsuario) return;
    if (!sesion) {
      router.replace('/login');
      return;
    }
    cargarCatalogos();
  }, [cargandoUsuario, sesion]);

  useEffect(() => {
    if (!router.isReady || !sesion || !router.query.conversacion) return;
    cargarConversacion(router.query.conversacion).then(({ conversacion: c }) => {
      if (!c) return;
      setConversacion(c);
      setNombreRequerimiento(c.nombre);
      setClienteTelefono(c.telefono || '');
      setDescripcion(c.detalle || '');
    });
  }, [router.isReady, sesion]);

  async function cargarCatalogos() {
    const [{ data: tiposInm }, { data: tiposTrans }, { data: zonasData }] = await Promise.all([
      supabase.from('tipos_inmueble').select('id, nombre').order('id'),
      supabase.from('tipos_transaccion').select('id, nombre').order('id'),
      supabase.from('zonas').select('id, nombre').order('nombre'),
    ]);
    setTiposInmueble(tiposInm || []);
    setTiposTransaccion(tiposTrans || []);
    setZonas(zonasData || []);
  }

  function toggleZona(id) {
    setZonasSeleccionadas((prev) => (prev.includes(id) ? prev.filter((z) => z !== id) : [...prev, id]));
  }

  function handleNuevoRegistro() {
    setConversacion(null);
    setAvisoVinculo('');
    setNombreRequerimiento('');
    setClienteTelefono('');
    setTipoInmuebleId('');
    setTipoTransaccionId('');
    setZonasSeleccionadas([]);
    setUbicacionReferencia('');
    setPresupuestoMin('');
    setPresupuestoMax('');
    setMoneda('usd');
    setDormitoriosMin('');
    setDescripcion('');
    setResultado(null);
    setExito(false);
  }

  async function handleSubmit(e) {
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

    setEnviando(true);
    try {
      const { data: requerimiento, error: errorInsert } = await supabase
        .from('requerimientos')
        .insert({
          asesor_id: conversacion?.responsable_id || usuario.id,
          nombre_requerimiento: nombreRequerimiento,
          cliente_telefono: clienteTelefono.trim() || null,
          tipo_inmueble_id: tipoInmuebleId || null,
          tipo_transaccion_id: tipoTransaccionId || null,
          ubicacion_referencia: ubicacionReferencia || null,
          presupuesto_min: presupuestoMin || null,
          presupuesto_max: presupuestoMax || null,
          moneda,
          dormitorios_min: dormitoriosMin || null,
          descripcion: descripcion || null,
        })
        .select()
        .single();

      if (errorInsert) throw errorInsert;

      if (zonasSeleccionadas.length > 0) {
        const { error: errorZonas } = await supabase
          .from('requerimiento_zonas')
          .insert(zonasSeleccionadas.map((zonaId) => ({ requerimiento_id: requerimiento.id, zona_id: zonaId })));
        if (errorZonas) throw errorZonas;
      }

      if (conversacion && !(await vincularConversacion(conversacion.id, { requerimientoId: requerimiento.id }))) {
        setAvisoVinculo('El requerimiento se guardó, pero no quedó unido a la conversación. Avísale a Romano.');
      }

      const { data: sesionActual } = await supabase.auth.getSession();
      const respuesta = await fetch('/api/requerimientos/notificar', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${sesionActual?.session?.access_token || ''}`,
        },
        body: JSON.stringify({ requerimientoId: requerimiento.id }),
      });
      const datos = await respuesta.json();
      setResultado(datos);
      setRequerimientoGuardadoId(requerimiento.id);
      setExito(true);
    } catch (err) {
      setError(err.message || 'Ocurrió un error al guardar el requerimiento.');
    } finally {
      setEnviando(false);
    }
  }

  if (cargandoUsuario) {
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
            <h2>Requerimiento guardado</h2>
            <p>
              {totalCoincidencias > 0
                ? `Encontramos ${totalCoincidencias} coincidencia(s) ahora mismo.`
                : 'No hay coincidencias todavía, pero te vamos a avisar apenas aparezca algo.'}
            </p>
          </div>

          {avisoVinculo && <p className="error-text" role="alert" style={{ marginTop: 12 }}>{avisoVinculo}</p>}
          {conversacion && (
            <a href={`/conversaciones/${conversacion.id}`} className="btn-secondary" style={{ marginTop: 12 }}>
              Volver a la conversación con {conversacion.nombre}
            </a>
          )}

          <div style={{ marginTop: 16 }}>
            <InmueblesParaOfrecer
              requerimientoId={requerimientoGuardadoId}
              sesion={sesion}
              usuarioId={usuario?.id}
              recalcularAlAbrir={false}
            />
          </div>

          <div style={{ display: 'flex', gap: 8, justifyContent: 'center', marginTop: 16 }}>
            <button onClick={handleNuevoRegistro} style={{ width: 'auto' }}>
              Cargar otro requerimiento
            </button>
            <a href="/requerimientos" className="btn-secondary">
              Ver todos los requerimientos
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
        <h2>Nuevo requerimiento</h2>
        <p style={{ color: '#666', fontSize: 13, marginTop: -8 }}>
          Cargá lo que está buscando un cliente puntual. Si aparece un inmueble propio o una
          referencia externa que coincida, te avisamos automáticamente por Telegram (si tenés el
          bot activado).
        </p>

        <form onSubmit={handleSubmit}>
          {error && <p className="error-text">{error}</p>}

          <div className="card">
            <div className="form-section">
              <h3>Requerimiento</h3>
              <label>Nombre del requerimiento (referencia interna, no hace falta que sea el nombre real del cliente)</label>
              <input
                type="text"
                value={nombreRequerimiento}
                onChange={(e) => setNombreRequerimiento(e.target.value)}
                placeholder='Ej: "Cliente A - terreno Doble Vía"'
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

          <button type="submit" className="boton-enviar-fijo" disabled={enviando}>
            {enviando ? 'Guardando...' : 'Guardar requerimiento'}
          </button>
        </form>
      </div>
    </div>
  );
}
