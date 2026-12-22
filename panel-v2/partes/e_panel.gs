
// ===================== PANEL =====================
function doGet(e) {
  var p = (e && e.parameter) || {};
  if (p.accion === 'agenda') return json_(agenda_(p.asesor));
  if (p.accion === 'verificar') return json_(verificarRef_(p.ref));
  if (p.accion === 'salud') return json_({ok: true, version: VERSION, modo: CONFIG.modo});
  return HtmlService.createHtmlOutputFromFile('Panel')
    .setTitle('Panel · ROMÁN CIFRE Propiedades')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

// Permite a una página comprobar, después de un corte de conexión, si su envío llegó a guardarse. No devuelve datos personales.
function verificarRef_(ref) {
  ref = String(ref || '').replace(/[^A-Za-z0-9_\-]/g, '').slice(0, 64);
  if (ref.length < 8) return {ok: false, error: 'ref inválido'};
  var h = hoja_(), filas = ultimasFilas_(h, CONFIG.duplicados.filasRevisadas);
  for (var i = filas.length - 1; i >= 0; i--) {
    if (String(filas[i].v[C.ref]) === ref) return {ok: true, existe: true, id: String(filas[i].v[C.id])};
  }
  return {ok: true, existe: false};
}

function catalogos_() {
  return {estados: ESTADOS, cerrados: ESTADOS_CERRADOS, categorias: CATEGORIAS, clientes: CLIENTES, origenes: ORIGENES, operaciones: OPERACIONES, modo: CONFIG.modo, version: VERSION};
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
  var r = {ok: true, token: token, usuario: usuario, nombre: CONFIG.asesores[usuario].nombre, admin: esAdmin_(usuario), mail: mailDe_(usuario),
    asesores: esAdmin_(usuario) ? Object.keys(CONFIG.asesores).map(function (k) { return {id: k, nombre: CONFIG.asesores[k].nombre}; }) : []};
  var cat = catalogos_(); Object.keys(cat).forEach(function (k) { r[k] = cat[k]; });
  return r;
}
function salir(token) { if (token) cache_().remove('t_' + token); return {ok: true}; }

function pedidoVista_(v) {
  var p = pedidoDeFila_(v), d = p.datos;
  if (!p.origen || !p.cliente) {   // pedido del panel anterior: se deduce al mostrarlo, sin modificar la planilla
    var cl = clasificar_({}, d, p.asunto, p.asesor);
    if (!categoriaDe_(v[C.tipo]) || categoriaDe_(v[C.tipo]) === 'Consulta general') p.categoria = cl.categoria;   // 'Otro' / 'Consulta' del panel anterior
    p.origen = p.origen || cl.origen; p.cliente = p.cliente || cl.cliente; p.barrio = p.barrio || cl.barrio; p.operacion = p.operacion || cl.operacion;
  }
  return {id: p.id, fecha: p.fecha, asesor: p.asesor, categoria: p.categoria, cliente: p.cliente, origen: p.origen, barrio: p.barrio, operacion: p.operacion,
    nombre: p.nombre, celular: p.celular, email: p.email, propiedad: p.propiedad, asunto: p.asunto, datos: d, estado: String(v[C.estado] || 'Nuevo'),
    nota: String(v[C.nota] || ''), actualizado: fechaTexto_(v[C.actualizado]), repetidoDe: p.repetidoDe, prueba: p.prueba,
    aviso: String(v[C.aviso] || ''), avisoInt: Number(v[C.avisoInt]) || 0, conf: String(v[C.conf] || ''), confInt: Number(v[C.confInt]) || 0,
    proximo: fechaTexto_(v[C.proximo]), error: String(v[C.error] || ''), historico: String(v[C.version]) === 'historico', v2: String(v[C.version]) === 'v2'};
}

function listar(token) {
  var u = sesion_(token);
  if (!u) return {ok: false, sesion: false};
  var h = hoja_(), n = h.getLastRow();
  var filas = n > 1 ? h.getRange(2, 1, n - 1, COLUMNAS.length).getValues() : [];
  var admin = esAdmin_(u), out = [];
  filas.forEach(function (f) {
    if (!admin && f[C.asesor] !== u) return;
    out.push(pedidoVista_(f));
  });
  out.reverse();
  return {ok: true, pedidos: out.slice(0, 600), total: out.length};
}

// Historial de acciones de un pedido (solo si es tuyo o sos administrador).
function detalle(token, id) {
  var u = sesion_(token);
  if (!u) return {ok: false, sesion: false};
  var pos = buscarPedido_(id);
  if (!pos) return {ok: false, error: 'No existe el pedido.'};
  if (!esAdmin_(u) && pos.v[C.asesor] !== u) return {ok: false, error: 'Ese pedido no es tuyo.'};
  var hh = hojaHist_(), n = hh.getLastRow(), out = [];
  if (n > 1) {
    var ini = Math.max(2, n - 4000 + 1);
    hh.getRange(ini, 1, n - ini + 1, COLUMNAS_HIST.length).getValues().forEach(function (r) {
      if (String(r[1]) === String(id)) out.push({fecha: fechaTexto_(r[0]), usuario: String(r[2]), accion: String(r[3]), detalle: String(r[4])});
    });
  }
  return {ok: true, id: String(id), historial: out};
}

// Ubica un pedido por su número: devuelve {fila, v} o null.
function buscarPedido_(id) {
  var h = hoja_(), n = h.getLastRow();
  if (n < 2) return null;
  var ids = h.getRange(2, 1, n - 1, 1).getValues();
  for (var i = ids.length - 1; i >= 0; i--) {
    if (String(ids[i][0]) === String(id)) return {fila: i + 2, v: h.getRange(i + 2, 1, 1, COLUMNAS.length).getValues()[0]};
  }
  return null;
}

function actualizar(token, id, estado, nota) {
  var u = sesion_(token);
  if (!u) return {ok: false, sesion: false};
  if (ESTADOS.indexOf(estado) < 0) return {ok: false, error: 'Estado inválido.'};
  nota = texto_(nota, 2000);
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var pos = buscarPedido_(id);
    if (!pos) return {ok: false, error: 'No existe el pedido.'};
    if (!esAdmin_(u) && pos.v[C.asesor] !== u) return {ok: false, error: 'Ese pedido no es tuyo.'};
    var antes = String(pos.v[C.estado] || 'Nuevo'), notaAntes = String(pos.v[C.nota] || '');
    var h = hoja_();
    h.getRange(pos.fila, C.estado + 1, 1, 3).setValues([[estado, nota, ahora_()]]);
    if (antes !== estado) hist_(id, u, 'Estado: ' + antes + ' → ' + estado, '');
    if (notaAntes !== nota) hist_(id, u, nota ? 'Nota actualizada' : 'Nota borrada', nota.slice(0, 200));
    return {ok: true};
  } finally { lock.releaseLock(); }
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
    var pos = buscarPedido_(id);
    if (!pos) return {ok: false, error: 'No existe el pedido.'};
    var antes = String(pos.v[C.asesor]), h = hoja_();
    h.getRange(pos.fila, C.asesor + 1).setValue(asesor);
    h.getRange(pos.fila, C.actualizado + 1).setValue(ahora_());
    if (antes !== asesor) hist_(id, u, 'Reasignado: ' + antes + ' → ' + asesor, '');
    return {ok: true, asesor: asesor};
  } finally { lock.releaseLock(); }
}

