import Anthropic from '@anthropic-ai/sdk';
import { supabaseAdmin } from '../../lib/supabaseAdmin';
import {
  buscarRequerimientosCoincidentes,
  buscarCoincidenciasParaRequerimiento,
  formatearResumenCoincidencias,
  formatearDetalleReferencia,
  criteriosDesdeRequerimiento,
  guardarCoincidenciasDeCandidato,
  guardarCoincidenciasDeRequerimiento,
} from '../../lib/matching';

// Un mensaje puede encadenar varias llamadas a Claude (extracción de datos +
// filtro de ubicación del matching). Con el límite por defecto de Vercel la
// función se cortaba antes de responder y el bot quedaba en silencio.
export const config = {
  maxDuration: 60,
};

const TELEGRAM_TOKEN = process.env.TELEGRAM_BOT_TOKEN;
const WEBHOOK_SECRET = process.env.TELEGRAM_WEBHOOK_SECRET;
const RETENCION_DIAS_DEFECTO = 30; // fallback cuando no se identifica el tipo de transacción
const RETENCION_DIAS_VENTA_DEFECTO = 60;
const RETENCION_DIAS_ALQUILER_DEFECTO = 30;

const anthropic = new Anthropic();

const nullableString = (description) => ({
  anyOf: [{ type: 'string', description }, { type: 'null' }],
});
const nullableNumber = (description) => ({
  anyOf: [{ type: 'number', description }, { type: 'null' }],
});

function construirEsquemaReferencia({ tiposInmueble, tiposTransaccion, zonas }) {
  return {
    type: 'object',
    properties: {
      tipoInmuebleId: {
        anyOf: [
          {
            type: 'integer',
            enum: tiposInmueble.map((t) => t.id),
            description: 'ID del tipo de inmueble que más se ajusta, de la lista dada en el system prompt.',
          },
          { type: 'null' },
        ],
      },
      tipoTransaccionId: {
        anyOf: [
          {
            type: 'integer',
            enum: tiposTransaccion.map((t) => t.id),
            description: 'ID del tipo de transacción que más se ajusta, de la lista dada en el system prompt.',
          },
          { type: 'null' },
        ],
      },
      zonaId: {
        anyOf: [
          {
            type: 'integer',
            enum: zonas.map((z) => z.id),
            description:
              'ID de la zona mencionada o razonablemente equivalente, de la lista dada en el system prompt. ' +
              'null si no se menciona ninguna zona identificable.',
          },
          { type: 'null' },
        ],
      },
      ubicacion: nullableString('Dirección o referencia de ubicación exacta, si se menciona.'),
      precio: nullableNumber(
        'Precio del inmueble tal cual aparece en el mensaje, solo el valor numérico sin símbolos. ' +
          'No convertir de moneda: si dice "Bs. 22.000" el valor es 22000, no una conversión a dólares.'
      ),
      moneda: {
        anyOf: [
          {
            type: 'string',
            enum: ['usd', 'bob'],
            description: 'Moneda del precio: "usd" si está en dólares americanos, "bob" si está en bolivianos (Bs.).',
          },
          { type: 'null' },
        ],
      },
      dimensiones: nullableString('Superficie o dimensiones mencionadas (ej: "500 m2", "12x30").'),
      dormitorios: nullableNumber('Cantidad de dormitorios mencionada, solo el número entero.'),
      contacto_nombre: nullableString('Nombre de la persona de contacto, si se menciona.'),
      contacto_telefono: nullableString('Teléfono de contacto, si se menciona.'),
      descripcion: { type: 'string', description: 'Resumen breve (1-2 frases) del inmueble, en español.' },
      pareceRequerimientoCliente: {
        type: 'boolean',
        description:
          'true si el mensaje NO es un anuncio de un inmueble disponible, sino que el asesor está describiendo ' +
          'lo que un cliente suyo está buscando/necesita (ej: "tengo un cliente que quiere comprar...", ' +
          '"busco para un cliente..."). false en cualquier otro caso, incluyendo mensajes reenviados de ' +
          'WhatsApp que anuncian un inmueble en venta/alquiler/anticrético.',
      },
    },
    required: [
      'tipoInmuebleId',
      'tipoTransaccionId',
      'zonaId',
      'ubicacion',
      'precio',
      'dimensiones',
      'contacto_nombre',
      'contacto_telefono',
      'descripcion',
      'moneda',
      'dormitorios',
      'pareceRequerimientoCliente',
    ],
    additionalProperties: false,
  };
}

