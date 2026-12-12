import PaginaLegal from '../components/PaginaLegal';

export default function Terminos() {
  return (
    <PaginaLegal titulo="Condiciones de uso" actualizado="12 de diciembre de 2026">
      <p>
        Esta aplicación (inmored-dusky.vercel.app) es propiedad de InmoRed, inmobiliaria de Santa
        Cruz de la Sierra, Bolivia, y es de uso interno de su equipo.
      </p>

      <h3>Uso permitido</h3>
      <p>
        Solo pueden usarla las personas a quienes InmoRed les dio un usuario. Cada usuario es
        responsable de mantener su acceso en reserva y de que la información que carga sea
        correcta. La información de propietarios, inmuebles y documentos es confidencial y solo
        puede usarse para la gestión comercial de InmoRed.
      </p>

      <h3>Google Drive</h3>
      <p>
        La aplicación se conecta a la cuenta de Google Drive de InmoRed únicamente para crear,
        nombrar y organizar las carpetas de las captaciones, como se explica en la{' '}
        <a href="/privacidad">política de privacidad</a>. El acceso se puede revocar en cualquier
        momento desde la cuenta de Google.
      </p>

      <h3>Disponibilidad y cambios</h3>
      <p>
        InmoRed puede modificar la aplicación, estas condiciones o suspender el acceso de un
        usuario cuando lo considere necesario. La aplicación se ofrece tal cual, como herramienta
        de trabajo interna.
      </p>
    </PaginaLegal>
  );
}