// Vuelve a intentar un aviso o una confirmación (el asesor del pedido o el administrador).
function reenviar(token, id, que) {
  var u = sesion_(token);
  if (!u) return {ok: false, sesion: false};
  if (que !== 'aviso' && que !== 'confirmacion') return {ok: false, error: 'Opción inválida.'};
  var pos = buscarPedido_(id);
  if (!pos) return {ok: false, error: 'No existe el pedido.'};
  if (!esAdmin_(u) && pos.v[C.asesor] !== u) return {ok: false, error: 'Ese pedido no es tuyo.'};
  if (String(pos.v[C.prueba]) === 'SI') return {ok: false, error: 'Es un pedido de prueba: no manda mails.'};
  var p = pedidoDeFila_(pos.v), h = hoja_();
  var res = que === 'aviso' ? enviarAviso_(p) : enviarConfirmacion_(p, h);
  var intentos = (Number(pos.v[que === 'aviso' ? C.avisoInt : C.confInt]) || 0) + 1;
  var nuevo = {estado: res.estado, error: ''};
  if (res.estado === 'Pendiente') { nuevo.estado = 'Fallido'; nuevo.error = res.error || 'no se pudo enviar'; }
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var col = que === 'aviso' ? C.aviso : C.conf;
    h.getRange(pos.fila, col + 1, 1, 2).setValues([[nuevo.estado, intentos]]);
    var otroPend = String(pos.v[que === 'aviso' ? C.conf : C.aviso]).indexOf('Pendiente') === 0;
    // La columna de errores guarda "aviso: … · confirmación: …": se reemplaza solo la parte de este envío.
    var rotulo = que === 'aviso' ? 'aviso: ' : 'confirmación: ';
    var restos = String(pos.v[C.error] || '').split(' · ').filter(function (s) { return s && s.indexOf(rotulo) !== 0; });
    if (nuevo.error) restos.push(rotulo + nuevo.error);
    h.getRange(pos.fila, C.proximo + 1, 1, 2).setValues([[otroPend ? fechaTexto_(pos.v[C.proximo]) : '', restos.join(' · ')]]);
  } finally { lock.releaseLock(); }
  hist_(id, u, 'Reenvío manual de ' + (que === 'aviso' ? 'aviso al asesor' : 'confirmación') + ': ' + nuevo.estado, nuevo.error);
  return {ok: true, estado: nuevo.estado, error: nuevo.error};
}

// Solo administradores: cómo está funcionando el sistema.
function estadoSistema(token) {
  var u = sesion_(token);
  if (!u) return {ok: false, sesion: false};
  if (!esAdmin_(u)) return {ok: false, error: 'Solo el administrador.'};
  var h = hoja_(), filas = ultimasFilas_(h, 800), hoy = ahora_().slice(0, 10);
  var r = {ok: true, modo: CONFIG.modo, version: VERSION, cupoMails: null, pendientes: 0, fallidos: 0, pedidosHoy: 0, ultimosErrores: [], reintentosActivos: false,
    magali: {mailDesdeElPanel: CONFIG.sinMail.indexOf('magali') < 0}, confirmacionActiva: CONFIG.confirmacion.activa};
  try { r.cupoMails = MailApp.getRemainingDailyQuota(); } catch (e) {}
  try { r.reintentosActivos = ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'procesarReintentos'; }); } catch (e) {}
  filas.forEach(function (x) {
    var a = String(x.v[C.aviso]), c = String(x.v[C.conf]);
    if (fechaTexto_(x.v[C.fecha]).slice(0, 10) === hoy) r.pedidosHoy++;
    if (a.indexOf('Pendiente') === 0 || c.indexOf('Pendiente') === 0) r.pendientes++;
    if (a === 'Fallido' || c === 'Fallido') { r.fallidos++; if (r.ultimosErrores.length < 5) r.ultimosErrores.push({id: String(x.v[C.id]), error: String(x.v[C.error] || '')}); }
  });
  return r;
}
