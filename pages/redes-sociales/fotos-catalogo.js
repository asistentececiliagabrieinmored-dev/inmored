import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/router';
import { supabase } from '../../lib/supabaseClient';
import { useUsuarioActual } from '../../lib/useUsuarioActual';
import { comprimirImagen } from '../../lib/comprimirImagen';
import { nombreImagenCatalogo } from '../../lib/catalogo';
import EncabezadoRedes from '../../components/EncabezadoRedes';
import estilos from '../../styles/RedesSociales.module.css';
import propios from '../../styles/PdfSolicitados.module.css';

// Carga de una sola vez de las fotos sin logo del catálogo público. Se elige la
// carpeta completa; cada subcarpeta empieza con el número del inmueble en Redes
// Sociales ("12-Casa-en-Venta") y sus imágenes van en orden (00 = resumen).
// Nunca toca los artes ni las fotos de Redes, y salta los inmuebles que ya
// tienen imágenes del catálogo, así que se puede repetir sin duplicar.

const BUCKET = 'documentos';

function agruparPorInmueble(archivos) {
  const grupos = new Map();
  Array.from(archivos).forEach((archivo) => {
    const partes = archivo.webkitRelativePath.split('/');
    const numero = partes.length >= 2 && partes[partes.length - 2].match(/^(\d+)-/);
    if (!numero || !/\.(jpe?g|png|webp)$/i.test(archivo.name)) return;
    const id = Number(numero[1]);
    if (!grupos.has(id)) grupos.set(id, []);
    grupos.get(id).push(archivo);
  });
  grupos.forEach((lista) => lista.sort((a, b) => a.name.localeCompare(b.name, 'es', { numeric: true })));
  return grupos;
}

