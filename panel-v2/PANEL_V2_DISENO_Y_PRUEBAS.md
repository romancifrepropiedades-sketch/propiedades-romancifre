# Panel v2 · diseño, resultados de las pruebas y procedimiento de reversión

**Estado:** desarrollo terminado en entorno de pruebas. **No se publicó nada, no se tocó la producción, no se enviaron correos reales, no se migraron datos reales, no se modificó ningún formulario ni URL y la política de privacidad sigue en borrador.**
Rama de trabajo: `panel-v2-pruebas` (no está en `main`, por lo tanto GitHub Pages no la publica). Referencia del panel actual: etiqueta `panel-v1-referencia`.

## 1. Qué pediste y dónde está resuelto

| # | Pedido | Estado | Dónde |
|---|---|---|---|
| 1 | Categorías Tasación, Captación, Venta, Alquiler, Administración, Visita, Alerta, Consulta general | Hecho | `CATEGORIAS`, tarjetas del panel |
| 2 | Tipo de consulta, tipo de cliente, origen, propiedad, barrio, asesor | Hecho | Columnas nuevas y filtros del panel |
| 3 | Mail de confirmación al interesado + email opcional | **Servidor hecho. Campo en los formularios: pendiente (etapa 2)** | Ver 6.1 |
| 4 | Número único y protección contra duplicados en el servidor, sin bloquear consultas legítimas | Hecho | `RC-AAAA-NNNNN`, huella + `ref` |
| 5 | Compatibilidad con todos los formularios actuales | Hecho (probado con los 14 formatos reales) | Prueba T1 |
| 6 | Estados, historial, estado de notificaciones, reintentos | Hecho | Hoja `Historial`, columnas de aviso/confirmación, `procesarReintentos` |
| 7 | Conservar el histórico de Magali y no desactivar su sistema | Importador listo (solo simulación probada); sistema anterior intacto | `importarHistoricoMagali` |
| 8 | Éxito solo con guardado verificable | Hecho | El servidor relee la fila antes de responder `ok:true` |
| 9 | Datos ficticios, sin correos reales | Hecho | Modo prueba por defecto |
| 10 | Mostrar diseño, resultados y reversión antes de publicar | Este documento + vista previa interactiva | — |

## 2. Diseño del panel

Misma identidad que el panel actual (violeta institucional, Plus Jakarta Sans, logo de Román Cifre). Capturas en `pruebas/capturas/` y página interactiva `Panel_v2_VISTA_PREVIA.html` (datos ficticios; usuario `ariel` o `yesica`, clave `demo`).

- **Barra superior de modo**: amarilla "MODO PRUEBA" (no sale ningún mail real) o verde "Modo producción".
- **Nueve tarjetas** (Todos + las 8 categorías) con cantidad y "N nuevos".
- **Filtros**: estado (Pendientes, Todos, cada estado), asesor (solo administrador), tipo de cliente, operación (venta/alquiler), barrio, origen y buscador (nombre, celular, n.º de pedido, propiedad).
- **Cada pedido**: categoría, estado, "Para: asesor", **"Mismo contacto que RC-…"** si la persona ya había consultado, marca "Prueba" o "Histórico", n.º de pedido, propiedad, cliente/operación/barrio/origen, botones Llamar / WhatsApp / mail, **estado del aviso al asesor y de la confirmación** (verde Enviado, amarillo Pendiente con próximo reintento, rojo Fallido + botón "Reintentar"), datos completos, **historial de acciones**, estado y nota, y "Pasar a otro asesor" (administrador).
- **Sistema** (solo administrador): modo, versión, cupo de mails del día, pedidos de hoy, notificaciones pendientes/fallidas, si los reintentos automáticos están instalados, confirmación activa, **si el mail de Magali sale del panel o del sistema anterior**, y últimos errores.
- **Celular**: sin desplazamiento horizontal (comprobado en 390 px).

## 3. Cómo funciona

**Recepción (`doPost`)**: valida y limita el tamaño → clasifica → bajo candado: busca duplicados → asigna número → escribe → relee y verifica → recién ahí responde `ok:true, guardado:true, verificado:true`. Si algo falla responde `ok:false` y la página no muestra éxito (los formularios actuales ya tratan como éxito solo `ok === true`). El aviso al asesor, la confirmación y el evento de calendario ocurren **después** y nunca pueden deshacer un pedido guardado.

**Duplicados** (la regla clave es "no bloquear consultas legítimas"):

