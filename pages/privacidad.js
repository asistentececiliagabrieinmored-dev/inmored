import PaginaLegal from '../components/PaginaLegal';

export default function Privacidad() {
  return (
    <PaginaLegal titulo="Política de privacidad" actualizado="12 de diciembre de 2026">
      <p>
        InmoRed es una inmobiliaria de Santa Cruz de la Sierra, Bolivia. Esta aplicación
        (inmored-dusky.vercel.app) es una herramienta interna para el personal de InmoRed: sirve
        para registrar y gestionar las captaciones de inmuebles. Solo pueden ingresar los
        usuarios autorizados por InmoRed.
      </p>

      <h3>Qué datos usamos</h3>
      <p>
        Guardamos los datos que el equipo carga sobre cada captación: datos del inmueble, del
        propietario, documentos de respaldo y material de marketing. Estos datos se usan
        únicamente para la gestión comercial de InmoRed y no se venden ni se ceden a terceros.
      </p>

      <h3>Acceso a Google Drive</h3>
      <p>
        La aplicación se conecta a la cuenta de Google Drive de la propia empresa InmoRed, con el
        permiso limitado <code>drive.file</code>. Con ese permiso la aplicación solo puede ver y
        modificar las carpetas y archivos que ella misma crea; no tiene acceso al resto del
        Drive. Lo usamos exclusivamente para:
      </p>
      <ul>
        <li>crear una carpeta por cada captación, con sus subcarpetas de trabajo;</li>
        <li>crear dentro de ella un documento con la descripción del inmueble;</li>
        <li>renombrar y mover esas carpetas según el estado de la captación.</li>
      </ul>
      <p>
        La aplicación no borra archivos, no lee otros documentos y no comparte la información de
        Google con terceros. También se guarda el correo de la cuenta conectada, para mostrar
        qué cuenta está en uso. El uso de la información recibida de las API de Google cumple la{' '}
        <a
          href="https://developers.google.com/terms/api-services-user-data-policy"
          target="_blank"
          rel="noreferrer"
        >
          Política de datos de usuario de los servicios de API de Google
        </a>
        , incluidos sus requisitos de uso limitado.
      </p>

      <h3>Seguridad y conservación</h3>
      <p>
        Los datos se guardan en servicios con acceso restringido al equipo de InmoRed. La
        autorización de Google se guarda en un espacio al que solo accede el servidor de la
        aplicación. InmoRed puede revocar el acceso en cualquier momento desde la configuración
        de seguridad de su cuenta de Google.
      </p>

      <h3>Contacto</h3>
      <p>
        Para consultas sobre esta política o sobre tus datos, comunícate con InmoRed en Santa
        Cruz de la Sierra, Bolivia, a través de sus canales de atención.
      </p>
    </PaginaLegal>
  );
}
