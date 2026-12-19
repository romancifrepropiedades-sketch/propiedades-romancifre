# Panel de pedidos

Un solo panel con usuario y clave para todos los asesores. Cada uno ve los pedidos que le corresponden (visitas, tasaciones y consultas de Nina que llegan desde su página o desde el portal) y los gestiona: estado, notas, llamar o escribir por WhatsApp. El administrador (Ariel) ve los de todos. Además, cada pedido le llega por mail a su asesor.

Archivos: `Code.gs` (el servidor) y `Panel.html` (la pantalla del panel).

## Instalación (una sola vez, con la cuenta de Google de la inmobiliaria)

La cuenta que lo instale es la que guarda la planilla y desde la que salen los mails, por eso conviene que sea la de la inmobiliaria.

1. Entrá a <https://script.google.com> → **Proyecto nuevo**. Ponele de nombre "Panel ROMÁN CIFRE".
2. En el archivo `Código.gs`, borrá todo y pegá el contenido de `Code.gs`.
3. Tocá **+** (Archivos) → **HTML** y llamalo exactamente `Panel`. Borrá lo que trae y pegá el contenido de `Panel.html`.
4. Arriba de `Code.gs` revisá el bloque `CONFIG`: los mails de cada asesor, quién es administrador y a quién va el mail de los pedidos sin asesor.
5. En el menú de funciones elegí **`configurarInicial`** y tocá **Ejecutar**. Aceptá los permisos. En el **Registro de ejecución** aparecen la dirección de la planilla y una clave para cada usuario. Anotalas y entregá cada una a su dueño; después cada uno la cambia desde **Mi cuenta**.
6. Opcional: ejecutá **`probarMail`** para que cada asesor reciba un mail de prueba.
7. **Implementar → Nueva implementación → Aplicación web**. *Ejecutar como*: **yo**. *Quién tiene acceso*: **Cualquier persona** (hace falta para que los formularios de las páginas puedan enviar pedidos; el panel pide usuario y clave igual). **Implementar**.
8. Copiá la dirección que termina en `/exec`. Ese es el panel (se abre en el navegador) y también la dirección a la que mandan los formularios. Pasásela a quien mantiene las páginas para activarla.

## Cómo funciona

- Los pedidos se guardan en una planilla de Google (hoja `Pedidos`), que se crea sola.
- Las claves no están en el código: se guardan con hash en las propiedades del script. Después de 5 intentos fallidos, el usuario queda bloqueado 15 minutos.
- Si alguien olvida su clave, el administrador entra a **Mi cuenta → Usuarios** y genera una nueva.
- Magali ya tiene su script anterior (agenda del calendario y mail). Hasta que se lo reemplace, sus pedidos van a los dos, y por eso `sinMail: ['magali']` evita que reciba el mail duplicado. Cuando se deje de usar el anterior, sacala de esa lista.
- Para actualizar el código: pegá la versión nueva y **Implementar → Administrar implementaciones → lápiz → Versión nueva**. La dirección `/exec` no cambia.

## Conexión con las páginas

- Magali: `PANEL_URL` en su `index.html`. Se envía a su script anterior y al panel nuevo.
- Yesica y Milagros: `SCRIPT_URL` en su `index.html` (hoy vacío; mientras esté vacío, solo se puede pedir por WhatsApp).
- Portal de propiedades: `PANEL_URL` en `index.html` (todos los asesores; Magali manda a los dos).
