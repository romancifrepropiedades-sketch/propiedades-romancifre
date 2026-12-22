'use strict';
/** Datos FICTICIOS para probar el panel (nombres y teléfonos inventados; mails @example.com). */
const mas = (d, h) => new Date(Date.UTC(2026, 11, 22 + d, h, 0, 0)).toISOString();
module.exports = function sembrar(e) {
  const post = (o) => e.post(o);
  e.cfg('modo', 'produccion');           // solo para generar avisos reales-simulados y fallas; se vuelve a 'prueba' al final
  e.cfg('sinMail', ['magali']);
  const r = {};
  r.tas = post({asunto: 'Captación - Tasación de Departamento en Av. Cabildo 1500', asesor: 'ariel', datos: {'Quiere': 'Vender', 'Tipo de propiedad': 'Departamento', 'Dirección': 'Av. Cabildo 1500, Belgrano', 'Nombre': 'Laura Ficticia', 'Celular': '11 5555-2001', 'Email': 'laura@example.com', 'Origen': 'Inicio (romancifre.com.ar) · Vender y tasar', 'Canal': 'Botón Enviar'}});
  e.minutos(2);
  r.pt = post({asunto: 'Nueva solicitud de tasación - Julia Muestra', asesor: 'yesica', datos: {'Dirección': 'Conesa 1200, Colegiales', 'Nombre': 'Julia Muestra', 'Celular': '11 5555-2012', 'Email': 'julia@example.com', 'Origen': 'Perfil de Yesica'}});
  e.minutos(3);
  r.vis = post({asunto: 'Nueva solicitud de visita (portal) - Martín Inventado', asesor: 'yesica', datos: {'Propiedad o local': 'Departamento 3 amb · Zapiola 800 · Colegiales (alquiler, $ 850.000)', 'Link del aviso': 'https://romancifre.com.ar/propiedades/?id=12', 'Nombre': 'Martín Inventado', 'Celular': '11 5555-2002', 'Personas': '2', 'Días y horarios': 'Martes 10 a 11 h', 'Origen': 'Portal de propiedades'}, visitas: [{inicio: mas(2, 13), fin: mas(2, 14), prop: 'Zapiola 800'}]});
  e.minutos(4);
  r.vis2 = post({asunto: 'Nueva solicitud de visita (portal) - Martín Inventado', asesor: 'yesica', datos: {'Propiedad o local': 'Local · Conesa 1200 · Colegiales (alquiler, $ 1.200.000)', 'Link del aviso': 'https://romancifre.com.ar/propiedades/?id=31', 'Nombre': 'Martín Inventado', 'Celular': '+54 9 11 5555-2002', 'Personas': '1', 'Días y horarios': 'Jueves 15 a 16 h', 'Origen': 'Portal de propiedades'}, visitas: [{inicio: mas(4, 18), fin: mas(4, 19), prop: 'Conesa 1200'}]});
  e.minutos(6);
  r.com = post({asunto: 'Contacto web: Quiero comprar · Sofía Demo', asesor: 'ariel', datos: {'Motivo': 'Quiero comprar', 'Nombre': 'Sofía Demo', 'Celular': '11 5555-2003', 'Email': 'sofia@example.com', 'Zona': 'Belgrano', 'Mensaje': 'Busco 3 ambientes con cochera', 'Origen': 'Página de Contacto'}});
  r.dup = post({asunto: 'Contacto web: Quiero comprar · Sofía Demo', asesor: 'ariel', datos: {'Motivo': 'Quiero comprar', 'Nombre': 'Sofía Demo', 'Celular': '11 5555-2003', 'Email': 'sofia@example.com', 'Zona': 'Belgrano', 'Mensaje': 'Busco 3 ambientes con cochera', 'Origen': 'Página de Contacto'}});   // doble clic: no genera otra fila
  e.minutos(2);
  r.alq = post({asunto: 'Contacto web: Quiero alquilar · Diego Prueba', asesor: 'milagros', datos: {'Motivo': 'Quiero alquilar', 'Nombre': 'Diego Prueba', 'Celular': '11 5555-2004', 'Zona': 'Núñez', 'Origen': 'Página de Contacto'}});
  e.minutos(5);
  r.adm = post({asunto: 'Captación: administración de alquileres · Carla Muestra', asesor: 'ariel', datos: {'Nombre': 'Carla Muestra', 'Celular': '11 5555-2005', 'Email': 'carla@example.com', 'Propiedad': 'Departamento en Colegiales', 'Zona': 'Colegiales', 'Situación': 'Ya está alquilada', 'Origen': 'Landing Administración de alquileres'}});
  e.minutos(2);
  r.ale = post({asunto: 'Aviso de propiedades (portal) - Hugo Ejemplo', asesor: 'ariel', datos: {'Nombre': 'Hugo Ejemplo', 'Celular': '11 5555-2006', 'Búsqueda': 'Alquiler · Departamento · Colegiales', 'Origen': 'Portal de propiedades · aviso sin resultados'}});
  e.minutos(3);
  r.nin = post({asunto: 'Consulta desde Nina: Paula Simulada', asesor: 'milagros', datos: {'Nombre': 'Paula Simulada', 'Celular': '11 5555-2007', 'Propiedad consultada': 'Local en Cabildo 2000', 'Conversación': 'Consulta por el alquiler del local', 'Origen': 'Nina (chat de la página)'}});
  e.minutos(2);
  r.mag = post({asunto: 'Nueva solicitud de visita - Rosa Maqueta', asesor: 'magali', datos: {'Propiedad o local': 'PH · Juramento 3000 · Belgrano (venta, USD 200.000)', 'Nombre': 'Rosa Maqueta', 'Celular': '11 5555-2008', 'Días y horarios': 'Viernes 16 h', 'Origen': 'Perfil de Magali'}});
  // Fallas de mail: una definitiva y una pendiente
  e.mail.falla = 'Falla simulada del servicio de correo';
  e.minutos(2);
  r.fal = post({asunto: 'Contacto web: Otra consulta · Ernesto Fallo', asesor: 'ariel', datos: {'Motivo': 'Otra consulta', 'Nombre': 'Ernesto Fallo', 'Celular': '11 5555-2009', 'Email': 'ernesto@example.com', 'Mensaje': 'Quisiera hablar con un asesor', 'Origen': 'Página de Contacto'}});
  for (let i = 0; i < 7; i++) { e.minutos(800); e.llamar('procesarReintentos'); }
  e.minutos(1000);
  r.pen = post({asunto: 'Contacto web: Quiero vender o tasar · Irene Pendiente', asesor: 'yesica', datos: {'Motivo': 'Quiero vender o tasar', 'Nombre': 'Irene Pendiente', 'Celular': '11 5555-2010', 'Email': 'irene@example.com', 'Origen': 'Página de Contacto'}});
  e.mail.falla = null;
  r.tst = post({asunto: 'Nueva solicitud de visita - TEST PANEL Ana', asesor: 'yesica', datos: {'Propiedad o local': 'Departamento · Av. Libertador 500 · Belgrano (alquiler)', 'Nombre': 'TEST PANEL Ana', 'Celular': '11 5555-2011', 'Origen': 'Perfil de Yesica'}});
  // Gestión: estados y notas
  const tk = e.ingresar('ariel');
  e.llamar('actualizar', tk, r.tas.id, 'Contactado', 'La llamé; queda en coordinar la tasación para el jueves.');
  e.llamar('actualizar', tk, r.alq.id, 'Visita coordinada', 'Visita el viernes 11 h.');
  e.llamar('actualizar', tk, r.ale.id, 'En seguimiento', 'Le avisamos cuando entre algo en Colegiales.');
  e.llamar('actualizar', tk, r.nin.id, 'Cerrado', 'Consulta resuelta por WhatsApp.');
  e.llamar('reasignar', tk, r.adm.id, 'ariel');
  e.cfg('modo', 'prueba');
  e.cacheMapa.clear();
  return r;
};
