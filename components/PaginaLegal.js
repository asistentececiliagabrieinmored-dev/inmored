import Head from 'next/head';

// Diseño compartido de las páginas públicas /privacidad y /terminos
// (las pide Google para publicar la conexión con Google Drive).
export default function PaginaLegal({ titulo, actualizado, children }) {
  return (
    <div>
      <Head>
        <title>{`${titulo} | InmoRed`}</title>
      </Head>
      <div className="top-bar">
        <h1>InmoRed</h1>
      </div>
      <div className="container" style={{ maxWidth: 760, lineHeight: 1.6 }}>
        <h2>{titulo}</h2>
        <p style={{ color: '#555', fontSize: 13 }}>Última actualización: {actualizado}</p>
        {children}
        <p style={{ marginTop: 32, fontSize: 13, color: '#555' }}>
          <a href="/privacidad">Política de privacidad</a> · <a href="/terminos">Condiciones de uso</a>
        </p>
      </div>
    </div>
  );
}
