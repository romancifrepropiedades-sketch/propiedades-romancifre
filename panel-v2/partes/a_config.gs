/**
 * Panel de pedidos de ROMÁN CIFRE Propiedades · VERSIÓN 2 (Google Apps Script).
 *
 * Qué hace:
 *  1. Recibe los formularios de las páginas y los guarda en una planilla de Google con un número único de pedido (RC-2026-00001).
 *     Un pedido se da por recibido SOLO cuando quedó guardado y se verificó leyéndolo de nuevo de la planilla.
 *  2. Clasifica cada pedido: categoría, tipo de cliente, origen, propiedad, barrio y asesor asignado.
 *  3. Evita duplicados en el servidor sin bloquear consultas distintas de una misma persona (otra propiedad, otro horario).
 *  4. Avisa al asesor y, si la persona dejó su email, le manda una confirmación. Si el mail falla, reintenta solo y lo deja registrado.
 *  5. Guarda un historial de acciones de cada pedido y el estado de cada notificación.
 *  6. Sirve el panel con usuario y clave (cada asesor ve lo suyo; el administrador ve todo) y la agenda de los calendarios.
 *
 * Es compatible con el formato anterior de los formularios ({asunto, datos, asesor, visitas}): no hace falta tocar las páginas
 * para que sigan funcionando. Los campos nuevos (ref, origen, categoria, cliente, email, pagina) son opcionales.
 *
 * MODO: viene en 'prueba' (no manda ningún mail real, no crea eventos en calendarios reales). Para producción hay que
 * cambiar CONFIG.modo a 'produccion' a propósito. Ver README.md de esta carpeta.
 */

var VERSION = '2.0.0';

// ===================== CONFIGURACIÓN (lo único que hay que revisar) =====================
var CONFIG = {
  // 'prueba'      = no se envía ningún mail real ni se crean eventos en calendarios reales (todo queda simulado y registrado).
  // 'produccion'  = envía mails y crea eventos de verdad.
  modo: 'prueba',
  // Solo en modo prueba: si se completa, los mails (aviso y confirmación) se mandan ÚNICAMENTE a esta casilla, con el prefijo [PRUEBA].
  mailPrueba: '',
  // Solo en modo prueba: calendarios donde SÍ se pueden crear eventos de visita (por ejemplo calendarios de prueba). Vacío = se simulan.
  calendariosPrueba: {},

  // id del asesor (el mismo que usan las páginas) → nombre y mail donde recibe los avisos.
  asesores: {
    magali:   {nombre: 'Magali',   mail: 'magali@romancifre.com.ar'},
    yesica:   {nombre: 'Yesica',   mail: 'yesica@romancifre.com.ar'},
    milagros: {nombre: 'Milagros', mail: 'milagros@romancifre.com.ar'},
    ariel:    {nombre: 'Ariel',    mail: 'ariel@romancifre.com.ar'}
  },
  // Usuarios que ven los pedidos de todos (además de los propios) y reciben el aviso de fallas definitivas.
  admins: ['ariel'],
  // Mail que recibe copia de TODOS los pedidos (dejar vacío '' si no se quiere).
  copiaOficina: '',
  // Asesores que NO reciben mail de este script porque lo reciben de su sistema anterior. TRANSICIÓN DE MAGALI: mientras el sistema
  // anterior siga activo, dejarla acá. Cuando se verifique la transición y se lo retire, sacarla de esta lista.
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
  crearEventosVisita: true,   // cada visita pedida con horarios se carga como "Visita a confirmar" (amarillo)
  diasAgenda: 45,             // cuántos días hacia adelante se leen del calendario

  // Los pedidos cuyo nombre empieza con alguno de estos prefijos son pruebas: se guardan igual (marcados como prueba)
  // pero no mandan mail ni al asesor ni al interesado.
  prefijosPrueba: ['TEST AUDITORIA', 'TEST PANEL'],

  // Datos que se muestran en el mail de confirmación.
  contacto: {
    whatsapp: '5491162508286',
    telefonos: 'Belgrano 11 3221-0467 · Colegiales 11 3221-3223',
    horario: 'Lunes a viernes de 10 a 18 h · Sábados de 10 a 13 h',
    pie: 'ROMÁN CIFRE Propiedades · Belgrano y Colegiales, CABA · Corredor inmobiliario: Ariel Luis Cifre · Matrícula CUCICBA 5634 / CSI 5957'
  },
  confirmacion: {
    activa: true,
    maxPorDireccion24h: 3,   // tope de confirmaciones a una misma dirección en 24 horas (evita usar el sistema para mandar mails a terceros)
    maxPorHora: 40           // tope total de confirmaciones por hora
  },
  duplicados: {
    ventanaMin: 10,          // el mismo pedido idéntico dentro de estos minutos se considera repetido y NO se guarda otra vez
    repetidoHoras: 24,       // el mismo contacto con otro pedido dentro de estas horas se guarda y se marca "mismo contacto que…"
    filasRevisadas: 500      // cuántos pedidos recientes se comparan
  },
  reintentos: {
    max: 5,                         // intentos por mail (aviso o confirmación) antes de darlo por fallido
    esperaMin: [10, 30, 120, 360, 720]   // espera después de cada intento fallido
  },
  importacion: {
    estadoHistorico: 'Cerrado'      // estado con el que entran los pedidos importados del sistema anterior
  },
  barrios: ['Belgrano', 'Colegiales', 'Núñez', 'Saavedra', 'Nordelta', 'Palermo', 'Villa Urquiza', 'Coghlan', 'Villa Ortúzar', 'Chacarita',
            'Almagro', 'Recoleta', 'Caballito', 'Villa Crespo', 'Vicente López', 'Olivos', 'San Isidro', 'Tigre', 'Puerto Madero']
};

