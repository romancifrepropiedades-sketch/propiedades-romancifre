/* Respaldo de envíos (v2). Se copia DENTRO de cada página pública (no se carga desde Cloudflare, para que funcione si Cloudflare no responde).
   Capas, de la más inmediata a la más lejana; ninguna cambia el contrato con el sistema (mismo POST, mismo «envio»):
   1. Antes de mandar, guarda el pedido en el navegador (localStorage + IndexedDB).
   2. Si el sistema no responde, reintenta enseguida dentro de la misma página (3 intentos, unos 15 segundos como máximo).
   3. Si la persona cierra o esconde la página con un pedido sin confirmar, lo avisa con sendBeacon (el navegador lo termina de mandar).
   4. Si el navegador lo permite (Chrome y derivados), un service worker lo reenvía solo cuando vuelve la conexión, con la página cerrada.
   5. Si hay una casilla configurada (MAIL), manda además una copia por correo.
   6. Al volver a abrir cualquier página, reenvía lo que haya quedado. El sistema no duplica: reconoce el «envio». */
(function () {
  var SISTEMA = '__SISTEMA__', MAIL = '__MAIL__', CLAVE = 'rcp_cola', BD = 'rcp_respaldo', real = window.fetch.bind(window);
  var TIEMPOS = [6000, 5000, 4000], PAUSAS = [1000, 2500], VENCE = 7 * 86400000, enCurso = {};

  /* ----- Cola en el navegador ----- */
  function leer() { try { return JSON.parse(localStorage.getItem(CLAVE)) || []; } catch (e) { return []; } }
  function guardar(l) { try { localStorage.setItem(CLAVE, JSON.stringify(l.slice(-10))); } catch (e) {} }
  function quitar(texto) { guardar(leer().filter(function (x) { return x.texto !== texto; })); }

  /* ----- Copia en IndexedDB: la lee el service worker aunque no haya ninguna página abierta ----- */
  function abrirBD() {
    return new Promise(function (ok, no) {
      if (!window.indexedDB) return no();
      try {
        var q = indexedDB.open(BD, 1);
        q.onupgradeneeded = function () { q.result.createObjectStore('cola', { keyPath: 'envio' }); q.result.createObjectStore('entregados', { keyPath: 'envio' }); };
        q.onsuccess = function () { ok(q.result); }; q.onerror = function () { no(q.error); };
      } catch (e) { no(e); }
    });
  }
  function enBD(tabla, modo, hacer) {
    return abrirBD().then(function (bd) {
      return new Promise(function (ok, no) {
        var t = bd.transaction(tabla, modo), r = hacer(t.objectStore(tabla));
        t.oncomplete = function () { bd.close(); ok(r && r.result); }; t.onerror = t.onabort = function () { bd.close(); no(t.error); };
      });
    });
  }
  function bdGuardar(x) { return enBD('cola', 'readwrite', function (s) { return s.put(x); }).catch(function () {}); }
  function bdQuitar(envio) { return enBD('cola', 'readwrite', function (s) { return s.delete(envio); }).catch(function () {}); }
  function bdEntregado(envio) { return enBD('entregados', 'readonly', function (s) { return s.get(envio); }).then(function (r) { return !!r; }, function () { return false; }); }

  // Plazo de borrado: nada queda guardado más de 7 días ni más de 10 pedidos; lo entregado se borra en el momento.
  function limpiarBD() {
    abrirBD().then(function (bd) {
      var t = bd.transaction(['cola', 'entregados'], 'readwrite'), c = t.objectStore('cola'), e = t.objectStore('entregados'), q = c.getAll(), r = e.getAll();
      q.onsuccess = function () {
        q.result.sort(function (a, b) { return b.desde - a.desde; }).forEach(function (x, i) { if (i >= 10 || Date.now() - x.desde > VENCE) c.delete(x.envio); });
      };
      r.onsuccess = function () { r.result.forEach(function (x) { if (Date.now() - x.desde > VENCE) e.delete(x.envio); }); };
      t.oncomplete = t.onabort = function () { bd.close(); };
    }).catch(function () {});
  }

  /* ----- Número de envío ----- */
  // El mismo pedido el mismo día lleva el mismo número: reintentar (o tocar también WhatsApp) no lo duplica.
  function numero(d) {
    var datos = d.datos || {}, s = [d.asesor, d.asunto, new Date().toDateString()].concat(Object.keys(datos).filter(function (k) { return k !== 'Canal'; }).sort().map(function (k) { return k + '=' + datos[k]; })).join('|');
    var a = 0x811c9dc5, b = 0x01000193;
    for (var i = 0; i < s.length; i++) { a = Math.imul(a ^ s.charCodeAt(i), 16777619); b = Math.imul(b ^ s.charCodeAt(i), 2246822519); }
    return 'web-' + (a >>> 0).toString(16) + '-' + (b >>> 0).toString(16);
  }

  /* ----- Envío ----- */
  function mandar(texto, ms) {
    var corte = window.AbortController ? new AbortController() : null, t = corte && setTimeout(function () { corte.abort(); }, ms || 7000);
    return real(SISTEMA, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: texto, keepalive: true, signal: corte ? corte.signal : undefined }).then(function (r) {
      clearTimeout(t);
      if (!r.ok) throw new Error('http ' + r.status);
      return r.json().then(function (j) { if (!j.ok && /demasiados/.test(j.error || '')) throw new Error('limite'); return j; });
    }, function (e) { clearTimeout(t); throw e; });
  }
  function esperar(ms) { return new Promise(function (ok) { setTimeout(ok, ms); }); }
  // Hasta tres intentos seguidos. Sin conexión, el navegador falla al instante y se pasa rápido al siguiente paso.
  function intentar(texto, n) {
    return mandar(texto, TIEMPOS[n]).catch(function (e) {
      if (n >= TIEMPOS.length - 1) throw e;
      return esperar(PAUSAS[n]).then(function () { return intentar(texto, n + 1); });
    });
  }
  function porCorreo(d) {
    if (!MAIL) return Promise.resolve(false);
    var cuerpo = { _subject: '[RESPALDO, cargar en el sistema] ' + d.asunto, _template: 'table', _captcha: 'false', 'Código de envío': d.envio, Asesor: d.asesor || '' };
    for (var k in d.datos) cuerpo[k] = d.datos[k];
    return real('https://formsubmit.co/ajax/' + MAIL, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(cuerpo) })
      .then(function (r) { return r.ok; }).catch(function () { return false; });
  }
  function respuesta(j) { return new Response(JSON.stringify(j), { status: 200, headers: { 'Content-Type': 'application/json' } }); }

  /* ----- Service worker (solo donde existe Background Sync) ----- */
  function rutaSW() { var p = location.pathname.split('/')[1]; return /^[\w.-]+$/.test(p || '') && p.indexOf('.') < 0 ? '/' + p + '/rcp-respaldo-sw.js' : null; }
  function prepararSW() {
    var ruta = rutaSW();
    // Solo en las páginas servidas por GitHub Pages (o en pruebas locales): dentro de WordPress no se puede alojar el archivo.
    if (!ruta || !('serviceWorker' in navigator) || !window.SyncManager || !/(^|\.)github\.io$|^(127\.0\.0\.1|localhost)$/.test(location.hostname)) return;
    try { navigator.serviceWorker.register(ruta).catch(function () {}); } catch (e) {}
  }
  function pedirSync() {
    try { navigator.serviceWorker.ready.then(function (r) { return r.sync && r.sync.register('rcp-envios'); }).catch(function () {}); } catch (e) {}
  }

  window.fetch = function (url, o) {
    if (url !== SISTEMA || !o || o.method !== 'POST') return real(url, o);
    var d; try { d = JSON.parse(o.body); } catch (e) { return real(url, o); }
    d.envio = d.envio || numero(d); d.fecha = new Date().toISOString();
    var texto = JSON.stringify(d), desde = Date.now();
    // Antes de mandar: si se cierra la pestaña o se corta la conexión, no se pierde.
    guardar(leer().concat({ texto: texto, desde: desde, envio: d.envio }));
    var guardado = bdGuardar({ envio: d.envio, url: SISTEMA, texto: texto, desde: desde });
    enCurso[d.envio] = true;
    return guardado.then(function () { return intentar(texto, 0); }).then(function (j) {
      delete enCurso[d.envio]; quitar(texto); bdQuitar(d.envio); return respuesta(j);
    }, function () {
      delete enCurso[d.envio]; pedirSync();
      return porCorreo(d).then(function (enviado) {
        return respuesta(enviado ? { ok: true, pendiente: true } : { ok: false, error: 'no pudimos registrarlo en este momento. Lo seguimos intentando solos; si es urgente, escribinos por WhatsApp' });
      });
    });
  };

  /* ----- Reintentos al volver a abrir una página, al volver la conexión y cada minuto ----- */
  var ocupado = false;
  function reintentar() {
    if (ocupado) return;
    var lista = leer().filter(function (x) { return Date.now() - x.desde < VENCE; });
    guardar(lista);
    var x = lista.filter(function (y) { return Date.now() - y.desde > 15000 && !enCurso[y.envio]; })[0];
    if (!x) return;
    ocupado = true;
    bdEntregado(x.envio).then(function (ya) {
      if (ya) { quitar(x.texto); return; }   // el service worker ya lo entregó con la página cerrada
      var d = JSON.parse(x.texto); d.reintento = true;
      return mandar(JSON.stringify(d)).then(function () { quitar(x.texto); bdQuitar(x.envio); });
    }).then(function () { ocupado = false; reintentar(); }, function () { ocupado = false; });
  }

  /* ----- Al cerrar o esconder la página con algo sin confirmar ----- */
  var ultimoAviso = 0;
  function alCerrar() {
    if (!navigator.sendBeacon || Date.now() - ultimoAviso < 30000) return;
    var lista = leer();
    if (!lista.length) return;
    ultimoAviso = Date.now();
    lista.forEach(function (x) {
      try {
        var d = JSON.parse(x.texto); d.reintento = true;
        navigator.sendBeacon(SISTEMA, new Blob([JSON.stringify(d)], { type: 'text/plain;charset=UTF-8' }));
      } catch (e) {}
    });
  }
  window.addEventListener('pagehide', alCerrar);
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'hidden') alCerrar(); });

  prepararSW();
  limpiarBD();
  reintentar();
  window.addEventListener('online', function () { reintentar(); if (leer().length) pedirSync(); });
  setInterval(reintentar, 60000);
})();
