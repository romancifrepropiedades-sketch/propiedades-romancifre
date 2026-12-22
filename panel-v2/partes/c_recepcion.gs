
// ===================== RECEPCIÓN DE FORMULARIOS =====================
// Una celda de texto que empieza con = + - @ la interpretaría la planilla como fórmula: se guarda como texto.
function celdaSegura_(v) { v = String(v === undefined || v === null ? '' : v); return /^[=+\-@]/.test(v) ? "'" + v : v; }

function doPost(e) {
  try {
    var lim = cache_().get('rate') ? Number(cache_().get('rate')) : 0;
    if (lim >= 60) return json_({ok: false, guardado: false, error: 'demasiados pedidos, reintentá en un minuto'});
    cache_().put('rate', String(lim + 1), 60);

    var crudo = (e && e.postData && e.postData.contents) || '{}';
    if (crudo.length > 60000) return json_({ok: false, guardado: false, error: 'el pedido es demasiado grande'});
    var d;
    try { d = JSON.parse(crudo); } catch (x) { return json_({ok: false, guardado: false, error: 'formato inválido'}); }
    if (!d || typeof d !== 'object') return json_({ok: false, guardado: false, error: 'formato inválido'});

    var p = normalizar_(d);
    if (p.vacio) return json_({ok: false, guardado: false, error: 'el pedido está vacío'});

    var g = guardar_(p);
    if (!g.ok) return json_({ok: false, guardado: false, error: g.error});
    if (g.duplicado) {
      return json_({ok: true, guardado: true, verificado: true, duplicado: true, motivoDuplicado: g.motivo, id: g.id, numero: g.id,
                    asesor: {id: p.asesor, nombre: CONFIG.asesores[p.asesor].nombre}});
    }
    var post = {};
    try { post = despuesDeGuardar_(p, g); } catch (err) { Logger.log('Error posterior al guardado de ' + g.id + ': ' + err); hist_(g.id, 'sistema', 'Error al notificar', String(err && err.message || err)); }
    return json_({ok: true, guardado: true, verificado: true, duplicado: false, id: g.id, numero: g.id, repetidoDe: g.repetidoDe || '',
                  asesor: {id: p.asesor, nombre: CONFIG.asesores[p.asesor].nombre}, categoria: p.categoria,
                  mail: post.aviso === 'Enviado' || String(post.aviso || '').indexOf('Omitido') === 0 || String(post.aviso || '').indexOf('Simulado') === 0,
                  aviso: post.aviso || '', confirmacion: post.conf || '', eventos: post.eventos || 0});
  } catch (err) {
    return json_({ok: false, guardado: false, error: String(err && err.message || err)});
  }
}

/**
 * Guarda el pedido y lo verifica. Todo bajo candado, para que dos envíos simultáneos no se pisen ni dupliquen.
 * Devuelve {ok:true, id, duplicado:false, repetidoDe} | {ok:true, id, duplicado:true, motivo} | {ok:false, error}.
 */
