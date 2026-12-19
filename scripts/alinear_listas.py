#!/usr/bin/env python3
"""Alinea el propiedades.json de cada asesora con lo que dice Adinco (adinco.json, generado por sync_adinco.py):
- saca los avisos que Adinco ya no publica,
- actualiza precio, moneda, dormitorios, baños, cochera, expensas, antigüedad y el texto de detalle.
No agrega propiedades nuevas ni toca dirección, barrio ni link.
Uso: python3 scripts/alinear_listas.py   (lee y escribe las carpetas vecinas ../magali-romancifre y ../yesica-romancifre)"""
import json, os, re, sys

AQUI = os.path.dirname(os.path.abspath(__file__))
RAIZ = os.path.join(AQUI, '..', '..')
REPOS = ['magali-romancifre', 'yesica-romancifre']


def num(v):
    return int(v) if float(v) == int(float(v)) else float(v)


def detalle(x, e):
    tipo = x.get('tipo')
    partes = []
    if tipo == 'Oficina':
        partes.append('Oficina')
    dorm = e.get('dorm')
    if tipo in ('Departamento', 'PH', 'Casa') and dorm is not None:
        partes.append('Monoamb.' if dorm == 0 else '%d dorm.' % dorm)
    if e.get('m2total'):
        t = '%s m²' % num(e['m2total'])
        if e.get('m2cubiertos') and e['m2cubiertos'] != e['m2total']:
            t += ' (%s m² cubiertos)' % num(e['m2cubiertos'])
        partes.append(t)
    if e.get('cocheras') and tipo != 'Cochera':
        partes.append('con cochera')
    return ', '.join(partes) or x.get('detalle', '')


def main():
    av = json.load(open(os.path.join(AQUI, '..', 'adinco.json'), encoding='utf-8'))['avisos']
    for r in REPOS:
        ruta = os.path.join(RAIZ, r, 'propiedades.json')
        lista = json.load(open(ruta, encoding='utf-8'))
        nueva = []
        for x in lista:
            aid = (re.search(r'--(\d+)$', x.get('link') or '') or [None, None])[1]
            e = av.get(aid)
            if not aid or e is None:
                nueva.append(x); print(r, 'sin enlace de Adinco, se deja:', x['direccion']); continue
            if e.get('activo') is False:
                print(r, 'SE SACA (Adinco ya no lo publica):', x['direccion'], x.get('detalle', '')); continue
            y = dict(x)
            if e.get('precio'): y['precio'] = e['precio']
            if e.get('moneda'): y['moneda'] = e['moneda']
            if e.get('dorm') is not None and x.get('tipo') in ('Departamento', 'PH', 'Casa'): y['dorm'] = e['dorm']
            if e.get('banos') is not None and x.get('tipo') in ('Departamento', 'PH', 'Casa'): y['banos'] = e['banos']
            if e.get('expensas'): y['expensas'] = e['expensas']
            if e.get('antiguedad') is not None: y['antiguedad'] = '%d años' % e['antiguedad'] if e['antiguedad'] else 'A estrenar'
            if e.get('cocheras') and x.get('tipo') != 'Cochera': y['cochera'] = 'Sí, %d cochera%s' % (e['cocheras'], '' if e['cocheras'] == 1 else 's')
            y['detalle'] = detalle(x, e)
            for k in y:
                if y[k] != x.get(k):
                    print(r, x['direccion'], k, ':', x.get(k), '->', y[k])
            nueva.append(y)
        with open(ruta, 'w', encoding='utf-8') as f:
            json.dump(nueva, f, ensure_ascii=False, indent=1); f.write('\n')
        print(r, len(lista), '->', len(nueva))


if __name__ == '__main__':
    main()
