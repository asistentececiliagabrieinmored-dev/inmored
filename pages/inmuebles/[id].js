import { useEffect, useState } from 'react';
import { useRouter } from 'next/router';
import { supabase } from '../../lib/supabaseClient';
import { useUsuarioActual } from '../../lib/useUsuarioActual';
import { sincronizarCarpetaDrive } from '../../lib/driveCliente';
import { codigoDrive } from '../../lib/codigoDrive';
import { comprimirImagen } from '../../lib/comprimirImagen';
import { ClientesQueBuscan } from '../../components/Coincidencias';

const ESTADOS_INMUEBLE = [
  { valor: 'disponible', label: 'Disponible' },
  { valor: 'en_proceso', label: 'En proceso' },
  { valor: 'cerrado', label: 'Cerrado' },
];

// Motivos cuando se captó pero no se concretó la operación
// (la carpeta de Drive pasa a Captaciones / Cerradas / No vendidas).
const MOTIVOS_NO_CONCRETADA = [
  { valor: 'vencio_contrato', label: 'Venció el contrato de captación' },
  { valor: 'propietario_retiro', label: 'El propietario la retiró' },
  { valor: 'vendio_por_su_cuenta', label: 'El propietario la vendió/alquiló por su cuenta' },
  { valor: 'otra_inmobiliaria', label: 'La cerró otra inmobiliaria' },
  { valor: 'otro', label: 'Otro' },
];

const BUCKET = 'documentos';

