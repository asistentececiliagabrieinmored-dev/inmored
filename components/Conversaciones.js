// Piezas de la sección Conversaciones: tarjeta, próximo paso, hoja "Anotar
// avance", hoja "Convertir" y formulario de registro / corrección.
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/router';
import { supabase } from '../lib/supabaseClient';
import { normalizarTelefono } from '../lib/whatsapp';
import {
  ACCIONES,
  ETAPAS,
  NECESIDADES,
  ORIGENES,
  PASOS,
  cargarResponsables,
  combinarFechaHora,
  estaAtrasada,
  fechaCercana,
  fechaParaInput,
  mensajeDeError,
  sumarDias,
  textoDe,
} from '../lib/conversaciones';
import estilos from '../styles/Conversaciones.module.css';

const ICONOS = {
  llamar: 'M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a1 1 0 0 1-1 1A16 16 0 0 1 4 5a1 1 0 0 1 1-1z',
  enviar_opciones: 'M4 12l16-8-6 16-3-7z',
  visitar: 'M12 21s7-6 7-11a7 7 0 1 0-14 0c0 5 7 11 7 11zM12 8a2 2 0 1 0 0 4 2 2 0 0 0 0-4z',
  chat: 'M4 5h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1h-8l-5 4v-4H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zM8 10h8M8 13h5',
  cerrar: 'M6 6l12 12M18 6L6 18',
  captacion: 'M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5M12 11v6M9 14h6',
  requerimiento: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM21 21l-4.5-4.5',
};

export function Icono({ nombre, tamano = 18 }) {
  return (
    <svg aria-hidden="true" width={tamano} height={tamano} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flex: 'none' }}>
      <path d={ICONOS[nombre]} />
    </svg>
  );
}

export function Etapa({ valor }) {
  return <span className={`${estilos.etapa} ${estilos[valor]}`}>{textoDe(ETAPAS, valor)}</span>;
}

export function Chips({ opciones, valor, onCambiar }) {
  return (
    <div className={estilos.chips}>
      {opciones.map((o) => (
        <button
          key={o.valor}
          type="button"
          aria-pressed={valor === o.valor}
          className={`${estilos.chip} ${valor === o.valor ? estilos.chipActivo : ''}`}
          onClick={() => onCambiar(o.valor)}
        >
          {o.texto}
        </button>
      ))}
    </div>
  );
}

export function ProximoPaso({ c }) {
  if (c.etapa === 'cerrado' || !c.proximo_paso) return <p className={estilos.detalle}>Sin próximo paso.</p>;
  const atrasada = estaAtrasada(c);
  return (
    <div className={`${estilos.paso} ${atrasada ? estilos.pasoAtrasado : ''}`}>
      <Icono nombre={c.proximo_paso} />
      <span>
        {textoDe(PASOS, c.proximo_paso)} · {fechaCercana(c.proximo_paso_fecha)}
      </span>
      {atrasada && <span className={estilos.atrasada}>Atrasada</span>}
    </div>
  );
}

// Abre el chat y, al volver, la hoja para anotar cómo fue.
export function BotonChat({ c, onEscribir }) {
  const numero = normalizarTelefono(c.telefono);
  if (!numero) {
    return (
      <a href={`/conversaciones/${c.id}?editar=1`} className={estilos.boton}>
        Agregar WhatsApp
      </a>
    );
  }
  return (
    <a
      href={`https://wa.me/${numero}`}
      target="_blank"
      rel="noopener noreferrer"
      className={`${estilos.boton} ${estilos.whatsapp}`}
      onClick={() => onEscribir(c)}
    >
      <Icono nombre="chat" />
      WhatsApp
    </a>
  );
}

export function TarjetaConversacion({ c, onAnotar }) {
  return (
    <div className={`card ${estilos.tarjeta}`}>
      <div className={estilos.fila}>
        <a href={`/conversaciones/${c.id}`} className={estilos.nombre}>
          {c.nombre}
        </a>
        <Etapa valor={c.etapa} />
      </div>
      <p className={estilos.detalle}>{c.detalle || textoDe(NECESIDADES, c.necesidad)}</p>
      <ProximoPaso c={c} />
      <div className={estilos.botones}>
        <BotonChat c={c} onEscribir={() => onAnotar(c, 'escribi')} />
        <button type="button" className={estilos.boton} onClick={() => onAnotar(c, '')}>
          Anotar avance
        </button>
      </div>
    </div>
  );
}

