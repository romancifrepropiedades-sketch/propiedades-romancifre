#!/usr/bin/env python3
"""Lee los avisos públicos de Adinco que figuran en el propiedades.json de cada asesora y arma adinco.json
(fotos, descripción, superficies, ambientes, expensas, características). El portal lo une por el número del aviso.

Uso:  python3 scripts/sync_adinco.py            # lee las listas de las asesoras desde GitHub Pages
      python3 scripts/sync_adinco.py --local    # lee las listas de las carpetas vecinas (../magali-romancifre, ../yesica-romancifre)
Solo lee páginas públicas. No usa usuario ni contraseña de Adinco."""
import json, re, sys, os, time, datetime, unicodedata, urllib.request, urllib.error

BASE = 'https://romancifrepropiedades-sketch.github.io/'
REPOS = ['magali-romancifre', 'yesica-romancifre']
AQUI = os.path.dirname(os.path.abspath(__file__))
SALIDA = os.path.join(AQUI, '..', 'adinco.json')
UA = 'Mozilla/5.0 (compatible; RomanCifrePortal/1.0)'


class SinRedireccion(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *a, **k):
        return None


opener = urllib.request.build_opener(SinRedireccion)


def bajar(url, intentos=3):
    for i in range(intentos):
        try:
            req = urllib.request.Request(url, headers={'User-Agent': UA, 'Accept-Language': 'es-AR'})
            with opener.open(req, timeout=30) as r:
                return r.status, r.read().decode('utf-8', 'replace')
        except urllib.error.HTTPError as e:
            if e.code in (301, 302, 303, 307, 308):
                return e.code, ''
            if e.code in (404, 410):
                return e.code, ''
            err = e
        except Exception as e:
            err = e
        time.sleep(2 * (i + 1))
    return None, str(err)


def listas(local):
    out = []
    # Asesores sin página propia: su lista es un archivo data/<asesor>.json con solo el link del aviso de Adinco.
    carpeta = os.path.join(AQUI, '..', 'data')
    if os.path.isdir(carpeta):
        for nombre in sorted(os.listdir(carpeta)):
            if nombre.endswith('.json'):
                try:
                    with open(os.path.join(carpeta, nombre), encoding='utf-8') as f:
                        out += json.load(f)
                except Exception as e:
                    print('No se pudo leer', nombre, e, file=sys.stderr)
    # Milagros tiene su página dentro de este repositorio (milagros/): su lista es milagros/propiedades.json.
    try:
        with open(os.path.join(AQUI, '..', 'milagros', 'propiedades.json'), encoding='utf-8') as f:
            out += json.load(f)
    except Exception as e:
        print('No se pudo leer la lista de milagros', e, file=sys.stderr)
    for r in REPOS:
        try:
            if local:
                with open(os.path.join(AQUI, '..', '..', r, 'propiedades.json'), encoding='utf-8') as f:
                    out += json.load(f)
            else:
                st, txt = bajar(BASE + r + '/propiedades.json')
                out += json.loads(txt) if st == 200 else []
        except Exception as e:
            print('No se pudo leer la lista de', r, e, file=sys.stderr)
    return out


def norm(s):
    return unicodedata.normalize('NFD', (s or '').lower()).encode('ascii', 'ignore').decode()


MAPA = [('aire acondicionado', 'aire'), ('ascensor', 'ascensor'), ('balcon', 'balcon'), ('lavadero', 'lavadero'), ('terraza', 'terraza'),
        ('gimnasio', 'gimnasio'), ('pileta', 'pileta'), ('piscina', 'pileta'), ('parrilla', 'parrilla'), ('quincho', 'parrilla'), ('sum', 'sum'),
        ('seguridad', 'seguridad'), ('baulera', 'baulera'), ('patio', 'patio'), ('jardin', 'patio'), ('calefaccion', 'calefaccion')]