export default function DetalleInmueble() {
  const router = useRouter();
  const { id } = router.query;
  // /inmuebles/ID?ver=1 → solo lectura (ícono de ojo del listado).
  const soloLectura = router.query.ver === '1';
  const { cargando: cargandoUsuario, sesion, usuario, rolNombre } = useUsuarioActual();

  const [inmueble, setInmueble] = useState(null);
  const [zonas, setZonas] = useState([]);
  const [fotos, setFotos] = useState([]);
  const [artes, setArtes] = useState([]);
  const [copys, setCopys] = useState([]);
  const [cargando, setCargando] = useState(true);

  // Formulario de datos
  const [zonaId, setZonaId] = useState('');
  const [nombre, setNombre] = useState('');
  const [ubicacion, setUbicacion] = useState('');
  const [latitud, setLatitud] = useState('');
  const [longitud, setLongitud] = useState('');
  const [precioVenta, setPrecioVenta] = useState('');
  const [porcentajeComision, setPorcentajeComision] = useState('');

  // Estado / cierre de la captación
  const [estadoNuevo, setEstadoNuevo] = useState('');
  const [resultadoCierre, setResultadoCierre] = useState('');
  const [motivoCierre, setMotivoCierre] = useState('');
  const [notaCierre, setNotaCierre] = useState('');
  const [guardandoEstado, setGuardandoEstado] = useState(false);
  const [sincronizandoDrive, setSincronizandoDrive] = useState(false);

  const [nuevoCopy, setNuevoCopy] = useState('');
  const [tipoArteNuevo, setTipoArteNuevo] = useState('resumen');

  const [guardandoDatos, setGuardandoDatos] = useState(false);
  const [subiendoFoto, setSubiendoFoto] = useState(false);
  const [subiendoArte, setSubiendoArte] = useState(false);
  const [guardandoCopy, setGuardandoCopy] = useState(false);
  const [mensaje, setMensaje] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!id || cargandoUsuario) return;
    if (!sesion) {
      router.replace('/login');
      return;
    }
    cargarTodo();
  }, [id, cargandoUsuario, sesion]);

  async function cargarTodo() {
    setCargando(true);

    const { data: inm } = await supabase
      .from('inmuebles')
      .select(
        `id, solicitud_id, nombre, ubicacion, latitud, longitud, precio_venta, porcentaje_comision, estado,
         zona_id, dimensiones, dormitorios, banos, garajes, descripcion,
         moneda_precio, tipo_cambio_oficial, tipo_cambio_preferencial, exclusiva,
         superficie_terreno_m2, superficie_construida_m2, tiene_expensas, expensas_monto, expensas_moneda,
         carpeta_drive_url, resultado_cierre, motivo_cierre, nota_cierre,
         tipo_inmueble:tipos_inmueble(nombre),
         tipo_transaccion:tipos_transaccion(nombre),
         propietario:propietarios(nombre, telefono),
         captador:usuarios(nombre, email)`
      )
      .eq('id', id)
      .maybeSingle();

    const { data: zonasData } = await supabase.from('zonas').select('id, nombre').order('id');
    const { data: fotosData } = await supabase
      .from('fotografias_inmueble')
      .select('id, url, orden')
      .eq('inmueble_id', id)
      .order('orden');
    const { data: artesData } = await supabase
      .from('artes_inmueble')
      .select('id, url, tipo, fecha_carga')
      .eq('inmueble_id', id)
      .order('fecha_carga', { ascending: false });
    const { data: copysData } = await supabase
      .from('copy_redes')
      .select('id, texto, fecha_carga')
      .eq('inmueble_id', id)
      .order('fecha_carga', { ascending: false });

    setInmueble(inm);
    setZonas(zonasData || []);
    setFotos(fotosData || []);
    setArtes(artesData || []);
    setCopys(copysData || []);

    if (inm) {
      setZonaId(inm.zona_id || '');
      setNombre(inm.nombre || '');
      setUbicacion(inm.ubicacion || '');
      setLatitud(inm.latitud || '');
      setLongitud(inm.longitud || '');
      setPrecioVenta(inm.precio_venta || '');
      setPorcentajeComision(inm.porcentaje_comision || '');
      setEstadoNuevo(inm.estado === 'historico' ? '' : inm.estado || '');
      setResultadoCierre(inm.resultado_cierre || '');
      setMotivoCierre(inm.motivo_cierre || '');
      setNotaCierre(inm.nota_cierre || '');
    }

    setCargando(false);
  }

  async function handleGuardarDatos(e) {
    e.preventDefault();
    setError('');
    setMensaje('');
    setGuardandoDatos(true);
    try {
      const { error: errorUpdate } = await supabase
        .from('inmuebles')
        .update({
          zona_id: zonaId || null,
          nombre,
          ubicacion,
          latitud: latitud || null,
          longitud: longitud || null,
          precio_venta: precioVenta || null,
          porcentaje_comision: porcentajeComision || null,
        })
        .eq('id', id);

      if (errorUpdate) throw errorUpdate;
      setMensaje('Datos del inmueble actualizados.');
      cargarTodo();
    } catch (err) {
      setError(err.message || 'Error al guardar los datos.');
    } finally {
      setGuardandoDatos(false);
    }
  }

  async function handleCarpetaDrive() {
    setError('');
    setMensaje('');
    setSincronizandoDrive(true);
    const drive = await sincronizarCarpetaDrive({ inmuebleId: id });
    setSincronizandoDrive(false);
    if (drive.error) {
      setError(`Google Drive: ${drive.error}`);
      return;
    }
    setMensaje(drive.creada ? 'Carpeta de Google Drive creada.' : 'Carpeta de Google Drive actualizada.');
    cargarTodo();
  }

  async function handleGuardarEstado(e) {
    e.preventDefault();
    setError('');
    setMensaje('');
    if (!estadoNuevo) {
      setError('Elige el estado.');
      return;
    }
    const cerrado = estadoNuevo === 'cerrado';
    if (cerrado && !resultadoCierre) {
      setError('Indica si la operación se concretó o no.');
      return;
    }
    if (cerrado && resultadoCierre === 'no_concretada' && !motivoCierre) {
      setError('Elige el motivo por el que no se concretó.');
      return;
    }
    setGuardandoEstado(true);
    try {
      const { error: errorUpdate } = await supabase
        .from('inmuebles')
        .update({
          estado: estadoNuevo,
          resultado_cierre: cerrado ? resultadoCierre : null,
          motivo_cierre: cerrado && resultadoCierre === 'no_concretada' ? motivoCierre : null,
          nota_cierre: cerrado ? notaCierre || null : null,
          fecha_cierre_captacion: cerrado ? new Date().toISOString() : null,
        })
        .eq('id', id);
      if (errorUpdate) throw errorUpdate;

      // Mueve la carpeta de Drive a donde corresponde según el nuevo estado.
      // Un histórico sin carpeta: se le crea ahora.
      let aviso = '';
      const crearCarpetaHistorico = !inmueble.solicitud_id;
      if (inmueble.carpeta_drive_url || crearCarpetaHistorico) {
        const drive = await sincronizarCarpetaDrive({ inmuebleId: id });
        if (drive.error) aviso = ` Aviso: no se pudo mover la carpeta de Google Drive (${drive.error}).`;
      }
      setMensaje('Estado actualizado.' + aviso);
      cargarTodo();
    } catch (err) {
      setError(err.message || 'Error al cambiar el estado.');
    } finally {
      setGuardandoEstado(false);
    }
  }

  async function handleSubirFoto(archivo) {
    if (!archivo) return;
    setError('');
    setSubiendoFoto(true);
    try {
      const file = await comprimirImagen(archivo, 'foto');
      const ruta = `inmuebles/${id}/fotos/${Date.now()}-${file.name}`;
      const { error: errorUpload } = await supabase.storage.from(BUCKET).upload(ruta, file);
      if (errorUpload) throw errorUpload;

      const { data: urlPublica } = supabase.storage.from(BUCKET).getPublicUrl(ruta);

      const { error: errorInsert } = await supabase.from('fotografias_inmueble').insert({
        inmueble_id: id,
        url: urlPublica.publicUrl,
        orden: fotos.length,
      });
      if (errorInsert) throw errorInsert;

      cargarTodo();
    } catch (err) {
      setError(err.message || 'Error al subir la fotografía.');
    } finally {
      setSubiendoFoto(false);
    }
  }

  async function handleSubirArte(archivo) {
    if (!archivo) return;
    setError('');
    setSubiendoArte(true);
    try {
      const file = await comprimirImagen(archivo, 'arte');
      const ruta = `inmuebles/${id}/artes/${tipoArteNuevo}-${Date.now()}-${file.name}`;
      const { error: errorUpload } = await supabase.storage.from(BUCKET).upload(ruta, file);
      if (errorUpload) throw errorUpload;

      const { data: urlPublica } = supabase.storage.from(BUCKET).getPublicUrl(ruta);

      const { error: errorInsert } = await supabase.from('artes_inmueble').insert({
        inmueble_id: id,
        url: urlPublica.publicUrl,
        tipo: tipoArteNuevo,
        autor_id: usuario ? usuario.id : null,
      });
      if (errorInsert) throw errorInsert;

      cargarTodo();
    } catch (err) {
      setError(err.message || 'Error al subir el arte.');
    } finally {
      setSubiendoArte(false);
    }
  }

  async function handleGuardarCopy(e) {
    e.preventDefault();
    if (!nuevoCopy.trim()) return;
    setError('');
    setGuardandoCopy(true);
    try {
      const { error: errorInsert } = await supabase.from('copy_redes').insert({
        inmueble_id: id,
        texto: nuevoCopy,
        autor_id: usuario ? usuario.id : null,
      });
      if (errorInsert) throw errorInsert;

      setNuevoCopy('');
      cargarTodo();
    } catch (err) {
      setError(err.message || 'Error al guardar el copy.');
    } finally {
      setGuardandoCopy(false);
    }
  }

  if (cargandoUsuario || cargando) {
    return (
      <div className="container">
        <p>Cargando...</p>
      </div>
    );
  }

  if (!inmueble) {
    return (
      <div className="container">
        <p>No se encontró el inmueble.</p>
        <a href="/inmuebles" className="btn-secondary">Volver</a>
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
        <h2 style={{ marginBottom: 0 }}>{inmueble.nombre || 'Sin nombre registrado'}</h2>
        <p style={{ margin: '2px 0 8px', color: '#555' }}>
          {inmueble.tipo_inmueble?.nombre} en {inmueble.tipo_transaccion?.nombre} — #{inmueble.id}
        </p>
        <span className="badge">{inmueble.estado}</span>

        {soloLectura && (
          <p className="solo-lectura-nota" style={{ marginTop: 12 }}>
            Estás viendo este inmueble en modo solo lectura.{' '}
            <a href={`/inmuebles/${id}`}>Ir a editar</a>
          </p>
        )}

        {mensaje && (
          <div className="success-box" style={{ margin: '16px 0' }}>
            <p style={{ margin: 0 }}>{mensaje}</p>
          </div>
        )}
        {error && <p className="error-text">{error}</p>}

        {/* DATOS GENERALES */}
        <div className="card" style={{ marginTop: 16 }}>
          <div className="form-section">
            <h3>Resumen</h3>
            <p><b>Propietario:</b> {inmueble.propietario?.nombre}</p>
            <p><b>Captador:</b> {inmueble.captador?.nombre || inmueble.captador?.email || '—'}</p>
            <p>
              <b>Terreno:</b> {inmueble.superficie_terreno_m2 != null ? `${Number(inmueble.superficie_terreno_m2).toLocaleString()} m²` : '—'} ·{' '}
              <b>Construcción:</b> {inmueble.superficie_construida_m2 != null ? `${Number(inmueble.superficie_construida_m2).toLocaleString()} m²` : '—'}
            </p>
            {inmueble.dimensiones && <p><b>Otras medidas:</b> {inmueble.dimensiones}</p>}
            <p>
              <b>Exclusiva:</b> {inmueble.exclusiva ? 'Sí' : 'No'} ·{' '}
              <b>Tipo de cambio:</b>{' '}
              {inmueble.tipo_cambio_oficial === false && inmueble.tipo_cambio_preferencial
                ? `Preferencial (${inmueble.tipo_cambio_preferencial} Bs/$us)`
                : 'Oficial'}
            </p>
            <p>
              <b>Expensas:</b>{' '}
              {inmueble.tiene_expensas
                ? `${inmueble.expensas_moneda === 'usd' ? '$us' : 'Bs'} ${Number(inmueble.expensas_monto || 0).toLocaleString()}`
                : 'No'}
            </p>
            <p>
              <b>Dormitorios:</b> {inmueble.dormitorios ?? '—'} ·{' '}
              <b>Baños:</b> {inmueble.banos ?? '—'} ·{' '}
              <b>Garajes:</b> {inmueble.garajes ?? '—'}
            </p>
            <p><b>Descripción:</b> {inmueble.descripcion || '—'}</p>
            {soloLectura && (
              <>
                <p><b>Zona:</b> {zonas.find((z) => String(z.id) === String(inmueble.zona_id))?.nombre || '—'}</p>
                <p><b>Ubicación:</b> {inmueble.ubicacion || '—'}</p>
                <p>
                  <b>Precio:</b>{' '}
                  {inmueble.precio_venta
                    ? `${inmueble.moneda_precio === 'bob' ? 'Bs' : '$us'} ${Number(inmueble.precio_venta).toLocaleString()}`
                    : '—'}{' '}
                  · <b>Comisión:</b> {inmueble.porcentaje_comision != null ? `${inmueble.porcentaje_comision} %` : '—'}
                </p>
              </>
            )}
            <p>
              <b>Carpeta de Drive:</b>{' '}
              {inmueble.carpeta_drive_url ? (
                <>
                  <b style={{ marginRight: 8 }}>{codigoDrive(inmueble)}</b>
                  <a href={inmueble.carpeta_drive_url} target="_blank" rel="noreferrer" style={{ marginRight: 8 }}>
                    Abrir carpeta
                  </a>
                </>
              ) : (
                !inmueble.solicitud_id && <span style={{ color: '#888' }}>sin carpeta todavía (se crea sola al cambiar el estado)</span>
              )}
              {!soloLectura && (inmueble.solicitud_id || inmueble.carpeta_drive_url) && (
              <button
                onClick={handleCarpetaDrive}
                disabled={sincronizandoDrive}
                className="btn-secondary"
                style={{ width: 'auto', padding: '4px 10px' }}
              >
                {sincronizandoDrive
                  ? 'Procesando...'
                  : inmueble.carpeta_drive_url
                  ? 'Actualizar nombre y ubicación'
                  : 'Crear carpeta en Drive'}
              </button>
              )}
            </p>
          </div>
        </div>

        {/* CRUCE: requerimientos activos a los que les aplica este inmueble */}
        <ClientesQueBuscan key={id} inmuebleId={id} sesion={sesion} usuarioId={usuario?.id} />

        {/* ESTADO DE LA CAPTACIÓN (solo gerente) */}
        {!soloLectura && rolNombre === 'gerente_operaciones' && (
          <div className="card">
            <h3 style={{ color: '#06416A', marginTop: 0 }}>Estado de la captación</h3>
            <form onSubmit={handleGuardarEstado}>
              <label>Estado</label>
              <select value={estadoNuevo} onChange={(e) => setEstadoNuevo(e.target.value)}>
                <option value="">Selecciona...</option>
                {ESTADOS_INMUEBLE.map((s) => (
                  <option key={s.valor} value={s.valor}>{s.label}</option>
                ))}
              </select>

              {estadoNuevo === 'cerrado' && (
                <>
                  <label>¿Se concretó la operación?</label>
                  <select value={resultadoCierre} onChange={(e) => setResultadoCierre(e.target.value)}>
                    <option value="">Selecciona...</option>
                    <option value="concretada">Sí, se vendió / alquiló / anticretizó</option>
                    <option value="no_concretada">No, se captó pero no se concretó</option>
                  </select>

                  {resultadoCierre === 'no_concretada' && (
                    <>
                      <label>Motivo</label>
                      <select value={motivoCierre} onChange={(e) => setMotivoCierre(e.target.value)}>
                        <option value="">Selecciona...</option>
                        {MOTIVOS_NO_CONCRETADA.map((m) => (
                          <option key={m.valor} value={m.valor}>{m.label}</option>
                        ))}
                      </select>
                    </>
                  )}

                  <label>Nota (opcional)</label>
                  <textarea value={notaCierre} onChange={(e) => setNotaCierre(e.target.value)} />
                </>
              )}

              <button type="submit" disabled={guardandoEstado}>
                {guardandoEstado ? 'Guardando...' : 'Guardar estado'}
              </button>
            </form>
          </div>
        )}

        {/* ZONA, UBICACIÓN, PRECIO */}
        {!soloLectura && (
        <div className="card">
          <h3 style={{ color: '#06416A', marginTop: 0 }}>Zona, ubicación y precio</h3>
          <form onSubmit={handleGuardarDatos}>
            <label>Nombre del inmueble (referencia interna)</label>
            <input type="text" value={nombre} onChange={(e) => setNombre(e.target.value)} />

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

            <div className="form-row">
              <div>
                <label>Latitud (opcional)</label>
                <input type="text" value={latitud} onChange={(e) => setLatitud(e.target.value)} placeholder="-17.7833" />
              </div>
              <div>
                <label>Longitud (opcional)</label>
                <input type="text" value={longitud} onChange={(e) => setLongitud(e.target.value)} placeholder="-63.1821" />
              </div>
            </div>

            <div className="form-row">
              <div>
                <label>Precio de venta ({inmueble.moneda_precio === 'bob' ? 'Bs' : '$us'})</label>
                <input type="number" value={precioVenta} onChange={(e) => setPrecioVenta(e.target.value)} />
              </div>
              <div>
                <label>% de comisión</label>
                <input type="number" step="0.01" value={porcentajeComision} onChange={(e) => setPorcentajeComision(e.target.value)} />
              </div>
            </div>

            <button type="submit" disabled={guardandoDatos}>
              {guardandoDatos ? 'Guardando...' : 'Guardar datos'}
            </button>
          </form>
        </div>
        )}

        {/* FOTOGRAFIAS */}
        <div className="card">
          <h3 style={{ color: '#06416A', marginTop: 0 }}>Fotografías</h3>
          {!soloLectura && <p className="solo-lectura-nota">Sube las fotos reales del inmueble (las toma el asesor en la visita).</p>}
          {soloLectura && fotos.length === 0 && <p className="solo-lectura-nota">Sin fotos cargadas.</p>}

          <div className="galeria">
            {fotos.map((f) => (
              <img key={f.id} src={f.url} alt="Foto del inmueble" />
            ))}
          </div>

          {!soloLectura && (
          <div className="file-field">
            <input
              type="file"
              accept="image/*"
              onChange={(e) => handleSubirFoto(e.target.files[0])}
              disabled={subiendoFoto}
            />
            {subiendoFoto && <p style={{ fontSize: 12 }}>Subiendo...</p>}
          </div>
          )}
        </div>

        {/* ARTES */}
        <div className="card">
          <h3 style={{ color: '#06416A', marginTop: 0 }}>Artes para redes sociales</h3>
          <p className="solo-lectura-nota">
            Piezas ya trabajadas por diseño (Camila), listas para publicar. Debe haber al
            menos un arte de resumen.
          </p>

          <div className="galeria">
            {artes.map((a) => (
              <div key={a.id} style={{ textAlign: 'center' }}>
                <span className="tag-tipo">{a.tipo}</span>
                <br />
                <img src={a.url} alt={`Arte ${a.tipo}`} />
              </div>
            ))}
          </div>

          {soloLectura && artes.length === 0 && <p className="solo-lectura-nota">Sin artes cargados.</p>}
          {!soloLectura && (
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
          )}
        </div>

        {/* COPY */}
        <div className="card">
          <h3 style={{ color: '#06416A', marginTop: 0 }}>Copy para redes sociales</h3>

          {copys.length > 0 && (
            <div className="form-section">
              <label>Último copy guardado</label>
              <p style={{ whiteSpace: 'pre-wrap' }}>{copys[0].texto}</p>
            </div>
          )}

          {soloLectura && copys.length === 0 && <p className="solo-lectura-nota">Sin copy cargado.</p>}
          {!soloLectura && (
          <form onSubmit={handleGuardarCopy}>
            <label>Nuevo copy</label>
            <textarea
              value={nuevoCopy}
              onChange={(e) => setNuevoCopy(e.target.value)}
              placeholder="Texto pensado para el cliente, no solo una ficha técnica..."
            />
            <button type="submit" disabled={guardandoCopy}>
              {guardandoCopy ? 'Guardando...' : 'Guardar copy'}
            </button>
          </form>
          )}
        </div>
      </div>
    </div>
  );
}
