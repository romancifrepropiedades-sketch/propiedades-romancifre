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

// ===================== NORMALIZACIÓN Y CLASIFICACIÓN =====================
// Celular → últimos 10 dígitos sin prefijos (+54, 9, 0, 15). Sirve para reconocer a la misma persona escrita de distintas formas.
function telNorm_(s) {
  var d = String(s || '').replace(/\D/g, '');
  if (d.indexOf('00') === 0) d = d.slice(2);
  if (d.indexOf('54') === 0 && d.length >= 12) d = d.slice(2);
  if (d.indexOf('9') === 0 && d.length === 11) d = d.slice(1);
  if (d.indexOf('0') === 0) d = d.slice(1);
  if (d.length === 12 && d.substr(2, 2) === '15') d = d.slice(0, 2) + d.slice(4);
  else if (d.length === 12 && d.substr(3, 2) === '15') d = d.slice(0, 3) + d.slice(5);
  else if (d.length === 11 && d.substr(2, 2) === '15') d = d.slice(0, 2) + d.slice(4);   // 11 15 + 7 dígitos (interior)
  if (d.length > 10) d = d.slice(-10);
  return d.length >= 8 ? d : '';
}
function claveContacto_(celular, email) { return telNorm_(celular) || (email ? 'm:' + email.toLowerCase() : ''); }

function categoriaDe_(x) {
  var s = sinAcentos_(x).replace(/\s+/g, ' ').trim();
  var mapa = {'tasacion': 'Tasación', 'captacion': 'Captación', 'venta': 'Venta', 'alquiler': 'Alquiler', 'administracion': 'Administración',
    'visita': 'Visita', 'alerta': 'Alerta', 'consulta': 'Consulta general', 'consulta general': 'Consulta general', 'otro': 'Consulta general'};
  return mapa[s] || '';
}
function clienteDe_(x) {
  var s = sinAcentos_(x).replace(/\s+/g, ' ').trim();
  var mapa = {'comprador': 'Comprador', 'inquilino': 'Inquilino', 'propietario': 'Propietario', 'sin definir': 'Sin definir'};
  return mapa[s] || '';
}
// El panel anterior guardaba 'Otro' / 'Consulta' / 'Prueba' en la columna Tipo.
function categoriaVista_(t) { return categoriaDe_(t) || 'Consulta general'; }

function operacionDe_(texto) {
  var s = sinAcentos_(texto);
  var v = /\bventa\b|\bcomprar\b|\bcompra\b|\/venta|op=venta/.test(s), a = /\balquiler\b|\balquilar\b|\balquil|\/alquiler|op=alquiler/.test(s);
  if (v && !a) return 'Venta';
  if (a && !v) return 'Alquiler';
  return '';
}
function barrioDe_(textos) {
  var s = ' ' + sinAcentos_(textos.join(' | ')) + ' ';
  for (var i = 0; i < CONFIG.barrios.length; i++) {
    var b = sinAcentos_(CONFIG.barrios[i]);
    if (s.indexOf(b) > -1) return CONFIG.barrios[i];
  }
  return '';
}
// Devuelve el primer valor no vacío entre varias claves de datos.
function dato_(datos, claves) {
  for (var i = 0; i < claves.length; i++) { var v = datos[claves[i]]; if (v !== undefined && String(v).trim() !== '' && String(v).trim() !== '-') return String(v).trim(); }
  return '';
}

/**
 * Clasifica un pedido. Si la página manda categoria / cliente / origen / barrio / operacion se respetan (si son válidos).
 * Si no (formularios actuales), se deducen del asunto y de los datos, igual que antes pero con las categorías nuevas.
 */
