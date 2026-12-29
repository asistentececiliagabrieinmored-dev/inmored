import { supabaseAdmin } from './supabaseAdmin';

// Solo servidor. Arma lo que se publica en /catalogo: elige campo por campo lo
// que sale y limpia los textos, para que nunca se filtren la marca, el captador
// ni teléfonos.

// Celulares bolivianos (8 dígitos que empiezan con 6 o 7), con o sin espacios o guiones.
const CELULAR = /(?<![\d.,])[67](?:[\s-]?\d){7}(?![\d.,]?\d)/;
const PROHIBIDO = [
  /inmo\s?-?red(?![a-z])/i,
  /(?<!santa )cecilia/i,
  /¿?quer[ée]s programar/i,
  /interesados para visitas/i,
  /https?:\/\/|www\.|wa\.me|\S@\S|(?:^|\s)@\w/i,
  CELULAR,
];

function escaparRegex(texto) {
  return texto.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function limpiarTexto(texto, captador = {}) {
  if (!texto) return '';
  const reglas = [...PROHIBIDO];
  if (captador.nombre?.trim()) reglas.push(new RegExp(escaparRegex(captador.nombre.trim()), 'i'));
  const digitos = (captador.telefono || '').replace(/\D/g, '');
  if (digitos.length >= 7) reglas.push(new RegExp(digitos.split('').join('[\\s.-]?')));
  const prohibida = (t) => reglas.some((r) => r.test(t));

  return texto
    .replace(/\r/g, '')
    .split('\n')
    .map((linea) => {
      if (!prohibida(linea)) return linea;
      // En un párrafo largo se quita solo la oración con el dato, no todo el texto.
      if (linea.length <= 160) return null;
      const resto = linea.split(/(?<=[.!?])\s+/).filter((oracion) => !prohibida(oracion));
      return resto.length ? resto.join(' ') : null;
    })
    .filter((linea) => linea !== null)
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function limpiarNombre(nombre, captador) {
  return limpiarTexto(nombre, captador) || 'Inmueble';
}

function formatearPrecio(precio, moneda) {
  if (precio == null) return null;
  const numero = new Intl.NumberFormat('es-BO', { maximumFractionDigits: 2 }).format(precio);
  return `${moneda === 'bob' ? 'Bs' : 'US$'} ${numero}`;
}

export function paraPublicar(fila) {
  const captador = { nombre: fila.captador_nombre, telefono: fila.captador_telefono };
  return {
    id: fila.id,
    nombre: limpiarNombre(fila.nombre, captador),
    tipo: fila.tipo_inmueble?.nombre || null,
    operacion: fila.tipo_transaccion?.nombre || null,
    zona: fila.zona?.nombre || null,
    precio: formatearPrecio(fila.precio, fila.moneda),
    texto: limpiarTexto(fila.copy, captador),
    imagenes: [...fila.imagenes].sort((a, b) => a.orden - b.orden).map((i) => i.url),
  };
}

// Disponibles y con imágenes sin logo ("catalogo"). Los demás no se publican.
export async function inmueblesDelCatalogo(id = null) {
  let consulta = supabaseAdmin
    .from('material_redes')
    .select(
      `id, nombre, moneda, precio, copy, captador_nombre, captador_telefono,
       tipo_inmueble:tipos_inmueble(nombre),
       tipo_transaccion:tipos_transaccion(nombre),
       zona:zonas(nombre),
       imagenes:material_redes_imagenes!inner(url, orden, tipo)`
    )
    .eq('disponible', true)
    .eq('imagenes.tipo', 'catalogo')
    .order('fecha_creacion', { ascending: false });
  if (id != null) consulta = consulta.eq('id', id);

  const { data, error } = await consulta;
  if (error) throw error;
  return (data || []).map(paraPublicar);
}
