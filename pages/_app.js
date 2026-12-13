import Head from 'next/head';
import '../styles/globals.css';
import NavegacionMovil from '../components/NavegacionMovil';

export default function App({ Component, pageProps }) {
  return (
    <>
      <Head>
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
      </Head>
      <Component {...pageProps} />
      <NavegacionMovil />
    </>
  );
}
