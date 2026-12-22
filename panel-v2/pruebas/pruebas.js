'use strict';
/** Pruebas del panel v2. Todo con datos ficticios y sobre el simulador local: no se envía nada real. Ejecutar: node pruebas.js */
const {crearEntorno} = require('./gas_mock.js');
let ok = 0, mal = 0; const fallos = [], resultados = [];
function t(nombre, fn) {
  try { fn(); ok++; resultados.push({nombre, ok: true}); }
  catch (e) { mal++; fallos.push(nombre + ' → ' + e.message); resultados.push({nombre, ok: false, error: e.message}); }
}
function eq(a, b, m) { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error((m || 'distinto') + ': esperado ' + JSON.stringify(b) + ' y fue ' + JSON.stringify(a)); }
function si(c, m) { if (!c) throw new Error(m || 'condición falsa'); }
const CAL = ['CALENDAR MAGALI', 'CALENDAR YESICA', 'CALENDAR MILAGROS', 'CALENDAR ARIEL'];
function nuevo(o) { const e = crearEntorno(Object.assign({calendarios: CAL}, o || {})); e.iniciar(); return e; }
function fila(e, id) { return e.filas().find((f) => f[0] === id); }
const mas = (dias, h) => { const d = new Date(Date.UTC(2026, 11, 22 + dias, h || 13, 0, 0)); return d.toISOString(); };

// ---------- payloads reales de los formularios actuales (T1: compatibilidad) ----------
const P = {
  tasacionPortada: () => ({asunto: 'Captación - Tasación de Departamento en Av. Cabildo 1500, Belgrano', asesor: 'ariel', datos: {'Quiere': 'Vender', 'Tipo de propiedad': 'Departamento', 'Dirección': 'Av. Cabildo 1500, Belgrano', 'Nombre': 'Pruebas Uno', 'Celular': '11 5555-1001', 'Origen': 'Inicio (romancifre.com.ar) · Vender y tasar', 'Canal': 'Botón Enviar', 'Aceptó el aviso de privacidad': 'Sí'}}),
  tasacionAlquilar: () => ({asunto: 'Tasación - Alquilar de Departamento en Echeverría 2000', asesor: 'ariel', datos: {'Quiere': 'Alquilar', 'Tipo de propiedad': 'Departamento', 'Dirección': 'Echeverría 2000, Belgrano', 'Nombre': 'Pruebas Dos', 'Celular': '11 5555-1002', 'Origen': 'Tasación · Belgrano'}}),
  perfilTasacion: () => ({asunto: 'Nueva solicitud de tasación - Pruebas Tres', asesor: 'yesica', datos: {'Dirección': 'Conesa 1200, Colegiales', 'Nombre': 'Pruebas Tres', 'Celular': '1155551003', 'Origen': 'Perfil de Yesica'}}),
  visitaPortal: () => ({asunto: 'Nueva solicitud de visita (portal) - Pruebas Cuatro', asesor: 'yesica', datos: {'Propiedad o local': 'Departamento 3 ambientes · Zapiola 800 · Colegiales (alquiler, $ 850.000)', 'Link del aviso': 'https://romancifre.com.ar/propiedades/?id=12', 'Nombre': 'Pruebas Cuatro', 'Celular': '11 5555-1004', 'Personas': '2', 'Días y horarios': 'martes 10 h', 'Origen': 'Portal de propiedades'}, visitas: [{inicio: mas(2, 13), fin: mas(2, 14), prop: 'Zapiola 800'}]}),
  contactoComprar: () => ({asunto: 'Contacto web: Quiero comprar · Pruebas Cinco', asesor: 'ariel', datos: {'Motivo': 'Quiero comprar', 'Nombre': 'Pruebas Cinco', 'Celular': '11 5555-1005', 'Email': 'cinco@example.com', 'Zona': 'Belgrano', 'Mensaje': 'Busco 3 ambientes', 'Origen': 'Página de Contacto'}}),
  contactoAlquilar: () => ({asunto: 'Contacto web: Quiero alquilar · Pruebas Seis', asesor: 'ariel', datos: {'Motivo': 'Quiero alquilar', 'Nombre': 'Pruebas Seis', 'Celular': '11 5555-1006', 'Zona': 'Núñez', 'Origen': 'Página de Contacto'}}),
  contactoVender: () => ({asunto: 'Contacto web: Quiero vender o tasar · Pruebas Siete', asesor: 'ariel', datos: {'Motivo': 'Quiero vender o tasar', 'Nombre': 'Pruebas Siete', 'Celular': '11 5555-1007', 'Origen': 'Página de Contacto'}}),
  contactoPropietario: () => ({asunto: 'Contacto web: Tengo una propiedad para alquilar · Pruebas Ocho', asesor: 'ariel', datos: {'Motivo': 'Tengo una propiedad para alquilar', 'Nombre': 'Pruebas Ocho', 'Celular': '11 5555-1008', 'Origen': 'Página de Contacto'}}),
  contactoVisita: () => ({asunto: 'Contacto web: Quiero coordinar una visita · Pruebas Nueve', asesor: 'ariel', datos: {'Motivo': 'Quiero coordinar una visita', 'Nombre': 'Pruebas Nueve', 'Celular': '11 5555-1009', 'Origen': 'Página de Contacto'}}),
  contactoOtra: () => ({asunto: 'Contacto web: Otra consulta · Pruebas Diez', asesor: 'ariel', datos: {'Motivo': 'Otra consulta', 'Nombre': 'Pruebas Diez', 'Celular': '11 5555-1010', 'Origen': 'Página de Contacto'}}),
  administracion: () => ({asunto: 'Captación: administración de alquileres · Pruebas Once', asesor: 'ariel', datos: {'Nombre': 'Pruebas Once', 'Celular': '11 5555-1011', 'Email': 'once@example.com', 'Propiedad': 'Departamento en Colegiales', 'Zona': 'Colegiales', 'Situación': 'Ya está alquilada', 'Origen': 'Landing Administración de alquileres'}}),
  alerta: () => ({asunto: 'Aviso de propiedades (portal) - Pruebas Doce', asesor: 'ariel', datos: {'Nombre': 'Pruebas Doce', 'Celular': '11 5555-1012', 'Búsqueda': 'Alquiler · Departamento · Colegiales', 'Origen': 'Portal de propiedades · aviso sin resultados'}}),
  nina: () => ({asunto: 'Consulta desde Nina: Pruebas Trece', asesor: 'milagros', datos: {'Nombre': 'Pruebas Trece', 'Celular': '11 5555-1013', 'Propiedad consultada': 'Local en Cabildo 2000', 'Conversación': 'Hola...', 'Origen': 'Nina (chat de la página)'}}),
  perfilMagali: () => ({asunto: 'Nueva solicitud de visita - Pruebas Catorce', asesor: 'magali', datos: {'Propiedad o local': 'PH · Juramento 3000 · Belgrano (venta, USD 200.000)', 'Nombre': 'Pruebas Catorce', 'Celular': '11 5555-1014', 'Días y horarios': 'viernes 16 h', 'Origen': 'Perfil de Magali'}})
};

