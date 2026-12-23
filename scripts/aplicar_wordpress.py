#!/usr/bin/env python3
"""Pasa a WordPress los tres formularios que viven dentro de sus páginas (Contacto, Condiciones/Nina y Administración de alquileres)
a la versión conectada al sistema integral (la de las carpetas contacto/, condiciones/ y administracion/ de esta rama).

POR DEFECTO NO ESCRIBE NADA: solo lee WordPress y muestra qué cambiaría ("ensayo en seco").
Para aplicar hace falta pasar --aplicar y, además, la autorización expresa del titular; antes, copia de seguridad de WordPress.

Variables de entorno (nunca se guardan en archivos): WP_USUARIO, WP_CLAVE_APLICACION.
Uso:  python3 scripts/aplicar_wordpress.py <carpeta-del-portal>               (ensayo en seco)
      python3 scripts/aplicar_wordpress.py <carpeta-del-portal> --aplicar --copias <carpeta>   (aplica y guarda lo anterior)
Reversa: --revertir --copias <carpeta> vuelve a poner el _elementor_data guardado de cada página.
"""
import base64, json, os, pathlib, re, sys, time, urllib.request

BASE = 'https://romancifre.com.ar/wp-json'
PAGINAS = [(25, 'contacto/widget.html', 'contact'), (3481, 'condiciones/widget.html', 'condiciones'), (3483, 'administracion/widget.html', 'administracion-de-alquileres')]
PANEL = 'https://script.google.com/macros/s/AKfycbxMdxDt9nkSg1NRmssCnclZLPptAgAzUNnecLSXEyDHrKuD2R9-NWrtjki5LVzqUyd4/exec'
MARCA = '<!-- rcp-respaldo-envio -->'


def llamar(metodo, ruta, datos=None):
    usuario, clave = os.environ['WP_USUARIO'], os.environ['WP_CLAVE_APLICACION']
    pedido = urllib.request.Request(BASE + ruta, method=metodo, data=json.dumps(datos).encode() if datos is not None else None,
                                    headers={'Authorization': 'Basic ' + base64.b64encode((usuario + ':' + clave).encode()).decode(), 'Content-Type': 'application/json'})
    with urllib.request.urlopen(pedido, timeout=60) as r:
        cuerpo = r.read().decode()
    time.sleep(2)   # una consulta por vez, con pausa: no se carga el sitio
    return json.loads(cuerpo) if cuerpo else {}


def widgets(arbol):
    for e in arbol or []:
        if e.get('widgetType') == 'html': yield e
        yield from widgets(e.get('elements'))


def normal(t):
    return [l.strip() for l in t.strip().splitlines() if l.strip()]


def original(conectado, sistema):
    """Lo que había antes de conectar: sin el bloque del respaldo y con la dirección de Google."""
    sin = re.sub(re.escape(MARCA) + r'\n<script>\n.*?\n</script>\n', '', conectado, flags=re.S)
    return sin.replace(sistema, PANEL)


def main():
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    raiz = pathlib.Path(args[0])
    aplicar, revertir = '--aplicar' in sys.argv, '--revertir' in sys.argv
    copias = pathlib.Path(sys.argv[sys.argv.index('--copias') + 1]) if '--copias' in sys.argv else None
    if (aplicar or revertir) and not copias:
        sys.exit('Falta --copias <carpeta> para guardar (o leer) lo anterior.')
    solo = int(sys.argv[sys.argv.index('--solo') + 1]) if '--solo' in sys.argv else None   # una sola página por vez
    for pid, archivo, nombre in PAGINAS:
        if solo and pid != solo: continue
        vivo =llamar('GET', '/wp/v2/pages/%d?context=edit&_fields=id,meta' % pid)['meta']['_elementor_data']
        arbol = json.loads(vivo)
        nuevo_html = (raiz / archivo).read_text(encoding='utf-8')
        sistema = re.search(r"var SISTEMA = '([^']+)'", nuevo_html).group(1)
        if revertir:
            previo = json.loads((copias / ('pagina_%d.json' % pid)).read_text(encoding='utf-8'))['_elementor_data']
            llamar('POST', '/wp/v2/pages/%d' % pid, {'meta': {'_elementor_data': previo}}); print(pid, nombre, 'REVERTIDA'); continue
        candidatos = [w for w in widgets(arbol) if 'script.google.com/macros' in w['settings'].get('html', '') or MARCA in w['settings'].get('html', '')]
        assert len(candidatos) == 1, '%s: se esperaba 1 widget con el formulario y hay %d' % (nombre, len(candidatos))
        w = candidatos[0]; actual = w['settings']['html']
        if MARCA in actual:
            print('%-30s ya está conectada (%s)' % (nombre, 'igual' if normal(actual) == normal(nuevo_html) else 'versión distinta: se actualizaría'));
            if normal(actual) == normal(nuevo_html): continue
        else:
            assert normal(actual) == normal(original(nuevo_html, sistema)), '%s: lo publicado NO coincide con el original conocido; no se toca' % nombre
        w['settings']['html'] = nuevo_html
        nuevo = json.dumps(arbol, ensure_ascii=False, separators=(',', ':'))
        json.loads(nuevo)
        print('%-30s %s  ->  %d KB (antes %d KB)  único widget cambiado: html' % (nombre, 'APLICAR' if aplicar else 'ensayo', len(nuevo) // 1024, len(vivo) // 1024))
        if aplicar:
            copias.mkdir(parents=True, exist_ok=True)
            (copias / ('pagina_%d.json' % pid)).write_text(json.dumps({'_elementor_data': vivo}, ensure_ascii=False), encoding='utf-8')
            llamar('POST', '/wp/v2/pages/%d' % pid, {'meta': {'_elementor_data': nuevo}})
    if aplicar or revertir:
        for ruta, metodo, datos in (('/elementor/v1/cache', 'DELETE', None), ('/wp-super-cache/v1/cache', 'POST', {'all': True})):
            try: llamar(metodo, ruta, datos)
            except Exception as e: print('caché:', ruta, e)
        print('listo: caché de Elementor y de WP Super Cache vaciadas')
    else:
        print('Ensayo en seco: no se escribió nada.')


if __name__ == '__main__':
    main()