function Hoja({ titulo, onCerrar, children }) {
  const hojaRef = useRef(null);
  useEffect(() => {
    const anterior = document.activeElement;
    hojaRef.current?.focus();
    const alTeclear = (e) => e.key === 'Escape' && onCerrar();
    document.addEventListener('keydown', alTeclear);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', alTeclear);
      document.body.style.overflow = '';
      anterior?.focus?.();
    };
  }, []);
  return (
    <div className={estilos.fondo}>
      <div className={estilos.hoja} role="dialog" aria-modal="true" aria-label={titulo} tabIndex={-1} ref={hojaRef}>
        <div className={estilos.fila} style={{ marginBottom: 12 }}>
          <h2>{titulo}</h2>
          <button type="button" className={estilos.cerrar} aria-label="Cerrar" onClick={onCerrar}>
            <Icono nombre="cerrar" tamano={22} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

const CUANDO = [
  { valor: '0', texto: 'Hoy' },
  { valor: '1', texto: 'Mañana' },
  { valor: '3', texto: 'En 3 días' },
  { valor: 'otra', texto: 'Otra fecha' },
];

const pasoVacio = { paso: '', cuando: '', fecha: '', hora: '' };

function fechaDelPaso(p) {
  if (!p.cuando) return null;
  const dia = p.cuando === 'otra' ? p.fecha : fechaParaInput(sumarDias(Number(p.cuando)));
  return combinarFechaHora(dia, p.hora);
}

function errorDelPaso(p) {
  if (!p.paso) return 'Elige el próximo paso.';
  const fecha = fechaDelPaso(p);
  if (!fecha) return 'Completa la fecha y la hora del próximo paso.';
  if (fecha < new Date()) return 'El próximo paso tiene que ser más tarde que ahora.';
  return '';
}

function CamposPaso({ valor, onCambiar }) {
  const cambiar = (campo) => (v) => onCambiar({ ...valor, [campo]: v });
  return (
    <>
      <fieldset className={estilos.campo}>
        <legend className={estilos.titulo}>Próximo paso</legend>
        <Chips opciones={PASOS} valor={valor.paso} onCambiar={cambiar('paso')} />
      </fieldset>
      <fieldset className={estilos.campo}>
        <legend>¿Cuándo?</legend>
        <Chips opciones={CUANDO} valor={valor.cuando} onCambiar={cambiar('cuando')} />
        {valor.cuando === 'otra' && (
          <input
            type="date"
            aria-label="Fecha"
            min={fechaParaInput(new Date())}
            value={valor.fecha}
            onChange={(e) => cambiar('fecha')(e.target.value)}
          />
        )}
      </fieldset>
      <div className={estilos.campo}>
        <label htmlFor="paso-hora">Hora</label>
        <input id="paso-hora" type="time" value={valor.hora} onChange={(e) => cambiar('hora')(e.target.value)} />
      </div>
    </>
  );
}

export function HojaAvance({ c, accionInicial = '', onCerrar, onGuardado }) {
  const [accion, setAccion] = useState(accionInicial);
  const [nota, setNota] = useState('');
  const [etapa, setEtapa] = useState(c.etapa);
  const [paso, setPaso] = useState(pasoVacio);
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);

  useEffect(() => setError(''), [accion, etapa, paso]);

  async function guardar(e) {
    e.preventDefault();
    const problema = !accion ? 'Elige qué hiciste.' : etapa === 'cerrado' ? '' : errorDelPaso(paso);
    setError(problema);
    if (problema) return;
    setGuardando(true);
    const { error: errorGuardar } = await supabase.rpc('anotar_avance_conversacion', {
      p_id: c.id,
      p_tipo: accion,
      p_nota: nota,
      p_etapa: etapa,
      p_paso: etapa === 'cerrado' ? null : paso.paso,
      p_paso_fecha: etapa === 'cerrado' ? null : fechaDelPaso(paso).toISOString(),
    });
    setGuardando(false);
    if (errorGuardar) setError(mensajeDeError(errorGuardar));
    else onGuardado();
  }

  return (
    <Hoja titulo={`¿Cómo te fue con ${c.nombre}?`} onCerrar={onCerrar}>
      <form onSubmit={guardar}>
        <fieldset className={estilos.campo}>
          <legend>¿Qué hiciste?</legend>
          <Chips opciones={ACCIONES} valor={accion} onCambiar={setAccion} />
        </fieldset>
        <div className={estilos.campo}>
          <label htmlFor="avance-nota">Nota</label>
          <textarea id="avance-nota" rows={2} value={nota} onChange={(e) => setNota(e.target.value)} />
        </div>
        <fieldset className={estilos.campo}>
          <legend>Etapa</legend>
          <Chips opciones={ETAPAS} valor={etapa} onCambiar={setEtapa} />
        </fieldset>
        {etapa !== 'cerrado' && <CamposPaso valor={paso} onCambiar={setPaso} />}
        {error && <p className="error-text" role="alert">{error}</p>}
        <button type="submit" disabled={guardando} style={{ minHeight: 52, fontSize: 16 }}>
          {guardando ? 'Guardando...' : etapa === 'cerrado' ? 'Cerrar conversación' : 'Guardar avance'}
        </button>
      </form>
    </Hoja>
  );
}