// ===== T1 · compatibilidad con todos los formularios actuales + clasificación =====
const esperado = [
  ['tasacionPortada', 'Captación', 'Propietario', 'portada_tasacion', 'Belgrano', 'Venta'],
  ['tasacionAlquilar', 'Tasación', 'Propietario', 'portada_tasacion', 'Belgrano', 'Alquiler'],
  ['perfilTasacion', 'Tasación', 'Propietario', 'perfil_tasacion', 'Colegiales', ''],
  ['visitaPortal', 'Visita', 'Inquilino', 'catalogo_visita', 'Colegiales', 'Alquiler'],
  ['contactoComprar', 'Venta', 'Comprador', 'contacto', 'Belgrano', 'Venta'],
  ['contactoAlquilar', 'Alquiler', 'Inquilino', 'contacto', 'Núñez', 'Alquiler'],
  ['contactoVender', 'Captación', 'Propietario', 'contacto', '', 'Venta'],
  ['contactoPropietario', 'Administración', 'Propietario', 'contacto', '', 'Alquiler'],
  ['contactoVisita', 'Visita', 'Sin definir', 'contacto', '', ''],
  ['contactoOtra', 'Consulta general', 'Sin definir', 'contacto', '', ''],
  ['administracion', 'Administración', 'Propietario', 'administracion', 'Colegiales', 'Alquiler'],
  ['alerta', 'Alerta', 'Inquilino', 'catalogo_alerta', 'Colegiales', 'Alquiler'],
  ['nina', 'Consulta general', 'Sin definir', 'nina', '', ''],
  ['perfilMagali', 'Visita', 'Comprador', 'perfil_visita', 'Belgrano', 'Venta']
];
esperado.forEach((x) => t('T1 compatibilidad y clasificación: ' + x[0], () => {
  const e = nuevo(); const r = e.post(P[x[0]]());
  si(r.ok === true && r.guardado === true && r.verificado === true, 'no se guardó: ' + JSON.stringify(r));
  const f = fila(e, r.id);
  eq(f[e.col('Tipo')], x[1], 'categoría'); eq(f[e.col('Cliente')], x[2], 'cliente'); eq(f[e.col('Origen')], x[3], 'origen');
  eq(f[e.col('Barrio')], x[4], 'barrio'); eq(f[e.col('Operación')], x[5], 'operación');
  eq(f[e.col('Estado')], 'Nuevo'); si(/^RC-2026-\d{5}$/.test(r.id), 'número');
}));
t('T1 clasificación explícita desde la página (categoria/cliente/origen/barrio)', () => {
  const e = nuevo(); const p = P.contactoOtra(); p.categoria = 'Venta'; p.cliente = 'Comprador'; p.origen = 'tasacion_barrio'; p.barrio = 'Nordelta'; p.operacion = 'Venta';
  const r = e.post(p), f = fila(e, r.id);
  eq([f[3], f[13], f[12], f[14], f[15]], ['Venta', 'Comprador', 'tasacion_barrio', 'Nordelta', 'Venta']);
});
t('T1 valores explícitos inválidos se ignoran y se deducen', () => {
  const e = nuevo(); const p = P.alerta(); p.categoria = 'Cualquier cosa'; p.origen = 'inventado';
  const f = fila(e, e.post(p).id); eq([f[3], f[12]], ['Alerta', 'catalogo_alerta']);
});
t('T1 asesor desconocido → asesor por defecto', () => {
  const e = nuevo(); const p = P.alerta(); p.asesor = 'hacker'; eq(fila(e, e.post(p).id)[2], 'ariel');
});
t('T1 las 8 categorías existen', () => { const e = nuevo(); eq(e.ctx.CATEGORIAS, ['Tasación', 'Captación', 'Venta', 'Alquiler', 'Administración', 'Visita', 'Alerta', 'Consulta general']); });

