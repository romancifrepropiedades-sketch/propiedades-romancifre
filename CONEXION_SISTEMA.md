# Conexión de la web con el sistema integral

**Estado al 23/12/2026: conectado y publicado.** Todas las páginas envían a `https://roman-cifre-admin.pages.dev/api/publico`.

| Página | Cómo se publicó | Cómo volver atrás |
|---|---|---|
| Yesica (`yesica-romancifre`) | `main` = fd4edfb | `main` a 87d2dd8 |
| Ariel y Milagros (`propiedades-romancifre`) | ec5d5cb | `main` a bada568 |
| Magali (`magali-romancifre`) | `main` = e82d8f2 | `main` a 1d3ec74 |
| Portal, tasación y widgets (`propiedades-romancifre`) | merge e77bd9a | `git revert -m 1 e77bd9a` |
| WordPress: Contacto 25, Condiciones 3481, Administración 3483 | `scripts/aplicar_wordpress.py --aplicar --solo <id>` | `--revertir --solo <id> --copias <carpeta>` (las copias previas se guardan al aplicar) |
| WPForms n.º 5 (5 páginas de tasaciones por barrio) | **Pendiente**: lo adapta la sesión principal (`RCP_PANEL`) | — |

El panel anterior de Apps Script **sigue activo** hasta verificar varios días sin entradas nuevas en él. El texto que sigue describe el trabajo hecho en la rama.

## Dirección de recepción
`https://roman-cifre-admin.pages.dev/api/publico` — decisión del usuario del 23/12 (producción). `gestion.romancifre.com.ar` queda para más adelante: al configurarlo, `pages.dev` se mantiene y se repuntan las páginas con `--sistema`. Está escrita en **un solo lugar**: `SISTEMA_POR_DEFECTO` de `scripts/conectar_sistema.py`. Para cambiarla: `python3 scripts/conectar_sistema.py <portal> <magali> <yesica> --sistema <nueva dirección>`.

## Todos los formularios y su estado
| # | Formulario | Dónde está | Estado en esta rama |
|---|---|---|---|
| 1 | Pedido de visita del portal (día y franja de 2 h) | `index.html` (GitHub Pages) | Conectado, un solo envío |
| 2 | Aviso de propiedades | `index.html` | Conectado |
| 3 | Tasación con días y franjas | `tasacion/` (dentro de las páginas de asesores y zonas) | Conectado; se quitó el doble envío a Magali |
| 4 | Visita con calendario y horarios, tasación y Nina | `ariel/`, `milagros/`, Yesica, Magali | Conectado, agenda desde el sistema |
| 5 | Nina de Condiciones | `condiciones/widget.html` (pegado en WordPress, página 3481) | Conectado en el repositorio. **Falta WordPress** |
| 6 | Administración de alquileres | `administracion/widget.html` (WordPress 3483) | Conectado en el repositorio. **Falta WordPress** |
| 7 | Contacto | `contacto/widget.html` (WordPress 25; copia idéntica a la publicada) | Conectado en el repositorio. **Falta WordPress** |
| 8 | Tasaciones por barrio, WPForms n.º 5 | 5 páginas de WordPress (Belgrano, Colegiales, Núñez, Saavedra, Nordelta) | Lo adapta la sesión principal (`integraciones/wpforms-al-panel.php`, solo cambia `RCP_PANEL`). Ensayado en seco: ver abajo |
| 9 | Elementor «Captación propietarios y lotes» | Portada (1256), **oculto en escritorio, tablet y celular** | Sin conectar. Recomendación: eliminarlo (decide el usuario; antes, copia de seguridad) |
| 10 | Contact Form 7 n.º 1588 | Solo en el texto de reserva de `/contact/`; no se muestra | Obsoleto |
| 11 | WPForms 3240, 2039, 1797 | No están en ninguna página | Obsoletos |
| 12 | Páginas de zonas y landings | Solo muestran páginas de GitHub Pages en un `iframe` | Se actualizan solas al integrar la rama |