function clasificar_(d, datos, asunto, asesor) {
  var low = sinAcentos_(asunto), org = sinAcentos_(datos['Origen'] || ''), mot = sinAcentos_(datos['Motivo'] || '');
  var categoria = categoriaDe_(d.categoria || d.tipo), origen = ORIGENES[d.origen] ? d.origen : '';
  var inf = '', infOrigen = '';

  if (/^contacto web/.test(low) || org.indexOf('pagina de contacto') > -1) {
    infOrigen = 'contacto';
    if (/comprar/.test(mot)) inf = 'Venta';
    else if (/propiedad para alquilar|administr/.test(mot)) inf = 'Administración';
    else if (/alquilar/.test(mot)) inf = 'Alquiler';
    else if (/vender|tasar/.test(mot)) inf = 'Captación';
    else if (/visita/.test(mot)) inf = 'Visita';
    else inf = 'Consulta general';
  } else if (low.indexOf('aviso de propiedades') === 0 || org.indexOf('aviso sin resultados') > -1) {
    infOrigen = 'catalogo_alerta'; inf = 'Alerta';
  } else if (low.indexOf('administracion de alquileres') > -1 || org.indexOf('administracion de alquileres') > -1) {
    infOrigen = 'administracion'; inf = 'Administración';
  } else if (/\bnina\b/.test(low) || org.indexOf('nina') > -1) {
    infOrigen = 'nina'; inf = 'Consulta general';
  } else if (low.indexOf('visita') > -1) {
    infOrigen = org.indexOf('portal') > -1 ? 'catalogo_visita' : 'perfil_visita'; inf = 'Visita';
  } else if (low.indexOf('captaci') > -1 || low.indexOf('tasaci') > -1) {
    inf = low.indexOf('captaci') > -1 ? 'Captación' : 'Tasación';
    infOrigen = (low.indexOf('nueva solicitud de tasacion') === 0) ? 'perfil_tasacion' : (org.indexOf('landing') > -1 ? 'landing_captacion' : 'portada_tasacion');
  } else {
    inf = 'Consulta general'; infOrigen = 'otro';
  }
  if (!categoria) categoria = inf;
  if (!origen) origen = infOrigen || 'otro';

  var propiedadTxt = datos['Propiedad o local'] || datos['Propiedad'] || datos['Propiedad consultada'] || '';
  var quiere = sinAcentos_(datos['Quiere'] || '');
  var operacion = OPERACIONES.indexOf(d.operacion) > -1 ? d.operacion : '';
  if (!operacion) {
    if (/vender/.test(quiere)) operacion = 'Venta';
    else if (/alquilar/.test(quiere)) operacion = 'Alquiler';
    else if (categoria === 'Venta') operacion = 'Venta';
    else if (categoria === 'Alquiler' || categoria === 'Administración') operacion = 'Alquiler';
    else if (categoria === 'Alerta') operacion = operacionDe_(datos['Búsqueda'] || '');
    else if (categoria === 'Captación' && /vender/.test(mot)) operacion = 'Venta';
    else operacion = operacionDe_(propiedadTxt + ' ' + (datos['Link del aviso'] || ''));
  }

  var cliente = clienteDe_(d.cliente);
  if (!cliente) {
    if (categoria === 'Tasación' || categoria === 'Captación' || categoria === 'Administración') cliente = 'Propietario';
    else if (categoria === 'Venta') cliente = 'Comprador';
    else if (categoria === 'Alquiler') cliente = 'Inquilino';
    else cliente = operacion === 'Venta' ? 'Comprador' : (operacion === 'Alquiler' ? 'Inquilino' : 'Sin definir');
  }

  var barrio = texto_(d.barrio, 60) || dato_(datos, ['Barrio', 'Zona', 'Zona de interés']);
  if (barrio && !CONFIG.barrios.some(function (b) { return sinAcentos_(b) === sinAcentos_(barrio); })) {
    var enZona = barrioDe_([barrio]); barrio = enZona || barrio;
  } else if (barrio) {
    barrio = CONFIG.barrios.filter(function (b) { return sinAcentos_(b) === sinAcentos_(barrio); })[0];
  }
  if (!barrio) barrio = barrioDe_([propiedadTxt, datos['Dirección'] || '', datos['Búsqueda'] || '', datos['Mensaje'] || '', asunto, d.pagina || '', d.origen || '']);

  return {categoria: categoria, cliente: cliente, origen: origen, operacion: operacion, barrio: barrio, motivo: texto_(d.motivo, 80) || texto_(datos['Motivo'], 80)};
}

