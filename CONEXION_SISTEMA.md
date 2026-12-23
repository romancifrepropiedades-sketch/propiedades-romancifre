# Conexión de las páginas con el sistema integral

Rama `claude/web-conectar-sistema` (en los tres repositorios: portal, Magali y Yesica). **No está integrada a `main`: mientras no se integre, las páginas públicas siguen enviando al panel de Google como hoy.** Integrar esta rama = pasar las páginas al sistema nuevo (paso 5 de `ACTIVACION.md` del repositorio `roman-cifre-admin`), y requiere autorización expresa.

Arquitectura y contrato: los define la sesión principal en `roman-cifre-admin` (rama `claude/happy-knuth-63hmoc`: `CLAUDE.md`, `ARQUITECTURA.md`, `ESTADO_PROYECTO.md`, `ROADMAP.md`). Acá solo está el lado de la web; no hay otro panel ni otro script.

## Qué cambia en cada página
| Página | Antes | Ahora |
|---|---|---|
| Portal (`index.html`): visita y aviso sin resultados | Script de Google (Magali: a dos scripts) | Sistema, un solo envío |
| Tasación (`tasacion/`) y su copia en el sitio | Panel + script de Magali | Sistema, un solo envío (`asesor` define a quién avisa) |
| Condiciones (Nina) y Administración de alquileres | Panel | Sistema |
| Ariel, Milagros, Yesica | Panel; agenda del script | Sistema; agenda `GET ?accion=agenda&asesor=` con el mismo formato |
| Magali | Su script + copia al panel; agenda del panel | Sistema, un solo envío y su agenda |

La dirección del sistema es una sola constante por página: `https://roman-cifre-admin.pages.dev/api/publico` (se cambia con `scripts/conectar_sistema.py --sistema URL` sobre las páginas originales, o buscando y reemplazando esa dirección).

Cada página lleva copiado el **respaldo de envíos** (`scripts/respaldo-envio.js`, tomado de `roman-cifre-admin/tools/web/`): guarda el pedido en el navegador antes de mandarlo, lo reintenta solo hasta 7 días con el mismo identificador (no se duplica) y la página solo dice «enviado» si el sistema respondió `ok`. La copia por correo (FormSubmit) está **apagada**.

No cambia ningún diseño, texto visible ni URL.

## Qué falta fuera de este repositorio
- **WordPress** (no tocado): el formulario de `/contact/` (código en Elementor), el de `/administracion-de-alquileres/` y el fragmento `wpforms-al-panel.php` (tasaciones por barrio, formulario 5) apuntan a Google o a ningún lado. Se cambian en WordPress, con copia de seguridad previa (hoy no hay) y de una página por vez.
- El sistema en producción con Google conectado, usuarios y códigos de asesor (`ARQUITECTURA.md`, «Qué falta»).
- Elegir la casilla de la copia por correo, o descartarla.

## Consecuencias para tener presentes
- La agenda pública informa solo libre u ocupado: las páginas dejan de marcar el «horario sugerido».
- Magali pasa a recibir mail y evento del sistema, no de su script. Su script no se usa más desde las páginas; no se desactiva hasta verificar.
- Si el sistema no responde y la persona cierra la página, el reintento ocurre cuando vuelva a abrirla; sin la copia por correo, no hay otra red.

## Volver atrás
Restaurar las páginas anteriores: `git revert` del commit de integración en cada repositorio (o volver `main` a `bada568` en el portal, `1d3ec74` en Magali y `87d2dd8` en Yesica). GitHub Pages tarda unos minutos en publicar.

## Pruebas
`NODE_PATH=$(npm root -g) node scripts/prueba_conexion.js <portal> <magali> <yesica>`: 75 comprobaciones sobre un sistema **simulado** (sin tráfico real): las páginas ya no mencionan Google, un solo envío por pedido, identificador y datos correctos, el formulario de Administración, caída del sistema con reintento sin duplicar, y la agenda de Magali.
No cubre: formularios del portal con día de visita, el chat Nina de Condiciones y los formularios de WordPress (se verifican en la prueba controlada con la visita de control).
