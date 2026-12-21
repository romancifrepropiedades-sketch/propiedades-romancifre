/**
 * Panel de pedidos de ROMÁN CIFRE Propiedades (Google Apps Script).
 *
 * Qué hace:
 *  1. Recibe los formularios de las páginas (visitas, tasaciones, consultas de Nina) y el portal de propiedades.
 *  2. Los guarda en una planilla de Google (se crea sola) y le manda un mail al asesor al que corresponde.
 *  3. Sirve un panel con usuario y clave: cada asesor ve solo sus pedidos; el administrador ve todos.
 *  4. Agenda: las páginas leen de acá los horarios ocupados del Google Calendar de cada asesor (sin títulos ni datos),
 *     y cada visita que piden queda cargada en el calendario del asesor como "a confirmar".
 *
 * Las claves NO están en este código: se guardan con hash en las propiedades del script.
 * Pasos de instalación: ver README.md de esta carpeta.
 */

// ===================== CONFIGURACIÓN (lo único que hay que revisar) =====================
var CONFIG = {
  // id del asesor (el mismo que usan las páginas) → nombre y mail donde recibe los avisos.
  asesores: {
    magali:   {nombre: 'Magali',   mail: 'magali@romancifre.com.ar'},
    yesica:   {nombre: 'Yesica',   mail: 'yesica@romancifre.com.ar'},
    milagros: {nombre: 'Milagros', mail: 'milagros@romancifre.com.ar'},
    ariel:    {nombre: 'Ariel',    mail: 'ariel@romancifre.com.ar'}
  },
  // Usuarios que ven los pedidos de todos (además de los propios).
  admins: ['ariel'],
  // Mail que recibe copia de TODOS los pedidos (dejar vacío '' si no se quiere).
  copiaOficina: '',
  // Asesores que NO reciben mail de este script (solo ven el pedido en el panel). Magali sigue recibiendo el mail de su script
  // anterior; cuando se lo deje de usar, sacarla de esta lista para que el mail llegue desde acá.
  sinMail: ['magali'],
  // Pedidos sin asesor (o con un id desconocido) se asignan a este usuario.
  asesorPorDefecto: 'ariel',
  nombreRemitente: 'ROMÁN CIFRE Propiedades',
  zona: 'America/Argentina/Buenos_Aires',
  // Calendario de Google de cada asesor (nombre exacto del calendario en la cuenta que publica este script).
  calendarios: {
    magali:   'CALENDAR MAGALI',
    yesica:   'CALENDAR YESICA',
    milagros: 'CALENDAR MILAGROS',
    ariel:    'CALENDAR ARIEL'
  },
  // true = cada visita pedida en una página se carga en el calendario del asesor como "Visita a confirmar" (amarillo).
  crearEventosVisita: true,
  diasAgenda: 45   // cuántos días hacia adelante se leen del calendario
};

var ESTADOS = ['Nuevo', 'Contactado', 'Visita coordinada', 'Cerrado'];
var COLUMNAS = ['ID', 'Fecha', 'Asesor', 'Tipo', 'Nombre', 'Celular', 'Propiedad', 'Asunto', 'Datos', 'Estado', 'Nota', 'Actualizado'];
var HOJA = 'Pedidos';
var SESION_SEG = 6 * 3600;   // 6 horas (máximo que permite el caché de Google)

// ===================== UTILIDADES =====================
function props_() { return PropertiesService.getScriptProperties(); }
function cache_() { return CacheService.getScriptCache(); }
function ahora_() { return Utilities.formatDate(new Date(), CONFIG.zona, 'yyyy-MM-dd HH:mm:ss'); }
function texto_(v, max) {
  return String(v === undefined || v === null ? '' : v).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim().slice(0, max || 500);
}
function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
function esAdmin_(u) { return CONFIG.admins.indexOf(u) > -1; }

