'use strict';
/** Imprime los mails que enviaría el sistema para un pedido ficticio (capturados en el simulador, no se envía nada). */
const {crearEntorno} = require('./gas_mock.js');
const e = crearEntorno({calendarios: [], config: {modo: 'produccion'}}); e.iniciar();
const r = e.post({asunto: 'Contacto web: Quiero comprar · Sofía Demo', asesor: 'ariel', datos: {'Motivo': 'Quiero comprar', 'Nombre': 'Sofía Demo', 'Celular': '11 5555-2003', 'Email': 'sofia@example.com', 'Zona': 'Belgrano', 'Mensaje': 'Busco 3 ambientes con cochera', 'Origen': 'Página de Contacto'}});
const out = {id: r.id, aviso: e.mail.enviados.find((m) => m.to === 'ariel@romancifre.com.ar'), confirmacion: e.mail.enviados.find((m) => m.to === 'sofia@example.com')};
require('fs').writeFileSync(process.argv[2] || 'ejemplo_mails.json', JSON.stringify(out, null, 1));
console.log('Asunto aviso:', out.aviso.subject, '\nAsunto confirmación:', out.confirmacion.subject, '\n\n' + out.confirmacion.body);