def extraer(html):
    m = re.search(r'<script id="__NEXT_DATA__"[^>]*>(.*?)</script>', html, re.S)
    if not m:
        return None
    p = json.loads(m.group(1))['props']['pageProps'].get('property')
    if not p:
        return None
    car = set()
    for k in ('services', 'others', 'ambients', 'buildingServices', 'buildingOthers'):
        for x in p.get(k) or []:
            n = norm(x.get('name'))
            for clave, cid in MAPA:
                if clave == 'sum':
                    if re.search(r'\bsum\b', n):
                        car.add(cid)
                elif clave in n:
                    car.add(cid)
    try:
        if int(p.get('buildingMainElevators') or 0) > 0:
            car.add('ascensor')
    except ValueError:
        pass
    if p.get('aptoCredito'): car.add('credito')
    if p.get('professional') in (1, True): car.add('profesional')
    if p.get('allowsPets') in (1, True): car.add('mascotas')
    coch = sum(int(p.get(k) or 0) for k in ('garages', 'coveredGarages', 'semiCoveredGarages'))
    desc = re.sub(r'[ \t]+', ' ', (p.get('description') or '').strip())
    desc = re.sub(r'\n{3,}', '\n\n', desc)[:2000]
    r = {
        'activo': True,
        'titulo': (p.get('title') or '').strip(),
        'descripcion': desc,
        'fotos': [x['src'] for x in (p.get('multimedia') or []) if x.get('multimediaTypeId') == 1 and x.get('src')],
        'm2total': p.get('totalArea') or p.get('landArea') or None,
        'm2cubiertos': p.get('coveredArea') or None,
        'dorm': p.get('bedrooms'), 'banos': p.get('bathrooms'), 'cocheras': coch or None,
        'antiguedad': p.get('old'), 'expensas': p.get('expenses') or None,
        'lat': p.get('latitude'), 'lng': p.get('longitude'),
        'caracteristicas': sorted(car),
        'precio': p.get('price'), 'moneda': 'USD' if p.get('currencyId') == 'usd' else 'ARS',
        'dir_oculta': bool(p.get('hiddenAddress')),
        'tipo': (p.get('type') or '').replace('Tipo Casa PH', 'PH').strip(),
        'operacion': {'Venta': 'venta', 'Alquiler': 'alquiler'}.get(p.get('operation'), None),
        'direccion': ' '.join(str(a[k]) for k in ('street', 'number') if (a := p.get('address') or {}).get(k)),
        'barrio': ((p.get('zp_3') or {}).get('name') if (p.get('zp_3') or {}).get('category') == 'Barrio' else '') or (p.get('zp_2') or {}).get('name') or '',
    }
    # Adinco a veces trae coordenadas por defecto (otra provincia): se descartan las que caen fuera de CABA, GBA y La Plata.
    try:
        if not (-35.1 < float(r['lat']) < -34.2 and -59.0 < float(r['lng']) < -57.8):
            r['lat'] = r['lng'] = None
    except (TypeError, ValueError):
        r['lat'] = r['lng'] = None
    return {k: v for k, v in r.items() if v not in (None, '', [])} | {'activo': True}


def main():
    local = '--local' in sys.argv
    try:
        previo = json.load(open(SALIDA, encoding='utf-8')).get('avisos', {})
    except Exception:
        previo = {}
    avisos, vistos = {}, set()
    for x in listas(local):
        link = x.get('link') or ''
        m = re.search(r'--(\d+)$', link)
        if not m or m.group(1) in vistos:
            continue
        aid = m.group(1); vistos.add(aid)
        st, body = bajar(link)
        if st == 200:
            d = extraer(body)
            if d:
                avisos[aid] = d
                if x.get('precio') and d.get('precio') and (x['precio'] != d['precio']):
                    print('Aviso', aid, x.get('direccion'), ': el precio de la lista (', x['precio'], ') no coincide con Adinco (', d['precio'], ')')
                print('OK  ', aid, x.get('direccion'), len(d.get('fotos', [])), 'fotos')
                continue
        if st in (301, 302, 303, 307, 308, 404, 410):
            avisos[aid] = {'activo': False}
            print('SIN AVISO', aid, x.get('direccion'), '(Adinco ya no lo publica, código', st, ')')
        else:
            if aid in previo:
                avisos[aid] = previo[aid]
            print('ERROR', aid, x.get('direccion'), '(no se pudo leer; se conserva lo anterior)', st)
        time.sleep(0.6)
    salida = {'generado': datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'), 'avisos': avisos}
    with open(SALIDA, 'w', encoding='utf-8') as f:
        json.dump(salida, f, ensure_ascii=False, indent=1, sort_keys=True)
    print(len(avisos), 'avisos guardados en adinco.json')


if __name__ == '__main__':
    main()