// Mail de cada usuario: el que se cargó desde el panel (Mi cuenta / Equipo y accesos) y, si no hay, el de CONFIG.
function mailDe_(id) {
  var m = props_().getProperty('MAIL_' + id);
  return m || (CONFIG.asesores[id] && CONFIG.asesores[id].mail) || '';
}
function mailValido_(m) { return m.length <= 120 && /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]{2,}$/.test(m); }
function enmascarar_(m) { var i = m.indexOf('@'); return i < 1 ? '' : m.charAt(0) + '***' + m.slice(i); }

function hoja_() {
  var p = props_(), id = p.getProperty('SHEET_ID'), ss;
  if (id) { try { ss = SpreadsheetApp.openById(id); } catch (e) { ss = null; } }
  if (!ss) {
    ss = SpreadsheetApp.create('Pedidos ROMÁN CIFRE Propiedades');
    p.setProperty('SHEET_ID', ss.getId());
  }
  var h = ss.getSheetByName(HOJA);
  if (!h) {
    h = ss.getSheets()[0]; h.setName(HOJA);
    h.getRange(1, 1, 1, COLUMNAS.length).setValues([COLUMNAS]).setFontWeight('bold');
    h.setFrozenRows(1);
  }
  return h;
}

// ===================== CLAVES Y SESIONES =====================
function hash_(sal, clave) {
  var h = sal + ':' + clave;
  for (var i = 0; i < 500; i++) {
    h = Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, sal + h, Utilities.Charset.UTF_8));
  }
  return h;
}
function fijarClave_(usuario, clave) {
  var sal = Utilities.getUuid().replace(/-/g, '').slice(0, 16);
  props_().setProperty('PW_' + usuario, sal + '$' + hash_(sal, clave));
}
function claveOk_(usuario, clave) {
  var g = props_().getProperty('PW_' + usuario);
  if (!g) return false;
  var i = g.indexOf('$');
  return hash_(g.slice(0, i), String(clave || '')) === g.slice(i + 1);
}
function claveNueva_() {
  var abc = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789', s = '';
  for (var i = 0; i < 10; i++) s += abc.charAt(Math.floor(Math.random() * abc.length));
  return s;
}
function sesion_(token) {
  if (!token) return null;
  var u = cache_().get('t_' + token);
  return u && CONFIG.asesores[u] ? u : null;
}

// ===================== RECEPCIÓN DE FORMULARIOS =====================
function doPost(e) {
  try {
    var lim = cache_().get('rate') ? Number(cache_().get('rate')) : 0;
    if (lim >= 60) return json_({ok: false, error: 'demasiados pedidos, reintentá en un minuto'});
    cache_().put('rate', String(lim + 1), 60);

    var d = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    var asunto = texto_(d.asunto, 200) || 'Pedido desde la página';
    var datos = {};
    if (d.datos && typeof d.datos === 'object') {
      Object.keys(d.datos).slice(0, 40).forEach(function (k) { datos[texto_(k, 80)] = texto_(d.datos[k], 4000); });
    }
    var asesor = texto_(d.asesor, 40).toLowerCase();
    if (!CONFIG.asesores[asesor]) asesor = CONFIG.asesorPorDefecto;

    var low = asunto.toLowerCase(), tipo = 'Otro';
    if (low.indexOf('visita') > -1) tipo = 'Visita';
    else if (low.indexOf('captaci') > -1) tipo = 'Captación';
    else if (low.indexOf('tasaci') > -1) tipo = 'Tasación';
    else if (low.indexOf('nina') > -1 || low.indexOf('consulta') > -1) tipo = 'Consulta';

    var nombre = datos['Nombre'] || datos['Nombre y apellido'] || '';
    var celular = datos['Celular'] || datos['Teléfono'] || datos['Telefono'] || '';
    var propiedad = datos['Propiedad o local'] || datos['Propiedad'] || datos['Dirección'] || datos['Direccion'] || datos['Propiedad consultada'] || '';
    var id = Utilities.getUuid().slice(0, 8);

    var lock = LockService.getScriptLock(); lock.waitLock(20000);
    try {
      hoja_().appendRow([id, ahora_(), asesor, tipo, nombre, celular, propiedad, asunto, JSON.stringify(datos), 'Nuevo', '', ahora_()]);
    } finally { lock.releaseLock(); }

    var mailOk = avisar_(id, asesor, tipo, asunto, datos);
    var eventos = 0;
    if (tipo === 'Visita' && CONFIG.crearEventosVisita && d.visitas && d.visitas.length) {
      eventos = crearEventosVisita_(asesor, nombre, celular, propiedad, d.visitas, id);
    }
    return json_({ok: true, id: id, mail: mailOk, eventos: eventos});
  } catch (err) {
    return json_({ok: false, error: String(err && err.message || err)});
  }
}

