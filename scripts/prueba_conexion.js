/* Prueba de las páginas conectadas al sistema integral. Datos ficticios; no sale nada a internet:
   el sistema se SIMULA con el contrato de /api/publico y todo lo demás se bloquea.
   Uso: NODE_PATH=$(npm root -g) node scripts/prueba_conexion.js <propiedades-romancifre> <magali-romancifre> <yesica-romancifre> */
'use strict';
const fs = require('fs'), path = require('path'), http = require('http'), vm = require('vm');
const { chromium } = require('playwright');
const [P, M, Y] = process.argv.slice(2).map(p => path.resolve(p));
const SISTEMA = 'https://roman-cifre-admin.pages.dev/api/publico';
const PAGINAS = [
  ['portal', P, 'index.html', '/propiedades-romancifre/'], ['tasacion', P, 'tasacion/index.html', '/propiedades-romancifre/tasacion/'],
  ['condiciones', P, 'condiciones/widget.html', '/propiedades-romancifre/condiciones/widget.html'], ['administracion', P, 'administracion/widget.html', '/propiedades-romancifre/administracion/widget.html'],
  ['ariel', P, 'ariel/index.html', '/propiedades-romancifre/ariel/'], ['milagros', P, 'milagros/index.html', '/propiedades-romancifre/milagros/'],
  ['magali', M, 'index.html', '/magali-romancifre/'], ['yesica', Y, 'index.html', '/yesica-romancifre/']];
let ok = 0, mal = 0; const fallas = [];
const check = (cond, nombre, detalle) => { if (cond) ok++; else { mal++; fallas.push(nombre + (detalle ? ' → ' + detalle : '')); } console.log((cond ? '  ✔ ' : '  ✘ ') + nombre + (cond || !detalle ? '' : ' → ' + detalle)); };

/* ---------- 1. Revisión de los archivos ---------- */
console.log('1. Archivos');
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

/* ---------- servidor local de las tres carpetas ---------- */
const MIME = { '.html': 'text/html; charset=utf-8', '.json': 'application/json', '.js': 'text/javascript', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp' };
const servidor = http.createServer((req, res) => {
  const url = decodeURIComponent(req.url.split('?')[0]);
  const base = url.startsWith('/propiedades-romancifre/') ? [P, '/propiedades-romancifre/'] : url.startsWith('/magali-romancifre/') ? [M, '/magali-romancifre/'] : url.startsWith('/yesica-romancifre/') ? [Y, '/yesica-romancifre/'] : null;
  if (!base) { res.writeHead(404); return res.end(); }
  let f = path.join(base[0], url.slice(base[1].length)); if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
  if (!fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' }); res.end(fs.readFileSync(f));
});

/* ---------- sistema simulado ---------- */
function simulado() {
  const s = { posts: [], gets: [], otros: [], modo: 'ok', vistos: new Set() };
  s.instalar = async (ctx) => {
    await ctx.route('**/*', async (route) => {
      const r = route.request(), u = r.url();
      if (u.startsWith('http://127.0.0.1:')) return route.continue();
      if (u.startsWith(SISTEMA)) {
        const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,OPTIONS' };
        if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
        if (r.method() === 'POST') {
          let d = {}; try { d = JSON.parse(r.postData()); } catch (e) {}
          s.posts.push(d);
          if (s.modo === 'caido') return route.fulfill({ status: 503, headers: cors, body: 'no disponible' });
          const dup = s.vistos.has(d.envio); s.vistos.add(d.envio);
          return route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify({ ok: true, id: 'sim-' + s.vistos.size, duplicado: dup, mail: 'simulado', eventos: 0 }) });
        }
        s.gets.push(u);
        return route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify({ ok: true, ocupados: [] }) });
      }
      s.otros.push(u.slice(0, 80));
      return route.abort();
    });
  };
  return s;
}
async function nueva(browser, sim) { const ctx = await browser.newContext({ viewport: { width: 1100, height: 900 } }); await sim.instalar(ctx); return [ctx, await ctx.newPage()]; }
const url = (p) => 'http://127.0.0.1:' + servidor.address().port + p;
const DATOS = { Nombre: 'PRUEBA Conexión', Celular: '11 5555 0000', Origen: 'prueba automática' };