function guardar_(p) {
  var lock = LockService.getScriptLock();
  try { lock.waitLock(20000); } catch (e) { return {ok: false, error: 'el sistema está ocupado, reintentá en unos segundos'}; }
  try {
    var h = hoja_(), D = CONFIG.duplicados;
    var recientes = ultimasFilas_(h, D.filasRevisadas);
    var limiteDup = haceMinutos_(D.ventanaMin), limiteRep = haceMinutos_(D.repetidoHoras * 60);

    // 1) Mismo envío (mismo ref): idempotencia, sin límite de tiempo dentro de las filas revisadas.
    if (p.ref) {
      for (var i = recientes.length - 1; i >= 0; i--) {
        if (String(recientes[i].v[C.ref]) === p.ref) { hist_(recientes[i].v[C.id], 'sistema', 'Envío repetido descartado', 'Mismo identificador de envío (ref).'); return {ok: true, id: String(recientes[i].v[C.id]), duplicado: true, motivo: 'ref'}; }
      }
    }
    // 2) Mismo pedido idéntico dentro de la ventana: se considera repetido. Otra propiedad, otro mensaje u otro horario NO lo es.
    var repetidoDe = '';
    if (p.huella) {
      for (var j = recientes.length - 1; j >= 0; j--) {
        var f = recientes[j].v;
        if (String(f[C.huella]) === p.huella && fechaTexto_(f[C.fecha]) >= limiteDup) {
          hist_(f[C.id], 'sistema', 'Envío repetido descartado', 'Mismo contacto y mismo contenido dentro de ' + D.ventanaMin + ' minutos.');
          return {ok: true, id: String(f[C.id]), duplicado: true, motivo: 'contenido'};
        }
      }
      // 3) Mismo contacto con otro pedido en las últimas horas: se guarda y se marca.
      for (var k = recientes.length - 1; k >= 0; k--) {
        var g2 = recientes[k].v;
        if (fechaTexto_(g2[C.fecha]) < limiteRep) break;
        if (claveContacto_(g2[C.celular], String(g2[C.email] || '')) === p.clave && String(g2[C.prueba]) === (p.prueba ? 'SI' : '')) { repetidoDe = String(g2[C.id]); break; }
      }
    }

    var num = proponerNumero_(h), id = num.id, ahora = ahora_();
    var antes = h.getLastRow();
    var fila = new Array(COLUMNAS.length);
    for (var z = 0; z < fila.length; z++) fila[z] = '';
    var pn = {nombre: celdaSegura_(p.nombre), email: celdaSegura_(p.email)};
    fila[C.id] = id; fila[C.fecha] = ahora; fila[C.asesor] = p.asesor; fila[C.tipo] = p.categoria; fila[C.nombre] = pn.nombre; fila[C.celular] = p.celular;
    fila[C.propiedad] = celdaSegura_(p.propiedad); fila[C.asunto] = celdaSegura_(p.asunto); fila[C.datos] = JSON.stringify(p.datos); fila[C.estado] = 'Nuevo'; fila[C.actualizado] = ahora;
    fila[C.origen] = p.origen; fila[C.cliente] = p.cliente; fila[C.barrio] = celdaSegura_(p.barrio); fila[C.operacion] = p.operacion; fila[C.email] = pn.email;
    fila[C.ref] = p.ref; fila[C.huella] = p.huella; fila[C.repetido] = repetidoDe; fila[C.aviso] = 'Pendiente'; fila[C.avisoInt] = 0; fila[C.conf] = 'Pendiente'; fila[C.confInt] = 0; fila[C.prueba] = p.prueba ? 'SI' : ''; fila[C.version] = 'v2';

    h.appendRow(fila);
    SpreadsheetApp.flush();
    // Verificación: la fila tiene que existir, ser la última, y contener este pedido.
    var ok = false, nFila = h.getLastRow();
    if (nFila === antes + 1) {
      var leida = h.getRange(nFila, 1, 1, COLUMNAS.length).getValues()[0];
      ok = String(leida[C.id]) === id && String(leida[C.ref]) === p.ref && String(leida[C.nombre]) === pn.nombre && String(leida[C.asesor]) === p.asesor;
    }
    if (!ok) return {ok: false, error: 'no se pudo comprobar que el pedido quedó guardado'};
    confirmarNumero_(num);
    p.fila = nFila;
    hist_(id, 'sistema', 'Pedido recibido', p.categoria + ' · ' + (ORIGENES[p.origen] || p.origen) + ' · asignado a ' + p.asesor +
      (repetidoDe ? ' · mismo contacto que ' + repetidoDe : '') + (p.prueba ? ' · PRUEBA' : ''));
    return {ok: true, id: id, duplicado: false, repetidoDe: repetidoDe};
  } finally { lock.releaseLock(); }
}

// ===================== AVISOS Y CONFIRMACIONES =====================
// Envío de mail con las salvaguardas de modo. Devuelve {ok, simulado, cuota, error}.
function cuotaMail_() { try { return MailApp.getRemainingDailyQuota(); } catch (e) { return 1; } }
function enviarMail_(op) {
  if (!enProduccion_()) {
    if (!CONFIG.mailPrueba) return {ok: true, simulado: true};
    op.to = CONFIG.mailPrueba; op.subject = '[PRUEBA] ' + op.subject; delete op.cc; delete op.replyTo;
  }
  if (cuotaMail_() < 1) return {ok: false, cuota: true, error: 'se agotó el cupo diario de mails'};
  try { MailApp.sendEmail(op); return {ok: true}; }
  catch (e) { return {ok: false, error: texto_(e && e.message || e, 300)}; }
}