function avisar_(id, asesor, tipo, asunto, datos) {
  try {
    if (CONFIG.sinMail.indexOf(asesor) > -1 && id !== 'prueba') return true;
    var a = CONFIG.asesores[asesor], url = ScriptApp.getService().getUrl();
    var destino = mailDe_(asesor);
    if (!destino) return false;
    var lineas = Object.keys(datos).map(function (k) { return k + ': ' + datos[k]; });
    var cuerpo = 'Hola ' + a.nombre + ', tenés un pedido nuevo (' + tipo + '):\n\n' + lineas.join('\n') +
      '\n\nLo ves y lo gestionás en el panel: ' + url;
    var html = '<p>Hola ' + esc_(a.nombre) + ', tenés un pedido nuevo (<b>' + esc_(tipo) + '</b>):</p><table cellpadding="6" style="border-collapse:collapse;font-family:Arial,sans-serif;font-size:14px">' +
      Object.keys(datos).map(function (k) {
        return '<tr><td style="border-bottom:1px solid #eee;color:#645C70"><b>' + esc_(k) + '</b></td><td style="border-bottom:1px solid #eee;white-space:pre-wrap">' + esc_(datos[k]) + '</td></tr>';
      }).join('') + '</table><p><a href="' + esc_(url) + '">Abrir el panel</a></p>';
    var op = {to: destino, subject: asunto, body: cuerpo, htmlBody: html, name: CONFIG.nombreRemitente};
    if (CONFIG.copiaOficina && CONFIG.copiaOficina !== destino) op.cc = CONFIG.copiaOficina;
    MailApp.sendEmail(op);
    return true;
  } catch (e) { return false; }
}
function esc_(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }

// ===================== AGENDA (Google Calendar de cada asesor) =====================
function calendario_(asesor) {
  var nombre = CONFIG.calendarios && CONFIG.calendarios[asesor];
  if (!nombre) return null;
  var lista = CalendarApp.getCalendarsByName(nombre);
  return lista.length ? lista[0] : null;
}
function iso_(fecha) { return Utilities.formatDate(fecha, CONFIG.zona, "yyyy-MM-dd'T'HH:mm:ssXXX"); }

// Devuelve SOLO franjas ocupadas {s, e, p} (inicio, fin, y la dirección si el evento la tiene). Nunca títulos ni descripciones.
function agenda_(asesor) {
  asesor = texto_(asesor, 40).toLowerCase();
  if (!CONFIG.asesores[asesor]) return {ok: false, error: 'asesor desconocido'};
  var clave = 'ag_' + asesor, previo = cache_().get(clave);
  if (previo) return JSON.parse(previo);
  var cal = calendario_(asesor);
  if (!cal) return {ok: false, error: 'calendario no encontrado'};
  var desde = new Date(), hasta = new Date(desde.getTime() + CONFIG.diasAgenda * 86400000), ocupados = [];
  cal.getEvents(desde, hasta).forEach(function (ev) {
    try { if (ev.getMyStatus() === CalendarApp.GuestStatus.NO) return; } catch (x) {}   // rechazado: no ocupa
    var s, f;
    if (ev.isAllDayEvent()) {   // evento de día completo: ocupa de 00:00 a 24:00 (las fechas vienen en la zona del script)
      var tz = Session.getScriptTimeZone();
      s = Utilities.formatDate(ev.getAllDayStartDate(), tz, 'yyyy-MM-dd') + 'T00:00:00-03:00';
      f = Utilities.formatDate(ev.getAllDayEndDate(), tz, 'yyyy-MM-dd') + 'T00:00:00-03:00';
    } else { s = iso_(ev.getStartTime()); f = iso_(ev.getEndTime()); }
    ocupados.push({s: s, e: f, p: texto_(ev.getLocation(), 200)});
  });
  var res = {ok: true, ocupados: ocupados.slice(0, 1500)};
  try { cache_().put(clave, JSON.stringify(res), 120); } catch (x) {}
  return res;
}

