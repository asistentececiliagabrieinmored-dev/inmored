import { useEffect, useState } from 'react';
import { useRouter } from 'next/router';
import { supabase } from '../../lib/supabaseClient';
import { useUsuarioActual } from '../../lib/useUsuarioActual';
import { comprimirImagen } from '../../lib/comprimirImagen';
import { sincronizarCarpetaDrive } from '../../lib/driveCliente';
import { codigoDrive } from '../../lib/codigoDrive';

const BUCKET = 'documentos';
const ESTADOS_COMERCIALIZABLES = ['disponible', 'en_proceso'];

// Estados que se eligen en este formulario y cómo se guardan en la tabla inmuebles
// (que usa disponible / en_proceso / cerrado + resultado_cierre).
const ESTADOS_CARGA = [
  { valor: 'disponible', label: 'Disponible (en carpeta comercial)' },
  { valor: 'en_proceso', label: 'En proceso (captación todavía en proceso)' },
  { valor: 'vendido', label: 'Vendido (la venta se concretó)' },
  { valor: 'alquilado', label: 'Alquilado (alquiler cerrado)' },
  { valor: 'no_disponible', label: 'No disponible (venció el plazo y no se cerró)' },
];

function estadoParaGuardar(estadoForm) {
  if (estadoForm === 'vendido' || estadoForm === 'alquilado') {
    return { estado: 'cerrado', resultado_cierre: 'concretada', motivo_cierre: null };
  }
  if (estadoForm === 'no_disponible') {
    return { estado: 'cerrado', resultado_cierre: 'no_concretada', motivo_cierre: 'vencio_contrato' };
  }
  return { estado: estadoForm, resultado_cierre: null, motivo_cierre: null };
}

function simboloMoneda(moneda) {
  return moneda === 'bob' ? 'Bs' : '$us';
}

