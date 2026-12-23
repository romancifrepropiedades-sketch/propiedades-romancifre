/* Prueba de las páginas conectadas al sistema integral. Datos ficticios (marcados PRUEBA); no sale nada a internet:
   el sistema se SIMULA con el contrato de /api/publico y todo lo demás se bloquea.
   Uso: NODE_PATH=$(npm root -g) node scripts/prueba_conexion.js <propiedades-romancifre> <magali-romancifre> <yesica-romancifre> [<roman-cifre-admin>]
   Si se indica la carpeta de roman-cifre-admin, cada asunto enviado se pasa por el clasificador REAL del sistema. */
'use strict';
const fs = require('fs'), path = require('path'), http = require('http'), vm = require('vm'), { pathToFileURL } = require('url');
const { chromium } = require('playwright');
const [P, M, Y, ADMIN] = process.argv.slice(2).map(p => p && path.resolve(p));
const SISTEMA = 'https://roman-cifre-admin.pages.dev/api/publico', GH = 'https://romancifrepropiedades-sketch.github.io';
const PAGINAS = [
  ['portal', P, 'index.html', '/propiedades-romancifre/'], ['tasacion', P, 'tasacion/index.html', '/propiedades-romancifre/tasacion/'],
  ['condiciones', P, 'condiciones/widget.html', '/propiedades-romancifre/condiciones/widget.html'], ['administracion', P, 'administracion/widget.html', '/propiedades-romancifre/administracion/widget.html'],
  ['contacto', P, 'contacto/widget.html', '/propiedades-romancifre/contacto/widget.html'],
  ['ariel', P, 'ariel/index.html', '/propiedades-romancifre/ariel/'], ['milagros', P, 'milagros/index.html', '/propiedades-romancifre/milagros/'],
  ['magali', M, 'index.html', '/magali-romancifre/'], ['yesica', Y, 'index.html', '/yesica-romancifre/']];
const RAICES = { 'propiedades-romancifre': P, 'magali-romancifre': M, 'yesica-romancifre': Y };
let ok = 0, mal = 0; const fallas = [], asuntos = [];
const check = (cond, nombre, detalle) => { if (cond) ok++; else { mal++; fallas.push(nombre + (detalle ? ' → ' + detalle : '')); } console.log((cond ? '  ✔ ' : '  ✘ ') + nombre + (cond || !detalle ? '' : ' → ' + detalle)); };
const titulo = (t) => console.log('\n' + t);

