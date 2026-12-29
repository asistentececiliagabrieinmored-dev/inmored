import { useEffect, useState } from 'react';
import { conectarCorreo, estadoCorreo, probarCorreo } from '../lib/catalogoCliente';
import estilos from '../styles/RedesSociales.module.css';
import propios from '../styles/PdfSolicitados.module.css';

const RESULTADOS = {
  cancelado: 'Se canceló la conexión del correo.',
  'sin-token': 'Google no entregó el permiso permanente. Vuelve a conectar.',
  'sin-permiso': 'Faltó marcar el permiso para enviar correos. Vuelve a conectar y márcalo.',
  error: 'No se pudo conectar el correo. Vuelve a intentarlo.',
};

// Aviso por correo de cada PDF solicitado. Solo lo ven quienes lo reciben
// (usuarios.avisos_catalogo).
export default function AvisosPorCorreo({ resultado }) {
  const [estado, setEstado] = useState(null);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState(RESULTADOS[resultado] || '');
  const [enviado, setEnviado] = useState('');

  useEffect(() => {
    if (RESULTADOS[resultado]) setError(RESULTADOS[resultado]);
  }, [resultado]);

  useEffect(() => {
    estadoCorreo().then(setEstado);
  }, []);

  if (!estado || estado.sinPermiso) return null;

  async function conectar() {
    setOcupado(true);
    setError('');
    const r = await conectarCorreo();
    if (r.url) {
      window.location.href = r.url;
      return;
    }
    setError(r.error);
    setOcupado(false);
  }

  async function probar() {
    setOcupado(true);
    setError('');
    setEnviado('');
    const r = await probarCorreo();
    if (r.error) setError(r.error);
    else setEnviado(`Correo de prueba enviado a ${r.destinatarios.join(' y ')}. Si no llega, revisa la carpeta de spam.`);
    setOcupado(false);
  }

  return (
    <section className={estilos.seccion}>
      <h2 className={estilos.seccionTitulo}>Avisos por correo</h2>
      {estado.error ? (
        <p className={estilos.error}>{estado.error}</p>
      ) : (
        <>
          <p className={propios.nota}>
            {estado.cuenta
              ? `Cada solicitud se avisa a ${estado.destinatarios.join(' y ') || 'nadie todavía'}. Los correos salen de ${estado.cuenta}.`
              : 'Falta conectar la cuenta de Gmail que enviará los avisos. La app solo podrá enviar correos, no leerlos.'}
          </p>
          <div className={propios.filaBotones}>
            {estado.cuenta && (
              <button type="button" className={`${estilos.btnPrimario} ${propios.aparte}`} onClick={probar} disabled={ocupado}>
                Enviar correo de prueba
              </button>
            )}
            <button
              type="button"
              className={estado.cuenta ? estilos.btnChico : `${estilos.btnPrimario} ${propios.aparte}`}
              onClick={conectar}
              disabled={ocupado}
            >
              {estado.cuenta ? 'Cambiar de cuenta' : 'Conectar Gmail'}
            </button>
          </div>
        </>
      )}
      {enviado && <p className={propios.listo} role="status">{enviado}</p>}
      {error && <p className={estilos.error} role="alert">{error}</p>}
    </section>
  );
}