| Situación | Resultado |
|---|---|
| Mismo `ref` (identificador de envío) | Se devuelve el mismo n.º, sin fila nueva (idempotente) |
| Mismo contacto + misma categoría + mismo contenido + mismos horarios, dentro de 10 min (doble clic, reenvío, WhatsApp tras Enviar) | Duplicado: mismo n.º, sin fila, sin mails |
| Misma persona, **otra propiedad / otro horario / otro mensaje** | **Se guarda** y se marca "Mismo contacto que RC-…" |
| Mismo pedido idéntico pasados 10 min | Se guarda y se marca "Mismo contacto que…" |
| Distintas personas, misma propiedad | Se guardan siempre |
| Sin celular ni email | Nunca se descarta (no hay forma segura de comparar) |

El celular se normaliza (`11 6250 8286`, `+54 9 11 6250-8286` y `011 15 6250 8286` son la misma persona).

**Notificaciones y reintentos**: estados Enviado / Pendiente / Fallido / Omitido (con motivo) / Simulado / Sin email. Si un mail falla queda Pendiente con próximo reintento (10 min, 30 min, 2 h, 6 h, 12 h; máximo 5). Un disparador cada 10 minutos (`instalarReintentos()`) los procesa **fuera del candado**. Si se agota el cupo diario de Google se espera sin gastar intentos. Al quinto fallo queda Fallido y se avisa a los administradores. Desde la tarjeta se puede reintentar a mano.

**Confirmación al interesado** (solo si dejó email; máximo 3 por dirección cada 24 h y 40 por hora para que nadie use el sistema para mandar mails a terceros; no repite el mensaje libre ni el celular; reply-to = asesor):

```
Asunto: Recibimos tu consulta · ROMÁN CIFRE Propiedades

Hola Sofía Demo,

Recibimos tu consulta por una propiedad en venta y quedó registrado.

Número de pedido: RC-2026-00001
Asesor que te atiende: Ariel
Zona: Belgrano

Ariel te va a contactar dentro del horario de atención (Lunes a viernes de 10 a 18 h · Sábados de 10 a 13 h).
Si necesitás hablar antes: WhatsApp https://wa.me/5491162508286?text=Hola%2C%20escribo%20por%20mi%20pedido%20RC-2026-00001
Teléfonos: Belgrano 11 3221-0467 · Colegiales 11 3221-3223

Si no enviaste esta consulta, ignorá este mensaje.

ROMÁN CIFRE Propiedades · Belgrano y Colegiales, CABA · Corredor inmobiliario: Ariel Luis Cifre · Matrícula CUCICBA 5634 / CSI 5957
```

Asunto del aviso al asesor: `RC-2026-00001 · Venta · Sofía Demo` (con tabla de datos y enlace al panel).

## 4. Resultados de las pruebas

Todas sobre el **simulador local** (planilla, mail, calendario, caché, candados y reloj simulados): no se usó ninguna planilla, casilla ni calendario real.

**Servidor: 93 de 93 pruebas correctas.**

| Grupo | Qué verifica | Pruebas | Correctas |
|---|---|---|---|
| T1 | Compatibilidad con los formularios actuales y clasificación | 18 | 18 |
| T2 | Número único de pedido | 5 | 5 |
| T3 | Protección contra duplicados | 10 | 10 |
| T4 | Éxito solo si quedó guardado y verificado | 7 | 7 |
| T5 | Confirmación al interesado y avisos | 11 | 11 |
| T6 | Reintentos ante fallas de mail | 9 | 9 |
| T7 | Historial y estados de seguimiento | 3 | 3 |
| T8 | Permisos por usuario | 6 | 6 |
| T9 | Calendario (visitas) | 5 | 5 |
| T10 | Histórico de Magali | 5 | 5 |
| T11 | Migración desde el panel actual | 5 | 5 |
| T12 | Seguridad | 5 | 5 |
| T13 | Verificación de un envío y salud | 1 | 1 |
| T14 | Estado del sistema y autoprueba | 3 | 3 |

**Interfaz en navegador real (Chromium) conectada al Code.gs real: 30 de 30 correctas** (escritorio administrador, asesor, celular 390 px, filtros, historial, guardado, reintento, sistema).

Lo que estas pruebas **no** demuestran (hay que decirlo): no corrieron dentro de Google. Fallas propias de Google (permisos, cuotas reales, conversión automática de la planilla) están simuladas, no vividas. Por eso el paso siguiente es la prueba en un proyecto de Apps Script de prueba (sección 6.2) antes de cualquier publicación.