// ===================== CATÁLOGOS =====================
var CATEGORIAS = ['Tasación', 'Captación', 'Venta', 'Alquiler', 'Administración', 'Visita', 'Alerta', 'Consulta general'];
var CLIENTES = ['Comprador', 'Inquilino', 'Propietario', 'Sin definir'];
var OPERACIONES = ['Venta', 'Alquiler'];
var ORIGENES = {
  portada_tasacion: 'Portada · tasación',
  landing_captacion: 'Landing de captación',
  tasacion_barrio: 'Tasación por barrio',
  contacto: 'Página de contacto',
  administracion: 'Administración de alquileres',
  catalogo_visita: 'Catálogo · visita',
  catalogo_alerta: 'Catálogo · alerta',
  perfil_visita: 'Perfil del asesor · visita',
  perfil_tasacion: 'Perfil del asesor · tasación',
  nina: 'Asistente Nina',
  condiciones: 'Condiciones',
  historico_magali: 'Histórico de Magali',
  otro: 'Otro'
};
var ESTADOS = ['Nuevo', 'Contactado', 'Visita coordinada', 'En seguimiento', 'Cerrado', 'Descartado'];
var ESTADOS_CERRADOS = ['Cerrado', 'Descartado'];

// Columnas de la hoja Pedidos. Las 12 primeras son las del panel anterior (no se mueven); las nuevas van al final.
var COLUMNAS = ['ID', 'Fecha', 'Asesor', 'Tipo', 'Nombre', 'Celular', 'Propiedad', 'Asunto', 'Datos', 'Estado', 'Nota', 'Actualizado',
  'Origen', 'Cliente', 'Barrio', 'Operación', 'Email', 'Ref', 'Huella', 'Repetido de', 'Aviso asesor', 'Intentos aviso',
  'Confirmación', 'Intentos confirmación', 'Próximo reintento', 'Último error', 'Prueba', 'Versión'];