function lineaPedido_(rotulo, valor) { return valor ? rotulo + ': ' + valor : ''; }

// Mail al asesor. p: pedido (con id).
function enviarAviso_(p) {
  if (p.prueba) return {estado: 'Omitido: prueba TEST'};
  if (p.version === 'historico') return {estado: 'Omitido: histórico'};
  if (CONFIG.sinMail.indexOf(p.asesor) > -1) return {estado: 'Omitido: mail desde el sistema anterior'};
  var a = CONFIG.asesores[p.asesor], destino = mailDe_(p.asesor);
  if (!destino) return {estado: 'Fallido', error: 'el asesor no tiene mail cargado', definitivo: true};
  var url = ScriptApp.getService().getUrl();
  var resumen = [['Número', p.id], ['Categoría', p.categoria], ['Cliente', p.cliente], ['Origen', ORIGENES[p.origen] || p.origen], ['Barrio', p.barrio],
    ['Propiedad', p.propiedad], ['Nombre', p.nombre], ['Celular', p.celular], ['Email', p.email], ['Mismo contacto que', p.repetidoDe]].filter(function (r) { return r[1]; });
  var extra = Object.keys(p.datos).filter(function (k) { return ['Nombre', 'Celular', 'Email', 'Propiedad', 'Origen', 'Consentimiento'].indexOf(k) < 0; });
  var cuerpo = 'Hola ' + a.nombre + ', tenés un pedido nuevo (' + p.categoria + '):\n\n' +
    resumen.map(function (r) { return r[0] + ': ' + r[1]; }).join('\n') + '\n\n' + extra.map(function (k) { return k + ': ' + p.datos[k]; }).join('\n') +
    '\n\nLo ves y lo gestionás en el panel: ' + url;
  var fila = function (k, v) { return '<tr><td style="border-bottom:1px solid #eee;color:#645C70"><b>' + esc_(k) + '</b></td><td style="border-bottom:1px solid #eee;white-space:pre-wrap">' + esc_(v) + '</td></tr>'; };
  var html = '<p>Hola ' + esc_(a.nombre) + ', tenés un pedido nuevo (<b>' + esc_(p.categoria) + '</b>):</p>' +
    '<table cellpadding="6" style="border-collapse:collapse;font-family:Arial,sans-serif;font-size:14px">' +
    resumen.map(function (r) { return fila(r[0], r[1]); }).join('') + extra.map(function (k) { return fila(k, p.datos[k]); }).join('') +
    '</table><p><a href="' + esc_(url) + '">Abrir el panel</a></p>';
  var op = {to: destino, subject: (p.id + ' · ' + p.categoria + ' · ' + (p.nombre || 'sin nombre')).replace(/[\r\n\t]+/g, ' ').slice(0, 150), body: cuerpo, htmlBody: html, name: CONFIG.nombreRemitente};
  if (CONFIG.copiaOficina && CONFIG.copiaOficina !== destino) op.cc = CONFIG.copiaOficina;
  var r = enviarMail_(op);
  if (r.simulado) return {estado: 'Simulado: modo prueba'};
  if (r.ok) return {estado: 'Enviado'};
  return {estado: 'Pendiente', error: r.error, cuota: r.cuota};
}