<details><summary>Detalle de las 93 pruebas del servidor</summary>

- ✓ T1 compatibilidad y clasificación: tasacionPortada
- ✓ T1 compatibilidad y clasificación: tasacionAlquilar
- ✓ T1 compatibilidad y clasificación: perfilTasacion
- ✓ T1 compatibilidad y clasificación: visitaPortal
- ✓ T1 compatibilidad y clasificación: contactoComprar
- ✓ T1 compatibilidad y clasificación: contactoAlquilar
- ✓ T1 compatibilidad y clasificación: contactoVender
- ✓ T1 compatibilidad y clasificación: contactoPropietario
- ✓ T1 compatibilidad y clasificación: contactoVisita
- ✓ T1 compatibilidad y clasificación: contactoOtra
- ✓ T1 compatibilidad y clasificación: administracion
- ✓ T1 compatibilidad y clasificación: alerta
- ✓ T1 compatibilidad y clasificación: nina
- ✓ T1 compatibilidad y clasificación: perfilMagali
- ✓ T1 clasificación explícita desde la página (categoria/cliente/origen/barrio)
- ✓ T1 valores explícitos inválidos se ignoran y se deducen
- ✓ T1 asesor desconocido → asesor por defecto
- ✓ T1 las 8 categorías existen
- ✓ T2 números correlativos y únicos
- ✓ T2 si se pierde el contador se recalcula desde la planilla (sin repetir)
- ✓ T2 cambio de año reinicia en 00001
- ✓ T2 un guardado que falla no consume número
- ✓ T2 los pedidos viejos (hex del v1) conviven con los nuevos
- ✓ T3 doble clic (mismo contenido): una sola fila, mismo número, duplicado:true y sin segundo mail
- ✓ T3 mismo ref: idempotente aunque pase mucho tiempo
- ✓ T3 misma persona, OTRA propiedad: se guardan las dos (no se bloquea)
- ✓ T3 misma persona, misma propiedad, otro horario: se guardan las dos
- ✓ T3 pasados 11 minutos el mismo pedido ya no es duplicado: se guarda y se marca "mismo contacto"
- ✓ T3 dentro de 10 minutos con otro canal (WhatsApp vs Enviar) y misma privacidad = duplicado
- ✓ T3 el mismo celular escrito distinto se reconoce (+54 9, 011 15, guiones)
- ✓ T3 100 pedidos distintos: ningún falso duplicado
- ✓ T3 dos personas distintas con la misma propiedad no son duplicado
- ✓ T3 sin celular ni email no se descarta nunca (no hay forma segura de comparar)
- ✓ T4 si la planilla falla al escribir → ok:false guardado:false (la página no muestra éxito)
- ✓ T4 si la escritura no persiste en silencio → ok:false
- ✓ T4 el cliente nunca recibe ok:true sin guardado:true y verificado:true
- ✓ T4 si falla el mail el pedido sigue guardado y la respuesta es ok:true
- ✓ T4 JSON inválido, vacío o enorme → ok:false
- ✓ T4 el servidor ocupado (candado tomado) responde ok:false, no éxito
- ✓ T4 la verificación por ref permite saber si un envío con corte de conexión llegó
- ✓ T5 con email: se manda confirmación con número, asesor y horario; reply-to del asesor
- ✓ T5 sin email: "Sin email" y no se manda nada al interesado
- ✓ T5 email inválido se descarta (no rompe el pedido)
- ✓ T5 email con intento de inyección de cabeceras se descarta
- ✓ T5 nombre con HTML se escapa en el cuerpo HTML
- ✓ T5 tope de 3 confirmaciones a una misma dirección en 24 h
- ✓ T5 modo prueba: nada sale (simulado) y queda registrado
- ✓ T5 modo prueba con mailPrueba: todo va solo a esa casilla con [PRUEBA]
- ✓ T5 pedidos "TEST AUDITORIA / TEST PANEL" no mandan ningún mail ni siquiera en producción
- ✓ T5 aviso al asesor: asunto con número, categoría y nombre; Magali no recibe mail (sistema anterior)
- ✓ T5 al sacar a Magali de sinMail el aviso le llega
- ✓ T6 falla temporal: queda Pendiente y el reintento posterior lo envía
- ✓ T6 5 fallas seguidas → Fallido, aviso al administrador, y no sigue reintentando
- ✓ T6 cupo diario agotado: no gasta intentos, espera y envía cuando hay cupo
- ✓ T6 el reintento no retiene el candado mientras manda mails y no pisa filas ajenas
- ✓ T6 dos ejecuciones simultáneas de reintentos: la segunda se omite
- ✓ T6 un pedido que quedó Pendiente sin programar (corte a mitad) se retoma
- ✓ T6 reenvío manual desde el panel
- ✓ T6 reenviar una notificación no borra el error de la otra
- ✓ T6 instalar y desinstalar el disparador de reintentos
- ✓ T7 historial: recepción, avisos, cambios de estado/nota y reasignación
- ✓ T7 estados válidos: incluye En seguimiento y Descartado; uno inventado se rechaza
- ✓ T7 si falla el historial el pedido igual se guarda
- ✓ T8 sin sesión no se ve ni se cambia nada
- ✓ T8 cada asesor ve solo lo suyo; el administrador ve todo
- ✓ T8 un asesor no puede tocar, ver el historial ni reenviar pedidos ajenos
- ✓ T8 estadoSistema solo para administradores
- ✓ T8 login: 5 intentos fallidos bloquean
- ✓ T8 no se puede reenviar un pedido de prueba
- ✓ T9 modo prueba sin calendarios de prueba: no se crea ningún evento real (se simula)
- ✓ T9 modo prueba con calendario de prueba: crea el evento solo allí
- ✓ T9 producción: crea "Visita a confirmar" en el calendario del asesor; máximo 6 horarios
- ✓ T9 horarios inválidos (pasado, fin antes del inicio, muy largo) se ignoran
- ✓ T9 doble clic en visita no duplica el evento
- ✓ T10 importación en simulación: informa y no escribe nada
- ✓ T10 importación real: filas con número MG-, origen histórico, sin mails; la planilla anterior no se toca
- ✓ T10 importar dos veces no duplica
- ✓ T10 planilla vacía o sin encabezados: no falla
- ✓ T10 los pedidos importados no cuentan como "mismo contacto" de pedidos nuevos ni bloquean consultas
- ✓ T11 planilla del panel anterior (12 columnas) se amplía sin tocar datos
- ✓ T11 el panel muestra los pedidos viejos con campos nuevos deducidos
- ✓ T11 encabezados distintos a los esperados: no se modifica nada
- ✓ T11 Sheets convierte fechas y teléfonos: se leen igual (columnas de texto y lectura robusta)
- ✓ T11 compatibilidad con fechas convertidas a Date por Sheets (sin formato texto)
- ✓ T12 el pedido no puede inyectar columnas ni fórmulas peligrosas con efectos (se guarda como texto)
- ✓ T12 campos enormes se recortan
- ✓ T12 más de 60 pedidos por minuto: limitador
- ✓ T12 caracteres de control se eliminan
- ✓ T12 el asunto del mail al asesor no puede llevar saltos de línea
- ✓ T13 doGet: salud, agenda y panel
- ✓ T14 estadoSistema: modo, cupo, pendientes, fallidos, disparador y Magali
- ✓ T14 autopruebaPanel solo corre en modo prueba y no envía nada
- ✓ T14 login devuelve catálogos y modo para el panel

