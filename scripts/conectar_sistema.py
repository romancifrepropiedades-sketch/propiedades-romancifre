#!/usr/bin/env python3
"""Conecta los formularios de las páginas públicas con el sistema integral (Cloudflare) en lugar de los scripts de Google.

Qué hace, página por página (ver la tabla PAGINAS):
  - cambia la dirección del panel anterior (Apps Script) por la del sistema: POST /api/publico y GET ?accion=agenda;
  - quita los envíos dobles (Magali mandaba a su script y al panel; el portal y la tasación también);
  - copia dentro de cada página el respaldo de envíos (scripts/respaldo-envio.js, tomado de roman-cifre-admin/tools/web),
    para que un pedido no se pierda si el sistema no responde.
No cambia diseño, textos visibles ni URLs de las páginas. Es repetible: una página ya convertida se salta.

Uso:  python3 scripts/conectar_sistema.py <propiedades-romancifre> <magali-romancifre> <yesica-romancifre> [--sistema URL]
"""
import pathlib, re, sys

SISTEMA_POR_DEFECTO = 'https://roman-cifre-admin.pages.dev/api/publico'
PANEL = 'https://script.google.com/macros/s/AKfycbxMdxDt9nkSg1NRmssCnclZLPptAgAzUNnecLSXEyDHrKuD2R9-NWrtjki5LVzqUyd4/exec'
MAGALI = 'https://script.google.com/macros/s/AKfycbxLfkKJ1tVOezfdjboRno_xtt8rO9tlfMQmVKw565iW9Xk2_U19YX0BN6NHOKEPVASR/exec'
MARCA = '<!-- rcp-respaldo-envio -->'

# (repositorio, archivo, [(texto anterior, texto nuevo)]); además se cambia todo PANEL por el sistema.
PAGINAS = [
    ('propiedades', 'index.html', [
        ("script:'%s'}," % MAGALI, "script:''},"),
        ("// Panel general de pedidos (script de Google nuevo, carpeta panel/). Cuando se completa, todos los asesores reciben los pedidos ahí;\n// Magali, que ya tiene su script, manda a los dos.",
         "// Sistema integral (Cloudflare): todos los asesores, Magali incluida, reciben los pedidos ahí. Un solo envío por pedido."),
    ]),
    ('propiedades', 'tasacion/index.html', [
        ("  // Magali recibe su mail por su script anterior (el mismo que usa su página).\n  var SCRIPT_URL_MAGALI = '%s';" % MAGALI,
         "  // Ya no hay envío aparte para Magali: el sistema le avisa igual que a los demás.\n  var SCRIPT_URL_MAGALI = '';"),
    ]),
    ('propiedades', 'condiciones/widget.html', []),
    ('propiedades', 'administracion/widget.html', []),
    ('propiedades', 'ariel/index.html', []),
    ('propiedades', 'milagros/index.html', []),
    ('magali', 'index.html', [
        ("  // Panel general de pedidos (script nuevo). Si se completa, cada pedido se manda también ahí (además de SCRIPT_URL).\n  var PANEL_URL = '%s';" % PANEL,
         "  // Sin envío aparte al panel: el sistema integral recibe el pedido una sola vez (SCRIPT_URL).\n  var PANEL_URL = '';"),
        ("var SCRIPT_URL = '%s';" % MAGALI, "var SCRIPT_URL = '%s';" % PANEL),   # el segundo cambio de PANEL por el sistema lo hace el reemplazo general
    ]),
    ('yesica', 'index.html', []),
]


def convertir(texto, sistema, helper, cambios):
    if MARCA in texto:
        return texto, False
    for viejo, nuevo in cambios:
        assert texto.count(viejo) == 1, 'no se encontró (o está repetido): %r' % viejo[:70]
        texto = texto.replace(viejo, nuevo)
    assert PANEL in texto, 'no tiene la dirección del panel anterior'
    texto = texto.replace(PANEL, sistema)
    assert MAGALI not in texto and 'script.google.com/macros' not in texto, 'quedó una dirección de Google'
    bloque = MARCA + '\n<script>\n' + helper + '\n</script>\n'
    m = re.search(r'<head(\s[^>]*)?>', texto)
    texto = texto[:m.end()] + '\n' + bloque + texto[m.end():] if m else bloque + texto   # los widgets de WordPress no tienen <head>
    return texto, True


def main():
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    sistema = SISTEMA_POR_DEFECTO
    if '--sistema' in sys.argv:
        sistema = sys.argv[sys.argv.index('--sistema') + 1]
        args = [a for a in args if a != sistema]
    raiz = dict(zip(('propiedades', 'magali', 'yesica'), map(pathlib.Path, args)))
    plantilla = (pathlib.Path(__file__).resolve().parent / 'respaldo-envio.js').read_text(encoding='utf-8')
    helper = plantilla.replace('__SISTEMA__', sistema).replace('__MAIL__', '')   # la copia por correo queda apagada
    for repo, archivo, cambios in PAGINAS:
        ruta = raiz[repo] / archivo
        original = ruta.read_text(encoding='utf-8')
        nuevo, cambio = convertir(original, sistema, helper, cambios)
        if cambio:
            ruta.write_text(nuevo, encoding='utf-8')
        print(('convertida' if cambio else 'ya estaba ') + '  ' + repo + '/' + archivo)


if __name__ == '__main__':
    main()