// Confirmación al interesado. Solo si dejó email. No incluye lo que escribió en el mensaje ni su celular.
function textoConfirmacion_(p) {
  var a = CONFIG.asesores[p.asesor], K = CONFIG.contacto;
  var que = {'Tasación': 'tu pedido de tasación', 'Captación': 'tu consulta para vender o alquilar tu propiedad', 'Venta': 'tu consulta por una propiedad en venta',
    'Alquiler': 'tu consulta por un alquiler', 'Administración': 'tu consulta por la administración de tu alquiler', 'Visita': 'tu pedido de visita',
    'Alerta': 'tu pedido de aviso de propiedades', 'Consulta general': 'tu consulta'}[p.categoria] || 'tu consulta';
  var nombre = (p.nombre || '').replace(/[<>\r\n]/g, ' ').slice(0, 60);
  var lineas = [['Número de pedido', p.id], ['Asesor que te atiende', a.nombre], ['Propiedad', p.propiedad ? p.propiedad.slice(0, 160) : ''], ['Zona', p.barrio],
    ['Días y horarios que pediste', (p.categoria === 'Visita' || p.categoria === 'Tasación') ? dato_(p.datos, ['Días y horarios', 'Días y horarios para ir a tasar']).slice(0, 300) : '']].filter(function (r) { return r[1]; });
  var wa = 'https://wa.me/' + K.whatsapp + '?text=' + encodeURIComponent('Hola, escribo por mi pedido ' + p.id);
  var txt = 'Hola' + (nombre ? ' ' + nombre : '') + ',\n\nRecibimos ' + que + ' y quedó registrado.\n\n' +
    lineas.map(function (r) { return r[0] + ': ' + r[1]; }).join('\n') + '\n\n' + a.nombre + ' te va a contactar dentro del horario de atención (' + K.horario + ').\n' +
    'Si necesitás hablar antes: WhatsApp ' + wa + '\nTeléfonos: ' + K.telefonos + '\n\nSi no enviaste esta consulta, ignorá este mensaje.\n\n' + K.pie;
  var html = '<div style="font-family:Arial,sans-serif;font-size:15px;color:#1E1128;max-width:560px"><p>Hola' + (nombre ? ' ' + esc_(nombre) : '') + ',</p>' +
    '<p>Recibimos ' + esc_(que) + ' y quedó registrado.</p>' +
    '<table cellpadding="6" style="border-collapse:collapse;font-size:14px;background:#F5F0F8;border-radius:8px">' +
    lineas.map(function (r) { return '<tr><td style="color:#645C70"><b>' + esc_(r[0]) + '</b></td><td>' + esc_(r[1]) + '</td></tr>'; }).join('') + '</table>' +
    '<p>' + esc_(a.nombre) + ' te va a contactar dentro del horario de atención (' + esc_(K.horario) + ').</p>' +
    '<p>Si necesitás hablar antes: <a href="' + esc_(wa) + '">escribinos por WhatsApp</a><br>Teléfonos: ' + esc_(K.telefonos) + '</p>' +
    '<p style="color:#645C70;font-size:13px">Si no enviaste esta consulta, ignorá este mensaje.</p>' +
    '<p style="color:#645C70;font-size:12px;border-top:1px solid #E7DFEC;padding-top:8px">' + esc_(K.pie) + '</p></div>';
  return {txt: txt, html: html};
}
function confirmacionesRecientes_(h, email) {
  var d24 = haceMinutos_(24 * 60), d1 = haceMinutos_(60), dir = 0, hora = 0;
  ultimasFilas_(h, 400).forEach(function (r) {
    if (String(r.v[C.conf]).indexOf('Enviada') !== 0) return;
    var f = fechaTexto_(r.v[C.actualizado]);
    if (f >= d1) hora++;
    if (f >= d24 && String(r.v[C.email]).toLowerCase() === email) dir++;
  });
  return {direccion: dir, hora: hora};
}
function enviarConfirmacion_(p, h) {
  if (!CONFIG.confirmacion.activa) return {estado: 'Omitida: desactivada'};
  if (p.version === 'historico') return {estado: 'Omitida: histórico'};
  if (!p.email) return {estado: 'Sin email'};
  if (p.prueba) return {estado: 'Omitida: prueba TEST'};
  var n = confirmacionesRecientes_(h, p.email);
  if (n.direccion >= CONFIG.confirmacion.maxPorDireccion24h) return {estado: 'Omitida: límite por dirección'};
  if (n.hora >= CONFIG.confirmacion.maxPorHora) return {estado: 'Pendiente', error: 'límite horario de confirmaciones', cuota: true};
  var t = textoConfirmacion_(p);
  var op = {to: p.email, subject: 'Recibimos tu consulta · ROMÁN CIFRE Propiedades', body: t.txt, htmlBody: t.html, name: CONFIG.nombreRemitente};
  var ase = mailDe_(p.asesor); if (ase && CONFIG.sinMail.indexOf(p.asesor) < 0) op.replyTo = ase;
  var r = enviarMail_(op);
  if (r.simulado) return {estado: 'Simulado: modo prueba'};
  if (r.ok) return {estado: 'Enviada'};
  return {estado: 'Pendiente', error: r.error, cuota: r.cuota};
}

