// Conversaciones: catálogos, fechas y acceso a datos. Todo lo que escribe pasa
// por funciones de la base (supabase/conversaciones.sql), que guardan el
// historial con autor y fecha.
import { supabase } from './supabaseClient';

export const ETAPAS = [
  { valor: 'nuevo', texto: 'Nuevo' },
  { valor: 'buscando', texto: 'Buscando' },
  { valor: 'ofrecido', texto: 'Ofrecido' },
  { valor: 'visita', texto: 'Visita' },
  { valor: 'cerrado', texto: 'Cerrado' },
];
export const ORIGENES = [
  { valor: 'facebook', texto: 'Facebook' },
  { valor: 'referido', texto: 'Referido' },
  { valor: 'letrero', texto: 'Letrero' },
  { valor: 'otro', texto: 'Otro' },
];
export const NECESIDADES = [
  { valor: 'busca', texto: 'Busca un inmueble' },
  { valor: 'ofrece', texto: 'Vender o alquilar el suyo' },
];
export const PASOS = [
  { valor: 'llamar', texto: 'Llamar' },
  { valor: 'enviar_opciones', texto: 'Enviar opciones' },
  { valor: 'visitar', texto: 'Visitar' },
];
export const ACCIONES = [
  { valor: 'escribi', texto: 'Escribí' },
  { valor: 'llame', texto: 'Llamé' },
  { valor: 'visitamos', texto: 'Visitamos' },
  { valor: 'no_contesto', texto: 'No contestó' },
];
const TITULOS_AVANCE = {
  registro: 'Conversación registrada.',
  escribi: 'Se le escribió.',
  llame: 'Se le llamó.',
  visitamos: 'Se hizo una visita.',
  no_contesto: 'No contestó.',
};

export const textoDe = (lista, valor) => lista.find((x) => x.valor === valor)?.texto || '';

// Qué mostrar en el historial: lo que se hizo y la nota.
export function textoAvance(a) {
  return [TITULOS_AVANCE[a.tipo], a.nota].filter(Boolean).join(' ');
}

// ---- Fechas (siempre en la hora del celular o la computadora) ----
const dosDigitos = (n) => String(n).padStart(2, '0');
export const horaDe = (f) => `${dosDigitos(f.getHours())}:${dosDigitos(f.getMinutes())}`;
export const fechaParaInput = (f) => `${f.getFullYear()}-${dosDigitos(f.getMonth() + 1)}-${dosDigitos(f.getDate())}`;

export function sumarDias(dias, desde = new Date()) {
  return new Date(desde.getFullYear(), desde.getMonth(), desde.getDate() + dias);
}

// "2026-12-30" + "16:00" -> Date local, o null si falta algo.
export function combinarFechaHora(fecha, hora) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha || '') || !/^\d{2}:\d{2}/.test(hora || '')) return null;
  const [a, m, d] = fecha.split('-').map(Number);
  const [h, min] = hora.split(':').map(Number);
  return new Date(a, m - 1, d, h, min);
}

export function fechaCercana(valor, ahora = new Date()) {
  const f = new Date(valor);
  const dias = Math.round((sumarDias(0, f) - sumarDias(0, ahora)) / 86400000);
  const dia =
    dias === 0 ? 'hoy' : dias === 1 ? 'mañana' : dias === -1 ? 'ayer' : `${dosDigitos(f.getDate())}/${dosDigitos(f.getMonth() + 1)}`;
  return `${dia} ${horaDe(f)}`;
}

export const estaAtrasada = (c, ahora = new Date()) =>
  c.etapa !== 'cerrado' && Boolean(c.proximo_paso_fecha) && new Date(c.proximo_paso_fecha) < ahora;

// Para hoy: lo de hoy y todo lo atrasado.
export const esParaHoy = (c, ahora = new Date()) =>
  c.etapa !== 'cerrado' && Boolean(c.proximo_paso_fecha) && new Date(c.proximo_paso_fecha) < sumarDias(1, ahora);

// ---- Datos ----
const CAMPOS = `id, nombre, telefono, telefono_wa, origen, necesidad, detalle, responsable_id, etapa,
  proximo_paso, proximo_paso_fecha, requerimiento_id, solicitud_id, fecha_creacion, fecha_actualizacion,
  responsable:usuarios!conversaciones_responsable_id_fkey(nombre)`;

export async function cargarConversaciones({ soloHoy = false } = {}) {
  let consulta = supabase.from('conversaciones').select(CAMPOS);
  if (soloHoy) consulta = consulta.neq('etapa', 'cerrado').lt('proximo_paso_fecha', sumarDias(1).toISOString());
  const { data, error } = await consulta.order('proximo_paso_fecha', { ascending: true });
  return { lista: data || [], error };
}

export async function cargarConversacion(id) {
  const { data, error } = await supabase.from('conversaciones').select(CAMPOS).eq('id', id).maybeSingle();
  return { conversacion: data, error };
}

export async function cargarAvances(id) {
  const { data } = await supabase
    .from('conversacion_avances')
    .select('id, tipo, nota, etapa, fecha, usuario:usuarios(nombre)')
    .eq('conversacion_id', id)
    .order('fecha', { ascending: false });
  return data || [];
}

// Cuántas hay para hoy (contador de los menús). Si falta el SQL, 0.
export async function contarParaHoy() {
  const { count } = await supabase
    .from('conversaciones')
    .select('id', { count: 'exact', head: true })
    .neq('etapa', 'cerrado')
    .lt('proximo_paso_fecha', sumarDias(1).toISOString());
  return count || 0;
}

export async function veTodasLasConversaciones() {
  const { data } = await supabase.rpc('ve_todas_conversaciones');
  return data === true;
}

export async function cargarResponsables() {
  const { data } = await supabase.from('usuarios').select('id, nombre').eq('activo', true).order('nombre');
  return data || [];
}

// Al convertir: deja anotado en la conversación el requerimiento o la
// solicitud recién creada. Devuelve false si no se pudo.
export async function vincularConversacion(id, { requerimientoId = null, solicitudId = null }) {
  const { error } = await supabase.rpc('vincular_conversacion', {
    p_id: Number(id),
    p_requerimiento_id: requerimientoId,
    p_solicitud_id: solicitudId,
  });
  return !error;
}

export function mensajeDeError(error) {
  const texto = error?.message || '';
  if (['42P01', 'PGRST202', 'PGRST205'].includes(error?.code) || /schema cache|does not exist/.test(texto)) {
    return 'Falta activar Conversaciones en la base de datos (supabase/conversaciones.sql).';
  }
  return texto || 'No se pudo guardar. Prueba de nuevo.';
}
