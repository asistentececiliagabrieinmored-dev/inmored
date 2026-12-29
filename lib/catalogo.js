// Piezas del catálogo público que también usa el navegador del visitante.
// OJO: este archivo se descarga en una página sin marca. No escribir acá el
// nombre de la empresa ni datos del equipo (eso va en lib/catalogoServidor.js).

export function mayuscula(texto) {
  return texto ? texto[0].toUpperCase() + texto.slice(1) : '';
}

export function detalleInmueble(d) {
  return [mayuscula(d.tipo), mayuscula(d.operacion), d.zona && `Zona ${d.zona}`].filter(Boolean).join(' · ');
}

export function nombreDeArchivo(texto) {
  const limpio = texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase();
  return limpio || 'inmueble';
}

// Nombre neutro para las imágenes del catálogo: su dirección es pública.
export function nombreImagenCatalogo(archivo, orden) {
  const extension = { 'image/png': 'png', 'image/webp': 'webp' }[archivo.type] || 'jpg';
  return `${orden === 0 ? 'resumen' : 'foto'}.${extension}`;
}

export const LARGO_NOMBRE = 60;
export const LARGO_TELEFONO = 25;

function unaLinea(valor, largo) {
  if (typeof valor !== 'string') return '';
  return valor.replace(/[\p{C}\s]+/gu, ' ').trim().slice(0, largo);
}

// Revisa los datos del asesor que pide un PDF. La usan el formulario y el servidor.
export function validarAsesor({ nombre, telefono, empresa } = {}) {
  const asesor = {
    nombre: unaLinea(nombre, LARGO_NOMBRE),
    telefono: unaLinea(telefono, LARGO_TELEFONO),
    empresa: unaLinea(empresa, LARGO_NOMBRE),
  };
  const errores = {};
  if (!asesor.nombre) errores.nombre = 'Escribe tu nombre.';
  if (!asesor.telefono) errores.telefono = 'Escribe tu teléfono.';
  else if (!/^[\d\s+()-]+$/.test(asesor.telefono) || asesor.telefono.replace(/\D/g, '').length < 7) {
    errores.telefono = 'Revisa el teléfono: faltan números o hay letras.';
  }
  return { asesor, errores, valido: Object.keys(errores).length === 0 };
}