// Carga en el calendario del asesor cada horario pedido, como "Visita a confirmar". Devuelve cuántos creó.
function crearEventosVisita_(asesor, nombre, celular, propiedad, visitas, idPedido) {
  try {
    var cal = calendario_(asesor);
    if (!cal) return 0;
    var c = cache_(), hora = Number(c.get('ev_hora') || 0);
    if (hora >= 24) return 0;   // tope por hora: evita que un abuso llene el calendario
    var ahora = Date.now(), creados = 0, url = ScriptApp.getService().getUrl();
    visitas.slice(0, 6).forEach(function (v) {
      var ini = new Date(v && v.inicio), fin = new Date(v && v.fin);
      if (isNaN(ini) || isNaN(fin) || fin <= ini || fin - ini > 2 * 3600000) return;
      if (ini.getTime() < ahora - 3600000 || ini.getTime() > ahora + 60 * 86400000) return;
      var lugar = texto_(v.prop, 200) || propiedad;
      var ev = cal.createEvent('Visita a confirmar: ' + (lugar || 'propiedad') + ' · ' + (nombre || 'sin nombre'), ini, fin, {
        location: lugar,
        description: 'Pedido desde la web (a confirmar con el cliente).\nNombre: ' + nombre + '\nCelular: ' + celular +
          '\nPedido: ' + idPedido + (url ? '\nPanel: ' + url : '') +
          '\n\nSi no se concreta este horario, borrá el evento para liberarlo en la página.'
      });
      try { ev.setColor(CalendarApp.EventColor.YELLOW); } catch (x) {}
      creados++;
    });
    c.put('ev_hora', String(hora + creados), 3600);
    c.remove('ag_' + asesor);
    return creados;
  } catch (err) { return 0; }
}

// Para verificar desde el editor: muestra si encuentra el calendario de cada asesor y cuántos eventos tiene.
function probarCalendarios() {
  Object.keys(CONFIG.asesores).forEach(function (a) {
    var cal = calendario_(a);
    if (!cal) { Logger.log(a + ': NO se encontró el calendario "' + (CONFIG.calendarios[a] || '(sin configurar)') + '"'); return; }
    var n = cal.getEvents(new Date(), new Date(Date.now() + CONFIG.diasAgenda * 86400000)).length;
    Logger.log(a + ': OK, calendario "' + cal.getName() + '" con ' + n + ' eventos en los próximos ' + CONFIG.diasAgenda + ' días');
  });
}