(async () => {
  await new Promise(r => servidor.listen(0, '127.0.0.1', r));
  const browser = await chromium.launch();

  /* ---------- 2. Un solo envío por pedido (Nina / función rcEnviar de cada página) ---------- */
  console.log('2. Un solo envío, al sistema');
  for (const [n, , , ruta] of PAGINAS.filter(p => ['ariel', 'milagros', 'yesica', 'magali', 'tasacion'].includes(p[0]))) {
    const sim = simulado(), [ctx, pg] = await nueva(browser, sim), errs = [];
    pg.on('pageerror', e => errs.push(String(e).slice(0, 90)));
    await pg.goto(url(ruta), { waitUntil: 'domcontentloaded' }); await pg.waitForTimeout(900);
    const r = await pg.evaluate((d) => window.rcEnviar('PRUEBA Consulta desde Nina - test', d), DATOS);
    await pg.waitForTimeout(300);
    check(r && r.ok === true, n + ': el envío se da por bueno solo si el sistema respondió ok', JSON.stringify(r));
    check(sim.posts.length === 1, n + ': un solo pedido enviado (antes iba a dos lugares en Magali y Tasación)', 'envíos: ' + sim.posts.length);
    const d = sim.posts[0] || {};
    check(!!d.envio && /^web-/.test(d.envio) && !!d.fecha && d.datos && d.datos.Nombre === DATOS.Nombre && !!d.asesor && !!d.asunto, n + ': lleva identificador de envío, fecha, asunto, asesor y datos', JSON.stringify(Object.keys(d)));
    check(sim.otros.every(u => !/script\.google/.test(u)), n + ': no intentó hablar con Google');
    check(errs.length === 0, n + ': sin errores de página', errs.join(' | '));
    await ctx.close();
  }

  /* ---------- 3. Formularios completos ---------- */
  console.log('3. Formulario de Administración de alquileres (página completa)');
  {
    const sim = simulado(), [ctx, pg] = await nueva(browser, sim);
    await pg.goto(url('/propiedades-romancifre/administracion/widget.html'), { waitUntil: 'domcontentloaded' }); await pg.waitForTimeout(600);
    const f = '#ra-form';
    await pg.fill(f + ' [name=nombre]', 'PRUEBA Administración').catch(() => {});
    const campos = await pg.$$eval(f + ' [name]', els => els.map(e => e.name + ':' + e.tagName));
    check(campos.length > 4, 'administración: el formulario tiene sus campos', campos.join(','));
    await pg.fill(f + ' [name=nombre]', 'PRUEBA Administración'); await pg.fill(f + ' [name=celular]', '11 5555 0001');
    await pg.selectOption(f + ' [name=tipo]', { index: 1 }); await pg.selectOption(f + ' [name=zona]', { index: 1 }).catch(() => {});
    await pg.check(f + ' [name=ok]'); await pg.waitForTimeout(3200);   // el formulario espera unos segundos antes de aceptar el envío
    await pg.click(f + ' button[type=submit]'); await pg.waitForTimeout(1200);
    check(sim.posts.length === 1, 'administración: el formulario envía un pedido al sistema', 'envíos: ' + sim.posts.length);
    const ex = await pg.$eval('.ra-ok', e => !e.hidden).catch(() => false);
    check(ex, 'administración: muestra «Recibimos tu consulta» solo después de la respuesta ok');
    check(sim.posts[0] && /Administración/.test(sim.posts[0].asunto || ''), 'administración: el asunto conserva su clasificación', sim.posts[0] && sim.posts[0].asunto);
    await ctx.close();
  }

  /* ---------- 4. Falla del sistema y reintento ---------- */
  console.log('4. Sistema caído: no se pierde y no se duplica');
  {
    const sim = simulado(), [ctx, pg] = await nueva(browser, sim);
    await pg.goto(url('/magali-romancifre/'), { waitUntil: 'domcontentloaded' }); await pg.waitForTimeout(700);
    sim.modo = 'caido';
    const r = await pg.evaluate((d) => window.rcEnviar('PRUEBA Consulta desde Nina - corte', d), DATOS);
    check(r && r.ok === false, 'con el sistema caído la página NO dice que se envió', JSON.stringify(r));
    const cola = await pg.evaluate(() => JSON.parse(localStorage.getItem('rcp_cola') || '[]'));
    check(cola.length === 1, 'el pedido quedó guardado en el navegador para reintentar', 'en cola: ' + cola.length);
    const envio = JSON.parse(cola[0].texto).envio;
    // El sistema vuelve; el reintento espera 15 s desde el envío: se adelanta el reloj de la cola.
    sim.modo = 'ok';
    await pg.evaluate(() => { const c = JSON.parse(localStorage.getItem('rcp_cola')); c.forEach(x => x.desde -= 60000); localStorage.setItem('rcp_cola', JSON.stringify(c)); });
    await pg.reload({ waitUntil: 'domcontentloaded' }); await pg.waitForTimeout(2500);
    const ultimo = sim.posts[sim.posts.length - 1];
    check(sim.posts.length === 2 && ultimo.reintento === true && ultimo.envio === envio, 'al volver el sistema, el pedido se reenvía solo con el mismo identificador', 'envíos: ' + sim.posts.length);
    check((await pg.evaluate(() => JSON.parse(localStorage.getItem('rcp_cola') || '[]'))).length === 0, 'una vez recibido, sale de la cola');
    const r2 = await pg.evaluate((d) => window.rcEnviar('PRUEBA Consulta desde Nina - corte', d), DATOS);
    check(sim.posts[sim.posts.length - 1].envio === envio, 'el mismo pedido del mismo día lleva siempre el mismo identificador (el sistema no lo duplica)');
    await ctx.close();
  }

  /* ---------- 5. Agenda ---------- */
  console.log('5. Agenda: horarios ocupados del sistema (la página de Magali los lee al abrir)');
  {
    const sim = simulado(), [ctx, pg] = await nueva(browser, sim);
    await pg.goto(url('/magali-romancifre/'), { waitUntil: 'domcontentloaded' }); await pg.waitForTimeout(1500);
    check(sim.gets.some(u => /^https:\/\/roman-cifre-admin\.pages\.dev\/api\/publico\?accion=agenda&asesor=magali/.test(u)), 'magali: pide su agenda al sistema, con el mismo formato de siempre', sim.gets.join(' | ') || 'ningún pedido');
    await ctx.close();
  }

  await browser.close(); servidor.close();
  console.log('\nResultado: ' + ok + ' correctas, ' + mal + ' con falla');
  if (mal) { console.log(fallas.map(f => ' - ' + f).join('\n')); process.exit(1); }
})().catch(e => { console.error(e); process.exit(1); });