Revisado el 23/12 sobre las 27 páginas publicadas y los datos de Elementor (solo lectura).

## Qué cambia en las páginas
Un solo envío por pedido, la dirección del sistema en una constante y el **respaldo de envíos** copiado dentro de cada página. No cambia diseño, texto visible ni URL. La página solo dice «enviado» si el sistema respondió `ok`; si no, ofrece WhatsApp como antes.

## Respaldo de envíos
`scripts/respaldo-envio.js` (v2; la sesión principal lo revisará antes de pasarlo a `tools/web/`). Mismo contrato (mismo POST y mismo `envio`).
1. Guarda el pedido antes de mandarlo (localStorage + IndexedDB).
2. Hasta 3 intentos seguidos (≈15 s como máximo).
3. Al cerrar o esconder la página con algo sin confirmar, lo reenvía con `sendBeacon`.
4. **Service worker con Background Sync** (`rcp-respaldo-sw.js`, en la raíz de cada repositorio): cuando vuelve la conexión, el navegador lo reenvía **con la página cerrada** (Chrome, Edge, Samsung Internet). No tiene `fetch`: no intercepta nada. Para quitarlo, reemplazar el archivo por uno que ejecute `self.registration.unregister()`.
5. Copia por correo (FormSubmit): **apagada**, falta que el usuario diga la casilla o la descarte.
6. Al abrir cualquier página reenvía lo pendiente; el sistema no duplica (reconoce el `envio`).

**Plazo de borrado de lo guardado en el navegador:** se borra al confirmarse el envío, a los 7 días como máximo y nunca quedan más de 10 pedidos.

**Límites:** iPhone/Safari y Firefox no tienen Background Sync; las páginas pegadas dentro de WordPress (Nina, Administración, Contacto) no pueden alojar el service worker. Lo único independiente del dispositivo es una **copia en el servidor**: (a) copia por correo, o (b) reenvío desde WordPress con reintentos del lado del servidor (como el de WPForms). Ninguna está activada; requieren decisión del usuario.

## Pruebas (sistema simulado; nada sale a internet)
- `NODE_PATH=$(npm root -g) node scripts/prueba_conexion.js <portal> <magali> <yesica> <roman-cifre-admin>` → **167 correctas, 0 con falla**: un solo envío; portal con día y franja de 2 h por asesor y rechazo por horario ocupado; Nina (envío, confirmación, sistema caído); Administración, Contacto y Tasación; páginas de asesores con agenda; respaldo (3 intentos, IndexedDB, `sendBeacon`, service worker con la página cerrada, sistema que no contesta, límite de pedidos); y cada asunto pasa por el **clasificador real** del sistema (ninguno cae en «desconocido»).
- `node scripts/prueba_wpforms.js <roman-cifre-admin>` → **9 correctas**: el fragmento de WPForms apuntado al sistema arma bien el pedido, el clasificador lo reconoce y con el sistema caído queda guardado en WordPress con reintento del lado del servidor.
No cubre el tráfico real con el sistema en producción: se verifica en la visita de control del paso B5.

## WordPress (nada aplicado)
`python3 scripts/aplicar_wordpress.py <portal>` hace un **ensayo en seco** (solo lee): comprobó que lo publicado en las páginas 25, 3481 y 3483 es idéntico al original y que cambiaría únicamente el widget HTML de cada una. Para aplicar: `--aplicar --copias <carpeta>`; para volver atrás: `--revertir --copias <carpeta>`. Antes hace falta copia de seguridad de WordPress (hoy no hay) y autorización.

## Volver atrás
Páginas: `git revert` del commit de integración, o volver `main` a `bada568` (portal), `1d3ec74` (Magali), `87d2dd8` (Yesica). WordPress: `--revertir`. GitHub Pages tarda unos minutos.