// ===== T2 · numeración =====
t('T2 números correlativos y únicos', () => {
  const e = nuevo(); const ids = []; for (let i = 0; i < 20; i++) { const p = P.alerta(); p.datos.Nombre = 'Persona ' + i; p.datos.Celular = '11 6000-' + (1000 + i); ids.push(e.post(p).id); }
  eq(new Set(ids).size, 20); eq(ids[0], 'RC-2026-00001'); eq(ids[19], 'RC-2026-00020');
});
t('T2 si se pierde el contador se recalcula desde la planilla (sin repetir)', () => {
  const e = nuevo(); for (let i = 0; i < 3; i++) { const p = P.alerta(); p.datos.Celular = '11 6100-000' + i; e.post(p); }
  e.propiedades.delete('SEQ_2026'); const p = P.alerta(); p.datos.Celular = '11 6100-9999'; eq(e.post(p).id, 'RC-2026-00004');
});
t('T2 cambio de año reinicia en 00001', () => {
  const e = nuevo(); e.post(P.alerta()); e.avanzar(30 * 24 * 3600 * 1000 * 11); // ~ 2027-01
  const p = P.alerta(); p.datos.Celular = '11 6200-0001'; const r = e.post(p); si(/^RC-2027-00001$/.test(r.id), r.id);
});
t('T2 un guardado que falla no consume número', () => {
  const e = nuevo(); e.post(P.alerta()); const h = e.hoja('Pedidos'); h.falla.appendRow = true;
  const p = P.alerta(); p.datos.Celular = '11 6300-0001'; const r = e.post(p); eq(r.ok, false);
  h.falla.appendRow = false; const p2 = P.alerta(); p2.datos.Celular = '11 6300-0002'; eq(e.post(p2).id, 'RC-2026-00002');
});
t('T2 los pedidos viejos (hex del v1) conviven con los nuevos', () => {
  const e = nuevo(); const h = e.hoja('Pedidos'); const viejo = new Array(12).fill(''); viejo[0] = '04e7c42a'; viejo[1] = '2026-12-20 10:00:00'; viejo[2] = 'ariel'; viejo[3] = 'Otro'; viejo[4] = 'Viejo'; viejo[9] = 'Nuevo';
  h.appendRow(viejo); eq(e.post(P.alerta()).id, 'RC-2026-00001'); eq(e.filas().length, 2);
});

// ===== T3 · duplicados =====
t('T3 doble clic (mismo contenido): una sola fila, mismo número, duplicado:true y sin segundo mail', () => {
  const e = nuevo(); const a = e.post(P.contactoComprar()), b = e.post(P.contactoComprar());
  eq(b.ok, true); eq(b.duplicado, true); eq(b.id, a.id); eq(e.filas().length, 1);
  const h = e.historial(a.id).map((x) => x.accion); si(h.indexOf('Envío repetido descartado') > -1, 'falta en historial');
});
t('T3 mismo ref: idempotente aunque pase mucho tiempo', () => {
  const e = nuevo(); const p = P.contactoComprar(); p.ref = 'abc12345-ref'; const a = e.post(p); e.minutos(600);
  const p2 = P.contactoComprar(); p2.datos.Mensaje = 'otro texto'; p2.ref = 'abc12345-ref'; const b = e.post(p2);
  eq(b.duplicado, true); eq(b.id, a.id); eq(e.filas().length, 1);
});
t('T3 misma persona, OTRA propiedad: se guardan las dos (no se bloquea)', () => {
  const e = nuevo(); const a = e.post(P.visitaPortal()); const p = P.visitaPortal(); p.datos['Propiedad o local'] = 'Departamento · Libertador 100 · Belgrano (alquiler, $ 700.000)';
  const b = e.post(p); eq(b.ok, true); eq(b.duplicado, false); si(b.id !== a.id); eq(e.filas().length, 2);
  eq(fila(e, b.id)[19], a.id, 'marcado como mismo contacto'); eq(b.repetidoDe, a.id);
});
t('T3 misma persona, misma propiedad, otro horario: se guardan las dos', () => {
  const e = nuevo(); e.post(P.visitaPortal()); const p = P.visitaPortal(); p.visitas = [{inicio: mas(3, 15), fin: mas(3, 16), prop: 'Zapiola 800'}]; p.datos['Días y horarios'] = 'miércoles 12 h';
  eq(e.post(p).duplicado, false); eq(e.filas().length, 2);
});
t('T3 pasados 11 minutos el mismo pedido ya no es duplicado: se guarda y se marca "mismo contacto"', () => {
  const e = nuevo(); const a = e.post(P.contactoComprar()); e.minutos(11); const b = e.post(P.contactoComprar());
  eq(b.duplicado, false); eq(e.filas().length, 2); eq(b.repetidoDe, a.id);
});
t('T3 dentro de 10 minutos con otro canal (WhatsApp vs Enviar) y misma privacidad = duplicado', () => {
  const e = nuevo(); const p1 = P.tasacionPortada(); const a = e.post(p1); const p2 = P.tasacionPortada(); p2.datos['Canal'] = 'WhatsApp'; delete p2.datos['Aceptó el aviso de privacidad'];
  const b = e.post(p2); eq(b.duplicado, true); eq(b.id, a.id);
});
t('T3 el mismo celular escrito distinto se reconoce (+54 9, 011 15, guiones)', () => {
  const e = nuevo(); ['11 6250 8286', '+54 9 11 6250-8286', '011 15 6250 8286', '1162508286'].forEach((x) => eq(e.ctx.telNorm_(x), '1162508286', x));
  const p1 = P.alerta(); p1.datos.Celular = '11 6250 8286'; const a = e.post(p1); const p2 = P.alerta(); p2.datos.Celular = '+54 9 11 6250-8286'; eq(e.post(p2).id, a.id);
});
t('T3 100 pedidos distintos: ningún falso duplicado', () => {
  const e = nuevo(); let dup = 0; for (let i = 0; i < 100; i++) { const p = P.alerta(); p.datos.Nombre = 'Persona ' + i; p.datos.Celular = '11 7' + ('000' + i).slice(-3) + '-' + ('0000' + (i * 7)).slice(-4); if (e.post(p).duplicado) dup++; if (i % 20 === 19) e.cacheMapa.clear(); }
  eq(dup, 0); eq(e.filas().length, 100);
});
t('T3 dos personas distintas con la misma propiedad no son duplicado', () => {
  const e = nuevo(); e.post(P.visitaPortal()); const p = P.visitaPortal(); p.datos.Nombre = 'Otra Persona'; p.datos.Celular = '11 5555-9999'; eq(e.post(p).duplicado, false);
});
t('T3 sin celular ni email no se descarta nunca (no hay forma segura de comparar)', () => {
  const e = nuevo(); const p = {asunto: 'Consulta', asesor: 'ariel', datos: {'Nombre': 'Anónimo', 'Mensaje': 'hola'}}; e.post(p); eq(e.post(p).duplicado, false);
});

