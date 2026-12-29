import Head from 'next/head';
import { useEffect, useId, useRef, useState } from 'react';
import { inmueblesDelCatalogo } from '../lib/catalogoServidor';
import { detalleInmueble, LARGO_NOMBRE, LARGO_TELEFONO, mayuscula, nombreDeArchivo, validarAsesor } from '../lib/catalogo';
import estilos from '../styles/Catalogo.module.css';

// Catálogo PÚBLICO (sin login) para asesores de otras inmobiliarias.
// Reglas: nada de la marca en pantalla, en el código que baja al navegador, en
// las imágenes ni en el PDF. Los textos se limpian en lib/catalogoServidor.js.

// La lista se recuerda un minuto en el servidor para no consultar la base en
// cada visita; un inmueble que deja de estar disponible sale en ese plazo.
const RECORDAR_MS = 60 * 1000;
let recordado = { hasta: 0, inmuebles: [] };

async function inmueblesRecordados() {
  if (Date.now() >= recordado.hasta) {
    recordado = { inmuebles: await inmueblesDelCatalogo(), hasta: Date.now() + RECORDAR_MS };
  }
  return recordado.inmuebles;
}

function mezclar(lista) {
  const copia = [...lista];
  for (let i = copia.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copia[i], copia[j]] = [copia[j], copia[i]];
  }
  return copia;
}

export async function getServerSideProps({ res }) {
  // Sin memoria intermedia: cada carga trae los inmuebles en otro orden al azar.
  // Se mezcla acá y no en el navegador para que no salten al abrir, y el orden
  // queda fijo mientras el asesor filtra o navega en la misma visita.
  res.setHeader('Cache-Control', 'no-store');
  try {
    return { props: { inmuebles: mezclar(await inmueblesRecordados()), fallo: false } };
  } catch (err) {
    console.error('Catálogo:', err?.code || '', err?.message);
    res.statusCode = 503;
    return { props: { inmuebles: [], fallo: true } };
  }
}

const TRAZOS = {
  anterior: 'M15 6l-6 6 6 6',
  siguiente: 'M9 6l6 6-6 6',
  descargar: 'M12 4v11M7 10l5 5 5-5M5 20h14',
};

function Icono({ nombre }) {
  return (
    <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
      <path d={TRAZOS[nombre]} />
    </svg>
  );
}

function guardarArchivo(blob, nombre) {
  const enlace = document.createElement('a');
  enlace.href = URL.createObjectURL(blob);
  enlace.download = nombre;
  document.body.appendChild(enlace);
  enlace.click();
  enlace.remove();
  setTimeout(() => URL.revokeObjectURL(enlace.href), 60000);
}

const opciones = (lista, campo) => [...new Set(lista.map((d) => d[campo]).filter(Boolean))];

export default function Catalogo({ inmuebles, fallo }) {
  const [operacion, setOperacion] = useState('');
  const [tipo, setTipo] = useState('');
  const [elegido, setElegido] = useState(null);
  const [aviso, setAviso] = useState('');
  const reloj = useRef(null);

  function avisar(texto) {
    setAviso(texto);
    clearTimeout(reloj.current);
    reloj.current = setTimeout(() => setAviso(''), 3000);
  }
  useEffect(() => () => clearTimeout(reloj.current), []);

  const visibles = inmuebles.filter((d) => (!operacion || d.operacion === operacion) && (!tipo || d.tipo === tipo));

  return (
    <div className={estilos.pagina}>
      <Head>
        <title>Inmuebles disponibles en Santa Cruz</title>
        <meta name="description" content="Fotos y texto de cada inmueble, listos para compartir con tus clientes." />
        <meta name="robots" content="noindex" />
        <meta property="og:title" content="Inmuebles disponibles en Santa Cruz" />
        <meta property="og:description" content="Fotos y texto de cada inmueble, listos para compartir con tus clientes." />
      </Head>

      <header className={estilos.cabecera}>
        <div className={estilos.ancho}>
          <h1>Inmuebles disponibles en Santa Cruz</h1>
          <p>Fotos y texto de cada inmueble, listos para compartir con tus clientes.</p>
        </div>
      </header>

      {inmuebles.length > 0 && (
        <div className={estilos.filtros}>
          <div className={estilos.ancho}>
            <Filtro etiqueta="Operación" todos="Todo" valores={opciones(inmuebles, 'operacion')} actual={operacion} elegir={setOperacion} />
            <Filtro etiqueta="Tipo de inmueble" todos="Todos los tipos" valores={opciones(inmuebles, 'tipo')} actual={tipo} elegir={setTipo} />
            <div className={estilos.cantidad} aria-live="polite">
              {visibles.length} {visibles.length === 1 ? 'inmueble' : 'inmuebles'}
            </div>
          </div>
        </div>
      )}

      <main className={`${estilos.ancho} ${estilos.grilla}`}>
        {visibles.map((d) => (
          <Tarjeta key={d.id} inmueble={d} avisar={avisar} pedirPdf={() => setElegido(d)} />
        ))}
        {visibles.length === 0 && (
          <p>
            {fallo
              ? 'No se pudieron cargar los inmuebles. Vuelve a abrir la página en un momento.'
              : inmuebles.length === 0
                ? 'Por ahora no hay inmuebles publicados.'
                : 'No hay inmuebles con esos filtros.'}
          </p>
        )}
      </main>

      <footer className={estilos.pie}>
        <div className={estilos.ancho}>Precios y disponibilidad sujetos a cambios.</div>
      </footer>

      {elegido && <FormularioPdf inmueble={elegido} cerrar={() => setElegido(null)} avisar={avisar} />}
      <div className={`${estilos.aviso} ${aviso ? estilos.avisoVisible : ''}`} role="status">
        {aviso}
      </div>
    </div>
  );
}

