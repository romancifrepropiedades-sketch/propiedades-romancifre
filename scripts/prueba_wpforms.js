/* Ensayo del formulario 5 de WPForms con el fragmento de roman-cifre-admin y el clasificador real (sin WordPress, sin red).
   Uso: node scripts/prueba_wpforms.js <roman-cifre-admin> */
'use strict';
const { execFileSync } = require('child_process'), path = require('path'), { pathToFileURL } = require('url');
const ADMIN = path.resolve(process.argv[2]), SISTEMA = 'https://roman-cifre-admin.pages.dev/api/publico';
let ok = 0, mal = 0; const check = (c, n, d) => { c ? ok++ : mal++; console.log((c ? '  ✔ ' : '  ✘ ') + n + (c || !d ? '' : ' → ' + d)); };
(async () => {
  const out = JSON.parse(execFileSync('php', [path.join(__dirname, 'prueba_wpforms.php'), path.join(ADMIN, 'integraciones/wpforms-al-panel.php'), SISTEMA], { encoding: 'utf8' }));
  const { classify } = await import(pathToFileURL(path.join(ADMIN, 'server/clasificar.js')).href);
  const o = out.ok, b = o.cuerpo;
  console.log('WPForms n.º 5 (tasaciones por barrio) → sistema');
  check(o.url === SISTEMA, 'manda a la dirección del sistema', o.url);
  check(/^text\/plain/.test((o.cabeceras || {})['Content-Type'] || ''), 'como texto plano, igual que las páginas');
  check(/^[A-Za-z0-9-]{8,64}$/.test(b.envio || ''), 'con identificador de envío válido para el sistema (no duplica al reintentar)', b.envio);
  check(b.asesor === 'ariel' && /^Tasación - /.test(b.asunto), 'asunto «Tasación - …» y asesor', b.asunto + ' / ' + b.asesor);
  check(b.datos.Nombre === 'PRUEBA Ana Pérez' && b.datos.Celular === '1155550000' && b.datos.Mail === 'prueba@example.com', 'nombre, celular y mail van con los nombres que el sistema espera', JSON.stringify(Object.keys(b.datos)));
  const c = classify(b.asunto, b.datos, ['Belgrano']);
  check(c.form === 'wpforms-barrio' && c.type === 'Tasación' && c.email === 'prueba@example.com' && c.location === 'Belgrano', 'el clasificador del sistema lo reconoce: formulario ' + c.form + ', tipo ' + c.type + ', zona ' + c.location, JSON.stringify(c));
  check(o.estado === 'entregado' && !o.tiene_pedido_guardado, 'con respuesta ok del sistema queda «entregado» y no conserva datos personales en WordPress', o.estado);
  const r = out.rechazo; check(r.estado !== 'entregado', 'si el sistema rechaza el pedido NO se da por entregado', r.estado);
  const k = out.caido;
  check(k.estado === 'pendiente' && k.reintento_agendado === 1 && k.tiene_pedido_guardado, 'si el sistema está caído queda pendiente, guardado en WordPress y con reintento agendado del lado del servidor (no depende del cliente)', JSON.stringify(k));
  console.log('\nResultado: ' + ok + ' correctas, ' + mal + ' con falla'); if (mal) process.exit(1);
})().catch(e => { console.error(e); process.exit(1); });
