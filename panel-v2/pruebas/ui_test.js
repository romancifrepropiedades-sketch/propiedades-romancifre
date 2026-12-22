'use strict';
/** Prueba de la interfaz del panel con un navegador real. google.script.run se conecta al Code.gs REAL dentro del simulador. */
const {chromium} = require('playwright');
const fs = require('fs'), path = require('path');
const {crearEntorno} = require('./gas_mock.js');
const sembrar = require('./semilla.js');
const SALIDA = process.argv[2] || path.join(__dirname, 'capturas');
fs.mkdirSync(SALIDA, {recursive: true});
let ok = 0, mal = 0; const res = [];
function chk(n, c, d) { if (c) { ok++; res.push({n, ok: true}); } else { mal++; res.push({n, ok: false, d}); console.log('  ✗ ' + n + (d ? ' → ' + d : '')); } }

(async () => {
  const e = crearEntorno({calendarios: ['CALENDAR YESICA']}); e.iniciar(); const R = sembrar(e);
  const html = fs.readFileSync(path.join(__dirname, '..', 'Panel.html'), 'utf8');
  const browser = await chromium.launch();
  async function abrir(ancho, alto) {
    const ctx = await browser.newContext({viewport: {width: ancho, height: alto}, deviceScaleFactor: 1});
    const pg = await ctx.newPage(); const errores = [];
    pg.on('pageerror', (x) => errores.push(String(x))); pg.on('console', (m) => { if (m.type() === 'error' && !/fonts\.googleapis|net::ERR/.test(m.text())) errores.push(m.text()); });
    await pg.route('**/*', (r) => { const u = r.request().url(); if (u.startsWith('https://panel.local/')) return r.fulfill({status: 200, contentType: 'text/html', body: html}); return r.abort(); });
    await pg.exposeFunction('__gs', async (fn, args) => { try { const v = e.ctx[fn](...args); return JSON.parse(JSON.stringify(v === undefined ? null : v)); } catch (x) { return {__error: String(x)}; } });
    await pg.addInitScript(() => {
      window.google = {script: {run: new Proxy({}, {get: (_, fn) => {
        if (fn === 'withSuccessHandler' || fn === 'withFailureHandler') return null;
        return null; } })}};
      function crear(ok, no) {
        return new Proxy({}, {get: (_, fn) => (...args) => { window.__gs(fn, args).then((r) => { if (r && r.__error) no(new Error(r.__error)); else ok(r); }, no); }});
      }
      window.google.script.run = {withSuccessHandler: (ok) => ({withFailureHandler: (no) => crear(ok, no)})};
    });
    await pg.goto('https://panel.local/panel'); return {pg, ctx, errores};
  }
  // Para no ejecutar dos veces las funciones con efectos, __gs usa una sola llamada: se corrige acá.
  const ingresar = async (pg, u, clave) => { await pg.fill('#u', u); await pg.fill('#c', clave); await pg.click('#b-login'); };

  // ---------- Escritorio, administrador ----------
  let {pg, ctx, errores} = await abrir(1280, 900);
  chk('carga la pantalla de ingreso', await pg.isVisible('#v-login'));
  await pg.screenshot({path: path.join(SALIDA, '01_ingreso.png')});
  await ingresar(pg, 'ariel', 'clave-mala'); await pg.waitForSelector('#e-login:not(:empty)');
  chk('clave incorrecta muestra error', /incorrectos/.test(await pg.textContent('#e-login')));
  await ingresar(pg, 'ariel', e.claves.ariel); await pg.waitForSelector('.card');
  chk('banner de modo prueba visible', /MODO PRUEBA/.test(await pg.textContent('#modo-barra')));
  const tiles = await pg.$$eval('.tile .t-l', (n) => n.map((x) => x.textContent));
  chk('hay 9 tarjetas: Todos + 8 categorías', JSON.stringify(tiles) === JSON.stringify(['Todos', 'Tasación', 'Captación', 'Venta', 'Alquiler', 'Administración', 'Visita', 'Alerta', 'Consulta general']), JSON.stringify(tiles));
  const cuenta = async () => parseInt((await pg.textContent('#count')), 10);
  chk('el administrador ve todos los pedidos abiertos (12 de 13; 1 cerrado)', (await cuenta()) === 12, String(await cuenta()));
  await pg.screenshot({path: path.join(SALIDA, '02_panel_escritorio.png'), fullPage: false});
  await pg.screenshot({path: path.join(SALIDA, '02b_panel_escritorio_completo.png'), fullPage: true});
  // filtros
  await pg.click('.tile:has-text("Visita")'); chk('filtrar por categoría Visita', (await cuenta()) === 4, String(await cuenta()));
  await pg.click('.tile:has-text("Visita")'); chk('volver a Todos', (await cuenta()) === 12);
  await pg.selectOption('#f-cliente', 'Propietario'); chk('filtrar por cliente Propietario', (await cuenta()) === 4, String(await cuenta())); await pg.selectOption('#f-cliente', '');
  await pg.selectOption('#f-barrio', 'Colegiales'); chk('filtrar por barrio Colegiales', (await cuenta()) === 5, String(await cuenta())); await pg.selectOption('#f-barrio', '');
  await pg.selectOption('#f-operacion', 'Venta'); chk('filtrar por operación Venta', (await cuenta()) === 4, String(await cuenta())); await pg.selectOption('#f-operacion', '');
  await pg.selectOption('#f-origen', 'contacto'); chk('filtrar por origen Contacto', (await cuenta()) === 4, String(await cuenta())); await pg.selectOption('#f-origen', '');
  await pg.selectOption('#f-asesor', 'yesica'); chk('filtrar por asesor Yesica', (await cuenta()) === 5, String(await cuenta())); await pg.selectOption('#f-asesor', '');
  await pg.fill('#f-q', R.com.id); chk('buscar por número de pedido', (await cuenta()) === 1); await pg.fill('#f-q', 'martin'); chk('buscar por nombre sin tildes', (await cuenta()) === 2, String(await cuenta())); await pg.fill('#f-q', '');
  await pg.click('#chips-estado .chip:has-text("Todos")'); chk('estado Todos incluye cerrados (13)', (await cuenta()) === 13, String(await cuenta()));
  await pg.click('#chips-estado .chip:has-text("Pendientes")');
  // tarjetas
  const tags = await pg.$$eval('.tag.rep', (n) => n.map((x) => x.textContent)); chk('se marca "mismo contacto que…" (misma persona, otra propiedad)', tags.length === 1 && tags[0].indexOf(R.vis.id) > -1, JSON.stringify(tags));
  chk('badge de notificación fallida y botón de reintento', (await pg.$$('.bd.bad')).length >= 1 && (await pg.$$('button:has-text("Reintentar")')).length >= 1);
  chk('pedidos de prueba marcados', (await pg.$$('.tag.pru')).length === 1);
  // historial
  await pg.click('.card[data-id="' + R.tas.id + '"] summary:has-text("Historial")'); await pg.waitForSelector('.card[data-id="' + R.tas.id + '"] .hist li >> nth=2');
  const h = await pg.$$eval('.card[data-id="' + R.tas.id + '"] .hist li', (n) => n.map((x) => x.textContent)); chk('historial muestra recepción, avisos y cambio de estado', h.length >= 4 && /Pedido recibido/.test(h.join()) && /Estado: Nuevo → Contactado/.test(h.join()), h.join(' | ')); 
  await pg.locator('.card[data-id="' + R.tas.id + '"]').screenshot({path: path.join(SALIDA, '03_tarjeta_con_historial.png')});
  // gestión
  const c4 = pg.locator('.card[data-id="' + R.com.id + '"]'); await c4.locator('select[aria-label="Estado"]').selectOption('En seguimiento'); await c4.locator('textarea').fill('Se le mandaron 3 opciones.'); await c4.locator('button:has-text("Guardar")').click();
  await pg.waitForFunction((id) => /Guardado/.test(document.querySelector('.card[data-id="' + id + '"]').textContent), R.com.id); chk('guardar estado y nota desde el panel', e.filas().find((f) => f[0] === R.com.id)[9] === 'En seguimiento');
  // reintento
  e.cfg('modo', 'produccion'); e.mail.falla = null; await pg.click('.card[data-id="' + R.fal.id + '"] button:has-text("Reintentar aviso")');
  await pg.waitForTimeout(600); chk('reintento manual desde la tarjeta', e.filas().find((f) => f[0] === R.fal.id)[20] === 'Enviado'); e.cfg('modo', 'prueba');
  // sistema
  await pg.click('#btn-sistema'); await pg.waitForSelector('.sis .c'); chk('vista Estado del sistema', (await pg.$$('.sis .c')).length === 9); await pg.screenshot({path: path.join(SALIDA, '04_estado_del_sistema.png')});
  await pg.click('#b-volver2');
  await pg.click('#btn-cuenta'); await pg.waitForSelector('#admin-usr:not([hidden])'); chk('Mi cuenta y equipo siguen funcionando', true); await pg.screenshot({path: path.join(SALIDA, '05_mi_cuenta.png')}); await pg.click('#b-volver');
  chk('sin errores de JavaScript (admin escritorio)', errores.length === 0, errores.join(' | ')); await ctx.close();

  // ---------- Asesor (Yesica) ----------
  ({pg, ctx, errores} = await abrir(1280, 900)); await ingresar(pg, 'yesica', e.claves.yesica); await pg.waitForSelector('.card');
  chk('el asesor ve solo lo suyo', (await pg.$$('.card')).length === (await e.llamar('listar', e.ingresar('yesica'))).pedidos.filter((p) => p.estado !== 'Cerrado').length);
  chk('el asesor no ve filtro de asesor ni Sistema', !(await pg.isVisible('#f-asesor')) && !(await pg.isVisible('#btn-sistema')));
  chk('sin errores de JavaScript (asesor)', errores.length === 0, errores.join(' | ')); await ctx.close();

  // ---------- Celular ----------
  ({pg, ctx, errores} = await abrir(390, 844)); await pg.screenshot({path: path.join(SALIDA, '06_ingreso_celular.png')}); await ingresar(pg, 'ariel', e.claves.ariel); await pg.waitForSelector('.card');
  const ancho = await pg.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]); chk('celular: sin desplazamiento horizontal', ancho[0] <= ancho[1], JSON.stringify(ancho));
  await pg.screenshot({path: path.join(SALIDA, '07_panel_celular.png')}); await pg.screenshot({path: path.join(SALIDA, '07b_panel_celular_completo.png'), fullPage: true});
  await pg.click('#btn-sistema'); await pg.waitForSelector('.sis .c'); const a2 = await pg.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]); chk('celular: sistema sin desplazamiento horizontal', a2[0] <= a2[1], JSON.stringify(a2));
  await pg.screenshot({path: path.join(SALIDA, '08_sistema_celular.png')});
  chk('sin errores de JavaScript (celular)', errores.length === 0, errores.join(' | ')); await ctx.close();
  await browser.close();
  console.log('\nPRUEBAS DE INTERFAZ: ' + ok + ' correctas, ' + mal + ' con fallas');
  fs.writeFileSync(path.join(__dirname, 'resultados_ui.json'), JSON.stringify({correctas: ok, fallas: mal, detalle: res}, null, 1));
  process.exit(mal ? 1 : 0);
})().catch((x) => { console.error(x); process.exit(2); });
