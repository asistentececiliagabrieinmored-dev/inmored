// Código con el que cada inmueble figura en su carpeta de Google Drive
// (mismo criterio que pages/api/drive/carpeta.js): CAP-0012 si vino de una
// solicitud de captación, INM-0034 si es de carga histórica.
export function codigoDrive(inmueble) {
  if (!inmueble) return '';
  return inmueble.solicitud_id
    ? `CAP-${String(inmueble.solicitud_id).padStart(4, '0')}`
    : `INM-${String(inmueble.id).padStart(4, '0')}`;
}