// ===================== PANEL =====================
function doGet(e) {
  var p = (e && e.parameter) || {};
  if (p.accion === 'agenda') return json_(agenda_(p.asesor));
  return HtmlService.createHtmlOutputFromFile('Panel')
    .setTitle('Panel · ROMÁN CIFRE Propiedades')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

// Las funciones siguientes las llama el panel (google.script.run). Todas devuelven objetos simples.
function login(usuario, clave) {
  usuario = texto_(usuario, 40).toLowerCase();
  var c = cache_(), kf = 'f_' + usuario;
  var fallos = Number(c.get(kf) || 0);
  if (fallos >= 5) return {ok: false, error: 'Demasiados intentos. Esperá 15 minutos.'};
  if (!CONFIG.asesores[usuario] || !claveOk_(usuario, clave)) {
    c.put(kf, String(fallos + 1), 900);
    return {ok: false, error: 'Usuario o clave incorrectos.'};
  }
  c.remove(kf);
  var token = Utilities.getUuid() + Utilities.getUuid();
  c.put('t_' + token, usuario, SESION_SEG);
  return {ok: true, token: token, usuario: usuario, nombre: CONFIG.asesores[usuario].nombre, admin: esAdmin_(usuario), mail: mailDe_(usuario),
          asesores: esAdmin_(usuario) ? Object.keys(CONFIG.asesores).map(function (k) { return {id: k, nombre: CONFIG.asesores[k].nombre}; }) : [],
          estados: ESTADOS};
}
function salir(token) { if (token) cache_().remove('t_' + token); return {ok: true}; }

function listar(token) {
  var u = sesion_(token);
  if (!u) return {ok: false, sesion: false};
  var h = hoja_(), n = h.getLastRow();
  var filas = n > 1 ? h.getRange(2, 1, n - 1, COLUMNAS.length).getValues() : [];
  var admin = esAdmin_(u), out = [];
  filas.forEach(function (f) {
    if (!admin && f[2] !== u) return;
    var datos = {}; try { datos = JSON.parse(f[8] || '{}'); } catch (e) {}
    out.push({id: String(f[0]), fecha: String(f[1]), asesor: String(f[2]), tipo: String(f[3]), nombre: String(f[4]), celular: String(f[5]),
              propiedad: String(f[6]), asunto: String(f[7]), datos: datos, estado: String(f[9] || 'Nuevo'), nota: String(f[10] || ''), actualizado: String(f[11] || '')});
  });
  out.reverse();
  return {ok: true, pedidos: out.slice(0, 600), total: out.length};
}

function actualizar(token, id, estado, nota) {
  var u = sesion_(token);
  if (!u) return {ok: false, sesion: false};
  if (ESTADOS.indexOf(estado) < 0) return {ok: false, error: 'Estado inválido.'};
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var h = hoja_(), n = h.getLastRow();
    if (n < 2) return {ok: false, error: 'No existe el pedido.'};
    var ids = h.getRange(2, 1, n - 1, 3).getValues();
    for (var i = 0; i < ids.length; i++) {
      if (String(ids[i][0]) === String(id)) {
        if (!esAdmin_(u) && ids[i][2] !== u) return {ok: false, error: 'Ese pedido no es tuyo.'};
        h.getRange(i + 2, 10, 1, 3).setValues([[estado, texto_(nota, 2000), ahora_()]]);
        return {ok: true};
      }
    }
    return {ok: false, error: 'No existe el pedido.'};
  } finally { lock.releaseLock(); }
}

// Verifica la clave actual con el mismo tope de intentos que el ingreso (5 fallos = 15 minutos de espera). Devuelve '' si está bien.
function verificarClave_(u, clave) {
  var c = cache_(), kf = 'f_' + u, fallos = Number(c.get(kf) || 0);
  if (fallos >= 5) return 'Demasiados intentos. Esperá 15 minutos.';
  if (!claveOk_(u, clave)) { c.put(kf, String(fallos + 1), 900); return 'La clave actual no es correcta.'; }
  c.remove(kf);
  return '';
}

function cambiarClave(token, actual, nueva) {
  var u = sesion_(token);
  if (!u) return {ok: false, sesion: false};
  var mal = verificarClave_(u, actual);
  if (mal) return {ok: false, error: mal};
  nueva = String(nueva || '');
  if (nueva.length < 8) return {ok: false, error: 'La clave nueva debe tener al menos 8 caracteres.'};
  if (nueva === String(actual || '')) return {ok: false, error: 'La clave nueva tiene que ser distinta de la actual.'};
  fijarClave_(u, nueva);
  return {ok: true};
}

// Datos de "Mi cuenta". El administrador recibe además la lista de usuarios con su mail.
function cuenta(token) {
  var u = sesion_(token);
  if (!u) return {ok: false, sesion: false};
  var admin = esAdmin_(u);
  var out = {ok: true, usuario: u, nombre: CONFIG.asesores[u].nombre, mail: mailDe_(u), admin: admin};
  if (admin) {
    out.usuarios = Object.keys(CONFIG.asesores).map(function (k) {
      return {id: k, nombre: CONFIG.asesores[k].nombre, mail: mailDe_(k), admin: esAdmin_(k)};
    });
  }
  return out;
}