</details>

<details><summary>Detalle de las pruebas de interfaz</summary>

- ✓ carga la pantalla de ingreso
- ✓ clave incorrecta muestra error
- ✓ banner de modo prueba visible
- ✓ hay 9 tarjetas: Todos + 8 categorías
- ✓ el administrador ve todos los pedidos abiertos (12 de 13; 1 cerrado)
- ✓ filtrar por categoría Visita
- ✓ volver a Todos
- ✓ filtrar por cliente Propietario
- ✓ filtrar por barrio Colegiales
- ✓ filtrar por operación Venta
- ✓ filtrar por origen Contacto
- ✓ filtrar por asesor Yesica
- ✓ buscar por número de pedido
- ✓ buscar por nombre sin tildes
- ✓ estado Todos incluye cerrados (13)
- ✓ se marca "mismo contacto que…" (misma persona, otra propiedad)
- ✓ badge de notificación fallida y botón de reintento
- ✓ pedidos de prueba marcados
- ✓ historial muestra recepción, avisos y cambio de estado
- ✓ guardar estado y nota desde el panel
- ✓ reintento manual desde la tarjeta
- ✓ vista Estado del sistema
- ✓ Mi cuenta y equipo siguen funcionando
- ✓ sin errores de JavaScript (admin escritorio)
- ✓ el asesor ve solo lo suyo
- ✓ el asesor no ve filtro de asesor ni Sistema
- ✓ sin errores de JavaScript (asesor)
- ✓ celular: sin desplazamiento horizontal
- ✓ celular: sistema sin desplazamiento horizontal
- ✓ sin errores de JavaScript (celular)