var C = {id: 0, fecha: 1, asesor: 2, tipo: 3, nombre: 4, celular: 5, propiedad: 6, asunto: 7, datos: 8, estado: 9, nota: 10, actualizado: 11,
  origen: 12, cliente: 13, barrio: 14, operacion: 15, email: 16, ref: 17, huella: 18, repetido: 19, aviso: 20, avisoInt: 21,
  conf: 22, confInt: 23, proximo: 24, error: 25, prueba: 26, version: 27};
var COLUMNAS_TEXTO = [1, 5, 11, 17, 18, 24];   // índices (desde 0) que se guardan como texto para que Sheets no los convierta en fecha o número
var HOJA = 'Pedidos';
var HOJA_HIST = 'Historial';
var COLUMNAS_HIST = ['Fecha', 'Pedido', 'Usuario', 'Acción', 'Detalle'];
var SESION_SEG = 6 * 3600;   // 6 horas (máximo que permite el caché de Google)

// ===================== UTILIDADES =====================
function props_() { return PropertiesService.getScriptProperties(); }
function cache_() { return CacheService.getScriptCache(); }
function ahora_() { return Utilities.formatDate(new Date(), CONFIG.zona, 'yyyy-MM-dd HH:mm:ss'); }
function enMinutos_(min) { return Utilities.formatDate(new Date(Date.now() + min * 60000), CONFIG.zona, 'yyyy-MM-dd HH:mm:ss'); }
function haceMinutos_(min) { return Utilities.formatDate(new Date(Date.now() - min * 60000), CONFIG.zona, 'yyyy-MM-dd HH:mm:ss'); }
function fechaTexto_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, CONFIG.zona, 'yyyy-MM-dd HH:mm:ss');
  return String(v === undefined || v === null ? '' : v);
}
function texto_(v, max) {
  return String(v === undefined || v === null ? '' : v).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim().slice(0, max || 500);
}
function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
function esAdmin_(u) { return CONFIG.admins.indexOf(u) > -1; }
function enProduccion_() { return CONFIG.modo === 'produccion'; }
function sinAcentos_(s) { return String(s === undefined || s === null ? '' : s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }
function esc_(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
function sha_(s) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(s), Utilities.Charset.UTF_8)
    .map(function (b) { return ('0' + (b < 0 ? b + 256 : b).toString(16)).slice(-2); }).join('');
}

// Mail de cada usuario: el que se cargó desde el panel (Mi cuenta / Equipo y accesos) y, si no hay, el de CONFIG.
function mailDe_(id) {
  var m = props_().getProperty('MAIL_' + id);
  return m || (CONFIG.asesores[id] && CONFIG.asesores[id].mail) || '';
}
function mailValido_(m) { return m.length <= 120 && /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]{2,}$/.test(m); }
function enmascarar_(m) { var i = m.indexOf('@'); return i < 1 ? '' : m.charAt(0) + '***' + m.slice(i); }

// ===================== PLANILLA =====================
function planilla_() {
  var p = props_(), id = p.getProperty('SHEET_ID'), ss;
  if (id) { try { ss = SpreadsheetApp.openById(id); } catch (e) { ss = null; } }
  if (!ss) {
    ss = SpreadsheetApp.create((enProduccion_() ? '' : 'PRUEBAS · ') + 'Pedidos ROMÁN CIFRE Propiedades');
    p.setProperty('SHEET_ID', ss.getId());
  }
  return ss;
}

