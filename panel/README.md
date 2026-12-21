# Panel de pedidos

Un solo panel con usuario y clave para todos los asesores, que además conecta el Google Calendar de cada uno con su página. Cada uno ve los pedidos que le corresponden (visitas, tasaciones y consultas de Nina que llegan desde su página o desde el portal) y los gestiona: estado, notas, llamar o escribir por WhatsApp. El administrador (Ariel) ve los de todos. Además, cada pedido le llega por mail a su asesor.

Archivos: `Code.gs` (el servidor) y `Panel.html` (la pantalla del panel).

## Instalación (una sola vez, con la cuenta de Google de la inmobiliaria)

La cuenta que lo instale es la que guarda la planilla, desde la que salen los mails y la que lee los calendarios, por eso **tiene que ser la cuenta de la inmobiliaria** (la dueña de los calendarios `CALENDAR MAGALI`, `CALENDAR YESICA`, `CALENDAR MILAGROS` y `CALENDAR ARIEL`).

1. Entrá a <https://script.google.com> → **Proyecto nuevo**. Ponele de nombre "Panel ROMÁN CIFRE".
2. En el archivo `Código.gs`, borrá todo y pegá el contenido de `Code.gs`.
3. Tocá **+** (Archivos) → **HTML** y llamalo exactamente `Panel`. Borrá lo que trae y pegá el contenido de `Panel.html`.
4. Arriba de `Code.gs` revisá el bloque `CONFIG`: los mails de cada asesor, quién es administrador y a quién va el mail de los pedidos sin asesor.
5. En el menú de funciones elegí **`configurarInicial`** y tocá **Ejecutar**. Aceptá los permisos. En el **Registro de ejecución** aparecen la dirección de la planilla y una clave para cada usuario. Anotalas y entregá cada una a su dueño; después cada uno la cambia desde **Mi cuenta**.
6. Ejecutá **`probarCalendarios`** (aceptá el permiso de Calendar si lo pide). En el registro tiene que decir `OK` para cada asesor. Si dice que no encuentra un calendario, el nombre en `CONFIG.calendarios` tiene que ser exactamente igual al del calendario. Opcional: **`probarMail`** manda un mail de prueba a cada asesor.
7. **Implementar → Nueva implementación → Aplicación web**. *Ejecutar como*: **yo**. *Quién tiene acceso*: **Cualquier persona** (hace falta para que los formularios de las páginas puedan enviar pedidos; el panel pide usuario y clave igual). **Implementar**.
8. Copiá la dirección que termina en `/exec`. Ese es el panel (se abre en el navegador) y también la dirección a la que mandan los formularios. Pasásela a quien mantiene las páginas para activarla.

## Agenda (calendarios de los asesores)

- Las páginas piden `…/exec?accion=agenda&asesor=<id>` y reciben **solo las franjas ocupadas** (inicio, fin y, si el evento tiene "Ubicación", la dirección). Nunca títulos ni descripciones. Se leen los próximos 45 días y se actualiza cada 2 minutos.
- Ocupan: cualquier evento del calendario del asesor, incluidos los de **día completo** (por ejemplo "Vacaciones" bloquea el día). Los eventos que el asesor rechazó no ocupan. Para que una página sugiera horarios cerca de otra visita, el evento tiene que tener cargada la dirección en **Ubicación**.
- Cuando alguien pide una visita desde una página, el script carga **cada horario pedido** en el calendario del asesor como **"Visita a confirmar"** (amarillo), con nombre, celular y el número de pedido. Así el asesor lo ve en su calendario y esos horarios dejan de ofrecerse. **Si el horario no se concreta, hay que borrar el evento** para liberarlo. Para desactivar esto: `crearEventosVisita: false`.
- Máximo 6 horarios por pedido y 24 eventos por hora en total (evita que un abuso llene los calendarios).

## Cómo funciona

- Los pedidos se guardan en una planilla de Google (hoja `Pedidos`), que se crea sola.
- Las claves no están en el código: se guardan con hash en las propiedades del script. Después de 5 intentos fallidos, el usuario queda bloqueado 15 minutos.
- **Mi cuenta** (botón arriba a la derecha): cada uno cambia **su mail** (pide la clave actual) y **su clave** (mínimo 8 caracteres, la actual y repetir la nueva). Los avisos de pedidos llegan al mail guardado ahí; los de `CONFIG.asesores` son solo el valor inicial.
- **Olvidé mi clave** (en la pantalla de ingreso): el usuario recibe un código de 6 dígitos en su mail registrado (vale 30 minutos, máximo 3 pedidos por hora, 5 intentos) y elige una clave nueva. Si no tiene mail cargado, lo resuelve el administrador.
- **Administrador (Ariel)**: en **Mi cuenta → Equipo y accesos** cambia el mail de cualquier asesor y le genera una clave nueva, ya sea para verla una sola vez o para mandársela al mail del asesor. También puede **pasar un pedido a otro asesor** desde la tarjeta del pedido. Solo `CONFIG.admins` (hoy `['ariel']`) tiene estos permisos.
- Magali ya tiene su script anterior (agenda del calendario y mail). Hasta que se lo reemplace, sus pedidos van a los dos, y por eso `sinMail: ['magali']` evita que reciba el mail duplicado. Cuando se deje de usar el anterior, sacala de esa lista.
- Para actualizar el código: pegá la versión nueva y **Implementar → Administrar implementaciones → lápiz → Versión nueva**. La dirección `/exec` no cambia.

## Conexión con las páginas

La dirección `/exec` del panel va en **dos lugares** de cada página: `SCRIPT_URL`/`PANEL_URL` (recibir pedidos) y `AGENDA_URL` (leer la agenda). Las páginas ya mandan el asesor correspondiente.

- Magali: `PANEL_URL` en su `index.html`. Se envía a su script anterior y al panel nuevo.
- Yesica y Milagros: `SCRIPT_URL` en su `index.html` (hoy vacío; mientras esté vacío, solo se puede pedir por WhatsApp).
- Portal de propiedades: `PANEL_URL` en `index.html` (todos los asesores; Magali manda a los dos).
