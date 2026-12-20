// Ofertas por WhatsApp sin API: se abre el chat (wa.me) con el mensaje ya
// escrito y lo envía la persona. La app nunca envía nada sola.

export const DIAS_SEGUIMIENTO = 3;

// Deja el número como lo pide wa.me: solo dígitos y con código de país.
// Los celulares de Bolivia (8 dígitos, empiezan con 6 o 7) reciben el 591.
// Devuelve null si el número no sirve para WhatsApp.
export function normalizarTelefono(telefono) {
  const texto = String(telefono || '').trim();
  let digitos = texto.replace(/\D/g, '').replace(/^00/, '');
  if (/^0[67]\d{7}$/.test(digitos)) digitos = digitos.slice(1);
  if (/^[67]\d{7}$/.test(digitos)) return `591${digitos}`;
  if (/^591/.test(digitos)) return /^591[67]\d{7}$/.test(digitos) ? digitos : null;
  return digitos.length >= 10 && digitos.length <= 15 ? digitos : null;
}

export function enlaceWhatsApp(telefono, mensaje) {
  const numero = normalizarTelefono(telefono);
  return numero ? `https://wa.me/${numero}?text=${encodeURIComponent(mensaje)}` : null;
}

// "Casa en venta en Zona Norte". Se usa la zona y no la dirección exacta, ni
// el nombre interno o el contacto de la otra inmobiliaria, porque el texto
// le llega al cliente.
function describir(c) {
  const p = c.inmueble || c.referencia;
  const partes = [p.tipo?.nombre || 'Inmueble'];
  if (p.transaccion?.nombre) partes.push(`en ${p.transaccion.nombre.toLowerCase()}`);
  if (p.zona?.nombre) partes.push(`en ${p.zona.nombre}`);
  return partes.join(' ');
}

export function mensajeOferta(c, precio) {
  const p = c.inmueble || c.referencia;
  const detalles = [
    p.dormitorios ? `${p.dormitorios} dormitorio${Number(p.dormitorios) === 1 ? '' : 's'}` : null,
    p.banos ? `${p.banos} baño${Number(p.banos) === 1 ? '' : 's'}` : null,
    precio ? `Precio: ${precio}` : null,
  ].filter(Boolean);
  return [
    'Hola, le escribo de InmoRed. Tenemos un inmueble que puede interesarle:',
    [describir(c), ...detalles].join('\n'),
    '¿Quiere que le envíe más información?',
  ].join('\n\n');
}

export function mensajeSeguimiento(c) {
  return `Hola, le escribo de InmoRed. ¿Pudo ver el inmueble que le comenté? (${describir(c)})\n\nSi no es lo que busca, cuénteme y le busco otras opciones.`;
}

// Último contacto: lo más reciente entre la marca "Ofrecido" y el último envío.
export function ultimoContacto(c) {
  const fechas = [c.fecha_estado, c.fecha_ultimo_envio].filter(Boolean).map((f) => new Date(f).getTime());
  return fechas.length ? Math.max(...fechas) : null;
}

export function necesitaSeguimiento(c, ahora = Date.now()) {
  if (c.estado !== 'ofrecido') return false;
  const ultimo = ultimoContacto(c);
  return ultimo != null && ahora - ultimo >= DIAS_SEGUIMIENTO * 24 * 60 * 60 * 1000;
}
