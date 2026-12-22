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
