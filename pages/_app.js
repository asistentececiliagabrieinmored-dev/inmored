import Head from 'next/head';
import dynamic from 'next/dynamic';
import '../styles/globals.css';
import { esRutaPublicaSinMarca } from '../lib/rutasPublicas';

// Se cargan aparte para que las páginas públicas (catálogo) no descarguen el
// menú interno de la app.
const NavegacionMovil = dynamic(() => import('../components/NavegacionMovil'));
const NavegacionEscritorio = dynamic(() => import('../components/NavegacionEscritorio'));

export default function App({ Component, pageProps, router }) {
  const conMenu = !esRutaPublicaSinMarca(router.pathname);
  return (
    <>
      <Head>
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
      </Head>
      {conMenu && <NavegacionEscritorio />}
      <Component {...pageProps} />
      {conMenu && <NavegacionMovil />}
    </>
  );
}
