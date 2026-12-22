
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