// Cada uno cambia su propio mail (pide la clave actual). El administrador puede cambiar el de cualquiera.
function guardarMail(token, usuario, mail, claveActual) {
  var u = sesion_(token);
  if (!u) return {ok: false, sesion: false};
  usuario = texto_(usuario, 40).toLowerCase() || u;
  if (!CONFIG.asesores[usuario]) return {ok: false, error: 'Usuario inexistente.'};
  if (usuario !== u && !esAdmin_(u)) return {ok: false, error: 'Solo el administrador puede cambiar el mail de otra persona.'};
  mail = texto_(mail, 120).toLowerCase();
  if (!mailValido_(mail)) return {ok: false, error: 'Escribí un mail válido.'};
  if (usuario === u) {
    var mal = verificarClave_(u, claveActual);
    if (mal) return {ok: false, error: mal};
  }
  props_().setProperty('MAIL_' + usuario, mail);
  return {ok: true, mail: mail};
}

// Solo administradores: genera una clave nueva para un usuario. Se muestra una vez o se manda al mail de esa persona.
function reiniciarClave(token, usuario, porMail) {
  var u = sesion_(token);
  if (!u) return {ok: false, sesion: false};
  if (!esAdmin_(u)) return {ok: false, error: 'Solo el administrador puede hacerlo.'};
  usuario = texto_(usuario, 40).toLowerCase();
  if (!CONFIG.asesores[usuario]) return {ok: false, error: 'Usuario inexistente.'};
  var k = claveNueva_();
  if (porMail) {
    var mail = mailDe_(usuario);
    if (!mail) return {ok: false, error: 'Esa persona no tiene un mail cargado.'};
    try {
      MailApp.sendEmail({to: mail, subject: 'Tu clave nueva del panel de pedidos', name: CONFIG.nombreRemitente,
        body: 'Hola ' + CONFIG.asesores[usuario].nombre + ',\n\nTu usuario es: ' + usuario + '\nTu clave nueva es: ' + k +
          '\n\nEntrá al panel (' + ScriptApp.getService().getUrl() + ') y cambiala desde "Mi cuenta".'});
    } catch (e) { return {ok: false, error: 'No se pudo mandar el mail. La clave no se modificó.'}; }
    fijarClave_(usuario, k);   // recién después de que el mail salió, para no dejar a nadie afuera
    return {ok: true, usuario: usuario, enviado: true, mail: enmascarar_(mail)};
  }
  fijarClave_(usuario, k);
  return {ok: true, usuario: usuario, clave: k};
}