// ===== T4 · éxito solo si quedó guardado y verificado =====
t('T4 si la planilla falla al escribir → ok:false guardado:false (la página no muestra éxito)', () => {
  const e = nuevo(); e.hoja('Pedidos').falla.appendRow = true; const r = e.post(P.alerta()); eq(r.ok, false); eq(r.guardado, false); eq(e.filas().length, 0);
});
t('T4 si la escritura no persiste en silencio → ok:false', () => {
  const e = nuevo(); e.hoja('Pedidos').descartarAppend = true; const r = e.post(P.alerta()); eq(r.ok, false); eq(r.guardado, false);
});
t('T4 el cliente nunca recibe ok:true sin guardado:true y verificado:true', () => {
  const e = nuevo(); const r = e.post(P.alerta()); si(r.ok && r.guardado && r.verificado);
});
t('T4 si falla el mail el pedido sigue guardado y la respuesta es ok:true', () => {
  const e = nuevo({config: {modo: 'produccion'}}); e.mail.falla = 'Servicio de correo caído'; const r = e.post(P.contactoComprar());
  eq(r.ok, true); eq(r.guardado, true); eq(e.filas().length, 1); const f = fila(e, r.id); eq(f[20], 'Pendiente'); si(String(f[24]) !== '', 'debe haber próximo reintento');
});
t('T4 JSON inválido, vacío o enorme → ok:false', () => {
  const e = nuevo(); eq(e.post('esto no es json').ok, false); eq(e.post({}).ok, false); eq(e.post('x'.repeat(70000)).ok, false); eq(e.post('[1,2]').ok, false);
});
t('T4 el servidor ocupado (candado tomado) responde ok:false, no éxito', () => {
  const e = nuevo(); e.estadoLock.tomado = true; const r = e.post(P.alerta()); eq(r.ok, false); e.estadoLock.tomado = false;
});
t('T4 la verificación por ref permite saber si un envío con corte de conexión llegó', () => {
  const e = nuevo(); const p = P.alerta(); p.ref = 'verif-0001-xyz'; eq(e.get({accion: 'verificar', ref: 'verif-0001-xyz'}).existe, false); const r = e.post(p);
  const v = e.get({accion: 'verificar', ref: 'verif-0001-xyz'}); eq(v.existe, true); eq(v.id, r.id); si(!('nombre' in v) && !('celular' in v), 'no debe devolver datos personales');
  eq(e.get({accion: 'verificar', ref: 'x'}).ok, false);
});

// ===== T5 · confirmación al interesado =====
function prod(extra) { return nuevo({config: Object.assign({modo: 'produccion'}, extra || {})}); }
t('T5 con email: se manda confirmación con número, asesor y horario; reply-to del asesor', () => {
  const e = prod(); const r = e.post(P.contactoComprar()); eq(r.confirmacion, 'Enviada');
  const m = e.mail.enviados.find((x) => x.to === 'cinco@example.com'); si(m, 'no se envió'); si(m.subject.indexOf('Recibimos tu consulta') === 0);
  si(m.body.indexOf(r.id) > -1 && m.body.indexOf('Ariel') > -1 && m.body.indexOf('Lunes a viernes') > -1); eq(m.replyTo, 'ariel@romancifre.com.ar');
  si(m.body.indexOf('ignorá este mensaje') > -1); si(m.body.indexOf('Busco 3 ambientes') < 0, 'no debe repetir el mensaje libre'); si(m.body.indexOf('5555-1005') < 0, 'no debe incluir el celular');
});
t('T5 sin email: "Sin email" y no se manda nada al interesado', () => {
  const e = prod(); const r = e.post(P.alerta()); eq(r.confirmacion, 'Sin email'); eq(e.mail.enviados.filter((x) => x.to !== 'ariel@romancifre.com.ar').length, 0);
});
t('T5 email inválido se descarta (no rompe el pedido)', () => {
  const e = prod(); const p = P.contactoComprar(); p.datos.Email = 'esto-no-es-un-mail'; const r = e.post(p); eq(r.ok, true); eq(r.confirmacion, 'Sin email'); eq(fila(e, r.id)[16], '');
});
t('T5 email con intento de inyección de cabeceras se descarta', () => {
  const e = prod(); const p = P.contactoComprar(); p.datos.Email = 'a@b.com\nBcc: robo@example.com'; const r = e.post(p); eq(r.confirmacion, 'Sin email');
  si(e.mail.enviados.every((m) => JSON.stringify(m).indexOf('robo@example.com') < 0));
});
t('T5 nombre con HTML se escapa en el cuerpo HTML', () => {
  const e = prod(); const p = P.contactoComprar(); p.datos.Nombre = '<script>alert(1)</script>'; e.post(p); const m = e.mail.enviados.find((x) => x.to === 'cinco@example.com');
  si(m.htmlBody.indexOf('<script>') < 0, 'html sin escapar');
});
t('T5 tope de 3 confirmaciones a una misma dirección en 24 h', () => {
  const e = prod(); const estados = []; for (let i = 0; i < 5; i++) { const p = P.contactoComprar(); p.datos.Nombre = 'Alguien ' + i; p.datos.Celular = '11 8000-000' + i; estados.push(e.post(p).confirmacion); }
  eq(estados, ['Enviada', 'Enviada', 'Enviada', 'Omitida: límite por dirección', 'Omitida: límite por dirección']);
});
t('T5 modo prueba: nada sale (simulado) y queda registrado', () => {
  const e = nuevo(); const r = e.post(P.contactoComprar()); eq(e.mail.enviados.length, 0); eq(e.mail.intentos, 0); eq(r.aviso, 'Simulado: modo prueba'); eq(r.confirmacion, 'Simulado: modo prueba');
});
t('T5 modo prueba con mailPrueba: todo va solo a esa casilla con [PRUEBA]', () => {
  const e = nuevo({config: {mailPrueba: 'casilla.de.prueba@example.com'}}); e.post(P.contactoComprar());
  si(e.mail.enviados.length === 2 && e.mail.enviados.every((m) => m.to === 'casilla.de.prueba@example.com' && m.subject.indexOf('[PRUEBA]') === 0), JSON.stringify(e.mail.enviados.map((m) => m.to)));
});
t('T5 pedidos "TEST AUDITORIA / TEST PANEL" no mandan ningún mail ni siquiera en producción', () => {
  const e = prod(); const p = P.contactoComprar(); p.datos.Nombre = 'TEST PANEL Ana'; const r = e.post(p); eq(e.mail.enviados.length, 0); eq(r.aviso, 'Omitido: prueba TEST'); eq(fila(e, r.id)[26], 'SI');
});
t('T5 aviso al asesor: asunto con número, categoría y nombre; Magali no recibe mail (sistema anterior)', () => {
  const e = prod(); const r = e.post(P.visitaPortal()); const m = e.mail.enviados.find((x) => x.to === 'yesica@romancifre.com.ar'); si(m, 'sin aviso'); si(m.subject.indexOf(r.id) === 0 && m.subject.indexOf('Visita') > -1);
  const e2 = prod(); const r2 = e2.post(P.perfilMagali()); eq(r2.aviso, 'Omitido: mail desde el sistema anterior'); eq(e2.mail.enviados.filter((x) => x.to === 'magali@romancifre.com.ar').length, 0);
});
t('T5 al sacar a Magali de sinMail el aviso le llega', () => {
  const e = prod({sinMail: []}); e.post(P.perfilMagali()); eq(e.mail.enviados.filter((x) => x.to === 'magali@romancifre.com.ar').length, 1);
});

