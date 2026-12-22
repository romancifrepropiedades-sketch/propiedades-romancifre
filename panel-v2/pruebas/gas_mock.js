'use strict';
/**
 * Simulador local de los servicios de Google Apps Script (planilla, mail, calendario, caché, candados, reloj).
 * Ejecuta el Code.gs REAL del panel v2 en un entorno aislado. No usa red: ningún mail, planilla ni calendario real se toca.
 */
const vm = require('vm');
const fs = require('fs');
const crypto = require('crypto');
const path = require('path');

const OFFSET_MS = -3 * 3600 * 1000;   // Argentina, sin horario de verano

function crearEntorno(opts) {
  opts = opts || {};
  const reloj = {ahora: Date.UTC(2026, 11, 22, 18, 0, 0)};
  class FechaFalsa extends Date {
    constructor(...a) { if (a.length === 0) super(reloj.ahora); else super(...a); }
    static now() { return reloj.ahora; }
  }

  // ---------- formato de fechas ----------
  function formatDate(fecha, tz, patron) {
    const d = new Date(fecha.getTime() + OFFSET_MS);
    const p2 = (n) => ('0' + n).slice(-2);
    const m = {yyyy: String(d.getUTCFullYear()), MM: p2(d.getUTCMonth() + 1), dd: p2(d.getUTCDate()), HH: p2(d.getUTCHours()), mm: p2(d.getUTCMinutes()), ss: p2(d.getUTCSeconds()), XXX: '-03:00'};
    return patron.replace(/'([^']*)'|yyyy|MM|dd|HH|mm|ss|XXX/g, (x, lit) => (lit !== undefined ? lit : m[x]));
  }
  function parseFecha(s) { return new FechaFalsa(Date.parse(s.replace(' ', 'T') + '-03:00')); }

  // ---------- planillas ----------
  class Rango {
    constructor(h, r, c, nr, nc) { Object.assign(this, {h, r, c, nr, nc}); if (r < 1 || c < 1 || c + nc - 1 > h.maxCols || r + nr - 1 > h.maxRows) throw new Error('The coordinates of the range are outside the dimensions of the sheet.'); }
    getValues() { const out = []; for (let i = 0; i < this.nr; i++) { const fila = []; for (let j = 0; j < this.nc; j++) { const v = (this.h.filas[this.r - 1 + i] || [])[this.c - 1 + j]; fila.push(v === undefined ? '' : v); } out.push(fila); } return out; }
    getValue() { return this.getValues()[0][0]; }
    setValues(vals) { if (vals.length !== this.nr || vals[0].length !== this.nc) throw new Error('Los datos tienen ' + vals.length + ' filas y ' + vals[0].length + ' columnas pero el rango tiene ' + this.nr + ' y ' + this.nc); if (this.h.falla.setValues) throw new Error('Servicio de Hojas de cálculo no disponible'); vals.forEach((f, i) => f.forEach((v, j) => this.h._poner(this.r + i, this.c + j, v))); return this; }
    setValue(v) { return this.setValues([[v]]); }
    setFontWeight() { return this; }
    setNumberFormat(f) { if (f === '@') for (let j = 0; j < this.nc; j++) this.h.textoCols.add(this.c + j); return this; }
  }
  class Hoja {
    constructor(ss, nombre) { this.ss = ss; this.nombre = nombre; this.filas = []; this.maxCols = 26; this.maxRows = 1000; this.textoCols = new Set(); this.falla = {}; this.descartarAppend = false; }
    getName() { return this.nombre; } setName(n) { this.nombre = n; return this; }
    getMaxColumns() { return this.maxCols; } getMaxRows() { return this.maxRows; }
    insertColumnsAfter(pos, n) { this.maxCols += n; }
    getLastRow() { let u = 0; this.filas.forEach((f, i) => { if (f && f.some((v) => v !== '' && v !== undefined)) u = i + 1; }); return u; }
    getLastColumn() { let u = 0; this.filas.forEach((f) => { if (f) f.forEach((v, j) => { if (v !== '' && v !== undefined && j + 1 > u) u = j + 1; }); }); return u; }
    getRange(r, c, nr, nc) { return new Rango(this, r, c, nr || 1, nc || 1); }
    appendRow(arr) {
      if (this.falla.appendRow) throw new Error('Servicio de Hojas de cálculo no disponible');
      if (this.descartarAppend) return this;   // simula una escritura que no llega a persistir
      const r = this.getLastRow() + 1; if (arr.length > this.maxCols) this.maxCols = arr.length;
      if (r > this.maxRows) this.maxRows = r;
      arr.forEach((v, j) => this._poner(r, j + 1, v)); return this;
    }
    setFrozenRows() { return this; }
    _poner(r, c, v) {
      if (!this.filas[r - 1]) this.filas[r - 1] = [];
      // Igual que Hojas de cálculo: en columnas que no son texto, convierte fechas y números escritos como texto.
      if (typeof v === 'string' && !this.textoCols.has(c) && opts.autoconvertir !== false) {
        if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(v)) v = parseFecha(v);
        else if (/^\d+(\.\d+)?$/.test(v) && r > 1) v = Number(v);
        else if (/^\d+e\d+$/i.test(v) && r > 1) v = Number(v);
      }
      this.filas[r - 1][c - 1] = v;
    }
  }
  class Planilla {
    constructor(titulo) { this.titulo = titulo; this.id = 'ss_' + crypto.randomBytes(4).toString('hex'); this.hojas = [new Hoja(this, 'Hoja 1')]; }
    getId() { return this.id; } getUrl() { return 'https://docs.google.com/spreadsheets/d/' + this.id; }
    getSheetByName(n) { return this.hojas.find((h) => h.nombre === n) || null; }
    getSheets() { return this.hojas; }
    insertSheet(n) { const h = new Hoja(this, n); this.hojas.push(h); return h; }
  }
  const planillas = {};
  const SpreadsheetApp = {
    create: (t) => { const s = new Planilla(t); planillas[s.id] = s; return s; },
    openById: (id) => { if (!planillas[id]) throw new Error('No se encontró la planilla ' + id); return planillas[id]; },
    flush: () => {}
  };

  // ---------- propiedades, caché, candado ----------
  const propiedades = new Map();
  const PropertiesService = {getScriptProperties: () => ({getProperty: (k) => (propiedades.has(k) ? propiedades.get(k) : null), setProperty: (k, v) => propiedades.set(k, String(v)), deleteProperty: (k) => propiedades.delete(k)})};
  const cacheMapa = new Map();
  const CacheService = {getScriptCache: () => ({
    get: (k) => { const e = cacheMapa.get(k); if (!e) return null; if (e.vence && e.vence < reloj.ahora) { cacheMapa.delete(k); return null; } return e.v; },
    put: (k, v, seg) => { cacheMapa.set(k, {v: String(v), vence: seg ? reloj.ahora + seg * 1000 : 0}); },
    remove: (k) => cacheMapa.delete(k)})};
  const estadoLock = {tomado: false, veces: 0};
  const LockService = {getScriptLock: () => ({
    waitLock: () => { if (estadoLock.tomado) throw new Error('Candado ya tomado (uso anidado o ejecución simultánea)'); estadoLock.tomado = true; estadoLock.veces++; },
    tryLock: () => { if (estadoLock.tomado) return false; estadoLock.tomado = true; estadoLock.veces++; return true; },
    releaseLock: () => { estadoLock.tomado = false; }})};

  // ---------- mail ----------
  const mail = {enviados: [], cupo: 100, falla: null, intentos: 0};
  const MailApp = {
    sendEmail: (op) => {
      mail.intentos++;
      if (mail.cupo <= 0) throw new Error('Service invoked too many times for one day: email.');
      if (mail.falla) { const f = typeof mail.falla === 'function' ? mail.falla(op) : mail.falla; if (f) throw new Error(typeof f === 'string' ? f : 'Falla simulada de mail'); }
      mail.cupo--; mail.enviados.push(JSON.parse(JSON.stringify(op)));
    },
    getRemainingDailyQuota: () => mail.cupo
  };

  // ---------- calendario ----------
  const calendarios = {};
  const eventos = [];
  const CalendarApp = {
    getCalendarsByName: (n) => (opts.calendarios && opts.calendarios.indexOf(n) > -1 ? [calendarios[n] || (calendarios[n] = {
      getName: () => n, getEvents: () => [],
      createEvent: (titulo, ini, fin, o) => { const ev = {calendario: n, titulo, ini: ini.toISOString(), fin: fin.toISOString(), o, setColor() {}}; eventos.push(ev); return ev; }})] : []),
    EventColor: {YELLOW: 'YELLOW'}, GuestStatus: {NO: 'NO'}
  };

  // ---------- otros ----------
  const triggers = [];
  const ScriptApp = {
    getService: () => ({getUrl: () => 'https://script.google.com/macros/s/PRUEBA/exec'}),
    newTrigger: (fn) => { const t = {fn}; const enc = {timeBased: () => enc, everyMinutes: () => enc, create: () => { triggers.push({getHandlerFunction: () => fn}); return t; }}; return enc; },
    getProjectTriggers: () => triggers.slice(),
    deleteTrigger: (t) => { const i = triggers.indexOf(t); if (i > -1) triggers.splice(i, 1); }
  };
  const Utilities = {
    formatDate, getUuid: () => crypto.randomUUID(),
    computeDigest: (alg, s) => Array.from(crypto.createHash('sha256').update(String(s), 'utf8').digest()).map((b) => (b > 127 ? b - 256 : b)),
    base64Encode: (x) => Buffer.from(typeof x === 'string' ? x : Uint8Array.from(x.map((b) => (b < 0 ? b + 256 : b)))).toString('base64'),
    DigestAlgorithm: {SHA_256: 'SHA_256'}, Charset: {UTF_8: 'UTF_8'}
  };
  const salida = (t) => ({getContent: () => t, setMimeType() { return this; }});
  const ContentService = {createTextOutput: salida, MimeType: {JSON: 'JSON'}};
  const HtmlService = {createHtmlOutputFromFile: (n) => ({archivo: n, setTitle() { return this; }, addMetaTag() { return this; }})};
  const registro = [];
  const ctx = vm.createContext({
    SpreadsheetApp, PropertiesService, CacheService, LockService, MailApp, CalendarApp, ScriptApp, Utilities, ContentService, HtmlService,
    Session: {getScriptTimeZone: () => 'America/Argentina/Buenos_Aires'}, Logger: {log: (x) => registro.push(String(x))},
    Date: FechaFalsa, console
  });
  const codigo = fs.readFileSync(opts.codigo || path.join(__dirname, '..', 'Code.gs'), 'utf8');
  vm.runInContext(codigo, ctx, {filename: 'Code.gs'});
  if (opts.config) vm.runInContext('(function(c){ Object.keys(c).forEach(function(k){ CONFIG[k] = c[k]; }); })', ctx)(opts.config);

  const yo = {
    ctx, reloj, mail, eventos, calendarios, registro, planillas, propiedades, cacheMapa, estadoLock, triggers, FechaFalsa,
    avanzar: (ms) => { reloj.ahora += ms; },
    minutos: (m) => { reloj.ahora += m * 60000; },
    cfg: (k, v) => { ctx.CONFIG[k] = v; },
    llamar: (fn, ...args) => ctx[fn](...args),
    post: (obj) => JSON.parse(ctx.doPost({postData: {contents: typeof obj === 'string' ? obj : JSON.stringify(obj)}}).getContent()),
    get: (parametros) => { const r = ctx.doGet({parameter: parametros}); return r.getContent ? JSON.parse(r.getContent()) : r; },
    hoja: (n) => { const ss = planillas[propiedades.get('SHEET_ID')]; return ss ? ss.getSheetByName(n || 'Pedidos') : null; },
    filas: () => { const h = yo.hoja('Pedidos'); return h ? h.filas.slice(1).filter((f) => f && f[0] !== '' && f[0] !== undefined) : []; },
    historial: (id) => { const h = yo.hoja('Historial'); return h ? h.filas.slice(1).filter((f) => f && String(f[1]) === String(id)).map((f) => ({accion: f[3], detalle: f[4], usuario: f[2]})) : []; },
    iniciar: () => { ctx.configurarInicial(); const claves = {}; registro.join('\n').split('\n').forEach((l) => { const m = /Usuario: (\w+)\s+Clave: (\S+)/.exec(l); if (m) claves[m[1]] = m[2]; }); yo.claves = claves; return claves; },
    ingresar: (u) => { const r = ctx.login(u, yo.claves[u]); if (!r.ok) throw new Error('login falló: ' + r.error); return r.token; }
  };
  yo.col = (nombre) => ctx.COLUMNAS.indexOf(nombre);
  return yo;
}
module.exports = {crearEntorno};
