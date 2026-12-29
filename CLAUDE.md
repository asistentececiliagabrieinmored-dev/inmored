# InmoRed — Contexto del proyecto

Este archivo le da contexto a Claude Code sobre InmoRed. Léelo siempre al empezar a trabajar en este repo.

## Qué es InmoRed

InmoRed es una plataforma de gestión inmobiliaria para una agencia pequeña en Santa Cruz de la Sierra, Bolivia. La empresa comercializa inmuebles como intermediaria entre propietarios y compradores/inquilinos. La plataforma cubre el ciclo completo: captación de inmuebles, flujo de aprobación, listados, cierres, cálculo de comisiones y dashboards.

**El dueño/gerente del proyecto (Romano) no tiene background de programación.** Trabaja a través de Claude (chat) y ahora también Claude Code, pero prefiere que cada cambio se le explique en términos claros y que se le pida confirmación antes de aplicar ediciones grandes o irreversibles (especialmente `git push`, cambios de schema en Supabase, o cualquier cosa que toque datos reales).

## Stack técnico

- **Frontend/Backend:** Next.js (Pages Router), desplegado en Vercel
- **Base de datos:** Supabase (Postgres) — acceso vía SQL Editor de Supabase (no hay entorno de desarrollo local con Supabase CLI)
- **Auth:** Supabase Auth, con tabla `usuarios` vinculada vía trigger automático (`trg_vincular_usuario_nuevo`) y función `es_usuario_inmored()` para RLS
- **Storage:** dos buckets —
  - `documentos-privados` (bucket PRIVADO, protegido por `es_usuario_inmored()`): carnets, contratos, documentación legal/sensible. Se debe guardar la **ruta del storage** (no URL pública) en la columna `archivo_url`, y generar URLs firmadas (`createSignedUrl`, expiración 3600s) al momento de leer/mostrar el documento.
  - `documentos` (bucket PÚBLICO): fotos de marketing, artes/copies para redes sociales. Acá sí se usa `getPublicUrl`.
- **Repo:** `github.com/asistentececiliagabrieinmored-dev/inmored`
- **URL en producción:** `inmored-dusky.vercel.app` (dominio personalizado tipo `inmored.com.bo` evaluado pero no decidido aún)

⚠️ **Nunca asumas que un archivo con una constante `BUCKET` maneja documentos sensibles sin verificarlo primero.** Ya hubo un error de este tipo (`carga-historica.js` apuntando al bucket equivocado) que hubo que corregir. `carga-historica.js` maneja solo artes de marketing y debe usar siempre el bucket `documentos` (público).

## Estructura de páginas (Next.js Pages Router)

- `pages/index.js` — redirige según sesión
- `pages/login.js` — login con Supabase Auth
- `pages/inmuebles/index.js` — listado de inmuebles cargados
- `pages/inmuebles/[id].js` — detalle/edición de un inmueble (fotos, artes, copies)
- `pages/inmuebles/nueva-solicitud.js` — formulario para que un asesor cree una solicitud de captación nueva (pasa por flujo de aprobación)
- `pages/inmuebles/carga-historica.js` — carga manual de inmuebles ya existentes (históricos, vendidos/alquilados o aún disponibles). NO pasa por flujo de aprobación.
- `pages/aprobaciones/index.js` — bandeja del gerente de operaciones con las solicitudes (pendiente/devuelto/rechazado/aprobado)
- `pages/aprobaciones/[id].js` — detalle de una solicitud para aprobarla, devolverla (con observación) o rechazarla (con motivo)
- `pages/requerimientos/index.js` — listado de requerimientos (búsquedas activas de clientes), con filtro por estado y botones para editar/cerrar/eliminar
- `pages/requerimientos/nueva.js` — formulario para cargar un requerimiento nuevo; al guardar, busca coincidencias de inmediato (inmuebles propios primero, después referencias externas) y las muestra en pantalla
- `pages/requerimientos/[id].js` — edición de un requerimiento existente (solo desde la web, no desde el bot); al guardar, vuelve a correr el matching y muestra las coincidencias actualizadas
- `pages/redes-sociales/index.js` — sección "Redes Sociales": banco de material (artes, fotos y copy) para que los asesores armen sus publicaciones. Carrusel por inmueble (artes primero, el primero es la carátula; después fotos), descargar imagen, copiar copy, filtros por transacción y tipo. Disponibles primero, del más reciente al más antiguo. Si un inmueble está "No disponible", se inhabilitan descargar y copiar. El gerente ve un interruptor para cambiar el estado.
- `pages/redes-sociales/nuevo.js` y `pages/redes-sociales/[id].js` — alta y edición (comparten `components/FormularioMaterialRedes.js`). Edita solo quien lo cargó o el gerente.
- `pages/api/telegram-webhook.js` — webhook del bot de Telegram (activación + parsing de referencias externas con Claude Haiku + aviso automático a asesores con requerimientos coincidentes)
- `pages/api/requerimientos/notificar.js` — dado un `requerimientoId`, busca coincidencias y avisa por Telegram al asesor dueño si tiene el bot activado
- `lib/supabaseClient.js` — instancia única del cliente de Supabase
- `lib/supabaseAdmin.js` — cliente de Supabase con la Service Role Key, para rutas de servidor sin sesión de usuario (el webhook del bot)
- `lib/matching.js` — lógica de cruce compartida entre requerimientos, inmuebles propios y referencias externas
- `lib/useUsuarioActual.js` — hook que trae la sesión activa y el rol del usuario desde la tabla `usuarios`