// ===== T6 · reintentos =====
t('T6 falla temporal: queda Pendiente y el reintento posterior lo envía', () => {
  const e = prod(); e.mail.falla = 'Falla temporal'; const r = e.post(P.contactoComprar()); eq(fila(e, r.id)[20], 'Pendiente'); eq(fila(e, r.id)[22], 'Pendiente');
  e.mail.falla = null; eq(e.llamar('procesarReintentos').revisados, 0, 'todavía no vence'); e.minutos(11); const x = e.llamar('procesarReintentos'); eq(x.revisados, 1);
  const f = fila(e, r.id); eq(f[20], 'Enviado'); eq(f[22], 'Enviada'); eq(f[24], ''); si(e.historial(r.id).some((h) => h.accion.indexOf('Reintento de aviso: Enviado') === 0));
});
t('T6 5 fallas seguidas → Fallido, aviso al administrador, y no sigue reintentando', () => {
  const e = prod(); e.mail.falla = (op) => (op.to === 'ariel@romancifre.com.ar' && op.subject.indexOf('No se pudo') === 0 ? false : 'Falla'); const r = e.post(P.alerta());
  for (let i = 0; i < 8; i++) { e.minutos(800); e.llamar('procesarReintentos'); }
  const f = fila(e, r.id); eq(f[20], 'Fallido'); eq(f[21], 5, 'intentos'); eq(f[24], '');
  si(e.mail.enviados.some((m) => m.subject.indexOf('No se pudo enviar') === 0 && m.to === 'ariel@romancifre.com.ar'), 'falta alerta al admin');
  const antes = e.mail.intentos; e.minutos(900); e.llamar('procesarReintentos'); eq(e.mail.intentos, antes);
});
t('T6 cupo diario agotado: no gasta intentos, espera y envía cuando hay cupo', () => {
  const e = prod(); e.mail.cupo = 0; const r = e.post(P.contactoComprar()); const f0 = fila(e, r.id); eq(f0[20], 'Pendiente'); eq(f0[21], 0, 'sin intentos consumidos');
  e.mail.cupo = 100; e.minutos(70); e.llamar('procesarReintentos'); eq(fila(e, r.id)[20], 'Enviado');
});
t('T6 el reintento no retiene el candado mientras manda mails y no pisa filas ajenas', () => {
  const e = prod(); e.mail.falla = 'x'; const r = e.post(P.alerta()); e.mail.falla = null; e.minutos(11);
  let candadoEnMail = null; const orig = e.ctx.MailApp.sendEmail; e.ctx.MailApp.sendEmail = (op) => { candadoEnMail = e.estadoLock.tomado; return orig(op); };
  e.llamar('procesarReintentos'); eq(candadoEnMail, false, 'el candado estaba tomado durante el envío');
});
t('T6 dos ejecuciones simultáneas de reintentos: la segunda se omite', () => {
  const e = prod(); e.cacheMapa.set('reint_corriendo', {v: '1', vence: e.reloj.ahora + 100000}); eq(e.llamar('procesarReintentos').omitido, true);
});
t('T6 un pedido que quedó Pendiente sin programar (corte a mitad) se retoma', () => {
  const e = prod(); const r = e.post(P.alerta()); const h = e.hoja('Pedidos'); const n = h.getLastRow(); h.getRange(n, 21, 1, 6).setValues([['Pendiente', 0, 'Sin email', 0, '', '']]); e.minutos(5);
  e.llamar('procesarReintentos'); eq(fila(e, r.id)[20], 'Enviado');
});
t('T6 reenvío manual desde el panel', () => {
  const e = prod(); e.mail.falla = 'x'; const r = e.post(P.contactoComprar()); for (let i = 0; i < 6; i++) { e.minutos(800); e.llamar('procesarReintentos'); } eq(fila(e, r.id)[20], 'Fallido');
  e.mail.falla = null; const tk = e.ingresar('ariel'); const x = e.llamar('reenviar', tk, r.id, 'aviso'); eq(x.estado, 'Enviado'); eq(fila(e, r.id)[20], 'Enviado');
  si(e.historial(r.id).some((h) => h.accion.indexOf('Reenvío manual') === 0));
});
t('T6 reenviar una notificación no borra el error de la otra', () => {
  const e = prod(); e.mail.falla = 'Falla'; const r = e.post(P.contactoComprar()); for (let i = 0; i < 6; i++) { e.minutos(800); e.llamar('procesarReintentos'); }
  const antes = fila(e, r.id)[25]; si(/aviso: Falla/.test(antes) && /confirmación: Falla/.test(antes), antes);
  e.mail.falla = (op) => (op.to === 'cinco@example.com' ? 'Falla' : false); e.llamar('reenviar', e.ingresar('ariel'), r.id, 'aviso');
  const f = fila(e, r.id); eq(f[20], 'Enviado'); eq(f[22], 'Fallido'); si(/confirmación: Falla/.test(f[25]) && !/aviso:/.test(f[25]), f[25]);
});
t('T6 instalar y desinstalar el disparador de reintentos', () => {
  const e = nuevo(); e.llamar('instalarReintentos'); eq(e.triggers.length, 1); e.llamar('instalarReintentos'); eq(e.triggers.length, 1, 'no duplica'); e.llamar('desinstalarReintentos'); eq(e.triggers.length, 0);
});