export default function FotosCatalogo() {
  const router = useRouter();
  const { cargando: cargandoUsuario, sesion } = useUsuarioActual();
  const [inmuebles, setInmuebles] = useState([]);
  const [grupos, setGrupos] = useState(new Map());
  const [avance, setAvance] = useState({}); // id -> texto
  const [subiendo, setSubiendo] = useState(false);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');
  const selector = useRef(null);

  async function cargar() {
    const { data, error: errorCarga } = await supabase
      .from('material_redes')
      .select('id, nombre, disponible, imagenes:material_redes_imagenes(id, tipo)')
      .order('disponible', { ascending: false })
      .order('fecha_creacion', { ascending: false });
    if (errorCarga) setError(errorCarga.message);
    else {
      setInmuebles(
        data.map((m) => ({ ...m, cantidad: m.imagenes.filter((i) => i.tipo === 'catalogo').length }))
      );
    }
    setCargando(false);
  }

  useEffect(() => {
    if (cargandoUsuario) return;
    if (!sesion) {
      router.replace('/login');
      return;
    }
    cargar();
  }, [cargandoUsuario, sesion]);

  // React no conoce el atributo para elegir carpetas.
  useEffect(() => {
    selector.current?.setAttribute('webkitdirectory', '');
  }, [cargando]);

  const porSubir = inmuebles.filter((m) => m.cantidad === 0 && grupos.has(m.id));
  const totalFotos = porSubir.reduce((n, m) => n + grupos.get(m.id).length, 0);

  function elegirCarpeta(e) {
    const encontrados = agruparPorInmueble(e.target.files || []);
    setGrupos(encontrados);
    setAvance({});
    setError(encontrados.size === 0 ? 'En esa carpeta no hay subcarpetas con número de inmueble y fotos.' : '');
    e.target.value = '';
  }

  async function subirInmueble(id, archivos) {
    const rutas = [];
    try {
      const filas = [];
      for (let orden = 0; orden < archivos.length; orden++) {
        setAvance((a) => ({ ...a, [id]: `Subiendo ${orden + 1} de ${archivos.length}` }));
        const archivo = await comprimirImagen(archivos[orden], 'foto');
        const ruta = `material-redes/${id}/catalogos/${Date.now()}-${orden}-${nombreImagenCatalogo(archivo, orden)}`;
        const { error: errorSubida } = await supabase.storage
          .from(BUCKET)
          .upload(ruta, archivo, { cacheControl: '31536000' });
        if (errorSubida) throw errorSubida;
        rutas.push(ruta);
        filas.push({
          material_id: id,
          tipo: 'catalogo',
          url: supabase.storage.from(BUCKET).getPublicUrl(ruta).data.publicUrl,
          ruta_storage: ruta,
          orden,
        });
      }
      // Todas juntas: un inmueble queda completo o no queda.
      const { error: errorFilas } = await supabase.from('material_redes_imagenes').insert(filas);
      if (errorFilas) throw errorFilas;
      setAvance((a) => ({ ...a, [id]: 'Listo' }));
      return true;
    } catch (err) {
      // Solo se quitan los archivos que se acaban de subir en este intento.
      if (rutas.length) await supabase.storage.from(BUCKET).remove(rutas);
      setAvance((a) => ({ ...a, [id]: `No se pudo: ${err.message}` }));
      return false;
    }
  }

  async function subirTodo() {
    setSubiendo(true);
    setError('');
    let fallas = 0;
    for (const m of porSubir) {
      if (!(await subirInmueble(m.id, grupos.get(m.id)))) fallas += 1;
    }
    if (fallas) setError(`${fallas} ${fallas === 1 ? 'inmueble no se cargó' : 'inmuebles no se cargaron'}. Puedes volver a intentar.`);
    await cargar();
    setSubiendo(false);
  }

  function estadoDe(m) {
    if (avance[m.id]) return avance[m.id];
    if (m.cantidad > 0) return `${m.cantidad} ${m.cantidad === 1 ? 'imagen' : 'imágenes'}`;
    if (grupos.has(m.id)) return `${grupos.get(m.id).length} por subir`;
    return m.disponible ? 'Sin imágenes: no aparece' : 'Sin imágenes';
  }

  return (
    <div className={estilos.pagina}>
      <EncabezadoRedes tituloPestana="Fotos del catálogo" volverHref="/redes-sociales" volverTexto="Redes Sociales" />
      <main className={`${estilos.contenido} ${estilos.contenidoAngosto}`}>
        <div>
          <h1 className={estilos.titulo}>Fotos del catálogo</h1>
          <div className={estilos.subtitulo}>
            El catálogo público muestra los inmuebles disponibles que tienen imágenes sin logo. Para uno solo, usa Editar
            en Redes Sociales.
          </div>
        </div>

        {cargando ? (
          <p className={estilos.mensaje}>Cargando...</p>
        ) : (
          <>
            <section className={estilos.seccion}>
              <h2 className={estilos.seccionTitulo}>Subir la carpeta sin logo</h2>
              <p className={propios.nota}>
                {porSubir.length > 0
                  ? `Se van a subir ${totalFotos} imágenes de ${porSubir.length} ${porSubir.length === 1 ? 'inmueble' : 'inmuebles'}. Revisa la lista y confirma.`
                  : 'Elige la carpeta "fotos-sin-logo" desde la computadora.'}
              </p>
              <div className={propios.filaBotones}>
                {porSubir.length > 0 && (
                  <button type="button" className={`${estilos.btnPrimario} ${propios.aparte}`} onClick={subirTodo} disabled={subiendo}>
                    {subiendo ? 'Subiendo…' : 'Subir al catálogo'}
                  </button>
                )}
                <button
                  type="button"
                  className={porSubir.length > 0 ? estilos.btnChico : `${estilos.btnPrimario} ${propios.aparte}`}
                  onClick={() => selector.current.click()}
                  disabled={subiendo}
                >
                  Elegir carpeta
                </button>
                <input ref={selector} type="file" multiple hidden onChange={elegirCarpeta} />
              </div>
              {error && <p className={estilos.error} role="alert">{error}</p>}
            </section>

            <section className={estilos.seccion}>
              <h2 className={estilos.seccionTitulo}>Inmuebles</h2>
              <ul className={propios.lista}>
                {inmuebles.map((m) => (
                  <li key={m.id}>
                    <span>
                      {m.nombre}
                      {!m.disponible && ' (no disponible)'}
                    </span>
                    <span>{estadoDe(m)}</span>
                  </li>
                ))}
              </ul>
            </section>
          </>
        )}
      </main>
    </div>
  );
}