var DATOS_NO_FIRMAN = ['Canal', 'Origen', 'Consentimiento', 'Aceptó el aviso de privacidad', 'Celular', 'Teléfono', 'Telefono', 'WhatsApp', 'Email', 'E-mail', 'Mail', 'Correo', 'Correo electrónico'];   // el contacto ya entra normalizado en la huella
// Firma del contenido del pedido: no cuenta de qué botón vino (Enviar o WhatsApp) ni la casilla de privacidad.
function firmaDatos_(datos) {
  var ks = Object.keys(datos).filter(function (k) { return DATOS_NO_FIRMAN.indexOf(k) < 0; }).sort();
  return sha_(ks.map(function (k) { return sinAcentos_(k) + '=' + sinAcentos_(datos[k]).replace(/\s+/g, ' ').trim(); }).join('|'));
}
function firmaHorarios_(visitas) {
  if (!visitas || !visitas.length) return '';
  return visitas.slice(0, 6).map(function (v) { return String(v && v.inicio) + '>' + String(v && v.fin); }).sort().join(';');
}
function esPrueba_(nombre) {
  var n = String(nombre || '').trim().toUpperCase();
  return CONFIG.prefijosPrueba.some(function (p) { return n.indexOf(p) === 0; });
}

// Convierte el cuerpo recibido en un pedido normalizado (sin guardarlo).
function normalizar_(d) {
  var asunto = texto_(d.asunto, 200) || 'Pedido desde la página';
  var datos = {};
  if (d.datos && typeof d.datos === 'object') {
    Object.keys(d.datos).slice(0, 40).forEach(function (k) { datos[texto_(k, 80)] = texto_(d.datos[k], 4000); });
  }
  var asesor = texto_(d.asesor, 40).toLowerCase();
  if (!CONFIG.asesores[asesor]) asesor = CONFIG.asesorPorDefecto;

  var nombre = texto_(datos['Nombre'] || datos['Nombre y apellido'] || d.nombre || '', 120);
  var celular = texto_(datos['Celular'] || datos['Teléfono'] || datos['Telefono'] || datos['WhatsApp'] || d.celular || '', 40);
  var email = texto_(dato_(datos, ['Email', 'E-mail', 'Mail', 'Correo', 'Correo electrónico']) || d.email || '', 120).toLowerCase();
  if (email && !mailValido_(email)) email = '';
  var propiedad = texto_(datos['Propiedad o local'] || datos['Propiedad'] || datos['Dirección'] || datos['Direccion'] || datos['Propiedad consultada'] || d.propiedad || '', 300);
  var visitas = (d.visitas && d.visitas.length) ? d.visitas.slice(0, 6) : [];
  var cl = clasificar_(d, datos, asunto, asesor);
  var ref = String(d.ref || '').replace(/[^A-Za-z0-9_\-]/g, '').slice(0, 64);
  if (ref.length < 8) ref = '';
  var clave = claveContacto_(celular, email);
  var huella = clave ? sha_([clave, cl.categoria, firmaDatos_(datos), firmaHorarios_(visitas)].join('|')).slice(0, 20) : '';
  return {
    asunto: asunto, datos: datos, asesor: asesor, nombre: nombre, celular: celular, email: email, propiedad: propiedad, visitas: visitas,
    categoria: cl.categoria, cliente: cl.cliente, origen: cl.origen, operacion: cl.operacion, barrio: cl.barrio, motivo: cl.motivo,
    ref: ref, huella: huella, clave: clave, prueba: esPrueba_(nombre),
    vacio: !Object.keys(datos).length && !nombre && !celular && !email && !d.asunto
  };
}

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

