import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/router';
import { supabase } from '../lib/supabaseClient';
import { sincronizarCarpetaDrive } from '../lib/driveCliente';
import { comprimirImagen } from '../lib/comprimirImagen';
import { cargarHistorial, formatearFecha } from '../lib/historialCaptacion';
import { cargarConversacion, vincularConversacion } from '../lib/conversaciones';
import HistorialRevision from './HistorialRevision';

// Formulario de solicitud de captación. Lo usan:
// - /inmuebles/nueva-solicitud (sin solicitudId): crea una solicitud nueva.
// - /inmuebles/corregir/[id] (con solicitudId): el asesor corrige una
//   solicitud DEVUELTA por la aprobadora y la reenvía a revisión.

// Documentos requeridos según el tipo de transacción (nombre en la tabla tipos_transaccion)
export const DOCUMENTOS_POR_TRANSACCION = {
  venta: [
    { tipo: 'alodial', label: 'Folio real / Alodial', accept: '.pdf,image/*' },
    { tipo: 'ci_propietario', label: 'Carnet de identidad del propietario', accept: '.pdf,image/*' },
    { tipo: 'catastral', label: 'Certificado catastral', accept: '.pdf,image/*' },
    { tipo: 'testimonio', label: 'Testimonio de propiedad', accept: '.pdf,image/*' },
    { tipo: 'plano_uso_suelo', label: 'Plano de uso de suelo', accept: '.pdf,image/*' },
    { tipo: 'analisis_precio_excel', label: 'Análisis de precio de venta (Excel)', accept: '.xlsx,.xls' },
  ],
  alquiler: [
    { tipo: 'alodial', label: 'Folio real / Alodial', accept: '.pdf,image/*' },
    { tipo: 'ci_propietario', label: 'Carnet de identidad del propietario', accept: '.pdf,image/*' },
  ],
  anticrético: [
    { tipo: 'alodial', label: 'Folio real / Alodial', accept: '.pdf,image/*' },
    { tipo: 'ci_propietario', label: 'Carnet de identidad del propietario', accept: '.pdf,image/*' },
  ],
};

const BUCKET = 'documentos-privados';

const MENSAJE_SIN_PERMISO =
  'La base de datos no permitió guardar el cambio. Falta correr en Supabase el SQL supabase/captaciones_devueltas_reenvio.sql (avísale a Romano).';

const vacioSiNulo = (v) => (v === null || v === undefined ? '' : String(v));