**Sección Redes Sociales (independiente de `inmuebles`):** tablas `material_redes` y `material_redes_imagenes` (`supabase/redes_sociales.sql`, corrido el 2026-10-16). No lee ni escribe la tabla `inmuebles`: solo contiene lo que se carga desde esa sección. Imágenes en el bucket público `documentos` (carpeta `material-redes/`). Reglas en la base de datos: todos ven y cargan; editan autor o gerente; solo el gerente cambia `disponible` (trigger). Funciones auxiliares `usuario_actual_id()` y `es_gerente_operaciones()`. Usa su propio estilo (`styles/RedesSociales.module.css`, tipografía Manrope) basado en los mockups aprobados por Romano. Cada inmueble indica si es captación InmoRed o externa (`captacion_inmored`) y el nombre/teléfono del captador (obligatorios); las de InmoRed muestran el logo oficial (`public/logo-inmored.svg`, extraído vectorialmente del manual de marca, versión vertical sin alterar, mínimo 25 px de alto) sobre la foto y las externas una etiqueta "Externa". Ver `supabase/redes_sociales_captacion.sql`. ⚠️ No confundir con la tabla `publicaciones_redes`, que ya existía (vacía, sin uso en el código) y es otra cosa: registro de en qué red se publicó un inmueble.

## Carpetas de Google Drive por captación

Cada captación tiene su carpeta en el Drive de la cuenta de Google de InmoRed, creada y movida por la app (`lib/googleDrive.js`, `pages/api/drive/carpeta.js`, `pages/api/google/*`). Estructura acordada con Romano (2026-12-12):

`Captaciones / {Venta|Alquiler|Anticrético} / {Casa|Departamento|Terreno|Galpón|Local Comercial} / CAP-0012 - Nombre`, con subcarpetas `1. Copy` (Google Doc con los datos y la descripción), `2. Portada`, `3. Fotos con marca`, `4. Originales` (sin marca), `5. Videos`. Cerradas: `Captaciones / Cerradas / {Vendidas | No vendidas | Captación incompleta}`.

- Se crea al registrar la solicitud (`nueva-solicitud.js`), para subir las originales y compartir solo esa carpeta con el diseñador. Al aprobar pasa al inmueble (mismo `carpeta_drive_id`). Rechazo → Captación incompleta (motivo en `solicitudes_captacion.motivo_cierre` + `motivo_rechazo`). Inmueble `cerrado` con `resultado_cierre` concretada → Vendidas, no_concretada → No vendidas (motivo y nota en la ficha); `historico` → Vendidas. Volver a disponible la devuelve a su lugar.
- Código: `CAP-{id solicitud}`; inmuebles de carga histórica sin solicitud usan `INM-{id}`. Un inmueble con varias transacciones va solo en la principal. No hay carpeta "Sin marca" duplicada: compartir con externos será por un portal web futuro.
- OAuth con permiso `drive.file` (la app solo ve lo que ella creó; por eso crea "Captaciones" ella misma). El refresh token vive en `integracion_google_drive` (RLS sin políticas, solo service role). El gerente conecta desde Aprobaciones. La app NUNCA borra nada en Drive.
- Variables en Vercel: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, opcional `GOOGLE_CUENTA_PERMITIDA` (email de la cuenta de InmoRed). Redirect URI: `https://inmored-dusky.vercel.app/api/google/callback`. La app de Google Cloud debe estar "En producción" (en "Prueba" el permiso vence a los 7 días).
- SQL: `supabase/google_drive_carpetas.sql`.
- Carga histórica (2026-12-17): todo histórico (sin solicitud) tiene carpeta `INM-{id}`, creada sola al guardarlo. Disponible / En proceso → árbol normal (`Venta / Casa`...); cualquier otro estado → `Captaciones / Históricos`. Sin botón "Crear carpeta" en históricos. Botón en Aprobaciones (gerente) para crear las que falten (`/api/drive/historicos`, de a 3 por llamada). El código CAP-/INM- se muestra en tarjetas y ficha (`lib/codigoDrive.js`).
- Eliminar inmuebles (2026-12-17): solo usuarios con `usuarios.puede_eliminar_inmuebles` (Romano y Cecilia), vía RPC `eliminar_inmueble` (`supabase/inmuebles_eliminar_y_autor.sql`). Si es histórico, su carpeta va a la papelera de Drive (`/api/drive/papelera`, solo si ya nadie la usa); es lo único que la app "borra" en Drive. Las tarjetas muestran "Cargado por X el fecha" (`creado_por_usuario_id`, `creado_en`).

