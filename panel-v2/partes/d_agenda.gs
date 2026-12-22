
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