export default function FormularioSolicitudCaptacion({ solicitudId = null }) {
  const router = useRouter();
  const modoCorreccion = Boolean(solicitudId);

  const [cargandoSesion, setCargandoSesion] = useState(true);
  const [usuarioFila, setUsuarioFila] = useState(null); // fila de "usuarios"

  const [tiposInmueble, setTiposInmueble] = useState([]);
  const [tiposTransaccion, setTiposTransaccion] = useState([]);

  const [nombreInmueble, setNombreInmueble] = useState('');
  const [ubicacion, setUbicacion] = useState('');
  const [precioReferencia, setPrecioReferencia] = useState('');
  const [propietarioNombre, setPropietarioNombre] = useState('');
  const [propietarioCi, setPropietarioCi] = useState('');
  const [propietarioTelefono, setPropietarioTelefono] = useState('');

  const [tipoInmuebleId, setTipoInmuebleId] = useState('');
  const [tipoTransaccionId, setTipoTransaccionId] = useState('');
  const [tipoTransaccionNombre, setTipoTransaccionNombre] = useState('');

  const [dimensiones, setDimensiones] = useState('');
  const [dormitorios, setDormitorios] = useState('');
  const [banos, setBanos] = useState('');
  const [garajes, setGarajes] = useState('');
  const [descripcion, setDescripcion] = useState('');

  const [archivos, setArchivos] = useState({});

  // Solo en modo corrección
  const [solicitud, setSolicitud] = useState(null);
  const [documentosExistentes, setDocumentosExistentes] = useState([]);
  const [historial, setHistorial] = useState({ observaciones: [], reenvios: [] });
  const [comentarioReenvio, setComentarioReenvio] = useState('');
  const [mensajeGuardado, setMensajeGuardado] = useState('');
  const accionRef = useRef('reenviar');

  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState('');
  const [exito, setExito] = useState(false);
  const [carpetaDrive, setCarpetaDrive] = useState(null); // { url } o { error }

  // Cuando viene de "Convertir" en una conversación (?conversacion=ID).
  const [conversacion, setConversacion] = useState(null);
  const [avisoVinculo, setAvisoVinculo] = useState('');

  useEffect(() => {
    async function iniciar() {
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session) {
        router.replace('/login');
        return;
      }

      const [{ data: filaUsuario }, { data: tiposInm }, { data: tiposTrans }] = await Promise.all([
        supabase.from('usuarios').select('id, nombre').eq('email', sessionData.session.user.email).maybeSingle(),
        supabase.from('tipos_inmueble').select('id, nombre').order('id'),
        supabase.from('tipos_transaccion').select('id, nombre').order('id'),
      ]);

      setUsuarioFila(filaUsuario || null);
      setTiposInmueble(tiposInm || []);
      setTiposTransaccion(tiposTrans || []);

      if (modoCorreccion) await cargarSolicitud(tiposTrans || []);
      else if (router.query.conversacion) {
        const { conversacion: c } = await cargarConversacion(router.query.conversacion);
        if (c) {
          setConversacion(c);
          setPropietarioNombre(c.nombre);
          setPropietarioTelefono(c.telefono || '');
          setDescripcion(c.detalle || '');
        }
      }
      setCargandoSesion(false);
    }
    if (router.isReady) iniciar();
  }, [router.isReady, solicitudId]);

  async function cargarSolicitud(tiposTrans) {
    const { data: sol } = await supabase
      .from('solicitudes_captacion')
      .select(
        `id, estado, fecha_envio, asesor_id, propietario_id, tipo_inmueble_id, tipo_transaccion_id,
         dimensiones, dormitorios, banos, garajes, descripcion, nombre_inmueble, ubicacion,
         precio_referencia, motivo_rechazo, carpeta_drive_url,
         propietario:propietarios(id, nombre, ci, telefono)`
      )
      .eq('id', solicitudId)
      .maybeSingle();

    setSolicitud(sol || null);
    if (!sol) return;

    setNombreInmueble(vacioSiNulo(sol.nombre_inmueble));
    setUbicacion(vacioSiNulo(sol.ubicacion));
    setPrecioReferencia(vacioSiNulo(sol.precio_referencia));
    setPropietarioNombre(vacioSiNulo(sol.propietario?.nombre));
    setPropietarioCi(vacioSiNulo(sol.propietario?.ci));
    setPropietarioTelefono(vacioSiNulo(sol.propietario?.telefono));
    setTipoInmuebleId(vacioSiNulo(sol.tipo_inmueble_id));
    setTipoTransaccionId(vacioSiNulo(sol.tipo_transaccion_id));
    setTipoTransaccionNombre(tiposTrans.find((t) => t.id === sol.tipo_transaccion_id)?.nombre || '');
    setDimensiones(vacioSiNulo(sol.dimensiones));
    setDormitorios(vacioSiNulo(sol.dormitorios));
    setBanos(vacioSiNulo(sol.banos));
    setGarajes(vacioSiNulo(sol.garajes));
    setDescripcion(vacioSiNulo(sol.descripcion));
    setArchivos({});

    const { data: docs } = await supabase
      .from('documentos_solicitud')
      .select('id, tipo_documento, archivo_url, fecha_carga')
      .eq('solicitud_id', sol.id)
      .order('fecha_carga', { ascending: true });
    const docsConUrl = await Promise.all(
      (docs || []).map(async (doc) => {
        const { data: firmada } = await supabase.storage.from(BUCKET).createSignedUrl(doc.archivo_url, 3600);
        return { ...doc, url_temporal: firmada?.signedUrl || null };
      })
    );
    setDocumentosExistentes(docsConUrl);
    setHistorial(await cargarHistorial(sol.id));
  }

  function handleTipoTransaccionChange(e) {
    const id = e.target.value;
    setTipoTransaccionId(id);
    const encontrado = tiposTransaccion.find((t) => String(t.id) === String(id));
    setTipoTransaccionNombre(encontrado ? encontrado.nombre : '');
    setArchivos({});
  }

  function handleArchivoChange(tipoDocumento, file) {
    setArchivos((prev) => ({ ...prev, [tipoDocumento]: file }));
  }

  // Sube los archivos elegidos. En corrección, si ya había un documento de ese
  // tipo se reemplaza el enlace (el archivo anterior queda guardado en Storage).
  async function subirDocumentos(idSolicitud, existentes = []) {
    const documentosRequeridos = DOCUMENTOS_POR_TRANSACCION[tipoTransaccionNombre] || [];
    for (const doc of documentosRequeridos) {
      if (!archivos[doc.tipo]) continue;
      // Las fotos de documentos se achican; los PDF y Excel quedan igual.
      const file = await comprimirImagen(archivos[doc.tipo], 'documento');
      const rutaArchivo = `solicitudes/${idSolicitud}/${doc.tipo}-${Date.now()}-${file.name}`;

      const { error: errorUpload } = await supabase.storage.from(BUCKET).upload(rutaArchivo, file);
      if (errorUpload) throw new Error(`Error al subir "${doc.label}": ${errorUpload.message}`);

      const anterior = existentes.filter((d) => d.tipo_documento === doc.tipo).pop();
      if (anterior) {
        const { data, error: errorDoc } = await supabase
          .from('documentos_solicitud')
          .update({ archivo_url: rutaArchivo, fecha_carga: new Date().toISOString() })
          .eq('id', anterior.id)
          .select('id');
        if (errorDoc) throw errorDoc;
        if (!data || data.length === 0) throw new Error(MENSAJE_SIN_PERMISO);
      } else {
        const { error: errorDoc } = await supabase.from('documentos_solicitud').insert({
          solicitud_id: idSolicitud,
          tipo_documento: doc.tipo,
          archivo_url: rutaArchivo,
        });
        if (errorDoc) throw errorDoc;
      }
    }
  }

  function datosSolicitud() {
    return {
      tipo_inmueble_id: tipoInmuebleId,
      tipo_transaccion_id: tipoTransaccionId,
      dimensiones,
      dormitorios: dormitorios === '' ? null : dormitorios,
      banos: banos === '' ? null : banos,
      garajes: garajes === '' ? null : garajes,
      descripcion,
      nombre_inmueble: nombreInmueble,
      ubicacion,
      precio_referencia: precioReferencia === '' ? null : precioReferencia,
    };
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setMensajeGuardado('');

    if (!propietarioNombre || !tipoInmuebleId || !tipoTransaccionId) {
      setError('Completa al menos el nombre del propietario, tipo de inmueble y tipo de transacción.');
      return;
    }
    if (!usuarioFila) {
      setError(
        'Tu usuario de login todavía no está vinculado en la tabla "usuarios" de la base de datos. Avisa a Claude para vincularlo.'
      );
      return;
    }

    setEnviando(true);
    try {
      if (modoCorreccion) await guardarCorreccion(accionRef.current);
      else await crearSolicitud();
    } catch (err) {
      setError(err.message || 'Ocurrió un error al guardar la solicitud.');
    } finally {
      setEnviando(false);
    }
  }

  async function crearSolicitud() {
    const { data: propietario, error: errorPropietario } = await supabase
      .from('propietarios')
      .insert({ nombre: propietarioNombre, ci: propietarioCi, telefono: propietarioTelefono })
      .select()
      .single();
    if (errorPropietario) throw errorPropietario;

    const fechaLimite = new Date();
    fechaLimite.setHours(fechaLimite.getHours() + 48);

    const { data: nueva, error: errorSolicitud } = await supabase
      .from('solicitudes_captacion')
      .insert({
        ...datosSolicitud(),
        asesor_id: usuarioFila.id,
        propietario_id: propietario.id,
        estado: 'pendiente',
        fecha_limite_revision: fechaLimite.toISOString(),
      })
      .select()
      .single();
    if (errorSolicitud) throw errorSolicitud;

    // Se une antes de subir documentos: si una subida falla, la solicitud ya existe.
    if (conversacion && !(await vincularConversacion(conversacion.id, { solicitudId: nueva.id }))) {
      setAvisoVinculo('La solicitud se guardó, pero no quedó unida a la conversación. Avísale a Romano.');
    }

    await subirDocumentos(nueva.id);

    // Crear la carpeta de la captación en Google Drive. Si falla, la
    // solicitud igual queda guardada; la carpeta se puede crear después.
    setCarpetaDrive(await sincronizarCarpetaDrive({ solicitudId: nueva.id }));
    setExito(true);
  }

  async function guardarCorreccion(accion) {
    // 1. Propietario
    if (solicitud.propietario_id) {
      const { data, error: errorProp } = await supabase
        .from('propietarios')
        .update({ nombre: propietarioNombre, ci: propietarioCi, telefono: propietarioTelefono })
        .eq('id', solicitud.propietario_id)
        .select('id');
      if (errorProp) throw errorProp;
      if (!data || data.length === 0) throw new Error(MENSAJE_SIN_PERMISO);
    }

    // 2. Datos de la solicitud (sigue devuelta mientras se corrige)
    const { data: actualizada, error: errorSol } = await supabase
      .from('solicitudes_captacion')
      .update(datosSolicitud())
      .eq('id', solicitud.id)
      .eq('estado', 'devuelto')
      .select('id');
    if (errorSol) throw errorSol;
    if (!actualizada || actualizada.length === 0) throw new Error(MENSAJE_SIN_PERMISO);

    // 3. Documentos nuevos o reemplazados
    await subirDocumentos(solicitud.id, documentosExistentes);

    if (accion !== 'reenviar') {
      await cargarSolicitud(tiposTransaccion);
      setMensajeGuardado('Cambios guardados. Cuando termines de corregir, toca "Reenviar a revisión".');
      return;
    }

    // 4. Registrar la nueva ronda y volver a pendiente de aprobación
    const ronda = historial.observaciones.length + 1;
    const { error: errorReenvio } = await supabase.from('reenvios_captacion').insert({
      solicitud_id: solicitud.id,
      asesor_id: usuarioFila.id,
      ronda,
      comentario: comentarioReenvio.trim() || null,
    });
    if (errorReenvio) {
      throw new Error(
        errorReenvio.code === '42P01' || /reenvios_captacion/.test(errorReenvio.message || '')
          ? MENSAJE_SIN_PERMISO
          : errorReenvio.message
      );
    }

    const fechaLimite = new Date();
    fechaLimite.setHours(fechaLimite.getHours() + 48);
    const { data: reenviada, error: errorEstado } = await supabase
      .from('solicitudes_captacion')
      .update({ estado: 'pendiente', fecha_limite_revision: fechaLimite.toISOString() })
      .eq('id', solicitud.id)
      .eq('estado', 'devuelto')
      .select('id');
    if (errorEstado) throw errorEstado;
    if (!reenviada || reenviada.length === 0) throw new Error(MENSAJE_SIN_PERMISO);

    // Actualiza nombre/ubicación de la carpeta de Drive (si falla, no frena nada).
    setCarpetaDrive(await sincronizarCarpetaDrive({ solicitudId: solicitud.id }));
    setExito(true);
  }

  if (cargandoSesion) {
    return (
      <div className="container">
        <p>Cargando...</p>
      </div>
    );
  }

  const barraSuperior = (
    <div className="top-bar">
      <h1>InmoRed</h1>
      <a href={modoCorreccion ? '/mis-tareas' : '/inmuebles'} className="logout-link" style={{ color: 'white' }}>
        Volver
      </a>
    </div>
  );

  if (exito) {
    return (
      <div>
        {barraSuperior}
        <div className="container">
          <div className="success-box">
            <h2>{modoCorreccion ? 'Solicitud reenviada a revisión' : 'Solicitud enviada'}</h2>
            {modoCorreccion ? (
              <p>
                Tu corrección quedó registrada (ronda {historial.observaciones.length + 1}) y la solicitud
                volvió a estado <b>pendiente</b>. La aprobadora la verá de nuevo en su bandeja.
              </p>
            ) : (
              <p>
                Tu solicitud de captación quedó registrada con estado <b>pendiente</b>. El gerente de
                operaciones tiene 48 horas para revisarla.
              </p>
            )}
            {avisoVinculo && <p style={{ color: '#b3261e' }}>{avisoVinculo}</p>}
            {conversacion && (
              <p>
                <a href={`/conversaciones/${conversacion.id}`}>Volver a la conversación con {conversacion.nombre}</a>
              </p>
            )}
            {!modoCorreccion && carpetaDrive?.url && (
              <p>
                Ya se creó su carpeta en Google Drive. Sube las fotos sin marca a la subcarpeta{' '}
                <b>4. Originales</b>:{' '}
                <a href={carpetaDrive.url} target="_blank" rel="noreferrer">
                  Abrir carpeta
                </a>
              </p>
            )}
            {!modoCorreccion && carpetaDrive?.error && (
              <p style={{ color: '#b3261e' }}>
                No se pudo crear la carpeta en Google Drive ({carpetaDrive.error}). La solicitud sí quedó
                guardada; el gerente puede crear la carpeta desde la solicitud.
              </p>
            )}
            <a href={modoCorreccion ? '/mis-tareas' : '/inmuebles'} className="btn-secondary">
              {modoCorreccion ? 'Volver a mis tareas' : 'Volver a inmuebles'}
            </a>
          </div>
        </div>
      </div>
    );
  }

  // Modo corrección: casos en los que no se puede editar
  if (modoCorreccion) {
    let aviso = null;
    if (!solicitud) aviso = <p>No se encontró la solicitud.</p>;
    else if (!usuarioFila || solicitud.asesor_id !== usuarioFila.id)
      aviso = <p>Solo el asesor que cargó esta solicitud puede corregirla.</p>;
    else if (solicitud.estado === 'pendiente')
      aviso = <p>Esta solicitud ya está en revisión. La podrás corregir si la aprobadora te la devuelve.</p>;
    else if (solicitud.estado === 'aprobado')
      aviso = <p>Esta solicitud ya fue aprobada: el inmueble ya está en el listado de Inmuebles.</p>;
    else if (solicitud.estado === 'rechazado')
      aviso = (
        <>
          <p>Esta solicitud fue <b>rechazada</b> y no se puede editar.</p>
          {solicitud.motivo_rechazo && (
            <p>
              <b>Motivo:</b> {solicitud.motivo_rechazo}
            </p>
          )}
        </>
      );
    if (aviso) {
      return (
        <div>
          {barraSuperior}
          <div className="container">
            <div className="card">{aviso}</div>
            <a href="/mis-tareas" className="btn-secondary">
              Volver a mis tareas
            </a>
          </div>
        </div>
      );
    }
  }

  const documentosRequeridos = DOCUMENTOS_POR_TRANSACCION[tipoTransaccionNombre] || [];
  const ultimaDevolucion = historial.observaciones[historial.observaciones.length - 1];

  return (
    <div>
      {barraSuperior}

      <div className="container">
        <h2>{modoCorreccion ? `Corregir solicitud #${solicitud.id}` : 'Nueva solicitud de captación'}</h2>
        {!modoCorreccion && (
          <p style={{ color: '#666', fontSize: 13, marginTop: -8 }}>
            Completa los datos de la reunión con el propietario. El gerente de operaciones revisará esta
            solicitud antes de que el inmueble quede publicado.
          </p>
        )}

        {modoCorreccion && ultimaDevolucion && (
          <div className="card" style={{ background: '#fff6dc', borderLeft: '4px solid #b58900' }}>
            <p style={{ margin: '0 0 4px', fontWeight: 700, color: '#6b5000' }}>
              Te la devolvieron para corregir
            </p>
            <p style={{ margin: '0 0 6px', fontSize: 13, color: '#6b5000' }}>
              {ultimaDevolucion.gerente?.nombre || 'La aprobadora'} · {formatearFecha(ultimaDevolucion.fecha)} ·
              ronda {ultimaDevolucion.ronda}
            </p>
            <p style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{ultimaDevolucion.observacion}</p>
            {historial.observaciones.length > 0 && (
              <details style={{ marginTop: 10 }}>
                <summary style={{ cursor: 'pointer', fontSize: 13 }}>Ver historial y días en cada bandeja</summary>
                <div style={{ marginTop: 8 }}>
                  <HistorialRevision
                    solicitud={solicitud}
                    observaciones={historial.observaciones}
                    reenvios={historial.reenvios}
                    nombreAsesor={usuarioFila?.nombre}
                  />
                </div>
              </details>
            )}
          </div>
        )}

        {mensajeGuardado && (
          <div className="success-box" style={{ margin: '0 0 16px', padding: 12 }}>
            <p style={{ margin: 0 }}>{mensajeGuardado}</p>
          </div>
        )}

        <form onSubmit={handleSubmit}>
          {error && <p className="error-text">{error}</p>}

          <div className="card">
            <div className="form-section">
              <h3>Datos del inmueble (referencia)</h3>
              <label>Nombre del inmueble</label>
              <input
                type="text"
                value={nombreInmueble}
                onChange={(e) => setNombreInmueble(e.target.value)}
                placeholder="Ej: Casa Equipetrol, Depto Av. San Martín 3er anillo"
                required
              />
              <div className="form-row">
                <div>
                  <label>Dirección</label>
                  <input
                    type="text"
                    value={ubicacion}
                    onChange={(e) => setUbicacion(e.target.value)}
                    placeholder="Calle, zona, referencia"
                  />
                </div>
                <div>
                  <label>Precio inicial de referencia ($us)</label>
                  <input type="number" value={precioReferencia} onChange={(e) => setPrecioReferencia(e.target.value)} />
                </div>
              </div>
            </div>

            <div className="form-section">
              <h3>Datos del propietario</h3>
              <label>Nombre completo</label>
              <input type="text" value={propietarioNombre} onChange={(e) => setPropietarioNombre(e.target.value)} required />
              <div className="form-row">
                <div>
                  <label>Carnet de identidad</label>
                  <input type="text" value={propietarioCi} onChange={(e) => setPropietarioCi(e.target.value)} />
                </div>
                <div>
                  <label>Teléfono</label>
                  <input type="tel" value={propietarioTelefono} onChange={(e) => setPropietarioTelefono(e.target.value)} />
                </div>
              </div>
            </div>

            <div className="form-section">
              <h3>Datos del inmueble</h3>
              <div className="form-row">
                <div>
                  <label>Tipo de inmueble</label>
                  <select value={tipoInmuebleId} onChange={(e) => setTipoInmuebleId(e.target.value)} required>
                    <option value="">Selecciona...</option>
                    {tiposInmueble.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.nombre}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label>Tipo de transacción</label>
                  <select value={tipoTransaccionId} onChange={handleTipoTransaccionChange} required>
                    <option value="">Selecciona...</option>
                    {tiposTransaccion.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.nombre}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <label>Dimensiones (ej: 300 m² / 10x30 m)</label>
              <input type="text" value={dimensiones} onChange={(e) => setDimensiones(e.target.value)} />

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

              <label>Descripción / comentarios</label>
              <textarea
                value={descripcion}
                onChange={(e) => setDescripcion(e.target.value)}
                placeholder="Detalles adicionales del inmueble..."
              />
            </div>

            {tipoTransaccionNombre && (
              <div className="form-section">
                <h3>Documentos ({tipoTransaccionNombre})</h3>
                {documentosRequeridos.map((doc) => {
                  const cargado = documentosExistentes.filter((d) => d.tipo_documento === doc.tipo).pop();
                  return (
                    <div className="file-field" key={doc.tipo}>
                      <label>{doc.label}</label>
                      {cargado && (
                        <p style={{ margin: '0 0 4px', fontSize: 13 }}>
                          Cargado:{' '}
                          {cargado.url_temporal ? (
                            <a href={cargado.url_temporal} target="_blank" rel="noreferrer">
                              ver documento actual
                            </a>
                          ) : (
                            'sí'
                          )}{' '}
                          · elige un archivo solo si quieres reemplazarlo
                        </p>
                      )}
                      <input
                        type="file"
                        accept={doc.accept}
                        onChange={(e) => handleArchivoChange(doc.tipo, e.target.files[0])}
                      />
                    </div>
                  );
                })}
                <p style={{ fontSize: 12, color: '#888' }}>
                  Puedes enviar la solicitud aunque falte algún documento y cargarlo después — pero recuerda que
                  el gerente puede devolverla si falta algo clave.
                </p>
              </div>
            )}

            {modoCorreccion && (
              <div className="form-section">
                <h3>Comentario para la aprobadora (opcional)</h3>
                <textarea
                  value={comentarioReenvio}
                  onChange={(e) => setComentarioReenvio(e.target.value)}
                  placeholder="Ej: Ya subí el folio real a nombre del propietario que vende."
                />
              </div>
            )}
          </div>

          {modoCorreccion ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <button
                type="submit"
                className="btn-secondary"
                disabled={enviando}
                onClick={() => {
                  accionRef.current = 'guardar';
                }}
              >
                {enviando && accionRef.current === 'guardar' ? 'Guardando...' : 'Guardar cambios (sin reenviar)'}
              </button>
              <button
                type="submit"
                className="boton-enviar-fijo"
                disabled={enviando}
                onClick={() => {
                  accionRef.current = 'reenviar';
                }}
              >
                {enviando && accionRef.current === 'reenviar' ? 'Reenviando...' : 'Guardar y reenviar a revisión'}
              </button>
            </div>
          ) : (
            <button type="submit" className="boton-enviar-fijo" disabled={enviando}>
              {enviando ? 'Enviando...' : 'Enviar solicitud de captación'}
            </button>
          )}
        </form>
      </div>
    </div>
  );
}
