import { Html, Head, Main, NextScript } from 'next/document';
import { esRutaPublicaSinMarca } from '../lib/rutasPublicas';

// Carga la tipografía Manrope para toda la web y declara la app instalable
// en el celular (manifest + íconos con el logo de InmoRed). El catálogo público
// no lleva nada de la marca: ahí se omiten el manifest, los íconos y el nombre.
export default function Document(props) {
  const sinMarca = esRutaPublicaSinMarca(props.__NEXT_DATA__?.page);
  return (
    <Html lang="es">
      <Head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          href="https://fonts.googleapis.com/css2?family=Manrope:wght@400;500;600;700;800&display=swap"
          rel="stylesheet"
        />
        <meta name="theme-color" content="#06416A" />
        {sinMarca ? (
          <link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Cpath fill='%2306416a' d='M3 11l9-8 9 8v10h-6v-6H9v6H3z'/%3E%3C/svg%3E" />
        ) : (
          <>
            <link rel="manifest" href="/manifest.webmanifest" />
            <link rel="icon" type="image/png" sizes="192x192" href="/iconos/icono-192.png" />
            <link rel="apple-touch-icon" href="/iconos/apple-touch-icon.png" />
            <meta name="apple-mobile-web-app-capable" content="yes" />
            <meta name="mobile-web-app-capable" content="yes" />
            <meta name="apple-mobile-web-app-status-bar-style" content="default" />
            <meta name="apple-mobile-web-app-title" content="InmoRed" />
          </>
        )}
      </Head>
      <body>
        <Main />
        <NextScript />
      </body>
    </Html>
  );
}
