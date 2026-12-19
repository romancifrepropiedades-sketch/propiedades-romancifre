# Propiedades · ROMÁN CIFRE Propiedades

Portal general de propiedades (alquiler y venta) con filtros, mapa y coordinación de visita con la asesora de cada propiedad.

- `index.html`: el portal (una sola página, sin build).
- Las propiedades salen del `propiedades.json` de la página de cada asesora (Magali, Yesica). Para sumar una asesora, agregarla en la lista `ASESORES` de `index.html`.
- `adinco.json`: fotos, descripción, superficies y características leídas de los avisos públicos de Adinco (`scripts/sync_adinco.py`). Se actualiza solo todos los días (GitHub Actions) o a mano: `python3 scripts/sync_adinco.py`.
- Un aviso que Adinco ya no publica deja de mostrarse en el portal.
- Visitas: si la asesora tiene Apps Script (hoy Magali), el pedido le llega por mail y a su hoja; si no, se arma el mensaje de WhatsApp.

## Página de Milagros

Está en la carpeta `milagros/` (`https://romancifrepropiedades-sketch.github.io/propiedades-romancifre/milagros/`). Su lista de propiedades es `milagros/propiedades.json` (mismo formato que la de Magali y Yesica); el portal y `scripts/sync_adinco.py` la leen de ahí. Para ponerle foto, subir `milagros/milagros.jpg` (cuadrada): aparece sola en la página.
