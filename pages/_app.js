import Head from 'next/head';
import '../styles/globals.css';
import NavegacionMovil from '../components/NavegacionMovil';
import NavegacionEscritorio from '../components/NavegacionEscritorio';

export default function App({ Component, pageProps }) {
  return (
    <>
      <Head>
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
      </Head>
      <NavegacionEscritorio />
      <Component {...pageProps} />
      <NavegacionMovil />
    </>
  );
}
