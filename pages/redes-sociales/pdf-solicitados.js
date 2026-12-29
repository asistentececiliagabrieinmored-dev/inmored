import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/router';
import { supabase } from '../../lib/supabaseClient';
import { useUsuarioActual } from '../../lib/useUsuarioActual';
import EncabezadoRedes from '../../components/EncabezadoRedes';
import AvisosPorCorreo from '../../components/AvisosPorCorreo';
import estilos from '../../styles/RedesSociales.module.css';
import propios from '../../styles/PdfSolicitados.module.css';

// Quiénes pidieron el PDF de cada inmueble en el catálogo público (/catalogo).
// La tabla la llena el servidor; acá solo se lee.

const PERIODOS = [
  { valor: '7', nombre: 'Últimos 7 días' },
  { valor: '30', nombre: 'Últimos 30 días' },
  { valor: '90', nombre: 'Últimos 90 días' },
  { valor: '', nombre: 'Todo' },
];
const POR_PAGINA = 1000; // tope de filas por consulta de Supabase

function fechaYHora(valor) {
  return new Date(valor).toLocaleString('es-BO', {
    timeZone: 'America/La_Paz',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

function enlaceTelefono(telefono) {
  const digitos = telefono.replace(/\D/g, '');
  if (digitos.length === 8) return `https://wa.me/591${digitos}`;
  if (digitos.length > 8) return `https://wa.me/${digitos}`;
  return `tel:${digitos}`;
}

// Junta por inmueble aunque le hayan cambiado el nombre.
const claveInmueble = (s) => String(s.material_id ?? s.inmueble_nombre);

export default function PdfSolicitados() {
  const router = useRouter();
  const { cargando: cargandoUsuario, sesion } = useUsuarioActual();
  const [periodo, setPeriodo] = useState('30');
  const [inmueble, setInmueble] = useState('');
  const [solicitudes, setSolicitudes] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (cargandoUsuario) return;
    if (!sesion) {
      router.replace('/login');
      return;
    }
    let vigente = true;
    async function cargar() {
      setCargando(true);
      setError('');
      const filas = [];
      for (;;) {
        let consulta = supabase
          .from('solicitudes_pdf')
          .select('id, material_id, inmueble_nombre, nombre, telefono, empresa, fecha')
          .order('id', { ascending: false })
          .range(filas.length, filas.length + POR_PAGINA - 1);
        if (periodo) consulta = consulta.gte('fecha', new Date(Date.now() - Number(periodo) * 86400000).toISOString());
        const { data, error: errorCarga } = await consulta;
        if (!vigente) return;
        if (errorCarga) {
          setError('No se pudieron cargar las solicitudes. Vuelve a intentar en un momento.');
          break;
        }
        filas.push(...data);
        if (data.length < POR_PAGINA) break;
      }
      setSolicitudes(filas);
      setCargando(false);
    }
    cargar();
    return () => {
      vigente = false;
    };
  }, [cargandoUsuario, sesion, periodo]);

  const ranking = useMemo(() => {
    const grupos = new Map();
    solicitudes.forEach((s) => {
      const clave = claveInmueble(s);
      const g = grupos.get(clave) || { clave, nombre: s.inmueble_nombre, cantidad: 0 };
      g.cantidad += 1;
      grupos.set(clave, g);
    });
    return [...grupos.values()].sort((a, b) => b.cantidad - a.cantidad);
  }, [solicitudes]);

  // Al cambiar de período el inmueble elegido puede no tener solicitudes.
  const elegido = ranking.some((g) => g.clave === inmueble) ? inmueble : '';
  const visibles = elegido ? solicitudes.filter((s) => claveInmueble(s) === elegido) : solicitudes;
  const mayor = ranking[0]?.cantidad || 1;

  return (
    <div className={estilos.pagina}>
      <EncabezadoRedes tituloPestana="PDF solicitados" volverHref="/redes-sociales" volverTexto="Redes Sociales" />
      <main className={estilos.contenido}>
        <div>
          <h1 className={estilos.titulo}>PDF solicitados</h1>
          <div className={estilos.subtitulo}>Quiénes pidieron el PDF de cada inmueble en el catálogo público.</div>
        </div>

        {sesion && <AvisosPorCorreo resultado={router.query.correo} />}

        <div className={propios.filtros}>
          <label className={estilos.campo}>
            Período
            <select className={estilos.control} value={periodo} onChange={(e) => setPeriodo(e.target.value)}>
              {PERIODOS.map((p) => (
                <option key={p.valor} value={p.valor}>{p.nombre}</option>
              ))}
            </select>
          </label>
          <label className={estilos.campo}>
            Inmueble
            <select className={estilos.control} value={elegido} onChange={(e) => setInmueble(e.target.value)}>
              <option value="">Todos</option>
              {ranking.map((g) => (
                <option key={g.clave} value={g.clave}>{g.nombre}</option>
              ))}
            </select>
          </label>
        </div>

        {error && <p className={estilos.error}>{error}</p>}
        {cargando && <p className={estilos.mensaje}>Cargando...</p>}
        {!cargando && !error && solicitudes.length === 0 && (
          <p className={estilos.mensaje}>Nadie solicitó un PDF en este período.</p>
        )}

        {!cargando && solicitudes.length > 0 && (
          <div className={propios.columnas}>
            <section className={estilos.seccion}>
              <h2 className={estilos.seccionTitulo}>Más solicitados</h2>
              <div>
                {ranking.map((g) => (
                  <button
                    key={g.clave}
                    type="button"
                    className={propios.barra}
                    aria-pressed={elegido === g.clave}
                    onClick={() => setInmueble(elegido === g.clave ? '' : g.clave)}
                  >
                    <span className={propios.barraTexto}>
                      {g.nombre} <b>{g.cantidad}</b>
                    </span>
                    <span className={propios.barraLargo} style={{ width: `${(g.cantidad / mayor) * 100}%` }} />
                  </button>
                ))}
              </div>
            </section>

            <section className={estilos.seccion}>
              <h2 className={estilos.seccionTitulo}>
                {visibles.length} {visibles.length === 1 ? 'solicitud' : 'solicitudes'}
              </h2>
              <table className={propios.tabla}>
                <thead>
                  <tr>
                    <th>Asesor</th>
                    <th>Teléfono</th>
                    <th>Inmueble</th>
                    <th>Fecha y hora</th>
                  </tr>
                </thead>
                <tbody>
                  {visibles.map((s) => (
                    <tr key={s.id}>
                      <td>
                        <b>{s.nombre}</b>
                        <small>{s.empresa || 'Sin empresa'}</small>
                      </td>
                      <td>
                        <a href={enlaceTelefono(s.telefono)} target="_blank" rel="noopener noreferrer">{s.telefono}</a>
                      </td>
                      <td>{s.inmueble_nombre}</td>
                      <td>
                        <small>{fechaYHora(s.fecha)}</small>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