function Filtro({ etiqueta, todos, valores, actual, elegir }) {
  return (
    <div className={estilos.grupo} role="group" aria-label={etiqueta}>
      {['', ...valores].map((v) => (
        <button key={v} type="button" aria-pressed={actual === v} className={estilos.opcion} onClick={() => elegir(v)}>
          {v ? mayuscula(v) : todos}
        </button>
      ))}
    </div>
  );
}

function Tarjeta({ inmueble, avisar, pedirPdf }) {
  const { nombre, imagenes, texto, precio } = inmueble;
  const [indice, setIndice] = useState(0);
  const [vistas, setVistas] = useState(1); // hasta qué imagen se pidió (baja de a una)
  const [abierto, setAbierto] = useState(false);
  const pista = useRef(null);
  const ultima = imagenes.length - 1;

  function alDeslizar() {
    const t = pista.current;
    const nuevo = Math.min(ultima, Math.max(0, Math.round(t.scrollLeft / t.clientWidth)));
    setIndice(nuevo);
    setVistas((v) => Math.max(v, nuevo + 1));
  }

  function ir(destino) {
    const t = pista.current;
    const i = Math.min(ultima, Math.max(0, destino));
    setVistas((v) => Math.max(v, i + 1));
    t.scrollTo({ left: i * t.clientWidth, behavior: 'smooth' });
  }

  function alTeclear(e) {
    const paso = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (!paso) return;
    e.preventDefault();
    ir(indice + paso);
  }

  async function descargarFoto() {
    try {
      const r = await fetch(imagenes[indice]);
      if (!r.ok) throw new Error();
      const blob = await r.blob();
      const extension = { 'image/png': 'png', 'image/webp': 'webp' }[blob.type] || 'jpg';
      guardarArchivo(blob, `${nombreDeArchivo(nombre)}-${indice ? `foto-${indice}` : 'resumen'}.${extension}`);
      avisar('Descarga lista');
    } catch {
      avisar('No se pudo descargar la foto');
    }
  }

  async function copiar() {
    try {
      await navigator.clipboard.writeText(texto);
      avisar('Texto copiado');
    } catch {
      avisar('No se pudo copiar');
    }
  }

  return (
    <article>
      <div className={estilos.carrusel}>
        <div
          ref={pista}
          className={estilos.pista}
          tabIndex={0}
          role="group"
          aria-label={`Imágenes de ${nombre}`}
          onScroll={alDeslizar}
          onKeyDown={alTeclear}
        >
          {imagenes.map((url, i) => (
            <img
              key={url}
              src={i <= vistas ? url : undefined}
              loading="lazy"
              decoding="async"
              alt={i ? `${nombre}, foto ${i}` : `${nombre}, resumen`}
            />
          ))}
        </div>
        <span className={estilos.etiqueta}>{indice ? `Foto ${indice} de ${ultima}` : 'Resumen'}</span>
        {indice > 0 && (
          <button type="button" className={`${estilos.redondo} ${estilos.izquierda}`} aria-label="Anterior" onClick={() => ir(indice - 1)}>
            <Icono nombre="anterior" />
          </button>
        )}
        {indice < ultima && (
          <button type="button" className={`${estilos.redondo} ${estilos.derecha}`} aria-label="Siguiente" onClick={() => ir(indice + 1)}>
            <Icono nombre="siguiente" />
          </button>
        )}
        <button type="button" className={`${estilos.redondo} ${estilos.descargar}`} aria-label="Descargar esta foto" title="Descargar esta foto" onClick={descargarFoto}>
          <Icono nombre="descargar" />
        </button>
      </div>

      <h2 className={estilos.nombre}>{nombre}</h2>
      <div className={estilos.detalle}>{detalleInmueble(inmueble)}</div>
      <div className={estilos.precio}>{precio || (texto ? 'Precio en el texto' : 'Consultar precio')}</div>
      {texto && (
        <>
          <p className={`${estilos.texto} ${abierto ? estilos.textoAbierto : ''}`}>{texto}</p>
          <button type="button" className={estilos.verMas} aria-expanded={abierto} onClick={() => setAbierto(!abierto)}>
            {abierto ? 'Ver menos' : 'Ver texto completo'}
          </button>
        </>
      )}
      <div className={estilos.acciones}>
        <button type="button" className={estilos.principal} onClick={copiar} disabled={!texto}>
          Copiar texto
        </button>
        <button type="button" className={estilos.secundario} onClick={pedirPdf}>
          Generar PDF
        </button>
      </div>
    </article>
  );
}

