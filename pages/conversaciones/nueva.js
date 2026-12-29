import { useEffect } from 'react';
import { useRouter } from 'next/router';
import { useUsuarioActual } from '../../lib/useUsuarioActual';
import { FormularioConversacion } from '../../components/Conversaciones';

export default function NuevaConversacion() {
  const router = useRouter();
  const { cargando, sesion, usuario } = useUsuarioActual();

  useEffect(() => {
    if (!cargando && !sesion) router.replace('/login');
  }, [cargando, sesion]);

  return (
    <div>
      <div className="top-bar">
        <h1>InmoRed</h1>
        <a href="/conversaciones" className="logout-link" style={{ color: 'white' }}>
          Cancelar
        </a>
      </div>
      <div className="container" style={{ maxWidth: 600 }}>
        <h2 style={{ marginTop: 0 }}>Nueva conversación</h2>
        {sesion && !cargando ? <FormularioConversacion usuario={usuario} /> : <p>Cargando...</p>}
      </div>
    </div>
  );
}