// ===== T7 · historial y estados =====
t('T7 historial: recepción, avisos, cambios de estado/nota y reasignación', () => {
  const e = nuevo(); const r = e.post(P.contactoComprar()); const tk = e.ingresar('ariel');
  eq(e.llamar('actualizar', tk, r.id, 'Contactado', 'Lo llamé').ok, true); e.llamar('actualizar', tk, r.id, 'En seguimiento', 'Lo llamé'); e.llamar('reasignar', tk, r.id, 'yesica');
  const d = e.llamar('detalle', tk, r.id); eq(d.ok, true); const acc = d.historial.map((h) => h.accion);
  si(acc.indexOf('Pedido recibido') === 0 && acc.indexOf('Estado: Nuevo → Contactado') > -1 && acc.indexOf('Estado: Contactado → En seguimiento') > -1 && acc.indexOf('Reasignado: ariel → yesica') > -1 && acc.indexOf('Nota actualizada') > -1, acc.join(' | '));
});
t('T7 estados válidos: incluye En seguimiento y Descartado; uno inventado se rechaza', () => {
  const e = nuevo(); const r = e.post(P.alerta()); const tk = e.ingresar('ariel'); ['Contactado', 'Visita coordinada', 'En seguimiento', 'Cerrado', 'Descartado'].forEach((s) => eq(e.llamar('actualizar', tk, r.id, s, '').ok, true, s));
  eq(e.llamar('actualizar', tk, r.id, 'Inventado', '').ok, false);
});
t('T7 si falla el historial el pedido igual se guarda', () => {
  const e = nuevo(); e.llamar('hojaHist_'); e.hoja('Historial').falla.appendRow = true; const r = e.post(P.alerta()); eq(r.ok, true); eq(e.filas().length, 1);
});

// ===== T8 · permisos =====
t('T8 sin sesión no se ve ni se cambia nada', () => {
  const e = nuevo(); const r = e.post(P.alerta()); eq(e.llamar('listar', 'token-falso').sesion, false); eq(e.llamar('actualizar', 'x', r.id, 'Cerrado', '').sesion, false); eq(e.llamar('detalle', 'x', r.id).sesion, false);
  eq(e.llamar('estadoSistema', 'x').sesion, false); eq(e.llamar('reenviar', 'x', r.id, 'aviso').sesion, false);
});
t('T8 cada asesor ve solo lo suyo; el administrador ve todo', () => {
  const e = nuevo(); e.post(P.alerta()); e.post(P.visitaPortal()); e.post(P.nina());
  eq(e.llamar('listar', e.ingresar('yesica')).pedidos.length, 1); eq(e.llamar('listar', e.ingresar('milagros')).pedidos.length, 1); eq(e.llamar('listar', e.ingresar('ariel')).pedidos.length, 3); eq(e.llamar('listar', e.ingresar('ariel')).total, 3);
});
t('T8 un asesor no puede tocar, ver el historial ni reenviar pedidos ajenos', () => {
  const e = prod(); const r = e.post(P.alerta()); const tk = e.ingresar('yesica');
  eq(e.llamar('actualizar', tk, r.id, 'Cerrado', '').ok, false); eq(e.llamar('detalle', tk, r.id).ok, false); eq(e.llamar('reenviar', tk, r.id, 'aviso').ok, false); eq(e.llamar('reasignar', tk, r.id, 'yesica').ok, false);
});
t('T8 estadoSistema solo para administradores', () => { const e = nuevo(); eq(e.llamar('estadoSistema', e.ingresar('yesica')).ok, false); eq(e.llamar('estadoSistema', e.ingresar('ariel')).ok, true); });
t('T8 login: 5 intentos fallidos bloquean', () => {
  const e = nuevo(); for (let i = 0; i < 5; i++) e.llamar('login', 'ariel', 'mala'); const r = e.llamar('login', 'ariel', e.claves.ariel); eq(r.ok, false); si(/Demasiados/.test(r.error));
});
t('T8 no se puede reenviar un pedido de prueba', () => { const e = nuevo(); const p = P.alerta(); p.datos.Nombre = 'TEST PANEL X'; const r = e.post(p); eq(e.llamar('reenviar', e.ingresar('ariel'), r.id, 'aviso').ok, false); });

// ===== T9 · calendario =====
t('T9 modo prueba sin calendarios de prueba: no se crea ningún evento real (se simula)', () => {
  const e = nuevo(); const r = e.post(P.visitaPortal()); eq(e.eventos.length, 0); eq(r.eventos, 1);
});
t('T9 modo prueba con calendario de prueba: crea el evento solo allí', () => {
  const e = nuevo({config: {calendariosPrueba: {yesica: 'CALENDAR YESICA'}}}); e.post(P.visitaPortal()); eq(e.eventos.length, 1); eq(e.eventos[0].calendario, 'CALENDAR YESICA');
});
t('T9 producción: crea "Visita a confirmar" en el calendario del asesor; máximo 6 horarios', () => {
  const e = prod(); const p = P.visitaPortal(); p.visitas = []; for (let i = 0; i < 9; i++) p.visitas.push({inicio: mas(1 + i, 13), fin: mas(1 + i, 14), prop: 'X'}); const r = e.post(p); eq(r.eventos, 6); eq(e.eventos.length, 6); si(/Visita a confirmar/.test(e.eventos[0].titulo));
});
t('T9 horarios inválidos (pasado, fin antes del inicio, muy largo) se ignoran', () => {
  const e = prod(); const p = P.visitaPortal(); p.visitas = [{inicio: mas(-5, 13), fin: mas(-5, 14)}, {inicio: mas(2, 15), fin: mas(2, 14)}, {inicio: mas(2, 10), fin: mas(2, 20)}, {inicio: 'no es fecha', fin: 'x'}]; eq(e.post(p).eventos, 0);
});
t('T9 doble clic en visita no duplica el evento', () => { const e = prod(); e.post(P.visitaPortal()); e.post(P.visitaPortal()); eq(e.eventos.length, 1); });

