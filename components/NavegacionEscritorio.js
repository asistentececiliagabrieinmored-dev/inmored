import { useRouter } from 'next/router';
import { supabase } from '../lib/supabaseClient';
import { useResumenNavegacion } from '../lib/useResumenNavegacion';

// Barra de navegación para computadora (más de 760 px de ancho): reemplaza la
// barra azul de cada página con una sola barra común: logo (lleva al Inicio),
// Inicio, Inmuebles, Coincidencias, Conversaciones, Requerimientos, Redes, Aprobaciones
// (solo gerente) y Cerrar sesión. En el celular no se ve: ahí está la barra de
// abajo (NavegacionMovil).

const RUTAS_SIN_NAVEGACION = ['/', '/login', '/privacidad', '/terminos'];

function Contador({ numero }) {
  if (!numero) return null;
  return (
    <span
      style={{
        marginLeft: 6,
        minWidth: 18,
        height: 18,
        padding: '0 5px',
        borderRadius: 9,
        background: '#b3261e',
        color: 'white',
        fontSize: 11,
        fontWeight: 800,
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {numero}
    </span>
  );
}

export default function NavegacionEscritorio() {
  const router = useRouter();
  const ruta = router.pathname;
  const oculta = RUTAS_SIN_NAVEGACION.includes(ruta) || ruta.startsWith('/api');
  const { email, esGerente, pendientes, nuevas, devueltas, conversaciones } = useResumenNavegacion(!oculta, ruta);

  if (oculta) return null;

  const activa = (prefijo) => ruta === prefijo || ruta.startsWith(prefijo + '/');
  const enlaces = [
    { nombre: 'Inicio', href: '/inicio' },
    { nombre: 'Mis tareas', href: '/mis-tareas', contador: devueltas },
    { nombre: 'Inmuebles', href: '/inmuebles' },
    { nombre: 'Coincidencias', href: '/coincidencias', contador: nuevas },
    { nombre: 'Conversaciones', href: '/conversaciones', contador: conversaciones },
    { nombre: 'Requerimientos', href: '/requerimientos' },
    { nombre: 'Redes', href: '/redes-sociales' },
  ];
  if (esGerente) enlaces.push({ nombre: 'Aprobaciones', href: '/aprobaciones', contador: pendientes });

  async function handleLogout() {
    await supabase.auth.signOut();
    router.replace('/login');
  }

  return (
    <nav className="nav-escritorio" aria-label="Menú principal">
      <a href="/inicio" className="nav-escritorio-marca">
        InmoRed
      </a>
      <div className="nav-escritorio-enlaces">
        {enlaces.map((e) => (
          <a
            key={e.href}
            href={e.href}
            className={`nav-escritorio-enlace ${activa(e.href) ? 'activo' : ''}`}
            aria-current={activa(e.href) ? 'page' : undefined}
          >
            {e.nombre}
            <Contador numero={e.contador} />
          </a>
        ))}
      </div>
      <div className="nav-escritorio-usuario">
        <span>{email}</span>
        <button type="button" onClick={handleLogout}>
          Cerrar sesión
        </button>
      </div>
    </nav>
  );
}
