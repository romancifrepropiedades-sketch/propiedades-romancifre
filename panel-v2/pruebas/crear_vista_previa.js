'use strict';
/** Genera una página única con el panel y datos FICTICIOS, para mirarla y probarla en el navegador sin conectar nada. Uso: node crear_vista_previa.js salida.html */
const fs = require('fs'), path = require('path');
const {crearEntorno} = require('./gas_mock.js');
const sembrar = require('./semilla.js');
const e = crearEntorno({calendarios: ['CALENDAR YESICA']}); e.iniciar(); sembrar(e);
const datos = {};
['ariel', 'yesica', 'milagros', 'magali'].forEach((u) => { const tk = e.ingresar(u); const l = e.llamar('listar', tk); datos[u] = {login: e.ctx.login(u, e.claves[u]), pedidos: l.pedidos}; });
const hist = {}; const tk = e.ingresar('ariel'); datos.ariel.pedidos.forEach((p) => { hist[p.id] = e.llamar('detalle', tk, p.id).historial; });
const sistema = e.llamar('estadoSistema', tk);
let html = fs.readFileSync(path.join(__dirname, '..', 'Panel.html'), 'utf8');
const mock = `<script>
/* VISTA PREVIA: datos ficticios y respuestas simuladas en esta misma página. No se conecta a ninguna planilla, ni envía mails. */
(function(){
  var D = ${JSON.stringify(datos)}, H = ${JSON.stringify(hist)}, SIS = ${JSON.stringify(sistema)}, ses = {};
  function ahora(){ var d = new Date(), p = function(n){ return ('0' + n).slice(-2); }; return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes()) + ':00'; }
  var NO = {ok: false, error: 'No disponible en la vista previa.'};
  var api = {
    login: function(u, c){ u = String(u).trim().toLowerCase(); if (!D[u] || c !== 'demo') return {ok: false, error: 'Usuario o clave incorrectos. (Vista previa: usuario ariel o yesica, clave: demo)'}; var r = JSON.parse(JSON.stringify(D[u].login)); r.token = 't_' + u; ses[r.token] = u; return r; },
    salir: function(){ return {ok: true}; },
    listar: function(t){ var u = ses[t]; if (!u) return {ok: false, sesion: false}; var l = D[u].pedidos; return {ok: true, pedidos: l, total: l.length}; },
    detalle: function(t, id){ if (!ses[t]) return {ok: false, sesion: false}; return {ok: true, id: id, historial: H[id] || []}; },
    actualizar: function(t, id, est, nota){ var u = ses[t]; if (!u) return {ok: false, sesion: false}; D[u].pedidos.forEach(function(p){ if (p.id === id){ if (p.estado !== est) (H[id] = H[id] || []).push({fecha: ahora(), usuario: u, accion: 'Estado: ' + p.estado + ' → ' + est, detalle: ''}); p.estado = est; p.nota = nota; } }); return {ok: true}; },
    reasignar: function(t, id, a){ return {ok: true, asesor: a}; },
    reenviar: function(t, id, que){ var u = ses[t]; D[u].pedidos.forEach(function(p){ if (p.id === id){ if (que === 'aviso') p.aviso = 'Enviado'; else p.conf = 'Enviada'; p.error = ''; p.proximo = ''; (H[id] = H[id] || []).push({fecha: ahora(), usuario: u, accion: 'Reenvío manual: simulado en la vista previa', detalle: ''}); } }); return {ok: true, estado: que === 'aviso' ? 'Enviado' : 'Enviada', error: ''}; },
    estadoSistema: function(t){ return JSON.parse(JSON.stringify(SIS)); },
    cuenta: function(t){ var u = ses[t]; return {ok: true, usuario: u, nombre: D[u].login.nombre, admin: D[u].login.admin, mail: D[u].login.mail, usuarios: [{id: 'ariel', nombre: 'Ariel', mail: 'ariel@romancifre.com.ar', admin: true}, {id: 'yesica', nombre: 'Yesica', mail: 'yesica@romancifre.com.ar', admin: false}]}; },
    guardarMail: function(){ return NO; }, cambiarClave: function(){ return NO; }, reiniciarClave: function(){ return NO; }, pedirCodigoClave: function(){ return NO; }, confirmarCodigoClave: function(){ return NO; }
  };
  function crear(ok, no){ return new Proxy({}, {get: function(_, fn){ return function(){ var a = arguments; setTimeout(function(){ try { ok(JSON.parse(JSON.stringify(api[fn].apply(null, a)))); } catch (x) { no(x); } }, 120); }; }}); }
  window.google = {script: {run: {withSuccessHandler: function(ok){ return {withFailureHandler: function(no){ return crear(ok, no); }}; }}}};
})();
</script>`;
const ancla = '<script>\n(function(){\n  var $ =';
if (html.indexOf(ancla) < 0) throw new Error('No se encontró el punto de inserción en Panel.html');
html = html.replace(ancla, mock + '\n' + ancla);
html = html.replace('<p>Con tu usuario y clave ves los pedidos que llegaron desde las páginas.</p>', '<p>Con tu usuario y clave ves los pedidos que llegaron desde las páginas.</p><p style="background:#FFF4DC;color:#9A5B00;border-radius:12px;padding:10px 12px;font-size:13px"><b>Vista previa con datos ficticios.</b> Usuario <b>ariel</b> (administrador) o <b>yesica</b> (asesora) · clave <b>demo</b>. Nada de lo que hagas acá se guarda ni se envía.</p>');
html = html.replace('<title>Panel · ROMÁN CIFRE Propiedades</title>', '<title>Vista previa · Panel v2 · ROMÁN CIFRE Propiedades</title>');
fs.writeFileSync(process.argv[2] || path.join(__dirname, 'vista_previa_panel_v2.html'), html);
console.log('Vista previa generada:', Math.round(html.length / 1024) + ' KB');