// Telegram rechaza mensajes de más de 4096 caracteres (y el rechazo no se ve
// desde el chat: el bot simplemente no responde). Un resumen con muchas
// coincidencias lo supera fácil, así que se parte en varios mensajes cortando
// entre líneas.
const LARGO_MAXIMO_MENSAJE = 4000;

function partirEnMensajes(texto) {
  const partes = [];
  let actual = '';
  for (const linea of texto.split('\n')) {
    const lineaSegura = linea.slice(0, LARGO_MAXIMO_MENSAJE);
    if (actual && actual.length + 1 + lineaSegura.length > LARGO_MAXIMO_MENSAJE) {
      partes.push(actual);
      actual = lineaSegura;
    } else {
      actual = actual ? `${actual}\n${lineaSegura}` : lineaSegura;
    }
  }
  if (actual) partes.push(actual);
  return partes;
}

async function enviarMensaje(chatId, texto) {
  for (const parte of partirEnMensajes(texto)) {
    const respuesta = await fetch(`https://api.telegram.org/bot${TELEGRAM_TOKEN}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text: parte }),
    });
    if (!respuesta.ok) {
      console.error('Telegram rechazó el mensaje:', respuesta.status, await respuesta.text());
    }
  }
}

async function extraerDatosReferencia(texto, catalogos) {
  const { tiposInmueble, tiposTransaccion, zonas } = catalogos;

  const listaTipos = tiposInmueble.map((t) => `${t.id}=${t.nombre}`).join(', ');
  const listaTransacciones = tiposTransaccion.map((t) => `${t.id}=${t.nombre}`).join(', ');
  const listaZonas = zonas.map((z) => `${z.id}=${z.nombre}`).join(', ');

  const respuesta = await anthropic.messages.create({
    model: 'claude-haiku-4-5',
    max_tokens: 1024,
    system:
      'Extraés datos estructurados de mensajes de WhatsApp reenviados que describen inmuebles ' +
      'en venta, alquiler o anticrético en Santa Cruz de la Sierra, Bolivia.\n\n' +
      `Tipos de inmueble disponibles (id=nombre): ${listaTipos}\n` +
      `Tipos de transacción disponibles (id=nombre): ${listaTransacciones}\n` +
      `Zonas disponibles (id=nombre): ${listaZonas}\n\n` +
      'Elegí el ID que mejor corresponda de cada lista, aunque el mensaje no use exactamente el mismo texto ' +
      '(con o sin tildes, mayúsculas, abreviado, etc.) — vos entendés el significado, no hace falta una ' +
      'coincidencia literal. Para zonaId, dejalo en null si no podés identificar razonablemente a qué zona de ' +
      'la lista corresponde. Si un dato no aparece en el texto, dejalo en null. No inventes información que no ' +
      'esté en el mensaje.\n\n' +
      'Importante: algunos mensajes no son anuncios de inmuebles sino que el asesor está contando lo que un ' +
      'cliente suyo busca (ej: "tengo un cliente que quiere comprar un depa en Equipetrol"). Detectá ese caso ' +
      'con pareceRequerimientoCliente.',
    messages: [{ role: 'user', content: texto }],
    output_config: {
      format: { type: 'json_schema', schema: construirEsquemaReferencia(catalogos) },
    },
  });

  const bloqueTexto = respuesta.content.find((b) => b.type === 'text');
  return bloqueTexto ? JSON.parse(bloqueTexto.text) : null;
}

function construirEsquemaRequerimiento({ tiposInmueble, tiposTransaccion, zonas }) {
  return {
    type: 'object',
    properties: {
      tipoInmuebleId: {
        anyOf: [
          {
            type: 'integer',
            enum: tiposInmueble.map((t) => t.id),
            description: 'ID del tipo de inmueble que más se ajusta, de la lista dada en el system prompt.',
          },
          { type: 'null' },
        ],
      },
      tipoTransaccionId: {
        anyOf: [
          {
            type: 'integer',
            enum: tiposTransaccion.map((t) => t.id),
            description: 'ID del tipo de transacción que más se ajusta, de la lista dada en el system prompt.',
          },
          { type: 'null' },
        ],
      },
      zonaIds: {
        type: 'array',
        items: { type: 'integer', enum: zonas.map((z) => z.id) },
        description:
          'IDs de las zonas SOLO si el cliente nombra explícitamente una zona/barrio conocido (o una variante ' +
          'clara de escritura de uno). Si el cliente solo menciona una calle, avenida o anillo puntual (sin ' +
          'nombrar una zona), dejá este array vacío y usá ubicacionReferencia en su lugar — no adivines a qué ' +
          'zona pertenece geográficamente esa dirección.',
      },
      ubicacionReferencia: nullableString(
        'Ubicación específica mencionada (avenida, anillo, barrio puntual) que no sea exactamente una de las zonas listadas.'
      ),
      presupuestoMin: nullableNumber(
        'Presupuesto mínimo mencionado, tal cual en la moneda que diga el cliente (no convertir).'
      ),
      presupuestoMax: nullableNumber(
        'Presupuesto máximo mencionado, tal cual en la moneda que diga el cliente (no convertir).'
      ),
      presupuestoMoneda: {
        type: 'string',
        enum: ['usd', 'bob'],
        description:
          'Moneda del presupuesto: "bob" si habla de bolivianos (Bs, Bs., bolivianos), "usd" si habla de ' +
          'dólares ($, $us, USD, dólares) o si no lo aclara.',
      },
      dormitoriosMin: nullableNumber('Cantidad mínima de dormitorios mencionada.'),
      descripcion: { type: 'string', description: 'Resumen breve (1-2 frases) de otros detalles del requerimiento.' },
    },
    required: [
      'tipoInmuebleId',
      'tipoTransaccionId',
      'zonaIds',
      'ubicacionReferencia',
      'presupuestoMin',
      'presupuestoMax',
      'presupuestoMoneda',
      'dormitoriosMin',
      'descripcion',
    ],
    additionalProperties: false,
  };
}

async function extraerDatosRequerimiento(texto, catalogos) {
  const { tiposInmueble, tiposTransaccion, zonas } = catalogos;

  const listaTipos = tiposInmueble.map((t) => `${t.id}=${t.nombre}`).join(', ');
  const listaTransacciones = tiposTransaccion.map((t) => `${t.id}=${t.nombre}`).join(', ');
  const listaZonas = zonas.map((z) => `${z.id}=${z.nombre}`).join(', ');

  const respuesta = await anthropic.messages.create({
    model: 'claude-haiku-4-5',
    max_tokens: 1024,
    system:
      'Extraés los datos de un requerimiento de un cliente (lo que un asesor inmobiliario escribe sobre lo ' +
      'que su cliente está buscando) en Santa Cruz de la Sierra, Bolivia.\n\n' +
      `Tipos de inmueble disponibles (id=nombre): ${listaTipos}\n` +
      `Tipos de transacción disponibles (id=nombre): ${listaTransacciones}\n` +
      `Zonas disponibles (id=nombre): ${listaZonas}\n\n` +
      'Para zonaIds: elegí la o las zonas más parecidas de la lista SOLO si el cliente nombra explícitamente ' +
      'una zona o barrio conocido (sinónimos y variantes de escritura sí cuentan). Si el cliente solo da una ' +
      'calle, avenida o anillo específico sin nombrar una zona, dejá zonaIds vacío y usá ubicacionReferencia — ' +
      'no adivines a qué zona pertenece esa dirección. No inventes información que no esté en el mensaje.',
    messages: [{ role: 'user', content: texto }],
    output_config: {
      format: { type: 'json_schema', schema: construirEsquemaRequerimiento(catalogos) },
    },
  });

  const bloqueTexto = respuesta.content.find((b) => b.type === 'text');
  return bloqueTexto ? JSON.parse(bloqueTexto.text) : null;
}

async function manejarActivacion(chatId, texto, usuarioExistente) {
  const { data: codigoFila } = await supabaseAdmin
    .from('codigos_activacion_telegram')
    .select('id, usuario_id, dias_acceso, fecha_expiracion, usado')
    .eq('codigo', texto)
    .maybeSingle();

  if (!codigoFila) {
    await enviarMensaje(
      chatId,
      usuarioExistente
        ? 'Tu acceso venció. Pedile a Romano un código de activación nuevo y enviámelo acá.'
        : 'Hola 👋 Para activar tu acceso, enviame el código de activación que te dio Romano.'
    );
    return;
  }

  if (codigoFila.usado) {
    await enviarMensaje(chatId, 'Ese código ya fue usado. Pedí uno nuevo.');
    return;
  }

  if (new Date(codigoFila.fecha_expiracion) < new Date()) {
    await enviarMensaje(chatId, 'Ese código venció antes de que lo usaras. Pedí uno nuevo.');
    return;
  }

  const nuevaFechaAcceso = new Date(Date.now() + codigoFila.dias_acceso * 24 * 60 * 60 * 1000);

  const { error: errorUsuario } = await supabaseAdmin
    .from('usuarios')
    .update({
      telegram_chat_id: chatId,
      telegram_activo: true,
      telegram_acceso_hasta: nuevaFechaAcceso.toISOString(),
    })
    .eq('id', codigoFila.usuario_id);

  if (errorUsuario) {
    await enviarMensaje(chatId, 'Hubo un error activando tu acceso. Avisale a Romano.');
    return;
  }

  await supabaseAdmin
    .from('codigos_activacion_telegram')
    .update({ usado: true, fecha_uso: new Date().toISOString() })
    .eq('id', codigoFila.id);

  await enviarMensaje(
    chatId,
    `Listo, tu acceso quedó activado hasta el ${nuevaFechaAcceso.toLocaleDateString('es-BO')}. ` +
      'A partir de ahora, reenviame acá los inmuebles que veas en los grupos de WhatsApp y los guardo automáticamente.'
  );
}

async function procesarReferencia(usuario, chatId, mensaje) {
  const texto = mensaje.text.trim();

  const [{ data: tiposInmueble }, { data: tiposTransaccion }, { data: zonas }, { data: configFilas }] =
    await Promise.all([
      supabaseAdmin.from('tipos_inmueble').select('id, nombre'),
      supabaseAdmin.from('tipos_transaccion').select('id, nombre'),
      supabaseAdmin.from('zonas').select('id, nombre'),
      supabaseAdmin
        .from('configuracion_sistema')
        .select('clave, valor')
        .in('clave', [
          'retencion_dias_referencias_venta',
          'retencion_dias_referencias_alquiler_anticretico',
          'retencion_dias_referencias_externas',
        ]),
    ]);

  const configPorClave = Object.fromEntries((configFilas || []).map((f) => [f.clave, f.valor]));
  const catalogos = { tiposInmueble: tiposInmueble || [], tiposTransaccion: tiposTransaccion || [], zonas: zonas || [] };

  let datos = null;
  try {
    datos = await extraerDatosReferencia(texto, catalogos);
  } catch (err) {
    console.error('Error llamando a Claude:', err);
  }

  const tipoInmuebleId = datos?.tipoInmuebleId || null;
  const tipoTransaccionId = datos?.tipoTransaccionId || null;
  const zonaId = datos?.zonaId || null;

  const tipoInmuebleCatalogo = catalogos.tiposInmueble.find((t) => t.id === tipoInmuebleId);
  const tipoTransaccionCatalogo = catalogos.tiposTransaccion.find((t) => t.id === tipoTransaccionId);
  const zonaCatalogo = catalogos.zonas.find((z) => z.id === zonaId);

  const tipoTransaccionNombre = tipoTransaccionCatalogo?.nombre?.toLowerCase();

  if (datos?.pareceRequerimientoCliente) {
    await enviarMensaje(
      chatId,
      'Ese mensaje parece describir lo que busca un cliente, no un inmueble disponible, así que no lo guardé ' +
        'como referencia.\n\n' +
        'Para cargar lo que busca tu cliente, usá el comando /requerimiento en dos líneas: primero el nombre ' +
        'que le querés dar (vos elegís cuál, no hace falta el nombre real del cliente), Enter, y después qué ' +
        'está buscando. Ejemplo:\n\n' +
        '/requerimiento Cliente A - terreno Doble Vía\n' +
        'Busca terreno en alquiler en la zona Norte, cerca de la avenida doble vía a la guardia, hasta $us 1.500 al mes'
    );
    return;
  }

  const tieneAlgunDatoUtil = Boolean(
    tipoInmuebleId || tipoTransaccionId || zonaId || datos?.ubicacion || datos?.precio
  );

  if (datos && !tieneAlgunDatoUtil) {
    await enviarMensaje(
      chatId,
      'No pude identificar ningún dato de un inmueble en ese mensaje (tipo, zona, ubicación o precio), así ' +
        'que no lo guardé. Reenviame el anuncio completo tal cual llega por WhatsApp.'
    );
    return;
  }

  let diasRetencion;
  if (tipoTransaccionNombre === 'venta') {
    diasRetencion = Number(configPorClave.retencion_dias_referencias_venta) || RETENCION_DIAS_VENTA_DEFECTO;
  } else if (tipoTransaccionNombre === 'alquiler' || tipoTransaccionNombre === 'anticrético') {
    diasRetencion =
      Number(configPorClave.retencion_dias_referencias_alquiler_anticretico) || RETENCION_DIAS_ALQUILER_DEFECTO;
  } else {
    diasRetencion = Number(configPorClave.retencion_dias_referencias_externas) || RETENCION_DIAS_DEFECTO;
  }

  const fechaExpiracion = new Date(Date.now() + diasRetencion * 24 * 60 * 60 * 1000);

  const { data: referenciaNueva, error: errorInsert } = await supabaseAdmin.from('referencias_externas').insert({
    origen: 'telegram_bot',
    cargado_por_usuario_id: usuario.id,
    telegram_chat_id: chatId,
    telegram_message_id: String(mensaje.message_id),
    texto_original: texto,
    tipo_inmueble_id: tipoInmuebleId,
    tipo_transaccion_id: tipoTransaccionId,
    zona_id: zonaId,
    ubicacion: datos?.ubicacion || null,
    precio: datos?.precio || null,
    moneda: datos?.moneda || null,
    dimensiones: datos?.dimensiones || null,
    dormitorios: datos?.dormitorios || null,
    descripcion: datos?.descripcion || texto.slice(0, 300),
    contacto_nombre: datos?.contacto_nombre || null,
    contacto_telefono: datos?.contacto_telefono || null,
    fecha_expiracion: fechaExpiracion.toISOString(),
  })
    .select('id')
    .single();

  if (errorInsert) {
    console.error('Error guardando referencia externa:', errorInsert);
    await enviarMensaje(chatId, 'No pude guardar esa referencia. Probá reenviarla de nuevo en un rato.');
    return;
  }

  try {
    const requerimientosCoincidentes = await buscarRequerimientosCoincidentes(supabaseAdmin, {
      tipoInmuebleId,
      tipoTransaccionId,
      zonaId,
      ubicacion: datos?.ubicacion || null,
      descripcion: datos?.descripcion || texto.slice(0, 300),
      precio: datos?.precio || null,
      moneda: datos?.moneda || null,
      dormitorios: datos?.dormitorios || null,
    });
    await guardarCoincidenciasDeCandidato(supabaseAdmin, 'referencia_id', referenciaNueva.id, requerimientosCoincidentes);

    for (const req of requerimientosCoincidentes) {
      const { data: asesor } = await supabaseAdmin
        .from('usuarios')
        .select('telegram_chat_id, telegram_activo')
        .eq('id', req.asesor_id)
        .maybeSingle();

      if (asesor?.telegram_activo && asesor.telegram_chat_id) {
        const detalle = formatearDetalleReferencia({
          ubicacion: datos?.ubicacion || null,
          descripcion: datos?.descripcion || texto.slice(0, 200),
          contacto_nombre: datos?.contacto_nombre || null,
          contacto_telefono: datos?.contacto_telefono || null,
          cargado_por: { nombre: usuario.nombre, telefono: usuario.telefono },
          tipo_inmueble_nombre: tipoInmuebleCatalogo?.nombre || null,
          tipo_transaccion_nombre: tipoTransaccionCatalogo?.nombre || null,
          zona_nombre: zonaCatalogo?.nombre || null,
          precio: datos?.precio || null,
          moneda: datos?.moneda || null,
          dimensiones: datos?.dimensiones || null,
          dormitorios: datos?.dormitorios || null,
        });
        await enviarMensaje(
          asesor.telegram_chat_id,
          `🔔 Nueva referencia que podría coincidir con "${req.nombre_requerimiento}":\n\n${detalle}\n\n${
            datos?.descripcion || texto.slice(0, 200)
          }`
        );
      }
    }
  } catch (err) {
    console.error('Error buscando requerimientos coincidentes:', err);
  }

  const precioFormateado = datos?.precio
    ? `${datos.moneda === 'bob' ? 'Bs.' : '$us'} ${datos.precio}`
    : null;

  const resumen = [
    tipoInmuebleCatalogo ? `Tipo: ${tipoInmuebleCatalogo.nombre}` : null,
    tipoTransaccionCatalogo ? `Transacción: ${tipoTransaccionCatalogo.nombre}` : null,
    zonaCatalogo ? `Zona: ${zonaCatalogo.nombre}` : null,
    precioFormateado ? `Precio: ${precioFormateado}` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  await enviarMensaje(
    chatId,
    resumen
      ? `Guardado ✅\n${resumen}`
      : 'Guardado ✅ (no pude identificar todos los datos, pero el texto completo quedó guardado).'
  );
}

async function manejarNuevoRequerimiento(chatId, nombreRequerimiento, textoLibre, usuario) {
  const [{ data: tiposInmueble }, { data: tiposTransaccion }, { data: zonas }] = await Promise.all([
    supabaseAdmin.from('tipos_inmueble').select('id, nombre'),
    supabaseAdmin.from('tipos_transaccion').select('id, nombre'),
    supabaseAdmin.from('zonas').select('id, nombre'),
  ]);

  const catalogos = { tiposInmueble: tiposInmueble || [], tiposTransaccion: tiposTransaccion || [], zonas: zonas || [] };

  let datos = null;
  try {
    datos = await extraerDatosRequerimiento(textoLibre, catalogos);
  } catch (err) {
    console.error('Error llamando a Claude para requerimiento:', err);
  }

  if (!datos) {
    await enviarMensaje(chatId, 'No pude leer el requerimiento en este momento. Probá mandarlo de nuevo en un rato.');
    return;
  }

  // La zona es obligatoria (igual que en la app): sin zona no se guarda y se
  // le explica al asesor qué falta y cómo reenviarlo.
  const nombresZonas = catalogos.zonas.map((z) => z.nombre).join(', ');
  if (!datos.zonaIds || datos.zonaIds.length === 0) {
    await enviarMensaje(
      chatId,
      `No guardé "${nombreRequerimiento}" porque le falta la zona.\n\n` +
        `Zonas disponibles: ${nombresZonas}. Podés poner una o varias.\n\n` +
        'Mandámelo de nuevo agregando la zona, por ejemplo:\n\n' +
        `/requerimiento ${nombreRequerimiento}\n${textoLibre}. Zona: Norte`
    );
    return;
  }

  // Lo que no es obligatorio pero mejora el cruce: se guarda igual y se avisa.
  const faltantes = [
    datos.tipoTransaccionId ? null : 'tipo de transacción (venta, alquiler o anticrético)',
    datos.tipoInmuebleId ? null : 'tipo de inmueble (casa, departamento, terreno…)',
    datos.presupuestoMin || datos.presupuestoMax ? null : 'presupuesto',
  ].filter(Boolean);

  const { data: requerimiento, error: errorInsert } = await supabaseAdmin
    .from('requerimientos')
    .insert({
      asesor_id: usuario.id,
      nombre_requerimiento: nombreRequerimiento,
      tipo_inmueble_id: datos?.tipoInmuebleId || null,
      tipo_transaccion_id: datos?.tipoTransaccionId || null,
      ubicacion_referencia: datos?.ubicacionReferencia || null,
      presupuesto_min: datos?.presupuestoMin || null,
      presupuesto_max: datos?.presupuestoMax || null,
      moneda: datos?.presupuestoMoneda === 'bob' ? 'bob' : 'usd',
      dormitorios_min: datos?.dormitoriosMin || null,
      descripcion: datos?.descripcion || textoLibre,
    })
    .select()
    .single();

  if (errorInsert) {
    console.error('Error guardando requerimiento desde el bot:', errorInsert);
    await enviarMensaje(chatId, 'No pude guardar el requerimiento. Probá de nuevo en un rato.');
    return;
  }

  if (datos?.zonaIds && datos.zonaIds.length > 0) {
    await supabaseAdmin
      .from('requerimiento_zonas')
      .insert(datos.zonaIds.map((zonaId) => ({ requerimiento_id: requerimiento.id, zona_id: zonaId })));
  }

  try {
    const { inmuebles, referencias } = await buscarCoincidenciasParaRequerimiento(supabaseAdmin, {
      tipoInmuebleId: datos?.tipoInmuebleId,
      tipoTransaccionId: datos?.tipoTransaccionId,
      zonaIds: datos?.zonaIds || [],
      ubicacionReferencia: datos?.ubicacionReferencia,
      presupuestoMin: datos?.presupuestoMin,
      presupuestoMax: datos?.presupuestoMax,
      presupuestoMoneda: datos?.presupuestoMoneda === 'bob' ? 'bob' : 'usd',
      dormitoriosMin: datos?.dormitoriosMin,
    });
    await guardarCoincidenciasDeRequerimiento(supabaseAdmin, requerimiento.id, { inmuebles, referencias });

    await enviarMensaje(chatId, formatearResumenCoincidencias(nombreRequerimiento, inmuebles, referencias));
  } catch (err) {
    console.error('Error buscando coincidencias para requerimiento nuevo:', err);
    await enviarMensaje(chatId, `Requerimiento guardado: "${nombreRequerimiento}".`);
  }

  if (faltantes.length > 0) {
    await enviarMensaje(
      chatId,
      `Lo guardé, pero para que el cruce sea más preciso le falta: ${faltantes.join(', ')}.\n\n` +
        'Sin ese dato se le ofrece cualquier opción. Podés completarlo en la app: ' +
        `https://inmored-dusky.vercel.app/requerimientos/${requerimiento.id}`
    );
  }
}