// Siguiente espera tras un intento fallido (o '' si ya no quedan intentos).
function proximoIntento_(intentos) {
  var R = CONFIG.reintentos;
  if (intentos >= R.max) return '';
  return enMinutos_(R.esperaMin[Math.min(intentos - 1, R.esperaMin.length - 1)]);
}
// Convierte el resultado de un intento en lo que se guarda: estado, intentos y próximo reintento.
function aplicarResultado_(res, intentosPrevios) {
  var intentos = intentosPrevios, out = {estado: res.estado, error: '', proximo: ''};
  if (res.estado === 'Pendiente') {
    if (!res.cuota) intentos++;   // si fue por cupo no se cuenta como intento: se espera y se reintenta
    var prox = res.cuota ? enMinutos_(60) : proximoIntento_(intentos);
    if (!prox) { out.estado = 'Fallido'; } else { out.proximo = prox; }
    out.error = res.error || '';
  } else if (res.estado === 'Fallido') { out.error = res.error || ''; intentos++; }
  else if (res.estado === 'Enviado' || res.estado === 'Enviada') intentos++;
  out.intentos = intentos;
  return out;
}

// Después de guardar: aviso al asesor, confirmación al interesado y evento de calendario. Nada de esto puede deshacer el guardado.
function despuesDeGuardar_(p, g) {
  p.id = g.id; p.repetidoDe = g.repetidoDe || '';
  var h = hoja_(), out = {};
  var rA = enviarAviso_(p), aA = aplicarResultado_(rA, 0);
  var rC = enviarConfirmacion_(p, h), aC = aplicarResultado_(rC, 0);
  var proximo = [aA.proximo, aC.proximo].filter(Boolean).sort()[0] || '';
  var errores = [aA.error ? 'aviso: ' + aA.error : '', aC.error ? 'confirmación: ' + aC.error : ''].filter(Boolean).join(' · ');
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    if (String(h.getRange(p.fila, 1).getValue()) === String(p.id)) h.getRange(p.fila, C.aviso + 1, 1, 6).setValues([[aA.estado, aA.intentos, aC.estado, aC.intentos, proximo, errores]]);
  } finally { lock.releaseLock(); }
  hist_(p.id, 'sistema', 'Aviso al asesor: ' + aA.estado, aA.error || (CONFIG.asesores[p.asesor].nombre));
  hist_(p.id, 'sistema', 'Confirmación al interesado: ' + aC.estado, aC.error || '');
  out.aviso = aA.estado; out.conf = aC.estado;
  if (p.categoria === 'Visita' && p.visitas.length && CONFIG.crearEventosVisita) {
    out.eventos = crearEventosVisita_(p.asesor, p.nombre, p.celular, p.propiedad, p.visitas, p.id);
    hist_(p.id, 'sistema', enProduccion_() || CONFIG.calendariosPrueba[p.asesor] ? 'Eventos de calendario creados' : 'Eventos de calendario simulados (modo prueba)', String(out.eventos));
  }
  return out;
}