/* ---------- 1. Revisión de los archivos ---------- */
titulo('1. Archivos');
for (const [n, raiz, f] of PAGINAS) {
  const t = fs.readFileSync(path.join(raiz, f), 'utf8');
  check(!/script\.google\.com\/macros/.test(t), n + ': ya no apunta a Google');
  check((t.match(/<!-- rcp-respaldo-envio -->/g) || []).length === 1, n + ': respaldo de envíos incluido una sola vez');
  check(t.includes("var SISTEMA = '" + SISTEMA + "'"), n + ': el respaldo usa la dirección del sistema');
  check(t.includes("MAIL = ''"), n + ': copia por correo apagada');
  const scripts = [...t.matchAll(/<script(?![^>]*\b(?:src=|type="application\/ld\+json")[^>]*>)[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1]);
  let errores = 0; scripts.forEach(s => { try { new vm.Script(s); } catch (e) { errores++; } });
  check(errores === 0, n + ': los ' + scripts.length + ' scripts incluidos tienen sintaxis válida');
}
for (const [repo, raiz] of Object.entries(RAICES)) {
  const sw = path.join(raiz, 'rcp-respaldo-sw.js');
  check(fs.existsSync(sw) && fs.readFileSync(sw, 'utf8') === fs.readFileSync(path.join(P, 'scripts/rcp-respaldo-sw.js'), 'utf8'), repo + ': service worker de reenvío en la raíz, igual al original');
}

/* ---------- servidor local de las tres carpetas ---------- */
const MIME = { '.html': 'text/html; charset=utf-8', '.json': 'application/json', '.js': 'text/javascript', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp' };
const archivo = (u) => {   // u = ruta que empieza con /<repositorio>/
  const k = u.split('/')[1]; if (!RAICES[k]) return null;
  let f = path.join(RAICES[k], decodeURIComponent(u.split('?')[0]).slice(k.length + 1));
  if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
  return fs.existsSync(f) ? f : null;
};
const servidor = http.createServer((req, res) => {
  const f = archivo(req.url);
  if (!f) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream', 'Service-Worker-Allowed': '/' }); res.end(fs.readFileSync(f));
});

/* ---------- sistema simulado ---------- */
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,OPTIONS' };
function simulado() {
  const s = { posts: [], gets: [], otros: [], modo: 'ok', vistos: new Set(), ocupados: [] };
  s.instalar = async (ctx) => {
    await ctx.route('**/*', async (route) => {
      const r = route.request(), u = r.url();
      if (u.startsWith('http://127.0.0.1:')) return route.continue();
      if (u.startsWith(GH + '/')) {   // las páginas piden los listados de propiedades a GitHub Pages: se sirven desde las carpetas locales
        const f = archivo(u.slice(GH.length));
        return f ? route.fulfill({ status: 200, headers: { ...CORS, 'content-type': MIME[path.extname(f)] || 'application/octet-stream' }, body: fs.readFileSync(f) }) : route.fulfill({ status: 404, headers: CORS, body: '' });
      }
      if (u.startsWith(SISTEMA)) {
        if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
        if (r.method() === 'POST') {
          let d = {}; try { d = JSON.parse(r.postData()); } catch (e) {}
          s.posts.push(d);
          if (s.modo === 'caido') return route.fulfill({ status: 503, headers: CORS, body: 'no disponible' });
          if (s.modo === 'lento') return new Promise(() => {});   // nunca contesta
          if (s.modo === 'demasiados') return route.fulfill({ status: 200, headers: { ...CORS, 'content-type': 'application/json' }, body: JSON.stringify({ ok: false, error: 'demasiados pedidos, reintentá en unos minutos' }) });
          if (s.modo === 'ocupado') return route.fulfill({ status: 200, headers: { ...CORS, 'content-type': 'application/json' }, body: JSON.stringify({ ok: false, error: 'Ese horario se acaba de ocupar. Elegí otro, por favor.' }) });
          const dup = s.vistos.has(d.envio); s.vistos.add(d.envio);
          return route.fulfill({ status: 200, headers: { ...CORS, 'content-type': 'application/json' }, body: JSON.stringify({ ok: true, id: 'sim-' + s.vistos.size, duplicado: dup, mail: true, eventos: (d.visitas || []).length }) });
        }
        s.gets.push(u);
        return route.fulfill({ status: 200, headers: { ...CORS, 'content-type': 'application/json' }, body: JSON.stringify({ ok: true, ocupados: s.ocupados }) });
      }
      s.otros.push(u.slice(0, 90));
      return route.abort();
    });
  };
  return s;
}
async function nueva(browser, sim, opts) { const ctx = await browser.newContext({ viewport: { width: 1100, height: 900 }, ...(opts || {}) }); await sim.instalar(ctx); const pg = await ctx.newPage(); pg.errores = []; pg.on('pageerror', e => pg.errores.push(String(e).slice(0, 110))); return [ctx, pg]; }
const url = (p) => 'http://127.0.0.1:' + servidor.address().port + p;
const DATOS = { Nombre: 'PRUEBA Conexión', Celular: '11 5555 0000', Origen: 'prueba automática' };
const ultimo = (sim) => sim.posts[sim.posts.length - 1] || {};
const sinMapa = (errs) => errs.filter(e => !/\bL is not defined|leaflet|maplibre/i.test(e));
const esperarHasta = async (fn, ms = 6000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return true; await new Promise(r => setTimeout(r, 100)); } return false; };
const unaVisita = (v) => v && v.length === 1 && Date.parse(v[0].fin) - Date.parse(v[0].inicio) > 0 && Date.parse(v[0].fin) - Date.parse(v[0].inicio) <= 2 * 3600000 && !isNaN(Date.parse(v[0].inicio));
const proximoDia = () => { const d = new Date(); do { d.setDate(d.getDate() + 1); } while (d.getDay() === 0 || (d >= new Date('2026-12-24') && d <= new Date('2027-01-03'))); return d.toISOString().slice(0, 10); };

(async () => {
  await new Promise(r => servidor.listen(0, '127.0.0.1', r));
  const browser = await chromium.launch({ args: ['--host-resolver-rules=MAP gestion.romancifre.com.ar ~NOTFOUND, MAP roman-cifre-admin.pages.dev ~NOTFOUND, MAP gestion.romancifre.com.ar ~NOTFOUND'] });   // por seguridad, nada de lo que escape de las simulaciones llega a internet

  /* ---------- 2. Un solo envío por pedido (chat Nina de cada página y función rcEnviar) ---------- */
  titulo('2. Un solo envío, al sistema');
  for (const [n, , , ruta] of PAGINAS.filter(p => ['ariel', 'milagros', 'yesica', 'magali', 'tasacion'].includes(p[0]))) {
    const sim = simulado(), [ctx, pg] = await nueva(browser, sim);
    await pg.goto(url(ruta), { waitUntil: 'domcontentloaded' }); await pg.waitForTimeout(900);
    const r = await pg.evaluate((d) => window.rcEnviar('Consulta desde Nina: PRUEBA test', d), DATOS);
    await pg.waitForTimeout(300);
    check(r && r.ok === true, n + ': el envío se da por bueno solo si el sistema respondió ok', JSON.stringify(r));
    check(sim.posts.length === 1, n + ': un solo pedido enviado (antes iba a dos lugares en Magali y Tasación)', 'envíos: ' + sim.posts.length);
    const d = ultimo(sim);
    check(/^web-/.test(d.envio || '') && !!d.fecha && d.datos && d.datos.Nombre === DATOS.Nombre && !!d.asesor && !!d.asunto, n + ': lleva identificador de envío, fecha, asunto, asesor y datos', JSON.stringify(Object.keys(d)));
    check(sim.otros.every(u => !/script\.google/.test(u)), n + ': no intentó hablar con Google');
    check(pg.errores.length === 0, n + ': sin errores de página', pg.errores.join(' | '));
    asuntos.push([n + ' (Nina de la página)', d.asunto, d.datos, d.asesor]);
    await ctx.close();
  }

  /* ---------- 3. Portal: solicitud de visita con día y horario ---------- */
  titulo('3. Portal de propiedades: visita con día y horario');
  {
    const sim = simulado(), [ctx, pg] = await nueva(browser, sim);
    await pg.goto(url('/propiedades-romancifre/'), { waitUntil: 'domcontentloaded' });
    await esperarHasta(() => pg.evaluate(() => document.querySelectorAll('article.card').length > 0));
    const ids = await pg.$$eval('article.card', els => els.map(e => e.dataset.id));
    check(ids.length > 0, 'portal: carga el listado de propiedades de las páginas de los asesores', 'propiedades: ' + ids.length);
    // un aviso de cada asesor: se abre cada ficha hasta ver a todos
    const porAsesor = {};
    for (let i = 0; i < Math.min(ids.length, 30) && Object.keys(porAsesor).length < 3; i++) {
      await pg.goto(url('/propiedades-romancifre/?k=' + i + '#aviso=' + ids[i]), { waitUntil: 'domcontentloaded' });
      if (!(await esperarHasta(() => pg.$('#v-n').then(Boolean), 3000))) continue;
      const nombre = (await pg.$eval('.side .adv b', e => e.textContent)).trim().toLowerCase();
      if (!porAsesor[nombre]) porAsesor[nombre] = ids[i];
    }
    const asesores = Object.keys(porAsesor);
    check(asesores.length >= 2, 'portal: se abren fichas de varios asesores', asesores.join(','));
    const dia = proximoDia();
    for (const as of asesores) {
      sim.posts.length = 0; sim.vistos.clear();
      await pg.goto(url('/propiedades-romancifre/?a=' + as + '#aviso=' + porAsesor[as]), { waitUntil: 'domcontentloaded' });
      await pg.waitForSelector('#v-n', { timeout: 5000 });
      await pg.fill('#v-n', 'PRUEBA Portal ' + as); await pg.fill('#v-t', '11 5555 0002'); await pg.fill('#v-d', dia);
      await pg.selectOption('#v-f', { label: 'Mañana (10 a 12)' }); await pg.check('#v-ok');
      await pg.click('form:has(#v-n) button[type=submit]'); await pg.waitForTimeout(800);
      const d = ultimo(sim), msg = await pg.$eval('form:has(#v-n) .msg', e => e.textContent).catch(() => '');
      check(sim.posts.length === 1, 'portal (' + as + '): un solo envío al sistema', 'envíos: ' + sim.posts.length);
      check(d.asesor === as && /^Nueva solicitud de visita \(portal\)/.test(d.asunto || ''), 'portal (' + as + '): asunto y asesor correctos', (d.asunto || '') + ' / ' + d.asesor);
      check(unaVisita(d.visitas) && d.visitas[0].inicio === dia + 'T10:00:00-03:00' && d.visitas[0].fin === dia + 'T12:00:00-03:00', 'portal (' + as + '): el horario viaja en «visitas» (2 h, hora de Argentina)', JSON.stringify(d.visitas));
      check(/✓ Solicitud enviada/.test(msg), 'portal (' + as + '): confirma al visitante solo con la respuesta ok del sistema', msg.slice(0, 80));
      if (as === asesores[0]) asuntos.push(['portal (visita)', d.asunto, d.datos, d.asesor]);
    }
    // el sistema rechaza el horario (ocupado): la persona ve el motivo y puede elegir otro
    sim.posts.length = 0; sim.vistos.clear(); sim.modo = 'ocupado';
    await pg.goto(url('/propiedades-romancifre/?o=1#aviso=' + porAsesor[asesores[0]]), { waitUntil: 'domcontentloaded' });
    await pg.waitForSelector('#v-n');
    await pg.fill('#v-n', 'PRUEBA Ocupado'); await pg.fill('#v-t', '11 5555 0003'); await pg.fill('#v-d', dia);
    await pg.selectOption('#v-f', { label: 'Tarde (16 a 18)' }); await pg.check('#v-ok'); await pg.click('form:has(#v-n) button[type=submit]'); await pg.waitForTimeout(800);
    const m2 = await pg.$eval('form:has(#v-n) .msg', e => e.textContent).catch(() => '');
    check(sim.posts.length === 1 && !/✓ Solicitud enviada/.test(m2), 'portal: horario ocupado → no dice «enviada» y no reintenta (el rechazo del sistema es una respuesta, no una falla)', m2.slice(0, 100));
    check(((await pg.evaluate(() => JSON.parse(localStorage.getItem('rcp_cola') || '[]'))).length === 0), 'portal: un rechazo del sistema no queda en la cola de reintentos');
    check(sinMapa(pg.errores).length === 0, 'portal: sin errores de página', sinMapa(pg.errores).join(' | '));
    await ctx.close();
  }

  /* ---------- 4. Nina (chat de Condiciones) ---------- */
  titulo('4. Nina (chat de la página de Condiciones)');
  {
    const sim = simulado(), [ctx, pg] = await nueva(browser, sim);
    await pg.goto(url('/propiedades-romancifre/condiciones/widget.html'), { waitUntil: 'domcontentloaded' }); await pg.waitForTimeout(900);
    await pg.click('#fab'); await pg.waitForTimeout(400);
    await pg.fill('#nina-in', 'zzzz qqqq xxxx'); await pg.press('#nina-in', 'Enter'); await pg.waitForTimeout(900);
    const boton = pg.locator('#nina button, #nina a').filter({ hasText: /equipo me contacte|que me contacte|contacte el equipo|hablar con el equipo/i }).first();
    check(await boton.count() > 0, 'Nina: ofrece «que el equipo me contacte»');
    if (await boton.count()) {
      await boton.click(); await pg.waitForTimeout(600);
      await pg.fill('.nina-lead [name=n]', 'PRUEBA Nina'); await pg.fill('.nina-lead [name=c]', '11 5555 0004');
      await pg.click('.nina-lead [name=ok]'); await pg.click('.lead-go'); await pg.waitForTimeout(900);
      const d = ultimo(sim), txt = await pg.$eval('#nina-msgs', e => e.textContent);
      check(sim.posts.length === 1 && /^Consulta desde Nina/.test(d.asunto || '') && d.asesor === 'ariel' && d.datos['Celular'] === '11 5555 0004', 'Nina: un solo envío con asunto, asesor y celular correctos', JSON.stringify({ n: sim.posts.length, a: d.asunto, as: d.asesor }));
      check(/Recibimos tu consulta/.test(txt), 'Nina: confirma «Recibimos tu consulta» solo después de la respuesta ok');
      check(!!d.datos['Conversación'] && d.datos['Origen'] === 'Nina (página de condiciones)', 'Nina: manda la conversación y el origen');
      asuntos.push(['Nina de Condiciones', d.asunto, d.datos, d.asesor]);
      // con el sistema caído: no dice «recibimos» y ofrece WhatsApp con el mensaje armado
      const sim2 = simulado(); sim2.modo = 'caido';
      const [ctx2, pg2] = await nueva(browser, sim2);
      await pg2.goto(url('/propiedades-romancifre/condiciones/widget.html'), { waitUntil: 'domcontentloaded' }); await pg2.waitForTimeout(700);
      await pg2.click('#fab'); await pg2.fill('#nina-in', 'zzzz qqqq xxxx'); await pg2.press('#nina-in', 'Enter'); await pg2.waitForTimeout(900);
      await pg2.locator('#nina button, #nina a').filter({ hasText: /equipo me contacte|que me contacte|contacte el equipo|hablar con el equipo/i }).first().click(); await pg2.waitForTimeout(500);
      await pg2.fill('.nina-lead [name=n]', 'PRUEBA Caído'); await pg2.fill('.nina-lead [name=c]', '11 5555 0005'); await pg2.click('.nina-lead [name=ok]'); await pg2.click('.lead-go');
      await esperarHasta(() => pg2.$eval('#nina-msgs', e => /No pude enviarlo|Recibimos tu consulta/.test(e.textContent)), 20000);
      const t2 = await pg2.$eval('#nina-msgs', e => e.textContent);
      check(!/Recibimos tu consulta/.test(t2) && /No pude enviarlo/.test(t2), 'Nina con el sistema caído: no dice que recibió la consulta y ofrece WhatsApp', t2.slice(-120));
      check(sim2.posts.length === 3, 'Nina con el sistema caído: probó 3 veces antes de rendirse', 'intentos: ' + sim2.posts.length);
      await ctx2.close();
    }
    check(pg.errores.length === 0, 'Nina: sin errores de página', pg.errores.join(' | '));
    await ctx.close();
  }

  /* ---------- 5. Formularios dentro de WordPress: Administración y Contacto ---------- */
  titulo('5. Formularios de Administración de alquileres y de Contacto (se pegan dentro de WordPress)');
  {
    const sim = simulado(), [ctx, pg] = await nueva(browser, sim);
    await pg.goto(url('/propiedades-romancifre/administracion/widget.html'), { waitUntil: 'domcontentloaded' }); await pg.waitForTimeout(600);
    const f = '#ra-form';
    await pg.fill(f + ' [name=nombre]', 'PRUEBA Administración'); await pg.fill(f + ' [name=celular]', '11 5555 0001');
    await pg.selectOption(f + ' [name=tipo]', { index: 1 }); await pg.selectOption(f + ' [name=zona]', { index: 1 }).catch(() => {});
    await pg.check(f + ' [name=ok]'); await pg.waitForTimeout(3200);   // el formulario espera unos segundos antes de aceptar el envío
    await pg.click(f + ' button[type=submit]'); await pg.waitForTimeout(1200);
    check(sim.posts.length === 1, 'administración: el formulario envía un pedido al sistema', 'envíos: ' + sim.posts.length);
    check(await pg.$eval('.ra-ok', e => !e.hidden).catch(() => false), 'administración: muestra «Recibimos tu consulta» solo después de la respuesta ok');
    asuntos.push(['Administración', ultimo(sim).asunto, ultimo(sim).datos, ultimo(sim).asesor]);
    await ctx.close();

    const sim2 = simulado(), [ctx2, pg2] = await nueva(browser, sim2);
    await pg2.goto(url('/propiedades-romancifre/contacto/widget.html'), { waitUntil: 'domcontentloaded' }); await pg2.waitForTimeout(600);
    const campos = await pg2.$$eval('#rc-ct form [name]', els => els.map(e => e.name + ':' + e.tagName.toLowerCase()));
    check(campos.length >= 4, 'contacto: el formulario tiene sus campos', campos.join(','));
    await pg2.fill('#rc-ct form [name=nombre]', 'PRUEBA Contacto').catch(() => {}); await pg2.fill('#rc-ct form [name=celular]', '11 5555 0006').catch(() => {});
    await pg2.selectOption('#rc-ct form [name=motivo]', { index: 1 }).catch(() => {});
    await pg2.fill('#rc-ct form [name=mensaje]', 'PRUEBA mensaje').catch(() => {});
    await pg2.check('#rc-ct form [name=ok]').catch(() => {});
    await pg2.waitForTimeout(3200); await pg2.click('#rc-ct form button[type=submit]').catch(() => {}); await pg2.waitForTimeout(1200);
    check(sim2.posts.length === 1 && /^Contacto web:/.test(ultimo(sim2).asunto || ''), 'contacto: el formulario envía un pedido al sistema con el asunto «Contacto web: …»', 'envíos: ' + sim2.posts.length + ' ' + (ultimo(sim2).asunto || ''));
    asuntos.push(['Contacto', ultimo(sim2).asunto, ultimo(sim2).datos, ultimo(sim2).asesor]);
    check(pg2.errores.length === 0, 'contacto: sin errores de página', pg2.errores.join(' | '));
    await ctx2.close();
  }

  /* ---------- 6. Páginas de asesor: agenda y visita con horarios ---------- */
  titulo('6. Páginas de asesor: agenda del sistema y visita con horarios');
  for (const [n, ruta, asesor] of [['ariel', '/propiedades-romancifre/ariel/', 'ariel'], ['milagros', '/propiedades-romancifre/milagros/', 'milagros'], ['yesica', '/yesica-romancifre/', 'yesica'], ['magali', '/magali-romancifre/', 'magali']]) {
    const sim = simulado();
    // el sistema informa ocupado de 10:00 a 13:00 todos los días: la página debe bloquear esos horarios y dejar libres los demás
    const dias = []; for (let i = 0; i < 62; i++) { const d = new Date(Date.now() + i * 86400000); const k = new Date(d.getTime() - 3 * 3600000).toISOString().slice(0, 10); dias.push({ s: k + 'T10:00:00-03:00', e: k + 'T13:00:00-03:00', p: '' }); }
    sim.ocupados = dias;
    const [ctx, pg] = await nueva(browser, sim);
    await pg.goto(url(ruta), { waitUntil: 'domcontentloaded' }); await pg.waitForTimeout(1400);
    check(sim.gets.some(u => u.startsWith(SISTEMA + '?accion=agenda&asesor=' + asesor + '&')), n + ': pide su agenda al sistema con el formato de siempre', sim.gets.join(' | ').slice(0, 140) || 'ningún pedido');
    const dia = pg.locator('#days button.cal-dia:not(.off):not(.hoy)').first();
    await dia.click(); await pg.waitForTimeout(400);
    const s10 = pg.locator('.slot', { hasText: /^10:00$/ }).first(), s14 = pg.locator('.slot', { hasText: /^14:00$/ }).first();
    check(await s10.isDisabled(), n + ': el horario ocupado según el sistema (10:00) queda bloqueado');
    check(await s14.isEnabled(), n + ': un horario libre (14:00) se puede elegir');
    await s14.click();
    const propSel = pg.locator('#v-sel');
    if (await propSel.isVisible().catch(() => false)) await propSel.selectOption({ index: 1 }); else await pg.fill('#v-prop', 'PRUEBA Calle 123');
    await pg.fill('#v-name', 'PRUEBA Visita ' + n); await pg.fill('#v-phone', '11 5555 0007'); await pg.check('#v-ok');
    await pg.click('form:has(#v-name) button[type=submit]'); await pg.waitForTimeout(1200);
    const d = ultimo(sim), vis = d.visitas || [];
    check(sim.posts.length === 1 && d.asesor === asesor && /^Nueva solicitud de visita - /.test(d.asunto || ''), n + ': la solicitud de visita llega una sola vez, con su asesor', JSON.stringify({ n: sim.posts.length, a: d.asunto, as: d.asesor }));
    check(vis.length === 1 && /T14:00:00-03:00$/.test(vis[0].inicio) && Date.parse(vis[0].fin) > Date.parse(vis[0].inicio), n + ': el horario elegido viaja en «visitas» (inicio 14:00, hora de Argentina)', JSON.stringify(vis));
    check(await pg.$eval('form:has(#v-name) .msg', e => /enviada/i.test(e.textContent)).catch(() => false), n + ': confirma «solicitud enviada» solo con la respuesta ok');
    asuntos.push([n + ' (visita con horarios)', d.asunto, d.datos, d.asesor]);
    check(sim.otros.every(u => !/script\.google/.test(u)), n + ': no intentó hablar con Google');
    check(sinMapa(pg.errores).length === 0, n + ': sin errores de página', sinMapa(pg.errores).join(' | '));
    await ctx.close();
  }

  /* ---------- 6b. Formulario de tasación (página incrustada) con días y franjas ---------- */
  titulo('6b. Formulario de tasación con día y franja');
  {
    const sim = simulado(), [ctx, pg] = await nueva(browser, sim);
    await pg.goto(url('/propiedades-romancifre/tasacion/?embed=1'), { waitUntil: 'domcontentloaded' }); await pg.waitForTimeout(1200);
    await pg.fill('#t-dir', 'PRUEBA Av. Cabildo 1234, Belgrano'); await pg.fill('#t-name', 'PRUEBA Tasación'); await pg.fill('#t-phone', '11 5555 0008');
    await pg.locator('#t-days button.cal-dia:not(.off):not(.hoy)').first().click(); await pg.waitForTimeout(300);
    await pg.locator('.fbtn:not([disabled])').first().click();
    await pg.check('#t-ok'); await pg.click('button.btn-send'); await pg.waitForTimeout(1500);
    const d = ultimo(sim), msg = await pg.$eval('.msg', e => e.textContent).catch(() => '');
    check(sim.posts.length === 1 && /^Nueva solicitud de tasaci/i.test(d.asunto || '') || /tasaci/i.test(d.asunto || ''), 'tasación: la solicitud llega una sola vez al sistema', JSON.stringify({ n: sim.posts.length, a: d.asunto }));
    check(!!d.datos && Object.values(d.datos).some(v => /PRUEBA Av\. Cabildo/.test(v)) && Object.keys(d.datos).some(k => /horario|día/i.test(k)), 'tasación: viajan la dirección y los días y horarios elegidos', Object.keys(d.datos || {}).join(','));
    check(/✓ Solicitud enviada/.test(msg), 'tasación: confirma solo con la respuesta ok del sistema', msg.slice(0, 80));
    asuntos.push(['tasación (formulario)', d.asunto, d.datos, d.asesor]);
    check(pg.errores.length === 0, 'tasación: sin errores de página', pg.errores.join(' | '));
    await ctx.close();
  }

  /* ---------- 7. Respaldo: lo que pasa si el sistema falla ---------- */
  titulo('7. Respaldo de envíos: sistema caído, reintentos y recuperación sin depender de la página');
  {
    // 7a. caído: tres intentos, el pedido queda guardado, la página no dice «enviado»
    const sim = simulado(), [ctx, pg] = await nueva(browser, sim);
    await pg.goto(url('/magali-romancifre/'), { waitUntil: 'domcontentloaded' }); await pg.waitForTimeout(700);
    sim.modo = 'caido'; sim.gets.length = 0;
    const t0 = Date.now();
    const r = await pg.evaluate((d) => window.rcEnviar('Consulta desde Nina: PRUEBA corte', d), DATOS);
    check(r && r.ok === false, 'con el sistema caído la página NO dice que se envió', JSON.stringify(r));
    check(sim.posts.length >= 3 && Date.now() - t0 < 12000, 'se prueba 3 veces seguidas (no un solo intento) y en menos de 12 s', 'intentos: ' + sim.posts.length + ', ' + Math.round((Date.now() - t0) / 1000) + ' s');
    check(new Set(sim.posts.map(p => p.envio)).size === 1, 'los intentos llevan el mismo identificador de envío');
    const cola = await pg.evaluate(() => JSON.parse(localStorage.getItem('rcp_cola') || '[]'));
    check(cola.length === 1, 'el pedido quedó guardado en el navegador', 'en cola: ' + cola.length);
    const enBD = await pg.evaluate(() => new Promise(ok => { const q = indexedDB.open('rcp_respaldo', 1); q.onsuccess = () => { const r = q.result.transaction('cola').objectStore('cola').getAll(); r.onsuccess = () => ok(r.result.length); }; q.onerror = () => ok(-1); }));
    check(enBD === 1, 'y también en IndexedDB (donde lo lee el service worker, con la página cerrada)', 'en IndexedDB: ' + enBD);
    const envio = cola[0].envio;

    // 7b. se esconde la página con el pedido sin confirmar: se avisa con sendBeacon
    sim.posts.length = 0;
    await pg.evaluate(() => window.dispatchEvent(new Event('pagehide')));
    check(await esperarHasta(() => sim.posts.length >= 1, 3000) && ultimo(sim).envio === envio && ultimo(sim).reintento === true, 'al cerrar o esconder la página, el pedido pendiente se reenvía con sendBeacon (sin esperar que la persona vuelva)', 'envíos: ' + sim.posts.length);
    sim.posts.length = 0;
    await pg.evaluate(() => window.dispatchEvent(new Event('pagehide')));
    await pg.waitForTimeout(500);
    check(sim.posts.length === 0, 'sin ráfagas: no vuelve a avisar dentro de los 30 segundos');

    // 7c. el service worker lo entrega con la página cerrada cuando vuelve la conexión
    const sw = await pg.evaluate(() => navigator.serviceWorker && navigator.serviceWorker.getRegistration().then(r => !!r));
    check(sw === true, 'el navegador registró el service worker de reenvío (Chrome y derivados)');
    if (sw) {
      const cdp = await ctx.newCDPSession(pg); let regId = null;
      cdp.on('ServiceWorker.workerRegistrationUpdated', e => { if (e.registrations[0]) regId = e.registrations[0].registrationId; });
      await cdp.send('ServiceWorker.enable'); await esperarHasta(() => regId, 3000);
      await pg.goto('about:blank');   // la página ya no está abierta
      sim.modo = 'ok'; sim.posts.length = 0;
      await cdp.send('ServiceWorker.dispatchSyncEvent', { registrationId: regId, origin: 'http://127.0.0.1:' + servidor.address().port, tag: 'rcp-envios', lastChance: false });
      const entrego = await esperarHasta(() => sim.posts.length >= 1, 5000);
      check(entrego && ultimo(sim).envio === envio && ultimo(sim).reintento === true, 'el service worker reenvía el pedido con la página cerrada, con el mismo identificador', 'envíos: ' + sim.posts.length + ' (si es 0, el enrutamiento de pruebas no ve las llamadas del service worker)');
      sim.posts.length = 0;
      await pg.goto(url('/magali-romancifre/'), { waitUntil: 'domcontentloaded' });
      await pg.evaluate(() => { const c = JSON.parse(localStorage.getItem('rcp_cola') || '[]'); c.forEach(x => x.desde -= 60000); localStorage.setItem('rcp_cola', JSON.stringify(c)); });
      await pg.reload({ waitUntil: 'domcontentloaded' }); await pg.waitForTimeout(1800);
      check(sim.posts.length === 0 && (await pg.evaluate(() => JSON.parse(localStorage.getItem('rcp_cola') || '[]'))).length === 0, 'al volver a abrir la página no lo reenvía (el service worker ya lo había entregado) y limpia su cola', 'envíos: ' + sim.posts.length);
    }
    await ctx.close();
  }
  {
    // 7d. sin service worker (iPhone, Firefox): se reenvía al volver a abrir cualquier página, con el mismo identificador y sin duplicar
    const sim = simulado(), [ctx, pg] = await nueva(browser, sim);
    await pg.addInitScript(() => { try { Object.defineProperty(window, 'SyncManager', { value: undefined }); } catch (e) {} });
    await pg.goto(url('/yesica-romancifre/'), { waitUntil: 'domcontentloaded' }); await pg.waitForTimeout(600);
    sim.modo = 'caido';
    await pg.evaluate((d) => window.rcEnviar('Consulta desde Nina: PRUEBA reapertura', d), DATOS);
    const envio = (await pg.evaluate(() => JSON.parse(localStorage.getItem('rcp_cola') || '[]')))[0].envio;
    sim.modo = 'ok'; sim.posts.length = 0;
    await pg.evaluate(() => { const c = JSON.parse(localStorage.getItem('rcp_cola')); c.forEach(x => x.desde -= 60000); localStorage.setItem('rcp_cola', JSON.stringify(c)); });
    await pg.reload({ waitUntil: 'domcontentloaded' }); await pg.waitForTimeout(2200);
    check(sim.posts.length === 1 && ultimo(sim).envio === envio && ultimo(sim).reintento === true, 'sin service worker: al volver a abrir la página se reenvía solo, con el mismo identificador', 'envíos: ' + sim.posts.length);
    check((await pg.evaluate(() => JSON.parse(localStorage.getItem('rcp_cola') || '[]'))).length === 0, 'una vez recibido, sale de la cola');
    await pg.evaluate((d) => window.rcEnviar('Consulta desde Nina: PRUEBA reapertura', d), DATOS);
    check(ultimo(sim).envio === envio, 'el mismo pedido del mismo día lleva siempre el mismo identificador (el sistema no lo duplica)');
    await ctx.close();
  }
  {
    // 7e. el sistema no contesta nunca: no deja la página colgada
    const sim = simulado(), [ctx, pg] = await nueva(browser, sim);
    await pg.goto(url('/yesica-romancifre/'), { waitUntil: 'domcontentloaded' }); await pg.waitForTimeout(500);
    sim.modo = 'lento'; const t0 = Date.now();
    const r = await pg.evaluate((d) => window.rcEnviar('Consulta desde Nina: PRUEBA lento', d), DATOS);
    const seg = (Date.now() - t0) / 1000;
    check(r && r.ok === false && seg < 22, 'si el sistema no contesta, la página responde en menos de 22 s (no queda «Enviando…» para siempre)', Math.round(seg) + ' s');
    await ctx.close();
    // 7f. límite de pedidos: se trata como falla recuperable, no como entregado
    const sim2 = simulado(), [ctx2, pg2] = await nueva(browser, sim2);
    await pg2.goto(url('/yesica-romancifre/'), { waitUntil: 'domcontentloaded' }); await pg2.waitForTimeout(500);
    sim2.modo = 'demasiados';
    const r2 = await pg2.evaluate((d) => window.rcEnviar('Consulta desde Nina: PRUEBA límite', d), DATOS);
    check(r2 && r2.ok === false && (await pg2.evaluate(() => JSON.parse(localStorage.getItem('rcp_cola') || '[]'))).length === 1, '«demasiados pedidos» queda en la cola para reintentar y no se informa como enviado');
    await ctx2.close();
  }

  /* ---------- 8. Cada asunto enviado, ¿lo reconoce el clasificador real del sistema? ---------- */
  titulo('8. Compatibilidad con el clasificador del sistema (roman-cifre-admin/server/clasificar.js)');
  if (ADMIN && fs.existsSync(path.join(ADMIN, 'server/clasificar.js'))) {
    const { classify } = await import(pathToFileURL(path.join(ADMIN, 'server/clasificar.js')).href);
    for (const [quien, asunto, datos] of asuntos) {
      const c = classify(asunto, datos || {}, []);
      check(c.form !== 'desconocido', quien + ': el sistema reconoce el formulario → «' + c.form + '», tipo «' + c.type + '»', 'asunto: ' + asunto);
    }
  } else console.log('  (se omite: no se indicó la carpeta de roman-cifre-admin)');

  await browser.close(); servidor.close();
  console.log('\nResultado: ' + ok + ' correctas, ' + mal + ' con falla');
  if (mal) { console.log(fallas.map(f => ' - ' + f).join('\n')); process.exit(1); }
})().catch(e => { console.error(e); process.exit(1); });