// Corre el matching para todos los requerimientos activos del asesor y manda
// un mensaje por cada uno que tenga coincidencias. Las búsquedas van en
// paralelo porque cada una puede incluir una llamada a Claude (filtro de
// ubicación) y en serie no entrarían en el tiempo máximo de la función.
async function manejarVerCoincidencias(chatId, usuario) {
  const { data: requerimientos } = await supabaseAdmin
    .from('requerimientos')
    .select(
      'id, nombre_requerimiento, tipo_inmueble_id, tipo_transaccion_id, ubicacion_referencia, ' +
        'presupuesto_min, presupuesto_max, moneda, dormitorios_min'
    )
    .eq('asesor_id', usuario.id)
    .eq('estado', 'activo')
    .order('id');

  if (!requerimientos || requerimientos.length === 0) {
    await enviarMensaje(
      chatId,
      'No tenés requerimientos activos. Cargá uno con /requerimiento (escribí /ayuda para ver el formato).'
    );
    return;
  }

  await enviarMensaje(chatId, `Buscando coincidencias para tus ${requerimientos.length} requerimiento(s) activo(s)…`);

  const { data: zonasFilas } = await supabaseAdmin
    .from('requerimiento_zonas')
    .select('requerimiento_id, zona_id')
    .in(
      'requerimiento_id',
      requerimientos.map((r) => r.id)
    );

  const resultados = await Promise.all(
    requerimientos.map(async (req) => {
      const zonaIds = (zonasFilas || []).filter((z) => z.requerimiento_id === req.id).map((z) => z.zona_id);
      try {
        const { inmuebles, referencias } = await buscarCoincidenciasParaRequerimiento(
          supabaseAdmin,
          criteriosDesdeRequerimiento(req, zonaIds)
        );
        await guardarCoincidenciasDeRequerimiento(supabaseAdmin, req.id, { inmuebles, referencias });
        return { req, inmuebles, referencias };
      } catch (err) {
        console.error(`Error buscando coincidencias del requerimiento ${req.id}:`, err);
        return { req, error: true };
      }
    })
  );

  const conCoincidencias = resultados.filter((r) => !r.error && r.inmuebles.length + r.referencias.length > 0);
  const sinCoincidencias = resultados.filter((r) => !r.error && r.inmuebles.length + r.referencias.length === 0);
  const conError = resultados.filter((r) => r.error);

  for (const { req, inmuebles, referencias } of conCoincidencias) {
    await enviarMensaje(chatId, formatearResumenCoincidencias(req.nombre_requerimiento, inmuebles, referencias));
  }

  const cierre = [
    conCoincidencias.length === 0 ? 'Por ahora ninguno de tus requerimientos tiene coincidencias.' : null,
    sinCoincidencias.length > 0 && conCoincidencias.length > 0
      ? `Sin coincidencias todavía: ${sinCoincidencias.map((r) => `"${r.req.nombre_requerimiento}"`).join(', ')}.`
      : null,
    conError.length > 0
      ? `No pude revisar: ${conError.map((r) => `"${r.req.nombre_requerimiento}"`).join(', ')}. Probá de nuevo en un rato.`
      : null,
  ].filter(Boolean);

  if (cierre.length > 0) await enviarMensaje(chatId, cierre.join('\n'));
}

