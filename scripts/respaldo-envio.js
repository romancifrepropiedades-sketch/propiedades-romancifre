/* Respaldo de envíos: se copia DENTRO de cada página pública (no se carga desde Cloudflare, para que funcione si Cloudflare no responde).
   Guarda el pedido en el navegador antes de mandarlo, lo reintenta solo y, si hay una casilla configurada, lo manda además por correo. */
(function () {
  var SISTEMA = '__SISTEMA__', MAIL = '__MAIL__', CLAVE = 'rcp_cola', real = window.fetch.bind(window);
  function leer() { try { return JSON.parse(localStorage.getItem(CLAVE)) || []; } catch (e) { return []; } }
  function guardar(l) { try { localStorage.setItem(CLAVE, JSON.stringify(l.slice(-10))); } catch (e) {} }
  function quitar(texto) { guardar(leer().filter(function (x) { return x.texto !== texto; })); }
  // El mismo pedido el mismo día lleva el mismo número: reintentar no lo duplica.
  function numero(d) {
    var datos = d.datos || {}, s = [d.asesor, d.asunto, new Date().toDateString()].concat(Object.keys(datos).filter(function (k) { return k !== 'Canal'; }).sort().map(function (k) { return k + '=' + datos[k]; })).join('|');
    var a = 0x811c9dc5, b = 0x01000193;
    for (var i = 0; i < s.length; i++) { a = Math.imul(a ^ s.charCodeAt(i), 16777619); b = Math.imul(b ^ s.charCodeAt(i), 2246822519); }
    return 'web-' + (a >>> 0).toString(16) + '-' + (b >>> 0).toString(16);
  }
  function mandar(texto) {
    var corte = window.AbortController ? new AbortController() : null, t = corte && setTimeout(function () { corte.abort(); }, 7000);
    return real(SISTEMA, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: texto, keepalive: true, signal: corte ? corte.signal : undefined }).then(function (r) {
      clearTimeout(t);
      if (!r.ok) throw new Error('http ' + r.status);
      return r.json().then(function (j) { if (!j.ok && /demasiados/.test(j.error || '')) throw new Error('limite'); return j; });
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
  window.fetch = function (url, o) {
    if (url !== SISTEMA || !o || o.method !== 'POST') return real(url, o);
    var d; try { d = JSON.parse(o.body); } catch (e) { return real(url, o); }
    d.envio = d.envio || numero(d); d.fecha = new Date().toISOString();
    var texto = JSON.stringify(d);
    guardar(leer().concat({ texto: texto, desde: Date.now() }));   // antes de mandar: si se cierra la pestaña, no se pierde
    return mandar(texto).then(function (j) { quitar(texto); return respuesta(j); }, function () {
      return porCorreo(d).then(function (enviado) {
        return respuesta(enviado ? { ok: true, pendiente: true } : { ok: false, error: 'no pudimos registrarlo en este momento. Se va a reintentar solo; si es urgente, escribinos por WhatsApp' });
      });
    });
  };
  var ocupado = false;
  function reintentar() {
    if (ocupado) return;
    var lista = leer().filter(function (x) { return Date.now() - x.desde < 7 * 86400000; });
    guardar(lista);
    var x = lista.filter(function (y) { return Date.now() - y.desde > 15000; })[0];
    if (!x) return;
    ocupado = true;
    var d = JSON.parse(x.texto); d.reintento = true;
    mandar(JSON.stringify(d)).then(function () { quitar(x.texto); ocupado = false; reintentar(); }, function () { ocupado = false; });
  }
  reintentar();
  window.addEventListener('online', reintentar);
  setInterval(reintentar, 60000);
})();