export function HojaConvertir({ c, onCerrar }) {
  const opciones = [
    {
      tipo: 'ofrece',
      icono: 'captacion',
      titulo: 'Captación',
      detalle: 'Quiere vender o alquilar su inmueble. Sigue a la solicitud de captación.',
      href: `/inmuebles/nueva-solicitud?conversacion=${c.id}`,
      hecha: c.solicitud_id,
    },
    {
      tipo: 'busca',
      icono: 'requerimiento',
      titulo: 'Requerimiento',
      detalle: 'Busca un inmueble. Sigue a Coincidencias.',
      href: `/requerimientos/nueva?conversacion=${c.id}`,
      hecha: c.requerimiento_id,
    },
  ]
    .filter((o) => !o.hecha)
    .sort((a, b) => Number(b.tipo === c.necesidad) - Number(a.tipo === c.necesidad));
  return (
    <Hoja titulo={`Convertir a ${c.nombre} en…`} onCerrar={onCerrar}>
      {opciones.map((o) => (
        <a key={o.tipo} href={o.href} className={`${estilos.opcion} ${o.tipo === c.necesidad ? estilos.opcionPrincipal : ''}`}>
          <Icono nombre={o.icono} tamano={24} />
          <span>
            <b>{o.titulo}</b>
            <small>{o.detalle}</small>
          </span>
        </a>
      ))}
      <p className={estilos.detalle}>Pasan solos el nombre, el WhatsApp y el detalle. Solo completas lo que falta.</p>
    </Hoja>
  );
}

