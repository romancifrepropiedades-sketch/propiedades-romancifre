# Política de privacidad (borrador para revisión legal)

`politica-de-privacidad.html` es el widget (HTML + CSS) de la página `/politica-de-privacidad/` de romancifre.com.ar.
La página existe en WordPress como **borrador** y no está enlazada en el sitio hasta que se publique.

El único campo pendiente es `[COMPLETAR: fecha de publicación]` (2 veces): se fija el día efectivo de publicación. Datos legales cargados el 23/12 (titular Ariel Luis Cifre, CUIT 20-21951237-7, domicilio Rivadavia 4140 C.P. 1000). Se quitó la línea de inscripción ante la AAIP: ver nota en la sesión.

Esta rama (`privacidad-pendiente-de-publicacion`) también apunta los avisos de privacidad y los formularios del portal y de Administración a la política general. Se fusiona a `main` junto con la publicación de la página.

## Verificación de Google OAuth (sistema de gestión con Gmail y Calendar)
- `politica-de-privacidad.html` ahora tiene la sección 6 «Sistema de gestión y datos de Google» (permisos, para qué, qué no se hace, declaración de Uso limitado, cifrado, plazo y borrado, desconexión y revocación).
- `../sistema/sistema-de-gestion.html` es el widget de la página pública `/sistema-de-gestion/` (la «página de inicio» de la aplicación para la pantalla de consentimiento).
- URLs previstas, ambas en `romancifre.com.ar` (dominio autorizado): `https://romancifre.com.ar/politica-de-privacidad/` y `https://romancifre.com.ar/sistema-de-gestion/`.
- Pantalla de consentimiento: página de inicio = sistema-de-gestion; política = politica-de-privacidad; dominio autorizado = `romancifre.com.ar` (verificado en Search Console).
- Alcances declarados (deben coincidir con `server/google.js`): `gmail.send`, `calendar.events`, `calendar.calendarlist.readonly`, `openid`, `email`.
- Antes de publicar: completar los campos `[COMPLETAR]` de la política, copia de seguridad de WordPress y autorización del titular.