</details>

## 5. Procedimiento de reversión (para el día de la publicación)

El panel v2 **se instala sobre el mismo proyecto de Apps Script del panel actual**: la dirección `/exec` no cambia (no se modifica ninguna URL) y los datos siguen en la misma planilla.

**Antes de publicar (5 minutos):**
1. En la planilla de producción: *Archivo → Hacer una copia* ("RESPALDO antes del panel v2 · fecha").
2. En Apps Script: *Implementar → Administrar implementaciones* y anotar el **número de versión actual** de la implementación (es el punto de retorno). Copiar el `Code.gs` y `Panel.html` actuales a un borrador de respaldo (o usar la etiqueta `panel-v1-referencia` del repositorio).
3. Confirmar que `CONFIG.modo` está como corresponde.

**Para volver al panel actual (2 minutos):**
1. Apps Script → *Implementar → Administrar implementaciones* → lápiz → *Versión*: elegir la versión anotada → *Implementar*. **La URL queda igual** y las páginas vuelven a hablar con el panel actual.
2. Ejecutar `desinstalarReintentos()` (o *Activadores* → borrar el de `procesarReintentos`) para que no queden tareas del v2.
3. No hace falta tocar la planilla: el panel actual lee solo las 12 primeras columnas, por lo que las columnas nuevas y la hoja `Historial` **no lo afectan**. No se borra ni se convierte ningún dato; los pedidos recibidos con v2 (números `RC-…`) quedan visibles también en el panel actual.
4. Magali nunca dejó de recibir por su sistema anterior, así que no hay nada que revertir allí.

**Qué no se revierte solo (y por qué no es un problema):** los pedidos ya guardados siguen guardados; los contadores `SEQ_…` y las columnas extra quedan inertes.

## 6. Qué falta y qué decidís vos

### 6.1 Etapa 2 (no hecha a propósito)
- **Campo de email opcional en los formularios y envío de `ref`**: los formularios se publican desde `main` en vivo; no los toqué para no alterar la producción. El servidor ya valida y usa el email si llega y funciona sin él. Se prepara en esta rama y se publica solo con tu aprobación, después de la prueba en Google.
- **Formularios WPForms de las 5 páginas de barrio** (hoy solo mandan mail a ariel@): conviene redirigirlos al panel; es un cambio en el sitio en vivo, no lo hice.
- **Importar el histórico de Magali**: el importador está probado en simulación con una planilla ficticia. La planilla de respaldo que existe estaba vacía/sin encabezados al leerla, así que hay que confirmar cuál es la planilla real antes de importar (no se migró nada).

### 6.2 Entorno de pruebas en Google (sin tocar producción)
1. Crear un proyecto nuevo en [script.new](https://script.new) con tu cuenta, **separado** del panel actual.
2. Pegar `Code.gs`, y crear un archivo HTML llamado `Panel` con el contenido de `Panel.html`.
3. Ejecutar `configurarInicial()` (acepta permisos): crea una planilla nueva "PRUEBAS · Pedidos…" y muestra las claves en el registro. Ejecutar `autopruebaPanel()` y revisar la planilla y el historial.
4. *Implementar → Nueva implementación → Aplicación web* (ejecutar como vos; acceso: solo vos). Abrir el panel y probarlo.
5. Mantener `modo: 'prueba'` (no sale ningún mail). Si querés ver los mails reales de forma segura, poner tu propia casilla en `CONFIG.mailPrueba`: todo se manda solo ahí con `[PRUEBA]`.

### 6.3 Decisiones tuyas antes de publicar
1. ¿Te sirve el texto del mail de confirmación (sección 3)?
2. ¿Aprobás pasar a la etapa 2 (email opcional en formularios y `ref`)?
3. ¿Aprobás probar en el entorno de Google de la sección 6.2?
4. Mail de Magali: sigue por su sistema anterior hasta que verifiquemos la transición; ¿cuándo querés revisarla?
5. Cambio de criterio a confirmar: "Quiero vender o tasar" del formulario de Contacto se clasifica como **Captación** (igual que el panel actual); "Tengo una propiedad para alquilar" y la landing de Administración van a **Administración**; "Quiero coordinar una visita" va a **Visita** pero sin evento de calendario (no trae horarios).