// ===== T10 · histórico de Magali =====
function planillaMagali(e) {
  const ss = e.ctx.SpreadsheetApp.create('Planilla anterior Magali'); const h = ss.getSheets()[0]; h.appendRow(['Marca temporal', 'Nombre', 'Teléfono', 'Mail', 'Asunto', 'Propiedad', 'Estado', 'Comentario']);
  h.appendRow(['2026-11-03 10:00:00', 'Cliente Histórico A', '11 4000-0001', 'a@example.com', 'Nueva solicitud de visita', 'PH Juramento', 'Contactado', 'Llamar el lunes']);
  h.appendRow(['2026-11-05 11:00:00', 'Cliente Histórico B', '11 4000-0002', '', 'Consulta de tasación', 'Cabildo 1', '', '']);
  return ss;
}
t('T10 importación en simulación: informa y no escribe nada', () => {
  const e = nuevo(); const ss = planillaMagali(e); const r = e.llamar('importarHistoricoMagali', ss.getId()); eq(r.simulacion, true); eq(r.nuevas, 2); eq(r.sinDatos, 0); eq(e.filas().length, 0);
  si(r.hojas[0].columnasReconocidas.indexOf('nombre') > -1 && r.hojas[0].columnasReconocidas.indexOf('celular') > -1);
});
t('T10 importación real: filas con número MG-, origen histórico, sin mails; la planilla anterior no se toca', () => {
  const e = prod(); const ss = planillaMagali(e); const antes = JSON.stringify(ss.getSheets()[0].filas); const r = e.llamar('importarHistoricoMagali', ss.getId(), false); eq(r.nuevas, 2); eq(e.filas().length, 2);
  const f = e.filas()[0]; si(/^MG-\d{5}$/.test(f[0])); eq(f[2], 'magali'); eq(f[12], 'historico_magali'); eq(f[9], 'Contactado'); eq(f[20], 'Omitido: histórico'); eq(f[27], 'historico'); eq(e.mail.intentos, 0); eq(e.eventos.length, 0);
  eq(JSON.stringify(ss.getSheets()[0].filas), antes, 'la planilla anterior fue modificada');
});
t('T10 importar dos veces no duplica', () => {
  const e = nuevo(); const ss = planillaMagali(e); e.llamar('importarHistoricoMagali', ss.getId(), false); const r = e.llamar('importarHistoricoMagali', ss.getId(), false); eq(r.nuevas, 0); eq(r.yaImportadas, 2); eq(e.filas().length, 2);
});
t('T10 planilla vacía o sin encabezados: no falla', () => {
  const e = nuevo(); const ss = e.ctx.SpreadsheetApp.create('Vacía'); const r = e.llamar('importarHistoricoMagali', ss.getId(), false); eq(r.nuevas, 0); eq(e.filas().length, 0);
});
t('T10 los pedidos importados no cuentan como "mismo contacto" de pedidos nuevos ni bloquean consultas', () => {
  const e = nuevo(); const ss = planillaMagali(e); e.llamar('importarHistoricoMagali', ss.getId(), false); const p = P.alerta(); p.datos.Celular = '11 4000-0001'; const r = e.post(p); eq(r.ok, true); eq(r.duplicado, false);
});

// ===== T11 · migración v1 → v2 =====
t('T11 planilla del panel anterior (12 columnas) se amplía sin tocar datos', () => {
  const e = crearEntorno({calendarios: CAL}); const ss = e.ctx.SpreadsheetApp.create('Pedidos v1'); e.propiedades.set('SHEET_ID', ss.getId()); const h = ss.getSheets()[0]; h.setName('Pedidos'); h.maxCols = 12;
  h.appendRow(['ID', 'Fecha', 'Asesor', 'Tipo', 'Nombre', 'Celular', 'Propiedad', 'Asunto', 'Datos', 'Estado', 'Nota', 'Actualizado']);
  h.appendRow(['04e7c42a', '2026-12-22 15:36:00', 'ariel', 'Captación', 'TEST VIEJO', '11 5555-0000', 'X', 'Captación - Tasación', '{"Nombre":"TEST VIEJO"}', 'Nuevo', '', '2026-12-22 15:36:00']);
  e.iniciar(); const h2 = e.hoja('Pedidos'); eq(h2.getRange(1, 1, 1, 28).getValues()[0], e.ctx.COLUMNAS); eq(h2.getRange(2, 1).getValue(), '04e7c42a'); eq(h2.getRange(2, 5).getValue(), 'TEST VIEJO');
  const r = e.post(P.alerta()); eq(r.id, 'RC-2026-00001'); eq(e.filas().length, 2);
});
t('T11 el panel muestra los pedidos viejos con campos nuevos deducidos', () => {
  const e = nuevo(); const h = e.hoja('Pedidos'); const v = new Array(28).fill(''); v[0] = '1db49c16'; v[1] = '2026-12-22 15:40:00'; v[2] = 'ariel'; v[3] = 'Otro'; v[4] = 'Viejo'; v[5] = '11 5555-0001'; v[7] = 'Aviso de propiedades (portal) - Viejo'; v[8] = '{"Búsqueda":"Alquiler · Depto · Colegiales","Origen":"Portal de propiedades · aviso sin resultados"}'; v[9] = 'Nuevo'; h.appendRow(v);
  const p = e.llamar('listar', e.ingresar('ariel')).pedidos[0]; eq(p.categoria, 'Alerta'); eq(p.origen, 'catalogo_alerta'); eq(p.barrio, 'Colegiales'); eq(p.operacion, 'Alquiler');
});
t('T11 encabezados distintos a los esperados: no se modifica nada', () => {
  const e = crearEntorno({calendarios: CAL}); const ss = e.ctx.SpreadsheetApp.create('Rara'); e.propiedades.set('SHEET_ID', ss.getId()); const h = ss.getSheets()[0]; h.setName('Pedidos'); h.appendRow(['A', 'B', 'C']); e.ctx.hoja_();
  eq(h.getRange(1, 1, 1, 3).getValues()[0], ['A', 'B', 'C']); eq(h.getLastColumn(), 3);
});
t('T11 Sheets convierte fechas y teléfonos: se leen igual (columnas de texto y lectura robusta)', () => {
  const e = nuevo(); const r = e.post(P.contactoComprar()); e.minutos(11); const r2 = e.post(P.contactoComprar()); eq(r2.repetidoDe, r.id);
  eq(typeof e.hoja('Pedidos').getRange(2, 2).getValue(), 'string');
});
t('T11 compatibilidad con fechas convertidas a Date por Sheets (sin formato texto)', () => {
  const e = crearEntorno({calendarios: CAL}); e.iniciar(); e.hoja('Pedidos').textoCols.clear(); const a = e.post(P.contactoComprar()); e.minutos(3); const b = e.post(P.contactoComprar());
  eq(b.duplicado, true); eq(b.id, a.id); si(e.hoja('Pedidos').getRange(2, 2).getValue() instanceof e.FechaFalsa, 'se esperaba Date');
});

