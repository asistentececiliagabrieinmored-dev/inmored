import { Html, Head, Main, NextScript } from 'next/document';

// Carga la tipografía Manrope para toda la web y declara la app instalable
// en el celular (manifest + íconos con el logo de InmoRed).
export default function Document() {
  return (
    <Html lang="es">
      <Head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          href="https://fonts.googleapis.com/css2?family=Manrope:wght@400;500;600;700;800&display=swap"
          rel="stylesheet"
        />
        <link rel="manifest" href="/manifest.webmanifest" />
        <meta name="theme-color" content="#06416A" />
        <link rel="icon" type="image/png" sizes="192x192" href="/iconos/icono-192.png" />
        <link rel="apple-touch-icon" href="/iconos/apple-touch-icon.png" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="default" />
        <meta name="apple-mobile-web-app-title" content="InmoRed" />
      </Head>
      <body>
        <Main />
        <NextScript />
      </body>
    </Html>
  );
}
