import { useEffect, useState } from 'react';
import { useRouter } from 'next/router';
import { supabase } from '../lib/supabaseClient';
import { useResumenNavegacion } from '../lib/useResumenNavegacion';
import estilos from '../styles/NavegacionMovil.module.css';

// Navegación para el celular: barra fija abajo (Inicio,
// Conversaciones, Coincidencias, Inmuebles, Más; el resto va en "Más") y
// botón "Cargar" en los listados. En computadora no se
// ve (lo oculta el CSS a partir de 761 px de ancho).

// Páginas sin sesión o sin navegación (login, páginas legales, redirección).
const RUTAS_SIN_NAVEGACION = ['/', '/login', '/privacidad', '/terminos'];

// Listados donde aparece el botón flotante "Cargar".
const RUTAS_CON_CARGAR = ['/inmuebles', '/requerimientos', '/referencias', '/redes-sociales'];
// En Conversaciones el botón va directo al registro.
const RUTA_CONVERSACIONES = '/conversaciones';

const ICONOS = {
  inicio: 'M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
  inmuebles: 'M4 21V5a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1v16M15 9h4a1 1 0 0 1 1 1v11M3 21h18M8 8h3M8 12h3M8 16h3',
  coincidencias: 'M9 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10zM15 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10z',
  requerimientos: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM21 21l-4.5-4.5',
  redes: 'M4 5h16v14H4zM4 15l4-4 4 4 3-3 5 5M15.5 9.5h.01',
  tareas: 'M9 6h11M9 12h11M9 18h11M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2',
  aprobar: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM8 12l3 3 5-6',
  conversaciones: 'M4 5h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1h-8l-5 4v-4H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zM8 10h8M8 13h5',
  mas: 'M4 7h16M4 12h16M4 17h16',
  referencias: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
  solicitud: 'M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5M12 11v6M9 14h6',
  historica: 'M3 12a9 9 0 1 0 3-6.7M3 4v5h5M12 7v5l3 2',
  salir: 'M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 17l5-5-5-5M15 12H4',
  mas_simbolo: 'M12 5v14M5 12h14',
  cerrar: 'M6 6l12 12M18 6L6 18',
};

const CARGAS = [
  { nombre: 'Nueva solicitud de captación', detalle: 'Pasa por aprobación del gerente', href: '/inmuebles/nueva-solicitud', icono: 'solicitud', principal: true },
  { nombre: 'Carga histórica', href: '/inmuebles/carga-historica', icono: 'historica' },
  { nombre: 'Nueva conversación', href: '/conversaciones/nueva', icono: 'conversaciones' },
  { nombre: 'Nuevo requerimiento', href: '/requerimientos/nueva', icono: 'requerimientos' },
  { nombre: 'Nueva referencia externa', href: '/referencias/nueva', icono: 'referencias' },
  { nombre: 'Material para Redes Sociales', href: '/redes-sociales/nuevo', icono: 'redes' },
];

function Icono({ nombre, tamano = 24 }) {
  return (
    <svg aria-hidden="true" width={tamano} height={tamano} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d={ICONOS[nombre]} />
    </svg>
  );
}

