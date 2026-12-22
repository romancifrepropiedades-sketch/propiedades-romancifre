# Panel v2 · ROMÁN CIFRE Propiedades

**Estado: en desarrollo y en entorno de pruebas. No está publicado. No reemplaza al panel actual (`../panel/`).**

Esta carpeta contiene la segunda versión del panel de pedidos (Google Apps Script):

| Archivo | Qué es |
|---|---|
| `Code.gs` | Servidor: recibe los formularios, guarda con número único, evita duplicados, avisa y confirma, reintenta, registra el historial. Se arma uniendo `partes/*.gs` (el orden está en `armar.sh`). |
| `Panel.html` | Panel de los asesores (misma estética que el actual). |
| `partes/` | `Code.gs` dividido en bloques para poder revisarlo: configuración, clasificación, recepción y avisos, agenda, panel, claves, cuentas e instalación. |
| `pruebas/` | Simulador de Google (planilla, mail, calendario, caché, candados y reloj) y pruebas automáticas. **No envían nada real.** |
| `PANEL_V2_DISENO_Y_PRUEBAS.md` | Diseño, resultados de las pruebas, procedimiento de reversión y decisiones pendientes. |

## Qué cambia respecto del panel actual

1. **Ocho categorías**: Tasación, Captación, Venta, Alquiler, Administración, Visita, Alerta y Consulta general.
2. Cada pedido guarda **tipo de consulta, tipo de cliente, origen, propiedad, barrio y asesor asignado**.
3. **Número único** `RC-2026-00001`, correlativo por año.
4. **Protección contra duplicados en el servidor** que no bloquea consultas legítimas (otra propiedad u otro horario de la misma persona se guardan y se marcan "mismo contacto que…").
5. **Éxito solo si quedó guardado**: el servidor vuelve a leer la fila antes de responder `ok:true`.
6. **Confirmación automática por mail** al interesado si dejó su email (campo opcional).
7. **Estados** (Nuevo, Contactado, Visita coordinada, En seguimiento, Cerrado, Descartado), **historial de acciones** por pedido, **estado de cada notificación** y **reintentos** automáticos si falla un mail.
8. **Compatibilidad total** con los formularios actuales: el formato `{asunto, datos, asesor, visitas}` se sigue aceptando tal cual.
9. **Histórico de Magali**: `importarHistoricoMagali()` (solo lectura del origen, simulación por defecto, sin duplicar). El sistema anterior de Magali sigue activo.

## Modo prueba (por defecto)

`CONFIG.modo` viene en `'prueba'`: **no se envía ningún mail real y no se crean eventos en calendarios reales** (todo queda "Simulado" y registrado). Para pasar a producción hay que cambiarlo a propósito a `'produccion'`; eso solo se hace después de la aprobación.

## Probar

```bash
cd panel-v2/pruebas
node pruebas.js                       # 93 pruebas del servidor sobre el simulador
NODE_PATH=$(npm root -g) node ui_test.js capturas   # pruebas de la interfaz con navegador (necesita Playwright)
node crear_vista_previa.js salida.html              # página con datos ficticios para mirar y usar el panel
```

Probar en Google de verdad (sin tocar producción): ver "Entorno de pruebas" en `PANEL_V2_DISENO_Y_PRUEBAS.md`.

## Reglas de seguridad de esta versión

- Nunca se guardan claves en archivos del repositorio; las claves se generan al ejecutar `configurarInicial()` y se guardan solo como huella (hash) en las propiedades del script.
- Los datos de prueba son ficticios (`@example.com`, teléfonos inventados).
- Los pedidos cuyo nombre empieza con `TEST AUDITORIA` o `TEST PANEL` se guardan marcados como prueba y **nunca** envían mails, ni siquiera en producción.