const CLAVE_ASESOR = 'asesor';

function FormularioPdf({ inmueble, cerrar, avisar }) {
  const dialogo = useRef(null);
  const id = useId();
  const [datos, setDatos] = useState({ nombre: '', telefono: '', empresa: '' });
  const [errores, setErrores] = useState({});
  const [errorGeneral, setErrorGeneral] = useState('');
  const [generando, setGenerando] = useState(false);

  useEffect(() => {
    dialogo.current.showModal();
    try {
      const guardado = JSON.parse(localStorage.getItem(CLAVE_ASESOR) || '{}');
      setDatos((d) => ({ ...d, ...guardado }));
    } catch {
      // Sin memoria del navegador se escribe de nuevo.
    }
  }, []);

  async function enviar(e) {
    e.preventDefault();
    const { asesor, errores: nuevos, valido } = validarAsesor(datos);
    setErrores(nuevos);
    setErrorGeneral('');
    if (!valido) {
      e.currentTarget.elements[nuevos.nombre ? 'nombre' : 'telefono'].focus();
      return;
    }

    setGenerando(true);
    try {
      localStorage.setItem(CLAVE_ASESOR, JSON.stringify(asesor));
    } catch {
      // No es indispensable.
    }
    try {
      // Primero se anota la solicitud; recién después se arma el PDF.
      const r = await fetch('/api/catalogo/solicitar-pdf', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ inmuebleId: inmueble.id, ...asesor }),
      });
      if (!r.ok) {
        const cuerpo = await r.json().catch(() => ({}));
        setErrores(cuerpo.errores || {});
        setErrorGeneral(cuerpo.error || 'No se pudo generar el PDF. Intenta de nuevo.');
        return;
      }
      const { generarPdf } = await import('../lib/pdfCatalogo');
      guardarArchivo(await generarPdf(inmueble, asesor), `${nombreDeArchivo(inmueble.nombre)}.pdf`);
      avisar('PDF listo');
      cerrar();
    } catch (err) {
      console.error(err);
      setErrorGeneral('No se pudo generar el PDF. Revisa tu conexión e intenta de nuevo.');
    } finally {
      setGenerando(false);
    }
  }

  const campo = (clave, etiqueta, propiedades) => (
    <div className={estilos.campo}>
      <label htmlFor={`${id}-${clave}`}>{etiqueta}</label>
      <input
        id={`${id}-${clave}`}
        name={clave}
        value={datos[clave]}
        onChange={(e) => setDatos({ ...datos, [clave]: e.target.value })}
        aria-invalid={Boolean(errores[clave])}
        aria-describedby={errores[clave] ? `${id}-${clave}-error` : undefined}
        {...propiedades}
      />
      {errores[clave] && (
        <div id={`${id}-${clave}-error`} className={estilos.error}>
          {errores[clave]}
        </div>
      )}
    </div>
  );

  return (
    <dialog
      ref={dialogo}
      className={estilos.dialogo}
      aria-labelledby={`${id}-titulo`}
      onCancel={(e) => generando && e.preventDefault()}
      onClose={cerrar}
    >
      <form onSubmit={enviar} noValidate>
        <h2 id={`${id}-titulo`}>Generar PDF</h2>
        <p>{inmueble.nombre}. Tus datos irán en la carátula.</p>
        {campo('nombre', 'Nombre del asesor', { autoComplete: 'name', maxLength: LARGO_NOMBRE })}
        {campo('telefono', 'Teléfono', { type: 'tel', autoComplete: 'tel', maxLength: LARGO_TELEFONO })}
        {campo('empresa', <>Empresa inmobiliaria <i>(opcional)</i></>, { autoComplete: 'organization', maxLength: LARGO_NOMBRE })}
        <p className={estilos.nota}>
          Al generar el PDF guardamos tu nombre, teléfono y empresa para saber quién solicitó cada inmueble.
        </p>
        <div role="alert" className={estilos.error}>
          {errorGeneral}
        </div>
        <div className={estilos.acciones}>
          <button type="submit" className={estilos.principal} disabled={generando}>
            {generando ? 'Generando…' : 'Generar PDF'}
          </button>
          <button type="button" className={estilos.secundario} onClick={cerrar} disabled={generando}>
            Cancelar
          </button>
        </div>
      </form>
    </dialog>
  );
}
