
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