function sinAcentos(texto) {
  return (texto || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

export default function CargaHistorica() {
  const router = useRouter();
  const { cargando: cargandoUsuario, sesion, usuario } = useUsuarioActual();

  const [tiposInmueble, setTiposInmueble] = useState([]);
  const [tiposTransaccion, setTiposTransaccion] = useState([]);
  const [zonas, setZonas] = useState([]);
  const [usuarios, setUsuarios] = useState([]);

  // Propietario
  const [propietarioNombre, setPropietarioNombre] = useState('');
  const [propietarioCi, setPropietarioCi] = useState('');
  const [propietarioTelefono, setPropietarioTelefono] = useState('');

  // Inmueble
  const [captadorId, setCaptadorId] = useState('');
  const [nombreInmueble, setNombreInmueble] = useState('');
  const [fechaCaptacion, setFechaCaptacion] = useState('');
  const [tipoInmuebleId, setTipoInmuebleId] = useState('');
  const [tipoTransaccionId, setTipoTransaccionId] = useState('');
  const [zonaId, setZonaId] = useState('');
  const [ubicacion, setUbicacion] = useState('');
  const [dimensiones, setDimensiones] = useState('');
  const [superficieTerreno, setSuperficieTerreno] = useState('');
  const [superficieConstruida, setSuperficieConstruida] = useState('');
  const [dormitorios, setDormitorios] = useState('');
  const [banos, setBanos] = useState('');
  const [garajes, setGarajes] = useState('');
  const [descripcion, setDescripcion] = useState('');
  const [precioVenta, setPrecioVenta] = useState('');
  const [monedaPrecio, setMonedaPrecio] = useState('usd');
  const [tipoCambioOficial, setTipoCambioOficial] = useState(true);
  const [tipoCambioPreferencial, setTipoCambioPreferencial] = useState('');
  const [porcentajeComision, setPorcentajeComision] = useState('');
  const [exclusiva, setExclusiva] = useState(false);
  const [tieneExpensas, setTieneExpensas] = useState(false);
  const [expensasMonto, setExpensasMonto] = useState('');
  const [expensasMoneda, setExpensasMoneda] = useState('bob');
  const [estado, setEstado] = useState('');

  // Cierre (si ya se vendió/alquiló/cerró)
  const [yaCerrado, setYaCerrado] = useState(false);
  const [fechaCierre, setFechaCierre] = useState('');
  const [precioFinal, setPrecioFinal] = useState('');
  const [comisionTotal, setComisionTotal] = useState('');

  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState('');
  const [exito, setExito] = useState(false);
  const [nuevoInmuebleId, setNuevoInmuebleId] = useState(null);
  const [estadoGuardado, setEstadoGuardado] = useState('');
  const [carpetaDrive, setCarpetaDrive] = useState(null); // { url } o { error }

  // Artes / copy post-creación (solo si el inmueble queda comercializable)
  const [tipoArteNuevo, setTipoArteNuevo] = useState('resumen');
  const [artesSubidos, setArtesSubidos] = useState([]);
  const [subiendoArte, setSubiendoArte] = useState(false);
  const [nuevoCopy, setNuevoCopy] = useState('');
  const [copyGuardado, setCopyGuardado] = useState('');
  const [guardandoCopy, setGuardandoCopy] = useState(false);

  useEffect(() => {
    if (cargandoUsuario) return;
    if (!sesion) {
      router.replace('/login');
      return;
    }
    cargarCatalogos();
  }, [cargandoUsuario, sesion]);

  useEffect(() => {
    if (usuario && !captadorId) {
      setCaptadorId(String(usuario.id));
    }
  }, [usuario]);

  async function cargarCatalogos() {
    const { data: tiposInm } = await supabase.from('tipos_inmueble').select('id, nombre').order('id');
    const { data: tiposTrans } = await supabase.from('tipos_transaccion').select('id, nombre').order('id');
    const { data: zonasData } = await supabase.from('zonas').select('id, nombre').order('id');
    const { data: usuariosData } = await supabase
      .from('usuarios')
      .select('id, nombre, rol:roles(nombre)')
      .eq('activo', true)
      .order('nombre');

    setTiposInmueble(tiposInm || []);
    setTiposTransaccion(tiposTrans || []);
    setZonas(zonasData || []);
    setUsuarios(usuariosData || []);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');

    if (!tipoInmuebleId || !tipoTransaccionId) {
      setError('Selecciona al menos el tipo de inmueble y el tipo de transacción.');
      return;
    }
    if (!captadorId) {
      setError('Selecciona quién captó originalmente este inmueble.');
      return;
    }
    if (!estado) {
      setError('Selecciona el estado actual del inmueble.');
      return;
    }
    if (!tipoCambioOficial && !(Number(tipoCambioPreferencial) > 0)) {
      setError('Escribe el tipo de cambio preferencial (Bs por cada dólar).');
      return;
    }
    if (tieneExpensas && !(Number(expensasMonto) > 0)) {
      setError('Escribe el monto de las expensas.');
      return;
    }
    const transaccion = sinAcentos(tiposTransaccion.find((t) => String(t.id) === String(tipoTransaccionId))?.nombre);
    if (estado === 'vendido' && transaccion && !transaccion.includes('venta')) {
      setError('"Vendido" es solo para inmuebles en venta. Revisa el tipo de transacción o el estado.');
      return;
    }
    if (estado === 'alquilado' && transaccion.includes('venta')) {
      setError('"Alquilado" es para alquileres o anticréticos. Revisa el tipo de transacción o el estado.');
      return;
    }
    const conCierre = (estado === 'vendido' || estado === 'alquilado') && yaCerrado;
    const guardado = estadoParaGuardar(estado);

    setEnviando(true);
    try {
      const { data: propietario, error: errorProp } = await supabase
        .from('propietarios')
        .insert({
          nombre: propietarioNombre || 'Propietario no registrado (carga histórica)',
          ci: propietarioCi,
          telefono: propietarioTelefono,
        })
        .select()
        .single();
      if (errorProp) throw errorProp;

      const { data: inmueble, error: errorInm } = await supabase
        .from('inmuebles')
        .insert({
          propietario_id: propietario.id,
          asesor_captador_id: captadorId,
          fecha_creacion: fechaCaptacion || null,
          zona_id: zonaId || null,
          nombre: nombreInmueble,
          ubicacion,
          tipo_inmueble_id: tipoInmuebleId,
          tipo_transaccion_id: tipoTransaccionId,
          dimensiones,
          superficie_terreno_m2: superficieTerreno || null,
          superficie_construida_m2: superficieConstruida || null,
          dormitorios: dormitorios || null,
          banos: banos || null,
          garajes: garajes || null,
          descripcion,
          precio_venta: precioVenta || null,
          moneda_precio: monedaPrecio,
          tipo_cambio_oficial: tipoCambioOficial,
          tipo_cambio_preferencial: tipoCambioOficial ? null : tipoCambioPreferencial,
          porcentaje_comision: porcentajeComision || null,
          exclusiva,
          tiene_expensas: tieneExpensas,
          expensas_monto: tieneExpensas ? expensasMonto : null,
          expensas_moneda: tieneExpensas ? expensasMoneda : null,
          precio_final_venta: conCierre ? precioFinal || null : null,
          estado: guardado.estado,
          resultado_cierre: guardado.resultado_cierre,
          motivo_cierre: guardado.motivo_cierre,
          fecha_cierre_captacion:
            guardado.estado === 'cerrado' ? (conCierre && fechaCierre ? fechaCierre : new Date().toISOString()) : null,
        })
        .select()
        .single();
      if (errorInm) throw errorInm;

      if (conCierre) {
        const { data: cierre, error: errorCierre } = await supabase
          .from('cierres')
          .insert({
            inmueble_id: inmueble.id,
            tipo_transaccion_id: tipoTransaccionId,
            tipo_cierre: 'carga_historica',
            asesor_captador_id: captadorId,
            precio_final: precioFinal || 0,
            comision_total: comisionTotal || 0,
            porcentaje_comision_pactado: porcentajeComision || null,
            fecha_cierre: fechaCierre || null,
          })
          .select()
          .single();
        if (errorCierre) throw errorCierre;

        const { error: errorComision } = await supabase.from('comisiones_detalle').insert({
          cierre_id: cierre.id,
          beneficiario_tipo: 'oficina',
          porcentaje: 100,
          monto: comisionTotal || 0,
        });
        if (errorComision) throw errorComision;
      }

      // Se crea su carpeta en Google Drive automáticamente (los que no están
      // a la venta van a Captaciones / Históricos). Si Drive falla, el
      // inmueble igual queda guardado.
      setCarpetaDrive(await sincronizarCarpetaDrive({ inmuebleId: inmueble.id }));

      setNuevoInmuebleId(inmueble.id);
      setEstadoGuardado(guardado.estado);
      setExito(true);
    } catch (err) {
      setError(err.message || 'Ocurrió un error al guardar el registro histórico.');
    } finally {
      setEnviando(false);
    }
  }

  async function handleSubirArte(archivo) {
    if (!archivo || !nuevoInmuebleId) return;
    setError('');
    setSubiendoArte(true);
    try {
      const file = await comprimirImagen(archivo, 'arte');
      const ruta = `inmuebles/${nuevoInmuebleId}/artes/${tipoArteNuevo}-${Date.now()}-${file.name}`;
      const { error: errorUpload } = await supabase.storage.from(BUCKET).upload(ruta, file);
      if (errorUpload) throw errorUpload;

      const { data: urlPublica } = supabase.storage.from(BUCKET).getPublicUrl(ruta);

      const { error: errorInsert } = await supabase.from('artes_inmueble').insert({
        inmueble_id: nuevoInmuebleId,
        url: urlPublica.publicUrl,
        tipo: tipoArteNuevo,
        autor_id: usuario ? usuario.id : null,
      });
      if (errorInsert) throw errorInsert;

      setArtesSubidos((prev) => [...prev, { url: urlPublica.publicUrl, tipo: tipoArteNuevo }]);
    } catch (err) {
      setError(err.message || 'Error al subir el arte.');
    } finally {
      setSubiendoArte(false);
    }
  }

  async function handleGuardarCopy(e) {
    e.preventDefault();
    if (!nuevoCopy.trim() || !nuevoInmuebleId) return;
    setError('');
    setGuardandoCopy(true);
    try {
      const { error: errorInsert } = await supabase.from('copy_redes').insert({
        inmueble_id: nuevoInmuebleId,
        texto: nuevoCopy,
        autor_id: usuario ? usuario.id : null,
      });
      if (errorInsert) throw errorInsert;

      setCopyGuardado(nuevoCopy);
      // Actualiza el documento "1. Copy" de la carpeta de Drive con el texto nuevo.
      if (carpetaDrive?.url) sincronizarCarpetaDrive({ inmuebleId: nuevoInmuebleId });
      setNuevoCopy('');
    } catch (err) {
      setError(err.message || 'Error al guardar el copy.');
    } finally {
      setGuardandoCopy(false);
    }
  }

  function handleNuevoRegistro() {
    setPropietarioNombre('');
    setPropietarioCi('');
    setPropietarioTelefono('');
    setNombreInmueble('');
    setFechaCaptacion('');
    setTipoInmuebleId('');
    setTipoTransaccionId('');
    setZonaId('');
    setUbicacion('');
    setDimensiones('');
    setSuperficieTerreno('');
    setSuperficieConstruida('');
    setDormitorios('');
    setBanos('');
    setGarajes('');
    setDescripcion('');
    setPrecioVenta('');
    setMonedaPrecio('usd');
    setTipoCambioOficial(true);
    setTipoCambioPreferencial('');
    setPorcentajeComision('');
    setExclusiva(false);
    setTieneExpensas(false);
    setExpensasMonto('');
    setExpensasMoneda('bob');
    setEstado('');
    setYaCerrado(false);
    setFechaCierre('');
    setPrecioFinal('');
    setComisionTotal('');
    setArtesSubidos([]);
    setCopyGuardado('');
    setNuevoCopy('');
    setNuevoInmuebleId(null);
    setExito(false);
    // El captador se mantiene: si estás cargando varios inmuebles seguidos del mismo asesor,
    // no hace falta volver a elegirlo cada vez.
  }

  if (cargandoUsuario) {
    return (
      <div className="container">
        <p>Cargando...</p>
      </div>
    );
  }

  if (exito) {
    const esComercializable = ESTADOS_COMERCIALIZABLES.includes(estadoGuardado);

    return (
      <div>
        <div className="top-bar">
          <h1>InmoRed</h1>
        </div>
        <div className="container">
          <div className="success-box">
            <h2>Registro histórico guardado</h2>
            <p>El inmueble #{nuevoInmuebleId} quedó cargado en el sistema con su información histórica.</p>
            {carpetaDrive?.url && (
              <p>
                Su carpeta en Google Drive es <b>{codigoDrive({ id: nuevoInmuebleId })}</b>.{' '}
                <a href={carpetaDrive.url} target="_blank" rel="noreferrer">
                  Abrir carpeta
                </a>
              </p>
            )}
            {carpetaDrive?.error && (
              <p className="error-text">
                No se pudo crear la carpeta en Google Drive ({carpetaDrive.error}). El inmueble sí quedó guardado.
              </p>
            )}
          </div>

          {esComercializable && (
            <div className="card" style={{ marginTop: 16 }}>
              <h3 style={{ color: '#06416A', marginTop: 0 }}>
                Este inmueble sigue disponible — carga artes y copy
              </h3>
              <p className="solo-lectura-nota">
                Como quedó como "{estadoGuardado === 'disponible' ? 'disponible' : 'en proceso'}",
                conviene dejarlo listo para que cualquier asesor lo pueda consultar y publicar.
              </p>

              {error && <p className="error-text">{error}</p>}

              <div className="form-section">
                <h4 style={{ marginBottom: 8 }}>Artes para redes sociales</h4>
                <div className="galeria">
                  {artesSubidos.map((a, i) => (
                    <div key={i} style={{ textAlign: 'center' }}>
                      <span className="tag-tipo">{a.tipo}</span>
                      <br />
                      <img src={a.url} alt={`Arte ${a.tipo}`} />
                    </div>
                  ))}
                </div>
                <div className="form-row">
                  <div>
                    <label>Tipo de arte</label>
                    <select value={tipoArteNuevo} onChange={(e) => setTipoArteNuevo(e.target.value)}>
                      <option value="resumen">Resumen</option>
                      <option value="apoyo">Apoyo</option>
                    </select>
                  </div>
                  <div className="file-field" style={{ marginTop: 20 }}>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => handleSubirArte(e.target.files[0])}
                      disabled={subiendoArte}
                    />
                    {subiendoArte && <p style={{ fontSize: 12 }}>Subiendo...</p>}
                  </div>
                </div>
              </div>

              <div className="form-section">
                <h4 style={{ marginBottom: 8 }}>Copy para redes sociales</h4>
                {copyGuardado && (
                  <p style={{ whiteSpace: 'pre-wrap', fontSize: 13, color: '#555' }}>
                    Último guardado: {copyGuardado}
                  </p>
                )}
                <form onSubmit={handleGuardarCopy}>
                  <textarea
                    value={nuevoCopy}
                    onChange={(e) => setNuevoCopy(e.target.value)}
                    placeholder="Texto pensado para el cliente..."
                  />
                  <button type="submit" disabled={guardandoCopy} style={{ width: 'auto' }}>
                    {guardandoCopy ? 'Guardando...' : 'Guardar copy'}
                  </button>
                </form>
              </div>
            </div>
          )}

          <div style={{ display: 'flex', gap: 8, justifyContent: 'center', marginTop: 16 }}>
            <button onClick={handleNuevoRegistro} style={{ width: 'auto' }}>
              Cargar otro inmueble histórico
            </button>
            <a href="/inmuebles" className="btn-secondary">
              Ver lista de inmuebles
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
        <a href="/inmuebles" className="logout-link" style={{ color: 'white' }}>
          Volver
        </a>
      </div>

      <div className="container">
        <h2>Cargar inmueble histórico</h2>
        <p style={{ color: '#666', fontSize: 13, marginTop: -8 }}>
          Úsalo para registrar inmuebles que ya existían antes de este sistema —
          hayan sido vendidos/alquilados o sigan disponibles. No pasa por el flujo
          de aprobación, porque ya son captaciones reales del pasado.
        </p>

        <form onSubmit={handleSubmit}>
          {error && <p className="error-text">{error}</p>}

          <div className="card">
            <div className="form-section">
              <h3>Captador</h3>
              <label>¿Quién captó originalmente este inmueble?</label>
              <select value={captadorId} onChange={(e) => setCaptadorId(e.target.value)} required>
                <option value="">Selecciona...</option>
                {usuarios.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.nombre} {u.rol?.nombre ? `(${u.rol.nombre})` : ''}
                  </option>
                ))}
              </select>
              <p className="solo-lectura-nota">
                Puede ser distinto de quien está cargando este registro ahora.
              </p>
            </div>

            <div className="form-section">
              <h3>Datos del propietario</h3>
              <label>Nombre completo (si no lo sabes, déjalo en blanco)</label>
              <input
                type="text"
                value={propietarioNombre}
                onChange={(e) => setPropietarioNombre(e.target.value)}
              />
              <div className="form-row">
                <div>
                  <label>Carnet de identidad</label>
                  <input type="text" value={propietarioCi} onChange={(e) => setPropietarioCi(e.target.value)} />
                </div>
                <div>
                  <label>Teléfono</label>
                  <input type="text" value={propietarioTelefono} onChange={(e) => setPropietarioTelefono(e.target.value)} />
                </div>
              </div>
            </div>

            <div className="form-section">
              <h3>Datos del inmueble</h3>

              <label>Nombre del inmueble (referencia interna, ej: "Casa El Dorado")</label>
              <input
                type="text"
                value={nombreInmueble}
                onChange={(e) => setNombreInmueble(e.target.value)}
                required
              />

              <label>Fecha aproximada de captación original (si la sabes)</label>
              <input type="date" value={fechaCaptacion} onChange={(e) => setFechaCaptacion(e.target.value)} />

              <div className="form-row">
                <div>
                  <label>Tipo de inmueble</label>
                  <select value={tipoInmuebleId} onChange={(e) => setTipoInmuebleId(e.target.value)} required>
                    <option value="">Selecciona...</option>
                    {tiposInmueble.map((t) => (
                      <option key={t.id} value={t.id}>{t.nombre}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label>Tipo de transacción</label>
                  <select value={tipoTransaccionId} onChange={(e) => setTipoTransaccionId(e.target.value)} required>
                    <option value="">Selecciona...</option>
                    {tiposTransaccion.map((t) => (
                      <option key={t.id} value={t.id}>{t.nombre}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="form-row">
                <div>
                  <label>Zona</label>
                  <select value={zonaId} onChange={(e) => setZonaId(e.target.value)}>
                    <option value="">Selecciona...</option>
                    {zonas.map((z) => (
                      <option key={z.id} value={z.id}>{z.nombre}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label>Ubicación (dirección o referencia)</label>
                  <input type="text" value={ubicacion} onChange={(e) => setUbicacion(e.target.value)} />
                </div>
              </div>

              <h4 style={{ margin: '16px 0 4px' }}>Dimensiones</h4>
              <div className="form-row">
                <div>
                  <label>Superficie del terreno (m²)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={superficieTerreno}
                    onChange={(e) => setSuperficieTerreno(e.target.value)}
                  />
                </div>
                <div>
                  <label>Superficie construida (m²)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={superficieConstruida}
                    onChange={(e) => setSuperficieConstruida(e.target.value)}
                  />
                </div>
              </div>

              <div className="form-row">
                <div>
                  <label>Dormitorios</label>
                  <input type="number" min="0" value={dormitorios} onChange={(e) => setDormitorios(e.target.value)} />
                </div>
                <div>
                  <label>Baños</label>
                  <input type="number" min="0" value={banos} onChange={(e) => setBanos(e.target.value)} />
                </div>
              </div>
              <label>Garajes</label>
              <input type="number" min="0" value={garajes} onChange={(e) => setGarajes(e.target.value)} />

              <label>Descripción</label>
              <textarea value={descripcion} onChange={(e) => setDescripcion(e.target.value)} />

              <h4 style={{ margin: '16px 0 4px' }}>Precio</h4>
              <div className="form-row">
                <div>
                  <label>Precio de venta / referencia ({simboloMoneda(monedaPrecio)})</label>
                  <input type="number" value={precioVenta} onChange={(e) => setPrecioVenta(e.target.value)} />
                </div>
                <div>
                  <label>Moneda</label>
                  <select value={monedaPrecio} onChange={(e) => setMonedaPrecio(e.target.value)}>
                    <option value="usd">Dólares (USD)</option>
                    <option value="bob">Bolivianos (BOB)</option>
                  </select>
                </div>
              </div>
              <label>Tipo de cambio</label>
              <select
                value={tipoCambioOficial ? 'oficial' : 'preferencial'}
                onChange={(e) => setTipoCambioOficial(e.target.value === 'oficial')}
              >
                <option value="oficial">Oficial</option>
                <option value="preferencial">Otro tipo de cambio (preferencial)</option>
              </select>
              {!tipoCambioOficial && (
                <>
                  <label>Tipo de cambio preferencial (Bs por cada dólar)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={tipoCambioPreferencial}
                    onChange={(e) => setTipoCambioPreferencial(e.target.value)}
                    placeholder="Ej: 13.50"
                  />
                </>
              )}

              <label>% de comisión pactado</label>
              <input type="number" step="0.01" value={porcentajeComision} onChange={(e) => setPorcentajeComision(e.target.value)} />

              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 400, marginTop: 12 }}>
                <input
                  type="checkbox"
                  style={{ width: 'auto' }}
                  checked={exclusiva}
                  onChange={(e) => setExclusiva(e.target.checked)}
                />
                Tiene exclusiva con InmoRed
              </label>

              <label>¿Tiene expensas?</label>
              <select value={tieneExpensas ? 'si' : 'no'} onChange={(e) => setTieneExpensas(e.target.value === 'si')}>
                <option value="no">No</option>
                <option value="si">Sí</option>
              </select>
              {tieneExpensas && (
                <div className="form-row">
                  <div>
                    <label>Monto de las expensas ({simboloMoneda(expensasMoneda)})</label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={expensasMonto}
                      onChange={(e) => setExpensasMonto(e.target.value)}
                    />
                  </div>
                  <div>
                    <label>Moneda de las expensas</label>
                    <select value={expensasMoneda} onChange={(e) => setExpensasMoneda(e.target.value)}>
                      <option value="bob">Bolivianos (BOB)</option>
                      <option value="usd">Dólares (USD)</option>
                    </select>
                  </div>
                </div>
              )}

              <label>Estado actual del inmueble</label>
              <select value={estado} onChange={(e) => setEstado(e.target.value)} required>
                <option value="">Selecciona...</option>
                {ESTADOS_CARGA.map((s) => (
                  <option key={s.valor} value={s.valor}>{s.label}</option>
                ))}
              </select>
              {ESTADOS_COMERCIALIZABLES.includes(estado) && (
                <p className="solo-lectura-nota">
                  Al guardar, te va a pedir cargar artes y copy, ya que este inmueble sigue
                  siendo comercializable.
                </p>
              )}
            </div>

            {(estado === 'vendido' || estado === 'alquilado') && (
            <div className="form-section">
              <h3>Datos del cierre (opcional)</h3>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 400 }}>
                <input
                  type="checkbox"
                  style={{ width: 'auto' }}
                  checked={yaCerrado}
                  onChange={(e) => setYaCerrado(e.target.checked)}
                />
                Quiero registrar la fecha, el precio final y la comisión de este cierre
              </label>

              {yaCerrado && (
                <div style={{ marginTop: 12 }}>
                  <div className="form-row">
                    <div>
                      <label>Fecha del cierre</label>
                      <input type="date" value={fechaCierre} onChange={(e) => setFechaCierre(e.target.value)} />
                    </div>
                    <div>
                      <label>Precio final de la transacción ({simboloMoneda(monedaPrecio)})</label>
                      <input type="number" value={precioFinal} onChange={(e) => setPrecioFinal(e.target.value)} />
                    </div>
                  </div>
                  <label>Comisión total percibida por la oficina ({simboloMoneda(monedaPrecio)})</label>
                  <input type="number" value={comisionTotal} onChange={(e) => setComisionTotal(e.target.value)} />
                  <p style={{ fontSize: 12, color: '#888' }}>
                    Por simplicidad, este ingreso histórico se registra completo a nombre de
                    la oficina. Si necesitas desglosarlo entre asesores más adelante, se
                    puede ajustar directamente en la base de datos.
                  </p>
                </div>
              )}
            </div>
            )}
          </div>

          <button type="submit" className="boton-enviar-fijo" disabled={enviando}>
            {enviando ? 'Guardando...' : 'Guardar inmueble histórico'}
          </button>
        </form>
      </div>
    </div>
  );
}