async function manejarComando(chatId, texto, usuario, tieneAccesoVigente) {
  const comando = texto.split(/\s+/)[0].toLowerCase();
  const resto = texto.slice(comando.length).trim();

  if (comando === '/ayuda' || comando === '/start') {
    await enviarMensaje(
      chatId,
      'Hola 👋 Soy el bot de InmoRed.\n\n' +
        (usuario?.telegram_activo
          ? 'Ya tenés tu acceso activo. Reenviame los inmuebles que veas en los grupos de WhatsApp y los guardo automáticamente.'
          : 'Para activar tu acceso, enviame el código de activación que te dio Romano.') +
        '\n\nComandos disponibles:\n/ayuda — este mensaje\n/estado — ver si tu acceso está activo\n' +
        '/coincidencias — ver las coincidencias actuales de todos tus requerimientos activos\n\n' +
        '/requerimiento — cargar lo que está buscando un cliente. Primera línea: nombre del requerimiento ' +
        '(vos elegís cuál, no hace falta el nombre real del cliente). Resto: qué busca. La zona es obligatoria ' +
        '(podés poner varias); conviene incluir también transacción, tipo de inmueble y presupuesto. Ejemplo:\n' +
        '/requerimiento Cliente A - terreno Doble Vía\n' +
        'Busca terreno en alquiler en la zona Norte, cerca de la avenida doble vía a la guardia, hasta $us 1.500 al mes'
    );
    return;
  }

  if (comando === '/coincidencias') {
    if (!tieneAccesoVigente) {
      await enviarMensaje(chatId, 'Necesitás activar tu acceso primero. Enviame el código de activación que te dio Romano.');
      return;
    }
    await manejarVerCoincidencias(chatId, usuario);
    return;
  }

  if (comando === '/estado') {
    const vigente =
      usuario?.telegram_activo &&
      usuario.telegram_acceso_hasta &&
      new Date(usuario.telegram_acceso_hasta) > new Date();

    await enviarMensaje(
      chatId,
      vigente
        ? `Tu acceso está activo hasta el ${new Date(usuario.telegram_acceso_hasta).toLocaleDateString('es-BO')}.`
        : 'Todavía no activaste tu acceso. Enviame el código de activación que te dio Romano.'
    );
    return;
  }

  if (comando === '/requerimiento') {
    if (!tieneAccesoVigente) {
      await enviarMensaje(chatId, 'Necesitás activar tu acceso primero. Enviame el código de activación que te dio Romano.');
      return;
    }

    const EJEMPLO_REQUERIMIENTO =
      '/requerimiento Cliente A - terreno Doble Vía\n' +
      'Busca terreno en alquiler en la zona Norte, cerca de la avenida doble vía a la guardia, hasta $us 1.500 al mes';

    if (!resto) {
      await enviarMensaje(
        chatId,
        'Escribí el requerimiento en dos líneas: primero el nombre que le querés dar (vos elegís cuál, ' +
          'no hace falta el nombre real del cliente), y en la línea siguiente qué está buscando. Ejemplo:\n\n' +
          EJEMPLO_REQUERIMIENTO
      );
      return;
    }

    const lineas = resto.split('\n');
    const nombreRequerimiento = lineas[0].trim();
    const textoLibre = lineas.slice(1).join('\n').trim();

    if (!nombreRequerimiento || !textoLibre) {
      await enviarMensaje(
        chatId,
        'Me falta la primera línea (nombre del requerimiento) o la segunda (qué está buscando). Ejemplo:\n\n' +
          EJEMPLO_REQUERIMIENTO
      );
      return;
    }

    await manejarNuevoRequerimiento(chatId, nombreRequerimiento, textoLibre, usuario);
    return;
  }

  await enviarMensaje(chatId, 'No reconozco ese comando. Escribí /ayuda para ver las opciones.');
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.status(405).end();
    return;
  }

  if (WEBHOOK_SECRET && req.headers['x-telegram-bot-api-secret-token'] !== WEBHOOK_SECRET) {
    res.status(401).end();
    return;
  }

  const mensaje = req.body?.message;

  if (!mensaje || !mensaje.text) {
    res.status(200).end();
    return;
  }

  const chatId = String(mensaje.chat.id);
  const texto = mensaje.text.trim();

  try {
    const { data: usuario } = await supabaseAdmin
      .from('usuarios')
      .select('id, nombre, telefono, telegram_activo, telegram_acceso_hasta')
      .eq('telegram_chat_id', chatId)
      .maybeSingle();

    const tieneAccesoVigente =
      usuario &&
      usuario.telegram_activo &&
      usuario.telegram_acceso_hasta &&
      new Date(usuario.telegram_acceso_hasta) > new Date();

    if (texto.startsWith('/')) {
      await manejarComando(chatId, texto, usuario, tieneAccesoVigente);
      res.status(200).end();
      return;
    }

    if (!tieneAccesoVigente) {
      await manejarActivacion(chatId, texto, usuario);
      res.status(200).end();
      return;
    }

    await procesarReferencia(usuario, chatId, mensaje);
    res.status(200).end();
  } catch (err) {
    console.error('Error en telegram-webhook:', err);
    res.status(200).end();
  }
}
