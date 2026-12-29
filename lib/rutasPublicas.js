// Páginas públicas para gente de afuera: sin login, sin menú y sin ninguna
// mención de la marca (ni ícono, ni nombre de la app instalable).
export function esRutaPublicaSinMarca(ruta) {
  return ruta === '/catalogo';
}
