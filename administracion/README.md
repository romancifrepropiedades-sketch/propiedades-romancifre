# Administración de alquileres

`widget.html` es el contenido de la página https://romancifre.com.ar/administracion-de-alquileres/ (WordPress, página 3483): un widget HTML de Elementor dentro de una sección de ancho completo, con el encabezado y el pie nativos del sitio.

- Estilos con alcance `#rc-adm` (no afectan al resto del sitio).
- Incluye datos estructurados (Service y FAQPage) y el formulario, que envía el pedido al panel de pedidos como «Captación» para Ariel (se puede reasignar desde el panel). Si el envío falla, arma el mensaje de WhatsApp con los datos.
- Para cambiar el texto: editar `widget.html` y pegarlo en el widget HTML de la página en Elementor.