// Registro nuevo (sin conversacion) o corrección de los datos (con conversacion).
export function FormularioConversacion({ usuario, conversacion = null, onGuardado }) {
  const router = useRouter();
  const [responsables, setResponsables] = useState([]);
  const [datos, setDatos] = useState({
    nombre: conversacion?.nombre || '',
    telefono: conversacion?.telefono || '',
    origen: conversacion?.origen || '',
    necesidad: conversacion?.necesidad || '',
    detalle: conversacion?.detalle || '',
    responsable: String(conversacion?.responsable_id || usuario?.id || ''),
  });
  const [paso, setPaso] = useState(pasoVacio);
  const [repetida, setRepetida] = useState(undefined); // undefined: sin revisar; null: libre
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);
  const cambiar = (campo) => (v) => setDatos((d) => ({ ...d, [campo]: v }));

  useEffect(() => {
    cargarResponsables().then(setResponsables);
  }, []);

  // El aviso de error se quita apenas se corrige algo.
  useEffect(() => setError(''), [datos, paso]);

  const numero = normalizarTelefono(datos.telefono);

  // Avisa si ese WhatsApp ya tiene una conversación abierta.
  useEffect(() => {
    setRepetida(undefined);
    if (!numero || numero === conversacion?.telefono_wa) return;
    let vigente = true;
    const espera = setTimeout(async () => {
      const { data, error: errorBuscar } = await supabase.rpc('buscar_conversacion_por_telefono', { p_telefono_wa: numero });
      if (vigente && !errorBuscar) setRepetida(data?.[0] || null);
    }, 400);
    return () => {
      vigente = false;
      clearTimeout(espera);
    };
  }, [numero]);

  function validar() {
    if (!datos.nombre.trim()) return 'Escribe el nombre.';
    if (datos.telefono.trim() && !numero) return 'El WhatsApp no parece válido. Ej: 70012345, o +54... si es de otro país.';
    if (repetida) return `Ese WhatsApp ya lo atiende ${repetida.responsable}.`;
    if (!datos.origen) return 'Elige de dónde llegó.';
    if (!datos.necesidad) return 'Elige qué necesita.';
    if (!datos.responsable) return 'Elige un responsable.';
    return conversacion ? '' : errorDelPaso(paso);
  }

  async function guardar(e) {
    e.preventDefault();
    const problema = validar();
    setError(problema);
    if (problema) return;
    setGuardando(true);
    const comunes = {
      p_nombre: datos.nombre,
      p_telefono: datos.telefono,
      p_telefono_wa: numero,
      p_origen: datos.origen,
      p_necesidad: datos.necesidad,
      p_detalle: datos.detalle,
      p_responsable_id: Number(datos.responsable),
    };
    const { error: errorGuardar } = conversacion
      ? await supabase.rpc('editar_conversacion', { p_id: conversacion.id, ...comunes })
      : await supabase.rpc('registrar_conversacion', {
          ...comunes,
          p_paso: paso.paso,
          p_paso_fecha: fechaDelPaso(paso).toISOString(),
        });
    if (errorGuardar) {
      setError(mensajeDeError(errorGuardar));
      setGuardando(false);
      return;
    }
    if (onGuardado) onGuardado(Number(datos.responsable));
    else router.push('/conversaciones');
  }

  return (
    <form onSubmit={guardar}>
      <div className="card">
        <div className={estilos.campo}>
          <label htmlFor="conv-nombre">Nombre</label>
          <input id="conv-nombre" value={datos.nombre} onChange={(e) => cambiar('nombre')(e.target.value)} />
        </div>
        <div className={estilos.campo}>
          <label htmlFor="conv-telefono">WhatsApp</label>
          <input id="conv-telefono" type="tel" placeholder="Ej: 70012345" value={datos.telefono} onChange={(e) => cambiar('telefono')(e.target.value)} />
          {repetida === null && <p className={estilos.aviso}>Número nuevo, no está registrado.</p>}
          {repetida && (
            <p className={`${estilos.aviso} ${estilos.avisoError}`}>
              Ese WhatsApp ya lo atiende {repetida.responsable}.{' '}
              {repetida.id && <a href={`/conversaciones/${repetida.id}`}>Abrir a {repetida.nombre}</a>}
            </p>
          )}
        </div>
        <fieldset className={estilos.campo}>
          <legend>¿De dónde llegó?</legend>
          <Chips opciones={ORIGENES} valor={datos.origen} onCambiar={cambiar('origen')} />
        </fieldset>
        <fieldset className={estilos.campo}>
          <legend>¿Qué necesita?</legend>
          <Chips opciones={NECESIDADES} valor={datos.necesidad} onCambiar={cambiar('necesidad')} />
        </fieldset>
        <div className={estilos.campo}>
          <label htmlFor="conv-detalle">Detalle</label>
          <textarea id="conv-detalle" rows={2} placeholder="Ej: departamento en alquiler, Equipetrol, hasta $us 600" value={datos.detalle} onChange={(e) => cambiar('detalle')(e.target.value)} />
        </div>
        <div className={estilos.campo} style={{ marginBottom: 0 }}>
          <label htmlFor="conv-responsable">Responsable</label>
          <select id="conv-responsable" value={datos.responsable} onChange={(e) => cambiar('responsable')(e.target.value)}>
            <option value="">Elegir</option>
            {responsables.map((r) => (
              <option key={r.id} value={r.id}>{r.nombre}</option>
            ))}
          </select>
        </div>
      </div>
      {!conversacion && (
        <div className="card">
          <CamposPaso valor={paso} onCambiar={setPaso} />
        </div>
      )}
      {error && <p className="error-text" role="alert">{error}</p>}
      <button type="submit" className="boton-enviar-fijo" disabled={guardando}>
        {guardando ? 'Guardando...' : conversacion ? 'Guardar cambios' : 'Guardar conversación'}
      </button>
    </form>
  );
}
