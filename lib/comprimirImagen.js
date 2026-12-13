// Achica las imágenes en el navegador antes de subirlas a Supabase Storage.
//
// Política acordada con Romano (2026-12-13): los originales en alta calidad
// van a la carpeta de Google Drive de cada captación (se suben a mano allí);
// la app guarda solo versiones livianas para no llenar el plan gratis de
// Supabase. Los videos van a YouTube (no listado), nunca a la app.
//
// Se guarda en JPEG (no WebP) porque las fotos y artes se descargan desde la
// sección Redes Sociales para publicarlas, y algunas apps (Instagram, Marketplace,
// WhatsApp) no siempre aceptan WebP.
//
// Si algo falla (por ejemplo una foto HEIC que el navegador no sabe abrir) se
// sube el archivo original: comprimir nunca debe impedir una subida.

export const PERFILES = {
  // Fotos del inmueble y material de redes.
  foto: { maxLado: 1600, calidad: 0.82 },
  // Artes de diseño: llevan texto chico, se dejan un poco más grandes y nítidos.
  arte: { maxLado: 2048, calidad: 0.9 },
  // Documentos fotografiados (carnet, folio real...): que se lean bien.
  documento: { maxLado: 2400, calidad: 0.85 },
};

const NO_COMPRIMIR = ['image/gif', 'image/svg+xml'];

function esImagenComprimible(file) {
  return file && file.type && file.type.startsWith('image/') && !NO_COMPRIMIR.includes(file.type);
}

async function decodificar(file) {
  // createImageBitmap respeta la orientación de la foto del celular (EXIF).
  if (typeof createImageBitmap === 'function') {
    try {
      return await createImageBitmap(file, { imageOrientation: 'from-image' });
    } catch (e) {
      // Algunos navegadores no aceptan opciones: se prueba con <img>.
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function aBlob(canvas, calidad) {
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', calidad));
}

export async function comprimirImagen(file, perfil = 'foto') {
  if (!esImagenComprimible(file) || typeof document === 'undefined') return file;
  const { maxLado, calidad } = PERFILES[perfil] || PERFILES.foto;

  try {
    const imagen = await decodificar(file);
    const ancho = imagen.width;
    const alto = imagen.height;
    const escala = Math.min(1, maxLado / Math.max(ancho, alto));
    const w = Math.round(ancho * escala);
    const h = Math.round(alto * escala);

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    // Fondo blanco para PNG con transparencia (JPEG no tiene transparencia).
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(imagen, 0, 0, w, h);
    if (imagen.close) imagen.close();

    const blob = await aBlob(canvas, calidad);
    if (!blob) return file;
    // Si ya era una imagen chica y liviana, se deja como estaba.
    if (escala === 1 && blob.size >= file.size) return file;

    const base = (file.name || 'imagen').replace(/\.[^.]+$/, '');
    return new File([blob], `${base}.jpg`, { type: 'image/jpeg', lastModified: Date.now() });
  } catch (e) {
    return file;
  }
}