## Uso desde el celular (2026-12-13)

- `components/NavegacionMovil.js` (montado en `_app.js`): en pantallas de hasta 760 px muestra una barra fija abajo (Inmuebles, Requerimientos, Redes, Aprobar con contador de pendientes solo para el gerente, Más) y un botón "Cargar" en los listados. En computadora no se ve. No aparece en `/`, `/login`, `/privacidad`, `/terminos`.
- Clases utilitarias en `globals.css`: `solo-escritorio`, `solo-movil`, `chips-scroll` (pestañas deslizables), `acciones-fijas` + `acciones-botones` (Aprobar/Devolver/Rechazar fijos abajo), `boton-enviar-fijo` (botón de guardar de los formularios). Inputs a 16 px en el celular para que el iPhone no haga zoom.
- App instalable (PWA): `public/manifest.webmanifest`, íconos en `public/iconos/` (fondo azul #06416A con el logo en blanco, generados desde `logo-inmored.svg`), etiquetas en `_document.js`. Sin service worker.

## Imágenes: compresión al subir (2026-12-13)

- `lib/comprimirImagen.js` achica en el navegador toda imagen antes de subirla a Supabase Storage (JPEG, no WebP, porque se descargan para publicar en redes). Perfiles: `foto` 1600 px / 82 %, `arte` 2048 px / 90 %, `documento` 2400 px / 85 %. GIF, SVG, PDF y Excel no se tocan; si el navegador no puede abrir la imagen (ej. HEIC) sube el original.
- Usado en `inmuebles/[id].js` (fotos y artes), `carga-historica.js` (artes), `nueva-solicitud.js` (documentos fotografiados) y `FormularioMaterialRedes.js`.
- Política acordada con Romano: los originales en alta calidad van a la carpeta de Drive de la captación (se suben a mano, la app no sube archivos a Drive); la app guarda solo las versiones livianas. Videos en YouTube no listado.

## Cruce requerimientos ↔ inmuebles (2026-12-13)

- Tabla `coincidencias` (`supabase/cruce_coincidencias.sql`): una fila por par requerimiento–inmueble propio o requerimiento–referencia externa, con `estado` (nueva / ofrecido / le_interesa / no_le_sirve), `precio_arriba` y `vigente`. Al recalcular se conserva el estado marcado por el asesor. Columnas `fecha_ultimo_envio`/`canal_ultimo_envio` reservadas para re-ofertas por WhatsApp (Chatwoot).
- Precios en dólares para comparar: `requerimientos.moneda` (usd/bob) y `referencias_externas.moneda`; inmuebles propios se asumen en dólares. Tipo de cambio en `configuracion_sistema.tipo_cambio_bob_usd` (11,90; el gerente lo cambia desde el listado de requerimientos). Margen: hasta 10 % sobre el presupuesto máximo se muestra como "10 % arriba".
- Cálculo en el servidor: `/api/coincidencias/calcular` (requerimientoId o inmuebleId, con sesión), `notificar.js` y el bot guardan sus resultados. Pantallas en `components/Coincidencias.js`: ficha del inmueble ("Clientes que buscan algo así", etiqueta "Aplica"), requerimiento ("Inmuebles para ofrecer"), contador en el listado (recalcula solo los de más de 12 h, hasta 10 por visita).

## Inicio, Coincidencias y navegación (2026-12-13)

- `pages/inicio.js`: resumen del día (coincidencias nuevas, aprobaciones pendientes solo gerente, requerimientos activos, inmuebles disponibles), atajos y últimas coincidencias. El gerente ve todo el equipo; cada asesor lo suyo. `/` y el login redirigen acá; tocar el logo InmoRed también.
- `pages/coincidencias.js`: todas las coincidencias vigentes agrupadas por requerimiento, filtros Nuevas / Le interesa / Ofrecidas / Todas y Mis clientes / Todos los asesores (gerente arranca en Todos).
- Celular (`NavegacionMovil.js`): Inicio · Inmuebles · Coincid. (contador) · Requerim. · Más (Aprobaciones con contador, Redes, Referencias, Cargar, Cerrar sesión).
- Computadora (`NavegacionEscritorio.js`, montado en `_app.js`): barra azul común con Inicio, Inmuebles, Coincidencias, Requerimientos, Redes, Aprobaciones; a partir de 761 px oculta la `.top-bar` de cada página y el encabezado de Redes (`.encabezado-pagina`). Datos compartidos en `lib/useResumenNavegacion.js`.

## Captaciones devueltas: Mis tareas y reenvío (2026-12-15)

- `pages/mis-tareas.js`: para cada usuario, sus solicitudes **devueltas** (con la última observación de la aprobadora, quién y cuándo, y botón "Corregir y reenviar"), **en revisión** (solo lectura) y **rechazadas** (solo el motivo). Enlace "Mis tareas" con contador de devueltas en la barra de computadora; en el celular, contador en Inicio y opción en "Más". En Inicio, aviso amarillo y tarjeta "Mis tareas pendientes".
- `pages/inmuebles/corregir/[id].js`: mismo formulario que la solicitud nueva (`components/FormularioSolicitudCaptacion.js`, compartido con `nueva-solicitud.js`) con la observación arriba. "Guardar cambios" deja la solicitud devuelta; "Guardar y reenviar a revisión" registra una ronda en `reenvios_captacion` (ronda = devoluciones + 1, comentario opcional) y la vuelve a `pendiente`. Reemplazar un documento cambia el enlace de la fila en `documentos_solicitud`; el archivo viejo queda en Storage. Solo corrige el asesor dueño y solo si está `devuelto`.
- Historial de rondas (devoluciones + reenvíos) en `components/HistorialRevision.js` / `lib/historialCaptacion.js`, visible en `aprobaciones/[id]`; la bandeja marca "Corregida · ronda N".
- Bandejas (2026-12-15): cada tarjeta de Mis tareas muestra "En bandeja de: X · hace N días" y "Ver detalles" despliega el recorrido (enviada → devuelta → reenviada → aprobada/rechazada) con los días que estuvo en cada bandeja (`recorridoSolicitud` en `lib/historialCaptacion.js`). La misma línea de tiempo está en `aprobaciones/[id]`. Las fechas `timestamp` de Supabase se interpretan como UTC (`parseFecha`). No hay fecha de rechazo guardada: el último tramo de una rechazada sale sin días; en aprobadas se usa `inmuebles.fecha_creacion`.
- Login y la app instalada (PWA, `start_url`) entran siempre por `/inicio`.
- SQL: `supabase/captaciones_devueltas_reenvio.sql` (tabla `reenvios_captacion`, permisos para que el asesor corrija su solicitud devuelta, y trigger `trg_proteger_solicitud_captacion`: fuera del gerente y del servidor, solo se modifica una solicitud devuelta).

## Seguridad de datos de propietarios (2026-12-15)

- Auditoría sin sesión con la clave pública: todas las tablas devuelven 0 filas (RLS OK) y `documentos-privados` no se lista. Problemas encontrados: el bucket público `documentos` se podía listar sin sesión (y tenía `solicitudes/2` con un carnet de propietario de antes del bucket privado), y `/api/requerimientos/notificar` respondía sin sesión (devolvía contactos de referencias externas).
- `notificar.js` ahora exige sesión (`usuarioDesdeRequest`); las páginas de requerimientos mandan el token. `supabase/seguridad_storage_propietarios.sql` rehace las reglas de Storage de ambos buckets (solo `es_usuario_inmored()`); los enlaces públicos de fotos siguen funcionando.
- El registro de cuentas nuevas en Supabase Auth estaba abierto (`disable_signup: false`): conviene apagarlo y crear usuarios desde el panel.
- Rutas de API nuevas: siempre `usuarioDesdeRequest` si usan `supabaseAdmin`.

## Carga histórica: campos nuevos (2026-12-16)

- `supabase/inmuebles_carga_historica_campos.sql` agrega a `inmuebles`: `exclusiva`, `moneda_precio` (usd/bob, por defecto usd), `tipo_cambio_oficial` + `tipo_cambio_preferencial` (Bs por dólar), `superficie_terreno_m2`, `superficie_construida_m2`, `tiene_expensas`, `expensas_monto`, `expensas_moneda`. `dimensiones` (texto libre) ya no se pide en este formulario; la columna y los datos viejos siguen.
- Estados en `carga-historica.js` (no se agregaron valores nuevos a `inmuebles.estado`): Disponible → `disponible`; En proceso → `en_proceso`; Vendido / Alquilado → `cerrado` + `resultado_cierre = concretada` (se distinguen por el tipo de transacción; Vendido solo con venta, Alquilado con alquiler/anticrético); No disponible → `cerrado` + `no_concretada` + `motivo_cierre = vencio_contrato`. `historico` ya no se ofrece, pero los registros viejos lo conservan.
- El cruce y los listados leen `moneda_precio` y convierten bolivianos con `tipo_cambio_bob_usd`.

## Roles

- **asesor**: capta inmuebles, sube documentación, gestiona sus propias solicitudes
- **gerente_operaciones**: aprueba/devuelve/rechaza solicitudes de captación

## Convenciones de UI ya establecidas

- **Patrón de tarjeta (cards):** cuando una tarjeta representa un inmueble o una solicitud, el **nombre del inmueble va como título principal** (negrita, ~16px, color `#06416A`), y debajo va la información secundaria (propietario/tipo/ubicación) como subtítulo más chico y gris. Este patrón ya se aplicó en `aprobaciones/index.js` y se está extendiendo a `inmuebles/index.js`.
- Color corporativo principal: `#06416A` (azul InmoRed, ver manual de marca del proyecto)
- El campo `nombre` en la tabla `inmuebles` existe y se propaga desde `solicitudes_captacion.nombre_inmueble` al aprobar una solicitud (ver `handleAprobar` en `aprobaciones/[id].js`). Los inmuebles cargados históricamente también deben tener este campo poblado (en desarrollo).

## Aprendizajes clave (no repetir estos errores)

- **RLS bloqueaba lecturas silenciosamente** en desarrollo temprano — hay que tener cuidado al debuggear problemas de acceso a datos, porque el síntoma es "no devuelve nada" sin error explícito, no un error visible.
- **Distinción ruta de storage vs. URL pública es crítica.** Documentos privados: guardar ruta (`rutaArchivo`), generar signed URL al leer. Nunca guardar `getPublicUrl()` para el bucket privado.
- **Después de crear tablas nuevas en el SQL Editor de Supabase**, correr `NOTIFY pgrst, 'reload schema';` para que la API las reconozca.
- **Los precios inmobiliarios en Santa Cruz deben segmentarse siempre por zona, anillo y calle** — nunca promediar a nivel ciudad. Zonas premium (Equipetrol, Las Palmas) son muy distintas a zonas periféricas/sur.
- Usuarios nuevos de Supabase Auth no aparecen automáticamente en la tabla `usuarios` de la app — requiere INSERT manual (a futuro, los nuevos usuarios quedan cubiertos por el trigger de auto-vinculación).

## Funcionalidades diseñadas pero NO construidas todavía

### Sistema de bot de Telegram + red de referencias externas
Diseño ya definido. Progreso:

- **Schema de referencias/requerimientos**: creado en Supabase (ver `supabase/referencias_externas_y_requerimientos.sql`, corrido el 2026-08-08): tablas `configuracion_sistema`, `referencias_externas`, `fotografias_referencia_externa`, `requerimientos` y `requerimiento_zonas`, con RLS basado en `es_usuario_inmored()`.
- **Schema de activación de Telegram**: SQL listo en `supabase/telegram_bot_activacion.sql` (columnas `telegram_chat_id`/`telegram_activo`/`telegram_acceso_hasta` en `usuarios`, tabla `codigos_activacion_telegram`) — **pendiente de correr en Supabase**.
- **Webhook del bot**: `pages/api/telegram-webhook.js`. Maneja activación por código (con expiración tipo suscripción) y, una vez activado el asesor, guarda cada mensaje reenviado como una fila en `referencias_externas`, parseado con **Claude Haiku 4.5** (`lib/supabaseAdmin.js` usa la Service Role Key para bypassear RLS, porque el bot no tiene sesión de Supabase Auth).
- **Variables de entorno nuevas que hacen falta en Vercel** (además de las de Supabase que ya existen): `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET` (opcional, recomendado), `SUPABASE_SERVICE_ROLE_KEY` (⚠️ nunca con prefijo `NEXT_PUBLIC_`, es server-only), `ANTHROPIC_API_KEY`.
- **Estado: MVP funcionando en producción** (verificado 2026-08-08). Bot creado, variables de entorno cargadas en Vercel, SQL de activación corrido, webhook registrado. Probado de punta a punta con un mensaje real de WhatsApp (anuncio de "Casa en venta - El Dorado Norte"): activación por código OK, parsing con Claude Haiku OK (tipo, transacción, zona — coincidió correctamente con la tabla `zonas` existente —, precio, dimensiones y contacto todos guardados bien).
- **Precio guarda la moneda original** (columna `moneda`, `usd`/`bob`) — no se convierte automáticamente. Se agregó después de detectar que un anuncio en bolivianos ("Bs. 22.000") no guardaba precio porque el prompt original solo aceptaba dólares. Ver `supabase/referencias_externas_moneda.sql`.
- **Matching automático construido** (`lib/matching.js`, `pages/requerimientos/*`, `pages/api/requerimientos/notificar.js`) — **pendiente de correr el SQL y probar en producción**. Orden de búsqueda: primero inmuebles propios (tabla `inmuebles`), después referencias externas. Se dispara en dos direcciones: (1) al cargar un requerimiento nuevo, busca coincidencias existentes al instante y las muestra en pantalla; (2) al llegar una referencia nueva por el bot, busca requerimientos activos que coincidan. En ambos casos, si el asesor dueño del requerimiento tiene Telegram activado, se le avisa por ahí. El precio solo se compara cuando la referencia está en dólares (no se convierte bolivianos). Falta correr `supabase/referencias_externas_dormitorios.sql` en Supabase.
- **Retención diferenciada por tipo de transacción**: venta 60 días, alquiler y anticrético 30 días (`supabase/referencias_externas_retencion_por_tipo.sql`, claves `retencion_dias_referencias_venta` / `retencion_dias_referencias_alquiler_anticretico` en `configuracion_sistema`). La clave original `retencion_dias_referencias_externas` queda como respaldo genérico cuando no se logra identificar el tipo de transacción del mensaje.
- **Filtro de ubicación específica** en requerimientos (`ubicacion_referencia`, texto libre tipo "avenida Beni") — se usa como filtro adicional (`ilike`) sobre `ubicacion` de inmuebles/referencias, además de zonas/presupuesto/dormitorios. Se agregó porque el matching por zona sola devolvía demasiadas coincidencias en requerimientos poco específicos. Ver `supabase/requerimientos_ubicacion_referencia.sql` — **pendiente de correr**.
- **Comandos del bot**: `/ayuda` y `/estado` no se guardan como referencia (antes cualquier texto se guardaba como inmueble, incluso mensajes de prueba).
- **Matching de ubicación con IA** (`lib/matching.js`): el filtro de `ubicacion_referencia` usa Claude Haiku para juzgar coincidencias razonables (sinónimos, abreviaturas, cercanía real entre zonas/anillos), no solo texto literal. Solo se llama a la IA sobre candidatos que ya pasaron los filtros baratos (tipo/zona/presupuesto/dormitorios) y solo si hay un criterio de ubicación cargado — así el costo es proporcional a candidatos razonables, no al inventario total. Si la llamada a Claude falla, cae en un respaldo por comparación de texto (sin acentos, sin abreviaturas) para no dejar el matching sin funcionar.
- **Bot de Telegram y matching probados en producción de punta a punta** (2026-08-08).
- **Solución de fondo al problema de tildes/mayúsculas/abreviaturas en `procesarReferencia`**: se eliminó `encontrarCoincidencia` (texto libre de Claude + matching manual por string, frágil) y se reemplazó por el mismo patrón que ya usaba `/requerimiento`: Claude elige directamente `tipoInmuebleId`/`tipoTransaccionId`/`zonaId` del catálogo real vía `enum` en el schema estructurado. Como el modelo entiende el significado (no compara texto literal), el problema de "anticrético" vs "anticretico" desaparece de raíz en vez de parchearse. `construirEsquemaReferencia` ahora recibe los catálogos igual que `construirEsquemaRequerimiento`.
- **El filtro no descarta candidatos con tipo de inmueble/transacción sin resolver** (mismo problema que la zona, ahora también en `tipo_inmueble_id`/`tipo_transaccion_id`). Se detectó con un caso real: una referencia de "casa en anticrético en Sevilla" tenía `tipo_transaccion_id: null` (nunca se resolvió al cargarla), y quedaba excluida de cualquier búsqueda de anticréticos aunque la descripción lo dijera textualmente.
- **El filtro de zona no descarta candidatos sin zona asignada** (`zona_id is null` se deja pasar, no solo `zona_id in (...)`) — muchas referencias externas no tienen zona resuelta, y antes quedaban excluidas aunque la ubicación coincidiera perfectamente. Se detectó con un caso real: un requerimiento de "terreno en alquiler, avenida Doble Vía a La Guardia" no encontraba nada porque Claude le había asignado una zona (aunque el cliente solo dio una avenida) y las referencias candidatas tenían `zona_id: null`. También se ajustó el prompt del comando `/requerimiento` para que solo asigne zona cuando el cliente la nombra explícitamente, en vez de intentar adivinarla a partir de una dirección puntual.
- **Comando `/requerimiento <texto libre>`**: permite cargar un requerimiento directo desde Telegram (sin pasar por la web). Claude Haiku extrae los datos y, a diferencia de las referencias, elige directamente los IDs de tipo/transacción/zona de los catálogos reales (no hace falta un segundo paso de "encontrar coincidencia" por texto) — para zonas, se le pide explícitamente que elija la más parecida si el cliente no la nombra exactamente igual. Corre el matching al instante y responde con las coincidencias, igual que el formulario web (`lib/matching.js` → `formatearResumenCoincidencias`, compartido entre ambos flujos).
- **`requerimientos.cliente_nombre` → `nombre_requerimiento`, se sacó `cliente_telefono` de la web y del bot.** Ningún asesor (sobre todo de otra inmobiliaria, pensando en el uso multi-agencia a futuro) va a querer guardar el nombre y teléfono real de sus clientes en un sistema compartido — da la sensación de que le quieren captar el contacto. Ahora es una referencia libre que el asesor elige (no hace falta que sea el nombre real). En el bot, el comando `/requerimiento` usa un formato de dos líneas: la primera es el nombre del requerimiento (tal cual, sin pasar por IA), el resto es lo que Claude extrae. Ver `supabase/requerimientos_nombre_requerimiento.sql` — **pendiente de correr**. La columna `cliente_telefono` se dejó en la tabla (sin uso) para no romper nada; se puede eliminar más adelante si nunca se usa.
- **Pendiente**: correr `referencias_externas_dormitorios.sql`, `referencias_externas_retencion_por_tipo.sql` y `requerimientos_ubicacion_referencia.sql`, generar códigos de activación para el resto de los asesores (ver ejemplo de INSERT en `supabase/telegram_bot_activacion.sql`), y la webapp pública multi-agencia (fuera de alcance por ahora).

- **Tabla `referencias_externas`**: inmuebles compartidos desde grupos de WhatsApp (no captados directamente por InmoRed, sino "vistos" en grupos de intercambio entre inmobiliarias). Campos pensados: retención configurable (tiempo de vida del dato), `contador_contactos` (cuántas veces se consultó/contactó por esa referencia), y lógica de auto-matching contra `requerimientos`.
- **Tabla `requerimientos`**: búsquedas activas de clientes, cargadas por cada asesor (qué está buscando un cliente puntual: tipo, zona, presupuesto, etc.), para cruzar contra referencias externas y también contra inmuebles propios.
- **Control de acceso**: códigos de activación con expiración tipo suscripción — columnas `telegram_acceso_hasta` y `telegram_activo` en `usuarios`.
- **Parsing de mensajes reenviados de WhatsApp**: se usaría Claude Haiku (vía API) para extraer datos estructurados (tipo, zona, precio, contacto) desde el texto reenviado de WhatsApp a Telegram.
- **Público objetivo ampliado**: está pensado que esto no sea solo para el equipo interno de InmoRed — la idea es una futura **webapp pública** con una interfaz tipo carrusel mobile-first, donde **asesores de OTRAS inmobiliarias** también puedan participar de esta red de referencias compartidas (no solo consumir, sino también publicar sus propias referencias). Es decir, es un sistema pensado para ser multi-agencia, no exclusivo de InmoRed, aunque InmoRed lo administraría.

Este es un diseño conceptual — si en algún momento se pide avanzar con esto, consultar con Romano antes de tomar decisiones de arquitectura no confirmadas explícitamente, porque el diseño de arriba es la última versión acordada pero puede haber evolucionado en conversaciones posteriores en el chat de claude.ai que este archivo no capture automáticamente.

### Otras funcionalidades pendientes (menor detalle de diseño, no iniciadas)
- Notificaciones por email (requiere servidor de correo — deferido)
- Generación de contratos en PDF (módulo separado a futuro)
- Estrategia de redes sociales (identificada como prioridad, no desarrollada)
- Manual de identidad corporativa completo (estructura definida: identidad, misión/visión/valores, propuesta de valor, estructura de equipo, identidad visual — redacción no completada)

## Decisiones explícitamente pausadas/rechazadas

- **Carga histórica masiva vía SQL:** se evaluó cargar ~405 registros históricos de un Excel con un INSERT masivo. Romano decidió NO hacerlo así por la mala calidad de los datos de origen (precios en formatos mixtos, zonas con variantes de escritura, tipos duplicados). En su lugar, la carga histórica se hace **manualmente**, un inmueble a la vez, a través del formulario `carga-historica.js`. No proponer de nuevo un enfoque de carga masiva por SQL a menos que Romano lo pida explícitamente.
- **Dominio personalizado (`inmored.com.bo`):** evaluado, no decidido. Se sigue usando `inmored-dusky.vercel.app` por ahora.

## Cómo trabajar en este repo

- Romano revisa cada cambio antes de aprobarlo (Claude Code le va a pedir confirmación en cada paso — está bien, es el flujo esperado, no lo saltees).
- Antes de hacer `git push`, confirmá explícitamente que se está subiendo a `main` (no hay otras ramas en uso).
- Si un cambio toca datos reales de producción en Supabase (no solo código), avisá explícitamente y esperá confirmación extra antes de ejecutar cualquier sentencia SQL destructiva.
- El remoto de este repo está configurado con un Personal Access Token embebido en la URL (no usa el Credential Manager de Windows), para no interferir con otras cuentas de GitHub que Romano usa en esta misma computadora para otros proyectos. No cambies esta configuración sin avisar.

## Ofertas por WhatsApp y seguimiento (2026-12-20)

- Sin Chatwoot ni API de WhatsApp: `lib/whatsapp.js` arma un enlace wa.me con el mensaje escrito y lo envía la persona desde WhatsApp Business. La app nunca envía nada sola.
- `requerimientos.cliente_telefono` se carga en el alta y la edición del requerimiento (no en el bot de Telegram). Sin teléfono válido, el botón lleva a cargarlo.
- Al volver de WhatsApp la app pregunta "¿Enviaste el mensaje?"; con "Sí" guarda `fecha_ultimo_envio` y `canal_ultimo_envio`, y una coincidencia nueva pasa a "Ofrecido".
- Seguimiento: "Ofrecido" con más de `DIAS_SEGUIMIENTO` (3) días desde el último contacto. Aviso en Inicio y filtro "Dar seguimiento" en Coincidencias (`?filtro=seguimiento`).
- El mensaje usa tipo, operación, zona, ambientes y precio. No incluye dirección exacta, nombre interno ni contacto de otra inmobiliaria.

## Conversaciones (2026-12-29)

- Registro manual de contactos, sin Chatwoot: `pages/conversaciones/*`, `components/Conversaciones.js`, `lib/conversaciones.js`. SQL: `supabase/conversaciones.sql` (correr ANTES de publicar el código).
- Tablas `conversaciones` (responsable, etapa, próximo paso con fecha) y `conversacion_avances` (historial). La app solo las lee; todo lo que escribe pasa por funciones (`registrar_conversacion`, `anotar_avance_conversacion`, `editar_conversacion`, `vincular_conversacion`) para que el historial siempre quede con autor y fecha.
- Cada persona ve las suyas; `ve_todas_conversaciones()` = gerente de operaciones o `puede_eliminar_inmuebles` (Romano y Cecilia). Un WhatsApp no puede tener dos conversaciones abiertas.
- Convertir: `/requerimientos/nueva?conversacion=ID` y `/inmuebles/nueva-solicitud?conversacion=ID` cargan nombre, WhatsApp y detalle. Un trigger en `coincidencias` anota en el historial lo que se ofrece y pasa la etapa a Ofrecido.
- En la barra del celular, Conversaciones reemplaza a Requerimientos, que está en "Más".

## Catálogo público (2026-12-29)

- `/catalogo` es PÚBLICA, sin login, para asesores de otras inmobiliarias. No puede mencionar a InmoRed ni a su equipo en ningún lado: pantalla, título, ícono, código que baja al navegador, imágenes, PDF. Las rutas sin marca se listan en `lib/rutasPublicas.js` (`_app` no carga el menú y `_document` omite manifest e íconos). `lib/catalogo.js` y `lib/pdfCatalogo.js` llegan al visitante: no escribir la marca ahí.
- Datos: lee en vivo `material_redes` (solo `disponible`) desde el servidor. `lib/catalogoServidor.js` elige campo por campo y limpia el copy (marca, captador, celulares, enlaces). Al pasar a No disponible sale en un minuto. El orden es al azar en cada carga (se mezcla en el servidor; las fotos siempre empiezan por el resumen).
- Imágenes: tipo `catalogo` en `material_redes_imagenes` (sin logo, orden 0 = resumen). Sin ninguna, el inmueble no se publica. Se cargan al editar el inmueble en Redes o por carpeta en `/redes-sociales/fotos-catalogo`.
- PDF: se arma en el navegador (`jspdf`) recién después de anotar la solicitud en `solicitudes_pdf` (`pages/api/catalogo/solicitar-pdf.js`, ruta pública con límite por hora). Reporte interno: `/redes-sociales/pdf-solicitados`.
- Avisos por correo a los usuarios con `avisos_catalogo` (Romano y Cecilia), desde una cuenta de Gmail conectada con permiso solo de envío (`lib/correoGoogle.js`, tabla `integracion_correo`), separada de la conexión de Drive. Usa el mismo proyecto de Google Cloud, con la Gmail API activada. Si el correo falla, el PDF sale igual.
- SQL: `supabase/catalogo_publico.sql` (correr ANTES de publicar el código).
- Pendiente: `inmuebles` y `material_redes` no están vinculadas; falta que un inmueble nuevo cree su ficha en Redes/catálogo y que venderlo o cerrarlo lo quite.
