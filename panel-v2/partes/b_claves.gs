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