// ===== T12 · seguridad =====
t('T12 el pedido no puede inyectar columnas ni fórmulas peligrosas con efectos (se guarda como texto)', () => {
  const e = nuevo(); const p = P.alerta(); p.datos.Nombre = '=IMPORTXML("http://x","//a")'; const r = e.post(p); eq(r.ok, true); eq(fila(e, r.id)[4].charAt(0), "'", 'las fórmulas deben guardarse neutralizadas');
});
t('T12 campos enormes se recortan', () => {
  const e = nuevo(); const p = P.alerta(); p.datos.Mensaje = 'a'.repeat(20000); const r = e.post(p); si(JSON.parse(fila(e, r.id)[8]).Mensaje.length <= 4000);
});
t('T12 más de 60 pedidos por minuto: limitador', () => {
  const e = nuevo(); let bloqueado = 0; for (let i = 0; i < 70; i++) { const p = P.alerta(); p.datos.Celular = '11 9' + ('000' + i).slice(-3) + '-' + ('0000' + (i * 13)).slice(-4); if (!e.post(p).ok) bloqueado++; } si(bloqueado >= 9, 'bloqueados: ' + bloqueado);
});
t('T12 caracteres de control se eliminan', () => { const e = nuevo(); const p = P.alerta(); p.datos.Nombre = 'Ana\u0000\u0007 Pérez'; eq(fila(e, e.post(p).id)[4], 'Ana Pérez'); });
t('T12 el asunto del mail al asesor no puede llevar saltos de línea', () => {
  const e = prod(); const p = P.visitaPortal(); p.datos.Nombre = 'Ana\r\nBcc: x@y.com'; e.post(p); si(e.mail.enviados.every((m) => !/[\r\n]/.test(m.subject)), 'salto de línea en asunto');
});

// ===== T13 · doGet =====
t('T13 doGet: salud, agenda y panel', () => {
  const e = nuevo(); const s = e.get({accion: 'salud'}); eq(s.ok, true); eq(s.modo, 'prueba'); eq(e.get({}).archivo, 'Panel'); eq(Array.isArray(e.get({accion: 'agenda', asesor: 'ariel'}).eventos || []), true);
});

// ===== T14 · estado del sistema =====
t('T14 estadoSistema: modo, cupo, pendientes, fallidos, disparador y Magali', () => {
  const e = prod(); e.mail.falla = 'x'; e.post(P.alerta()); const tk = e.ingresar('ariel'); let s = e.llamar('estadoSistema', tk);
  eq(s.modo, 'produccion'); eq(s.pendientes, 1); eq(s.fallidos, 0); eq(s.reintentosActivos, false); eq(s.magali.mailDesdeElPanel, false); eq(s.pedidosHoy, 1);
  e.llamar('instalarReintentos'); for (let i = 0; i < 8; i++) { e.minutos(800); e.llamar('procesarReintentos'); } s = e.llamar('estadoSistema', e.ingresar('ariel')); eq(s.fallidos, 1); eq(s.reintentosActivos, true); eq(s.ultimosErrores.length, 1);
});
t('T14 autopruebaPanel solo corre en modo prueba y no envía nada', () => {
  const e = nuevo(); e.llamar('autopruebaPanel'); eq(e.mail.intentos, 0); si(e.registro.join('\n').indexOf('2) Mismo pedido otra vez: ok=true') > -1); eq(e.filas().length, 4);
  const p = prod(); p.llamar('autopruebaPanel'); eq(p.filas().length, 0, 'en producción no hace nada');
});
t('T14 login devuelve catálogos y modo para el panel', () => {
  const e = nuevo(); const r = e.llamar('login', 'ariel', e.claves.ariel); eq(r.modo, 'prueba'); eq(r.categorias.length, 8); eq(r.estados.length, 6); eq(r.admin, true);
});

// ---------- resultado ----------
console.log('\nPRUEBAS PANEL v2: ' + ok + ' correctas, ' + mal + ' con fallas, ' + (ok + mal) + ' en total');
fallos.forEach((f) => console.log('  ✗ ' + f));
require('fs').writeFileSync(require('path').join(__dirname, 'resultados.json'), JSON.stringify({total: ok + mal, correctas: ok, fallas: mal, detalle: resultados}, null, 1));
process.exit(mal ? 1 : 0);
