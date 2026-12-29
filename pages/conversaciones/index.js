import { useEffect, useState } from 'react';
import { useRouter } from 'next/router';
import { useUsuarioActual } from '../../lib/useUsuarioActual';
import { Chips, HojaAvance, TarjetaConversacion } from '../../components/Conversaciones';
import {
  cargarConversaciones,
  esParaHoy,
  estaAtrasada,
  mensajeDeError,
  veTodasLasConversaciones,
} from '../../lib/conversaciones';
import estilos from '../../styles/Conversaciones.module.css';

// Conversaciones: contactos con su próximo paso. Cada persona ve las suyas;
// Romano y Cecilia, las de todo el equipo, agrupadas por responsable.
const FILTROS = [
  { valor: 'hoy', texto: 'Para hoy', pasa: (c) => esParaHoy(c) },
  { valor: 'proximas', texto: 'Próximas', pasa: (c) => c.etapa !== 'cerrado' && !esParaHoy(c) },
  { valor: 'todas', texto: 'Todas', pasa: (c) => c.etapa !== 'cerrado' },
  { valor: 'cerradas', texto: 'Cerradas', pasa: (c) => c.etapa === 'cerrado' },
];

function resumen(lista) {
  const atrasadas = lista.filter((c) => estaAtrasada(c)).length;
  const hoy = lista.filter((c) => esParaHoy(c)).length - atrasadas;
  return [
    atrasadas ? `${atrasadas} ${atrasadas === 1 ? 'atrasada' : 'atrasadas'}` : '',
    hoy ? `${hoy} para hoy` : '',
  ]
    .filter(Boolean)
    .join(' · ');
}

export default function Conversaciones() {
  const router = useRouter();
  const { cargando: cargandoUsuario, sesion } = useUsuarioActual();
  const [lista, setLista] = useState([]);
  const [veTodas, setVeTodas] = useState(false);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');
  const [filtro, setFiltro] = useState('hoy');
  const [responsable, setResponsable] = useState('');
  const [avance, setAvance] = useState(null); // { c, accion }

  useEffect(() => {
    if (cargandoUsuario) return;
    if (!sesion) {
      router.replace('/login');
      return;
    }
    (async () => {
      const [todas] = await Promise.all([veTodasLasConversaciones(), cargar()]);
      setVeTodas(todas);
      setCargando(false);
    })();
  }, [cargandoUsuario, sesion]);

  async function cargar() {
    const { lista: datos, error: errorCarga } = await cargarConversaciones();
    setError(errorCarga ? mensajeDeError(errorCarga) : '');
    if (!errorCarga) setLista(datos);
  }

  const nombres = new Map(lista.map((c) => [String(c.responsable_id), c.responsable?.nombre || '—']));
  const elegidas = lista.filter((c) => !responsable || String(c.responsable_id) === responsable);
  const visibles = elegidas.filter(FILTROS.find((f) => f.valor === filtro).pasa);
  const grupos = [...nombres]
    .map(([id, nombre]) => ({
      id,
      nombre,
      items: visibles.filter((c) => String(c.responsable_id) === id),
      resumen: resumen(elegidas.filter((c) => String(c.responsable_id) === id)),
    }))
    .filter((g) => g.items.length > 0)
    .sort((a, b) => a.nombre.localeCompare(b.nombre));

  const tarjeta = (c) => <TarjetaConversacion key={c.id} c={c} onAnotar={(conv, accion) => setAvance({ c: conv, accion })} />;

  return (
    <div>
      <div className="top-bar">
        <h1>InmoRed</h1>
        <a href="/inicio" className="logout-link" style={{ color: 'white' }}>
          Inicio
        </a>
      </div>

      <div className="container">
        <div className={estilos.fila} style={{ marginBottom: 12 }}>
          <div>
            <h2 style={{ margin: 0 }}>{veTodas ? 'Conversaciones del equipo' : 'Conversaciones'}</h2>
            {resumen(elegidas) && <p className={estilos.detalle}>{resumen(elegidas)}</p>}
          </div>
          <a href="/conversaciones/nueva" className={`solo-escritorio ${estilos.boton} ${estilos.principal}`} style={{ width: 'auto' }}>
            + Nueva conversación
          </a>
        </div>

        <div style={{ marginBottom: 12 }}>
          <Chips
            valor={filtro}
            onCambiar={setFiltro}
            opciones={FILTROS.map((f) => ({
              valor: f.valor,
              texto: f.valor === 'cerradas' ? f.texto : `${f.texto} (${elegidas.filter(f.pasa).length})`,
            }))}
          />
        </div>
        {veTodas && nombres.size > 1 && (
          <select aria-label="Responsable" value={responsable} onChange={(e) => setResponsable(e.target.value)} style={{ maxWidth: 280 }}>
            <option value="">Todo el equipo</option>
            {[...nombres].map(([id, nombre]) => (
              <option key={id} value={id}>{nombre}</option>
            ))}
          </select>
        )}

        {error && <p className="error-text" role="alert">{error}</p>}
        {cargando && <p>Cargando...</p>}
        {!cargando && !error && visibles.length === 0 && (
          <div className="card">
            <p style={{ margin: 0, color: '#4a5866' }}>
              {filtro === 'hoy' ? 'No hay pendientes para hoy.' : 'No hay conversaciones con este filtro.'}
            </p>
          </div>
        )}

        {veTodas ? (
          <div className={estilos.grupos}>
            {grupos.map((g) => (
              <section key={g.id} className={estilos.columna}>
                <div className={estilos.fila}>
                  <h3 style={{ margin: 0, fontSize: 18, color: '#06416a' }}>{g.nombre}</h3>
                  <span className={estilos.detalle}>{g.resumen}</span>
                </div>
                {g.items.map(tarjeta)}
              </section>
            ))}
          </div>
        ) : (
          <div className={estilos.lista}>{visibles.map(tarjeta)}</div>
        )}
      </div>

      {avance && (
        <HojaAvance
          c={avance.c}
          accionInicial={avance.accion}
          onCerrar={() => setAvance(null)}
          onGuardado={() => {
            setAvance(null);
            cargar();
          }}
        />
      )}
    </div>
  );
}