// ===================== AGENDA (Google Calendar de cada asesor) =====================
// paraCrear: en modo prueba los eventos solo se crean en CONFIG.calendariosPrueba (leer la agenda real es solo lectura y está permitido).
function calendario_(asesor, paraCrear) {
  var mapa = (paraCrear && !enProduccion_()) ? CONFIG.calendariosPrueba : CONFIG.calendarios;
  var nombre = mapa && mapa[asesor];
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
    var cal = calendario_(asesor, true);
    if (!cal) {
      if (enProduccion_()) return 0;
      // Modo prueba sin calendario de prueba: no se crea nada, solo se cuenta cuántos horarios válidos habría.
      var ya = Date.now(), simulados = 0;
      visitas.slice(0, 6).forEach(function (v) {
        var i = new Date(v && v.inicio), f = new Date(v && v.fin);
        if (!isNaN(i) && !isNaN(f) && f > i && f - i <= 2 * 3600000 && i.getTime() >= ya - 3600000 && i.getTime() <= ya + 60 * 86400000) simulados++;
      });
      return simulados;
    }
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

// ===================== CLAVES Y SESIONES (sin cambios respecto del panel anterior) =====================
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

// ===================== CUENTAS Y ACCESOS (sin cambios respecto del panel anterior) =====================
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

// ===================== INSTALACIÓN (se ejecuta una vez desde el editor) =====================
/**
 * Crea la planilla (con la hoja Pedidos y la hoja Historial), genera una clave para cada usuario que no tenga y las muestra
 * en el registro de ejecución. Anotalas y entregá cada una a su dueño; después cada persona la cambia desde el panel.
 */
function configurarInicial() {
  hoja_(); hojaHist_();
  var ss = planilla_();
  var lineas = [];
  Object.keys(CONFIG.asesores).forEach(function (u) {
    if (!props_().getProperty('PW_' + u)) {
      var k = claveNueva_(); fijarClave_(u, k);
      lineas.push('Usuario: ' + u + '   Clave: ' + k);
    } else { lineas.push('Usuario: ' + u + '   (ya tenía clave, no se modificó)'); }
  });
  Logger.log('Modo: ' + CONFIG.modo + (enProduccion_() ? '  (PRODUCCIÓN: se envían mails de verdad)' : '  (PRUEBA: no se envía ningún mail real)'));
  Logger.log('Planilla de pedidos: ' + ss.getUrl());
  Logger.log(lineas.join('\n'));
  Logger.log('Cuando publiques la aplicación web, el panel es su dirección /exec. Para los reintentos automáticos ejecutá instalarReintentos().');
}

// Manda un aviso de prueba a cada asesor (en modo prueba queda simulado, o va a CONFIG.mailPrueba).
function probarMail() {
  Object.keys(CONFIG.asesores).forEach(function (a) {
    var r = enviarAviso_({id: 'PRUEBA', asesor: a, categoria: 'Prueba', cliente: '', origen: 'otro', barrio: '', propiedad: '', nombre: 'Prueba', celular: '11 0000-0000', email: '',
      datos: {'Nota': 'Este es un mail de prueba del panel.'}, repetidoDe: '', prueba: false});
    Logger.log(a + ': ' + r.estado + (r.error ? ' · ' + r.error : ''));
  });
}

/**
 * Prueba integral con datos ficticios. SOLO funciona en modo prueba. Manda pedidos de ejemplo por el mismo camino que las páginas
 * y escribe en el registro qué pasó con cada uno (guardado, número, duplicados, avisos).
 */
function autopruebaPanel() {
  if (enProduccion_()) { Logger.log('Esta prueba solo corre en modo prueba (CONFIG.modo). No se hizo nada.'); return; }
  var envia = function (o) { var r = JSON.parse(doPost({postData: {contents: JSON.stringify(o)}}).getContent()); return r; };
  var base = {asunto: 'Nueva solicitud de visita - TEST PANEL Ana', asesor: 'yesica',
    datos: {'Propiedad o local': 'Departamento · Av. Cabildo 1000 · Belgrano (alquiler, $ 900.000)', 'Nombre': 'TEST PANEL Ana', 'Celular': '11 5555-0001', 'Email': 'ana.prueba@example.com', 'Canal': 'Botón Enviar solicitud'}};
  var a = envia(base); Logger.log('1) Pedido nuevo: ok=' + a.ok + ' número=' + a.id + ' duplicado=' + a.duplicado + ' aviso=' + a.aviso + ' confirmación=' + a.confirmacion);
  var b = envia(base); Logger.log('2) Mismo pedido otra vez: ok=' + b.ok + ' número=' + b.id + ' duplicado=' + b.duplicado + '  (tiene que ser el mismo número y duplicado=true)');
  var o2 = JSON.parse(JSON.stringify(base)); o2.datos['Propiedad o local'] = 'Departamento · Av. Libertador 500 · Belgrano (alquiler, $ 800.000)';
  var c = envia(o2); Logger.log('3) Misma persona, OTRA propiedad: ok=' + c.ok + ' número=' + c.id + ' duplicado=' + c.duplicado + ' mismo contacto que=' + c.repetidoDe + '  (tiene que ser un número nuevo)');
  var d = envia({asunto: 'Contacto web: Quiero comprar · TEST PANEL Luis', asesor: 'ariel', datos: {'Motivo': 'Quiero comprar', 'Nombre': 'TEST PANEL Luis', 'Celular': '11 5555-0002', 'Zona': 'Colegiales', 'Mensaje': 'Busco 3 ambientes'}});
  Logger.log('4) Contacto comprar: categoría=' + d.categoria + ' (tiene que ser Venta)');
  var e = envia({asunto: 'Aviso de propiedades (portal) - TEST PANEL Eva', asesor: 'ariel', datos: {'Nombre': 'TEST PANEL Eva', 'Celular': '11 5555-0003', 'Búsqueda': 'Alquiler · Departamento · Núñez', 'Origen': 'Portal de propiedades · aviso sin resultados'}});
  Logger.log('5) Alerta: categoría=' + e.categoria + ' (tiene que ser Alerta)');
  Logger.log('Listo. Mirá la hoja Pedidos y la hoja Historial de la planilla de pruebas. Los pedidos "TEST PANEL" no mandan mails.');
}

// ===================== IMPORTACIÓN DEL HISTORIAL DEL SISTEMA ANTERIOR DE MAGALI =====================
/**
 * Copia a la hoja Pedidos los pedidos que guardó el sistema anterior de Magali. NO modifica ni borra nada de la planilla anterior
 * (solo la lee), NO manda ningún mail y se puede ejecutar más de una vez sin duplicar (cada fila importada lleva su propia marca).
 *
 * Primero ejecutarla en simulación: importarHistoricoMagali('ID_DE_LA_PLANILLA_ANTERIOR') muestra qué columnas reconoció y
 * cuántas filas importaría, sin escribir nada. Para importar de verdad: importarHistoricoMagali('ID', false).
 */
function importarHistoricoMagali(idPlanilla, simular) {
  simular = simular !== false;
  var origen = SpreadsheetApp.openById(String(idPlanilla));
  var res = {simulacion: simular, hojas: [], leidas: 0, nuevas: 0, yaImportadas: 0, sinDatos: 0};
  var h = hoja_(), existentes = {};
  ultimasFilas_(h, 100000).forEach(function (r) { var rf = String(r.v[C.ref]); if (rf.indexOf('HIST-MAGALI-') === 0) existentes[rf] = true; });
  var marca = String(idPlanilla).slice(0, 6), filasNuevas = [];
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    origen.getSheets().forEach(function (sh) {
      var n = sh.getLastRow(), m = sh.getLastColumn(), info = {hoja: sh.getName(), filas: Math.max(0, n - 1), columnasReconocidas: []};
      if (n < 2 || m < 1) { res.hojas.push(info); return; }
      var vals = sh.getRange(1, 1, n, m).getValues(), enc = vals[0].map(function (x) { return sinAcentos_(x); });
      var idx = function (re) { for (var i = 0; i < enc.length; i++) if (re.test(enc[i])) return i; return -1; };
      var col = {fecha: idx(/fecha|marca temporal|timestamp/), nombre: idx(/^nombre/), celular: idx(/celular|telefono|whatsapp|^tel/), email: idx(/mail|correo/),
        asunto: idx(/asunto|motivo|tipo/), propiedad: idx(/propiedad|direccion/), estado: idx(/^estado/), nota: idx(/nota|comentario|observ/)};
      Object.keys(col).forEach(function (k) { if (col[k] > -1) info.columnasReconocidas.push(k); });
      for (var r = 1; r < n; r++) {
        var f = vals[r];
        if (f.every(function (x) { return String(x).trim() === ''; })) { res.sinDatos++; continue; }
        res.leidas++;
        var ref = 'HIST-MAGALI-' + marca + '-' + sinAcentos_(sh.getName()).replace(/[^a-z0-9]/g, '').slice(0, 8) + '-' + (r + 1);
        if (existentes[ref]) { res.yaImportadas++; continue; }
        res.nuevas++;
        if (simular) continue;
        var datos = {};
        enc.forEach(function (nombreCol, i) { if (String(f[i]).trim() !== '') datos[texto_(vals[0][i], 80) || 'Columna ' + (i + 1)] = texto_(f[i] instanceof Date ? fechaTexto_(f[i]) : f[i], 4000); });
        var asunto = col.asunto > -1 ? texto_(f[col.asunto], 200) : 'Pedido del sistema anterior de Magali';
        var cl = clasificar_({}, datos, asunto, 'magali');
        var estado = col.estado > -1 && ESTADOS.indexOf(texto_(f[col.estado], 40)) > -1 ? texto_(f[col.estado], 40) : CONFIG.importacion.estadoHistorico;
        var fecha = col.fecha > -1 && String(f[col.fecha]).trim() ? fechaTexto_(f[col.fecha]) : ahora_();
        var fila = new Array(COLUMNAS.length); for (var z = 0; z < fila.length; z++) fila[z] = '';
        fila[C.id] = 'MG-' + ('00000' + siguienteHist_()).slice(-5); fila[C.fecha] = fecha; fila[C.asesor] = 'magali'; fila[C.tipo] = cl.categoria;
        fila[C.nombre] = col.nombre > -1 ? texto_(f[col.nombre], 120) : ''; fila[C.celular] = col.celular > -1 ? texto_(f[col.celular], 40) : '';
        fila[C.propiedad] = col.propiedad > -1 ? texto_(f[col.propiedad], 300) : ''; fila[C.asunto] = asunto; fila[C.datos] = JSON.stringify(datos);
        fila[C.estado] = estado; fila[C.nota] = (col.nota > -1 ? texto_(f[col.nota], 1900) + ' · ' : '') + 'Importado del sistema anterior de Magali.';
        fila[C.actualizado] = ahora_(); fila[C.origen] = 'historico_magali'; fila[C.cliente] = cl.cliente; fila[C.barrio] = cl.barrio; fila[C.operacion] = cl.operacion;
        fila[C.email] = col.email > -1 ? texto_(f[col.email], 120).toLowerCase() : ''; fila[C.ref] = ref; fila[C.aviso] = 'Omitido: histórico'; fila[C.conf] = 'Omitida: histórico';
        fila[C.avisoInt] = 0; fila[C.confInt] = 0; fila[C.version] = 'historico';
        filasNuevas.push(fila);
      }
      res.hojas.push(info);
    });
    if (!simular && filasNuevas.length) {
      var antes = h.getLastRow();
      h.getRange(antes + 1, 1, filasNuevas.length, COLUMNAS.length).setValues(filasNuevas);
      SpreadsheetApp.flush();
      if (h.getLastRow() !== antes + filasNuevas.length) { res.error = 'no se pudo comprobar la importación'; res.nuevas = 0; }
      else filasNuevas.forEach(function (f) { hist_(f[C.id], 'sistema', 'Importado del sistema anterior de Magali', f[C.ref]); });
    }
  } finally { lock.releaseLock(); }
  Logger.log(JSON.stringify(res));
  return res;
}
function siguienteHist_() {
  var k = 'SEQ_MG', n = (Number(props_().getProperty(k)) || 0) + 1;
  props_().setProperty(k, String(n));
  return n;
}