export default function NavegacionMovil() {
  const router = useRouter();
  const ruta = router.pathname;
  const oculta = RUTAS_SIN_NAVEGACION.includes(ruta) || ruta.startsWith('/api');

  const { email, esGerente, pendientes, nuevas, devueltas, conversaciones } = useResumenNavegacion(!oculta, ruta);
  const [hoja, setHoja] = useState(null); // 'cargar' | 'mas' | null

  // Tocar el logo "InmoRed" de la barra de arriba lleva al Inicio.
  useEffect(() => {
    if (oculta) return;
    function alTocar(e) {
      if (e.target.closest && e.target.closest('.top-bar h1, [data-marca]')) router.push('/inicio');
    }
    document.addEventListener('click', alTocar);
    return () => document.removeEventListener('click', alTocar);
  }, [oculta]);

  // Cierra la hoja al cambiar de página.
  useEffect(() => {
    setHoja(null);
  }, [ruta]);

  if (oculta) return null;

  async function handleLogout() {
    await supabase.auth.signOut();
    router.replace('/login');
  }

  function activa(prefijo) {
    return ruta === prefijo || ruta.startsWith(prefijo + '/');
  }

  const pestanas = [
    { nombre: 'Inicio', href: '/inicio', icono: 'inicio', activa: activa('/inicio'), contador: devueltas },
    { nombre: 'Convers.', href: '/conversaciones', icono: 'conversaciones', activa: activa('/conversaciones'), contador: conversaciones },
    { nombre: 'Coincid.', href: '/coincidencias', icono: 'coincidencias', activa: activa('/coincidencias'), contador: nuevas },
    { nombre: 'Inmuebles', href: '/inmuebles', icono: 'inmuebles', activa: activa('/inmuebles') },
  ];
  const masActiva = activa('/mis-tareas') || activa('/requerimientos') || activa('/referencias') || activa('/redes-sociales') || activa('/aprobaciones');

  const conCargar = RUTAS_CON_CARGAR.includes(ruta);

  return (
    <>
      {conCargar && (
        <button type="button" className={estilos.botonCargar} onClick={() => setHoja('cargar')}>
          <Icono nombre="mas_simbolo" tamano={22} />
          Cargar
        </button>
      )}

      {ruta === RUTA_CONVERSACIONES && (
        <a href="/conversaciones/nueva" className={estilos.botonCargar} style={{ color: '#ffffff', background: '#06416a', textDecoration: 'none' }}>
          <Icono nombre="mas_simbolo" tamano={22} />
          Nueva
        </a>
      )}

      <nav className={estilos.barra} aria-label="Menú principal" style={{ gridTemplateColumns: `repeat(${pestanas.length + 1}, minmax(0, 1fr))` }}>
        {pestanas.map((p) => (
          <a key={p.href} href={p.href} className={`${estilos.pestana} ${p.activa ? estilos.pestanaActiva : ''}`} aria-current={p.activa ? 'page' : undefined}>
            <span className={estilos.iconoPestana}>
              <Icono nombre={p.icono} />
              {p.contador > 0 && <span className={estilos.contador}>{p.contador}</span>}
            </span>
            {p.nombre}
          </a>
        ))}
        <button type="button" className={`${estilos.pestana} ${masActiva ? estilos.pestanaActiva : ''}`} onClick={() => setHoja('mas')}>
          <span className={estilos.iconoPestana}>
            <Icono nombre="mas" />
            {esGerente && pendientes > 0 && <span className={estilos.contador}>{pendientes}</span>}
          </span>
          Más
        </button>
      </nav>

      {hoja && (
        <div className={estilos.fondo} onClick={() => setHoja(null)}>
          <div className={estilos.hoja} role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <div className={estilos.agarradera} />
            <div className={estilos.hojaEncabezado}>
              <h2>{hoja === 'cargar' ? '¿Qué quieres cargar?' : 'Más opciones'}</h2>
              <button type="button" className={estilos.cerrar} aria-label="Cerrar" onClick={() => setHoja(null)}>
                <Icono nombre="cerrar" tamano={22} />
              </button>
            </div>

            {hoja === 'cargar' &&
              CARGAS.map((c) => (
                <a key={c.href} href={c.href} className={`${estilos.opcion} ${c.principal ? estilos.opcionPrincipal : ''}`}>
                  <Icono nombre={c.icono} />
                  <span>
                    <span className={estilos.opcionTitulo}>{c.nombre}</span>
                    {c.detalle && <span className={estilos.opcionDetalle}>{c.detalle}</span>}
                  </span>
                </a>
              ))}

            {hoja === 'mas' && (
              <>
                <a href="/mis-tareas" className={estilos.opcion}>
                  <Icono nombre="tareas" />
                  <span>
                    <span className={estilos.opcionTitulo}>Mis tareas pendientes</span>
                    {devueltas > 0 && (
                      <span className={estilos.opcionDetalle}>
                        {devueltas} {devueltas === 1 ? 'captación devuelta' : 'captaciones devueltas'} para corregir
                      </span>
                    )}
                  </span>
                </a>
                {esGerente && (
                  <a href="/aprobaciones" className={estilos.opcion}>
                    <Icono nombre="aprobar" />
                    <span>
                      <span className={estilos.opcionTitulo}>Aprobaciones</span>
                      {pendientes > 0 && (
                        <span className={estilos.opcionDetalle}>
                          {pendientes} {pendientes === 1 ? 'pendiente' : 'pendientes'}
                        </span>
                      )}
                    </span>
                  </a>
                )}
                <a href="/requerimientos" className={estilos.opcion}>
                  <Icono nombre="requerimientos" />
                  <span className={estilos.opcionTitulo}>Requerimientos</span>
                </a>
                <a href="/redes-sociales" className={estilos.opcion}>
                  <Icono nombre="redes" />
                  <span className={estilos.opcionTitulo}>Redes Sociales</span>
                </a>
                <a href="/redes-sociales/pdf-solicitados" className={estilos.opcion}>
                  <Icono nombre="solicitud" />
                  <span className={estilos.opcionTitulo}>PDF solicitados del catálogo</span>
                </a>
                <a href="/referencias" className={estilos.opcion}>
                  <Icono nombre="referencias" />
                  <span className={estilos.opcionTitulo}>Referencias externas</span>
                </a>
                <button type="button" className={estilos.opcion} onClick={() => setHoja('cargar')}>
                  <Icono nombre="mas_simbolo" />
                  <span className={estilos.opcionTitulo}>Cargar algo nuevo</span>
                </button>
                <button type="button" className={estilos.opcion} onClick={handleLogout}>
                  <Icono nombre="salir" />
                  <span>
                    <span className={estilos.opcionTitulo}>Cerrar sesión</span>
                    {email && <span className={estilos.opcionDetalle}>{email}</span>}
                  </span>
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
}