// ===================== REINTENTOS (se ejecuta sola cada 10 minutos una vez instalada) =====================
function procesarReintentos() {
  if (cache_().get('reint_corriendo')) return {omitido: true};
  cache_().put('reint_corriendo', '1', 300);
  var resumen = {revisados: 0, enviados: 0, fallidos: 0, pendientes: 0};
  try {
    var h = hoja_(), ahora = ahora_(), n = 0;
    ultimasFilas_(h, 800).forEach(function (r) {
      if (n >= 25) return;
      var v = r.v, vence = fechaTexto_(v[C.proximo]);
      var avisoPend = String(v[C.aviso]).indexOf('Pendiente') === 0, confPend = String(v[C.conf]).indexOf('Pendiente') === 0;
      if (!(avisoPend || confPend)) return;
      if (!vence) { if (fechaTexto_(v[C.fecha]) > haceMinutos_(3)) return; vence = ahora; }   // quedó 'Pendiente' sin programar (cortó en el medio): se retoma
      if (vence > ahora) return;
      n++; resumen.revisados++;
      var p = pedidoDeFila_(v); p.fila = r.fila;
      var nuevo = {aviso: String(v[C.aviso]), avisoInt: Number(v[C.avisoInt]) || 0, conf: String(v[C.conf]), confInt: Number(v[C.confInt]) || 0, prox: [], err: []};
      if (avisoPend) {
        var ra = enviarAviso_(p), aa = aplicarResultado_(ra, nuevo.avisoInt);
        nuevo.aviso = aa.estado; nuevo.avisoInt = aa.intentos; if (aa.proximo) nuevo.prox.push(aa.proximo); if (aa.error) nuevo.err.push('aviso: ' + aa.error);
        hist_(p.id, 'sistema', 'Reintento de aviso: ' + aa.estado, aa.error || 'intento ' + aa.intentos);
        if (aa.estado === 'Fallido') avisarFalla_(p, 'aviso al asesor', aa.error);
      }
      if (confPend) {
        var rc = enviarConfirmacion_(p, h), ac = aplicarResultado_(rc, nuevo.confInt);
        nuevo.conf = ac.estado; nuevo.confInt = ac.intentos; if (ac.proximo) nuevo.prox.push(ac.proximo); if (ac.error) nuevo.err.push('confirmación: ' + ac.error);
        hist_(p.id, 'sistema', 'Reintento de confirmación: ' + ac.estado, ac.error || 'intento ' + ac.intentos);
        if (ac.estado === 'Fallido') avisarFalla_(p, 'confirmación al interesado', ac.error);
      }
      if (nuevo.aviso === 'Enviado' || nuevo.conf === 'Enviada') resumen.enviados++;
      if (nuevo.aviso === 'Fallido' || nuevo.conf === 'Fallido') resumen.fallidos++;
      var lock = LockService.getScriptLock(); lock.waitLock(20000);
      try {
        if (String(h.getRange(r.fila, 1).getValue()) === String(p.id)) {   // la fila sigue siendo este pedido
          h.getRange(r.fila, C.aviso + 1, 1, 6).setValues([[nuevo.aviso, nuevo.avisoInt, nuevo.conf, nuevo.confInt, nuevo.prox.sort()[0] || '', nuevo.err.join(' · ')]]);
        }
      } finally { lock.releaseLock(); }
    });
  } finally { cache_().remove('reint_corriendo'); }
  return resumen;
}
// Aviso a los administradores cuando una notificación se da por fallida definitivamente.
function avisarFalla_(p, que, error) {
  try {
    CONFIG.admins.forEach(function (u) {
      var m = mailDe_(u); if (!m) return;
      enviarMail_({to: m, subject: 'No se pudo enviar ' + que + ' del pedido ' + p.id, name: CONFIG.nombreRemitente,
        body: 'El ' + que + ' del pedido ' + p.id + ' (' + p.categoria + ', asesor ' + p.asesor + ') falló después de ' + CONFIG.reintentos.max + ' intentos.\nMotivo: ' + (error || 'desconocido') +
          '\n\nEl pedido está guardado en el panel. Podés volver a intentar desde la tarjeta del pedido: ' + ScriptApp.getService().getUrl()});
    });
  } catch (e) { Logger.log('No se pudo avisar la falla: ' + e); }
}
function instalarReintentos() {
  desinstalarReintentos();
  ScriptApp.newTrigger('procesarReintentos').timeBased().everyMinutes(10).create();
  Logger.log('Reintentos instalados: se ejecutan cada 10 minutos.');
}
function desinstalarReintentos() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'procesarReintentos') ScriptApp.deleteTrigger(t); });
}

// Reconstruye el pedido a partir de una fila de la planilla.
function pedidoDeFila_(v) {
  var datos = {}; try { datos = JSON.parse(String(v[C.datos] || '{}')); } catch (e) {}
  return {id: String(v[C.id]), fecha: fechaTexto_(v[C.fecha]), asesor: String(v[C.asesor]), categoria: categoriaVista_(v[C.tipo]), nombre: String(v[C.nombre]),
    celular: String(v[C.celular]), propiedad: String(v[C.propiedad]), asunto: String(v[C.asunto]), datos: datos, email: String(v[C.email] || ''),
    origen: String(v[C.origen] || ''), cliente: String(v[C.cliente] || ''), barrio: String(v[C.barrio] || ''), operacion: String(v[C.operacion] || ''),
    repetidoDe: String(v[C.repetido] || ''), prueba: String(v[C.prueba]) === 'SI', version: String(v[C.version]) === 'historico' ? 'historico' : String(v[C.version] || ''), visitas: []};
}