// "Olvidé mi clave": manda un código de 6 dígitos al mail registrado (vale 30 minutos, 5 intentos, 3 pedidos por hora).
// La respuesta es la misma exista o no el usuario, para no revelar quién tiene cuenta.
function pedirCodigoClave(usuario) {
  usuario = texto_(usuario, 40).toLowerCase();
  var generico = {ok: true, mensaje: 'Si el usuario existe, mandamos un código de 6 dígitos al mail registrado. Vale 30 minutos.'};
  if (!CONFIG.asesores[usuario]) return generico;
  var mail = mailDe_(usuario);
  if (!mail) return {ok: false, error: 'Ese usuario no tiene un mail cargado. Pedile una clave nueva a Ariel.'};
  var c = cache_(), kq = 'rq_' + usuario, n = Number(c.get(kq) || 0);
  if (n >= 3) return {ok: false, error: 'Ya pediste varios códigos. Esperá una hora o pedile una clave nueva a Ariel.'};
  var codigo = String(parseInt(Utilities.getUuid().replace(/-/g, '').slice(0, 12), 16) % 900000 + 100000);
  try {
    MailApp.sendEmail({to: mail, subject: 'Código para cambiar tu clave del panel', name: CONFIG.nombreRemitente,
      body: 'Hola ' + CONFIG.asesores[usuario].nombre + ',\n\nTu código es: ' + codigo + '\n\nVale 30 minutos. Si no lo pediste vos, ignorá este mail.'});
  } catch (e) { return {ok: false, error: 'No se pudo mandar el mail. Pedile una clave nueva a Ariel.'}; }
  c.put(kq, String(n + 1), 3600);
  c.put('rc_' + usuario, hashCodigo_(usuario, codigo), 1800);
  c.remove('rf_' + usuario);
  return generico;
}
function hashCodigo_(usuario, codigo) {
  return Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, 'cod:' + usuario + ':' + codigo, Utilities.Charset.UTF_8));
}
function confirmarCodigoClave(usuario, codigo, nueva) {
  usuario = texto_(usuario, 40).toLowerCase();
  var c = cache_(), kf = 'rf_' + usuario, f = Number(c.get(kf) || 0), guardado = c.get('rc_' + usuario);
  if (!CONFIG.asesores[usuario] || !guardado) return {ok: false, error: 'El código no es correcto o venció. Pedí uno nuevo.'};
  if (f >= 5) { c.remove('rc_' + usuario); return {ok: false, error: 'Demasiados intentos. Pedí un código nuevo.'}; }
  nueva = String(nueva || '');
  if (nueva.length < 8) return {ok: false, error: 'La clave nueva debe tener al menos 8 caracteres.'};
  if (guardado !== hashCodigo_(usuario, texto_(codigo, 12))) { c.put(kf, String(f + 1), 1800); return {ok: false, error: 'El código no es correcto o venció.'}; }
  fijarClave_(usuario, nueva);
  c.remove('rc_' + usuario); c.remove(kf); c.remove('f_' + usuario);
  return {ok: true};
}

// Solo administradores: pasa un pedido a otro asesor.
function reasignar(token, id, asesor) {
  var u = sesion_(token);
  if (!u) return {ok: false, sesion: false};
  if (!esAdmin_(u)) return {ok: false, error: 'Solo el administrador puede reasignar.'};
  asesor = texto_(asesor, 40).toLowerCase();
  if (!CONFIG.asesores[asesor]) return {ok: false, error: 'Asesor inexistente.'};
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var h = hoja_(), n = h.getLastRow();
    if (n < 2) return {ok: false, error: 'No existe el pedido.'};
    var ids = h.getRange(2, 1, n - 1, 1).getValues();
    for (var i = 0; i < ids.length; i++) {
      if (String(ids[i][0]) === String(id)) {
        h.getRange(i + 2, 3).setValue(asesor);
        h.getRange(i + 2, 12).setValue(ahora_());
        return {ok: true, asesor: asesor};
      }
    }
    return {ok: false, error: 'No existe el pedido.'};
  } finally { lock.releaseLock(); }
}

// ===================== INSTALACIÓN (se ejecuta una vez desde el editor) =====================
/**
 * Crea la planilla, genera una clave para cada usuario que no tenga y las muestra en el registro de ejecución.
 * Anotalas y entregá cada una a su dueño; después cada persona la cambia desde el panel.
 */
function configurarInicial() {
  hoja_();
  var ss = SpreadsheetApp.openById(props_().getProperty('SHEET_ID'));
  var lineas = [];
  Object.keys(CONFIG.asesores).forEach(function (u) {
    if (!props_().getProperty('PW_' + u)) {
      var k = claveNueva_(); fijarClave_(u, k);
      lineas.push('Usuario: ' + u + '   Clave: ' + k);
    } else { lineas.push('Usuario: ' + u + '   (ya tenía clave, no se modificó)'); }
  });
  Logger.log('Planilla de pedidos: ' + ss.getUrl());
  Logger.log(lineas.join('\n'));
  Logger.log('Cuando publiques la aplicación web, el panel es su dirección /exec.');
}

// Para probar el mail: manda un pedido de prueba a cada asesor.
function probarMail() {
  Object.keys(CONFIG.asesores).forEach(function (a) {
    avisar_('prueba', a, 'Prueba', 'Prueba del panel', {'Nombre': 'Prueba', 'Celular': '11 0000-0000', 'Nota': 'Este es un mail de prueba del panel.'});
  });
}