// Deja la hoja Pedidos con todas las columnas de la v2. Si la hoja ya existía con las 12 del panel anterior, agrega las nuevas AL FINAL
// y no toca ningún dato existente. Si los encabezados existentes no coinciden con los esperados, no modifica nada y avisa.
function hoja_() {
  var ss = planilla_();
  var h = ss.getSheetByName(HOJA);
  if (!h) {
    h = ss.getSheets()[0]; h.setName(HOJA);
  }
  if (cache_().get('hdr_ok')) return h;
  if (h.getMaxColumns() < COLUMNAS.length) h.insertColumnsAfter(h.getMaxColumns(), COLUMNAS.length - h.getMaxColumns());
  var ult = h.getLastColumn();
  var enc = ult ? h.getRange(1, 1, 1, ult).getValues()[0].map(function (x) { return String(x); }) : [];
  var coincide = enc.every(function (x, i) { return x === COLUMNAS[i]; });
  if (!coincide) { Logger.log('AVISO: los encabezados de la hoja Pedidos no coinciden con los esperados; no se modificaron.'); return h; }
  if (enc.length < COLUMNAS.length) {
    h.getRange(1, enc.length + 1, 1, COLUMNAS.length - enc.length).setValues([COLUMNAS.slice(enc.length)]);
    h.getRange(1, 1, 1, COLUMNAS.length).setFontWeight('bold');
    h.setFrozenRows(1);
  }
  COLUMNAS_TEXTO.forEach(function (i) { h.getRange(2, i + 1, Math.max(1, h.getMaxRows() - 1), 1).setNumberFormat('@'); });
  cache_().put('hdr_ok', '1', 600);
  return h;
}
function hojaHist_() {
  var ss = planilla_(), h = ss.getSheetByName(HOJA_HIST);
  if (!h) {
    h = ss.insertSheet(HOJA_HIST);
    h.getRange(1, 1, 1, COLUMNAS_HIST.length).setValues([COLUMNAS_HIST]).setFontWeight('bold');
    h.setFrozenRows(1);
    h.getRange(2, 1, Math.max(1, h.getMaxRows() - 1), 1).setNumberFormat('@');
  }
  return h;
}
// Historial de acciones de cada pedido. Nunca debe romper el pedido: si falla, solo queda en el registro de ejecución.
function hist_(id, usuario, accion, detalle) {
  try { hojaHist_().appendRow([ahora_(), String(id), usuario || 'sistema', accion, texto_(detalle, 800)]); }
  catch (e) { Logger.log('No se pudo escribir el historial de ' + id + ': ' + e); }
}
// Últimas n filas de Pedidos con su número de fila.
function ultimasFilas_(h, n) {
  var ult = h.getLastRow();
  if (ult < 2) return [];
  var ini = Math.max(2, ult - n + 1);
  var vals = h.getRange(ini, 1, ult - ini + 1, COLUMNAS.length).getValues();
  return vals.map(function (v, i) { return {fila: ini + i, v: v}; });
}

// ===================== NÚMERO ÚNICO DE PEDIDO =====================
// RC-AAAA-NNNNN, correlativo por año. Se llama siempre con el candado tomado. Propone el número; el contador solo avanza
// (confirmarNumero_) cuando el pedido quedó guardado y verificado, así un fallo no deja huecos ni números repetidos.
function proponerNumero_(h) {
  var anio = Utilities.formatDate(new Date(), CONFIG.zona, 'yyyy'), k = 'SEQ_' + anio, p = props_();
  var guardado = p.getProperty(k), seq;
  if (guardado === null || guardado === undefined || guardado === '') {
    // El contador no existe (primera vez o se perdió): se recalcula con el mayor número ya usado en la planilla.
    seq = 0;
    var ult = h.getLastRow();
    if (ult > 1) {
      h.getRange(2, 1, ult - 1, 1).getValues().forEach(function (r) {
        var m = /^RC-(\d{4})-(\d+)$/.exec(String(r[0]));
        if (m && m[1] === anio && Number(m[2]) > seq) seq = Number(m[2]);
      });
    }
  } else { seq = Number(guardado) || 0; }
  seq++;
  return {id: 'RC-' + anio + '-' + ('00000' + seq).slice(-5), clave: k, seq: seq};
}
function confirmarNumero_(n) { props_().setProperty(n.clave, String(n.seq)); }
