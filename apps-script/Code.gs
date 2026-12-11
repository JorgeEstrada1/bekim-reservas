/**
 * BEKIM. Hair Concept — Backend de reservas con Google Apps Script
 *
 * Qué hace:
 *  - Guarda cada reserva en la hoja "Reservas" de esta Google Sheet.
 *  - Crea la cita en el Google Calendar de la barbería e invita al barbero que corresponde.
 *  - Reprograma y cancela (hoja + calendario).
 *  - Tarjeta de fidelidad: cuenta los cortes de cada celular y aplica el premio.
 *  - Horarios bloqueados: lo que el dueño anote en la hoja "Bloqueos" desaparece de la página.
 *  - Reseñas: guarda las calificaciones en la hoja "Reseñas" (se ocultan poniendo NO en "publicar").
 *  - Agenda del día: cada mañana manda por correo las citas del día a cada barbero.
 *
 * Instalación: ver apps-script/INSTALAR.md
 */

// ===================== CONFIGURACIÓN =====================
// Correo de Google (Gmail) de cada barbero. Los ids deben coincidir con los de la página.
const BARBEROS = {
  diego: { nombre: 'Diego', email: '' },
  marco: { nombre: 'Marco', email: '' },
  luis:  { nombre: 'Luis',  email: '' }
};
const CALENDAR_ID = 'primary';   // 'primary' = calendario principal de la cuenta que instala el script
const LUGAR = 'BEKIM. Hair Concept, F78C+XPQ, Tarija, Bolivia';
const TZ = 'America/La_Paz';
const FIDELIDAD_META = 10;       // el corte número 10 tiene premio
const PREMIO_DESCUENTO_BS = 40;  // descuento del premio (Bs 40 = corte clásico gratis)
const HORA_AGENDA = 7;           // hora del correo diario con la agenda (0-23)
// ========================================================

const H_RES = 'Reservas', H_BLO = 'Bloqueos', H_RSN = 'Reseñas';
const COL_RES = ['id', 'fecha', 'hora', 'barbero', 'servicio', 'minutos', 'precio', 'descuento', 'cliente', 'celular', 'nota', 'estado', 'premio', 'eventId', 'actualizado'];
const COL_BLO = ['dia', 'desde', 'hasta', 'barbero', 'motivo'];
const COL_RSN = ['fecha', 'reserva', 'barbero', 'estrellas', 'comentario', 'nombre', 'celular', 'publicar'];
const DIAS = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'];

// ==================== API para la página ====================

/** GET: horarios ocupados, bloqueos y reseñas públicas. Con ?phone= agrega la tarjeta de fidelidad. */
function doGet(e) {
  const hoy = hoy_();
  const reservas = filas_(H_RES, COL_RES);
  const out = {
    ok: true,
    taken: reservas.filter(r => activa_(r) && r.fecha >= hoy)
      .map(r => ({ id: r.id, date: r.fecha, time: r.hora, barber: r.barbero, min: Number(r.minutos) || 30 })),
    blocks: bloqueos_(),
    reviews: resenasPublicas_()
  };
  const phone = e && e.parameter && String(e.parameter.phone || '').replace(/\D/g, '');
  if (phone && /^[67]\d{7}$/.test(phone)) out.loyalty = fidelidad_(phone, reservas);
  return json_(out);
}

/** POST: { action: 'crear' | 'cancelar' | 'reprogramar' | 'resena', ... } */
function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const d = JSON.parse(e.postData.contents);
    if (d.action === 'crear') return json_(crear_(limpiar_(d.booking), !!d.premio));
    if (d.action === 'cancelar') return json_(cancelar_(String(d.id), soloDigitos_(d.phone)));
    if (d.action === 'reprogramar') return json_(reprogramar_(limpiar_(d.booking)));
    if (d.action === 'resena') return json_(resena_(d));
    return json_({ ok: false, error: 'accion_desconocida' });
  } catch (err) {
    return json_({ ok: false, error: String(err.message || err) });
  } finally {
    lock.releaseLock();
  }
}

// ==================== Reservas ====================

function crear_(b, quierePremio) {
  if (!BARBEROS[b.barber]) return { ok: false, error: 'barbero_invalido' };
  if (ocupado_(b.date, b.time, b.barber, b.min, null)) return { ok: false, error: 'ocupado' };
  let descuento = 0;
  if (quierePremio) {
    if (!fidelidad_(b.phone, filas_(H_RES, COL_RES)).premio) return { ok: false, error: 'sin_premio' };
    descuento = Math.min(b.price, PREMIO_DESCUENTO_BS);
  }
  const ev = crearEvento_(b, descuento);
  hoja_(H_RES, COL_RES).appendRow([b.id, "'" + b.date, "'" + b.time, b.barber, b.service, b.min, b.price, descuento,
    b.name, "'" + b.phone, b.note, 'confirmada', descuento ? 'SI' : '', ev.getId(), new Date()]);
  return { ok: true, id: b.id, descuento: descuento };
}

function cancelar_(id, phone) {
  const f = buscar_(id);
  if (!f) return { ok: false, error: 'no_existe' };
  if (soloDigitos_(f.row.celular) !== phone) return { ok: false, error: 'no_autorizado' };
  borrarEvento_(f.row.eventId);
  escribir_(f.index, { estado: 'cancelada', actualizado: new Date() });
  return { ok: true };
}

function reprogramar_(b) {
  const f = buscar_(b.id);
  if (!f) return { ok: false, error: 'no_existe' };
  if (soloDigitos_(f.row.celular) !== b.phone) return { ok: false, error: 'no_autorizado' };
  if (!BARBEROS[b.barber]) return { ok: false, error: 'barbero_invalido' };
  if (ocupado_(b.date, b.time, b.barber, b.min, b.id)) return { ok: false, error: 'ocupado' };
  borrarEvento_(f.row.eventId);
  const ev = crearEvento_(b, Number(f.row.descuento) || 0);
  escribir_(f.index, { fecha: "'" + b.date, hora: "'" + b.time, barbero: b.barber, estado: 'confirmada', eventId: ev.getId(), actualizado: new Date() });
  return { ok: true };
}

/** Choque con otra cita activa del mismo barbero (respeta la duración) o con un bloqueo. */
function ocupado_(fecha, hora, barbero, min, ignorarId) {
  const a = aMin_(hora), b = a + min;
  const choque = filas_(H_RES, COL_RES).some(r => activa_(r) && r.fecha === fecha && r.barbero === barbero && r.id !== ignorarId &&
    aMin_(r.hora) < b && a < aMin_(r.hora) + (Number(r.minutos) || 30));
  return choque || bloqueos_().some(x => bloqueoAplica_(x, fecha, barbero) && aMin_(x.desde) < b && a < aMin_(x.hasta));
}

function activa_(r) { return r.estado !== 'cancelada' && r.estado !== 'no_vino'; }

// ==================== Fidelidad ====================

/** Cortes ya hechos (pagados) desde el último premio, y si el próximo corte tiene premio. */
function fidelidad_(phone, reservas) {
  const ahora = Utilities.formatDate(new Date(), TZ, "yyyy-MM-dd'T'HH:mm");
  const mias = reservas.filter(r => soloDigitos_(r.celular) === phone);
  const hechas = mias.filter(r => (r.estado === 'confirmada' || r.estado === 'atendida') && (r.fecha + 'T' + r.hora) <= ahora);
  const pagadas = hechas.filter(r => r.premio !== 'SI').length;
  const premios = mias.filter(r => r.premio === 'SI' && activa_(r)).length;
  const sellos = Math.max(0, pagadas - premios * (FIDELIDAD_META - 1));
  return { sellos: Math.min(sellos, FIDELIDAD_META - 1), meta: FIDELIDAD_META, premio: sellos >= FIDELIDAD_META - 1, visitas: hechas.length };
}

// ==================== Bloqueos ====================

/** Filas de la hoja Bloqueos, normalizadas. dia: fecha, nombre del día o "todos". barbero: id, nombre o "todos". */
function bloqueos_() {
  const sh = hoja_(H_BLO, COL_BLO);
  const v = sh.getDataRange().getValues().slice(1);
  return v.map(r => {
    const dia = normDia_(r[0]);
    if (!dia) return null;
    return {
      dia: dia,
      desde: normHora_(r[1]) || '00:00',
      hasta: normHora_(r[2]) || '23:59',
      barbero: normBarbero_(r[3])
    };
  }).filter(Boolean);
}
function bloqueoAplica_(x, fecha, barbero) {
  if (x.barbero !== 'todos' && x.barbero !== barbero) return false;
  if (x.dia === 'todos' || x.dia === fecha) return true;
  const dow = new Date(fecha + 'T12:00:00-04:00').getUTCDay();
  return x.dia === DIAS[dow];
}
function normDia_(v) {
  if (esFecha_(v)) return Utilities.formatDate(v, TZ, 'yyyy-MM-dd');
  const s = String(v || '').trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  if (!s) return '';
  if (s === 'todos' || s === 'todos los dias' || s === 'diario') return 'todos';
  if (DIAS.indexOf(s) >= 0) return s;
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (m) return m[1] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[3]).slice(-2);
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);   // dd/mm/aaaa
  if (m) return m[3] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2);
  return '';
}
function normHora_(v) {
  if (esFecha_(v)) return Utilities.formatDate(v, TZ, 'HH:mm');
  const m = String(v || '').trim().match(/^(\d{1,2})(?::(\d{2}))?/);
  return m ? ('0' + m[1]).slice(-2) + ':' + (m[2] || '00') : '';
}
function normBarbero_(v) {
  const s = String(v || '').trim().toLowerCase();
  if (!s || s === 'todos') return 'todos';
  const id = Object.keys(BARBEROS).find(k => k === s || BARBEROS[k].nombre.toLowerCase() === s);
  return id || 'todos';
}

// ==================== Reseñas ====================

function resena_(d) {
  const f = buscar_(String(d.id));
  const phone = soloDigitos_(d.phone);
  if (!f) return { ok: false, error: 'no_existe' };
  if (soloDigitos_(f.row.celular) !== phone) return { ok: false, error: 'no_autorizado' };
  if (!activa_(f.row)) return { ok: false, error: 'cita_cancelada' };
  const ahora = Utilities.formatDate(new Date(), TZ, "yyyy-MM-dd'T'HH:mm");
  if ((f.row.fecha + 'T' + f.row.hora) > ahora) return { ok: false, error: 'cita_futura' };
  if (filas_(H_RSN, COL_RSN).some(r => r.reserva === f.row.id)) return { ok: false, error: 'ya_calificada' };
  const estrellas = Math.max(1, Math.min(5, Math.round(Number(d.stars) || 0)));
  const texto = String(d.text || '').slice(0, 300);
  const p = String(f.row.cliente).trim().split(/\s+/);
  const nombre = p[0] + (p[1] ? ' ' + p[1][0] + '.' : '');
  hoja_(H_RSN, COL_RSN).appendRow(["'" + hoy_(), f.row.id, f.row.barbero, estrellas, texto, nombre, "'" + phone, 'SI']);
  return { ok: true };
}
function resenasPublicas_() {
  return filas_(H_RSN, COL_RSN)
    .filter(r => String(r.publicar).toUpperCase() !== 'NO' && Number(r.estrellas) > 0)
    .slice(-60).reverse()
    .map(r => ({ barber: r.barbero, stars: Number(r.estrellas), text: r.comentario, name: r.nombre, date: r.fecha }));
}

// ==================== Agenda diaria por correo ====================

/** Manda a cada barbero (y al dueño) las citas del día. La ejecuta el disparador diario. */
function enviarAgendaDiaria() {
  const hoy = hoy_();
  const citas = filas_(H_RES, COL_RES).filter(r => r.fecha === hoy && activa_(r)).sort((a, b) => a.hora < b.hora ? -1 : 1);
  const fechaTxt = Utilities.formatDate(new Date(), TZ, 'dd/MM/yyyy');
  Object.keys(BARBEROS).forEach(id => {
    const br = BARBEROS[id];
    if (!br.email) return;
    const mias = citas.filter(c => c.barbero === id);
    const asunto = mias.length ? `Tu agenda de hoy (${fechaTxt}): ${mias.length} cita${mias.length > 1 ? 's' : ''}` : `Hoy (${fechaTxt}) no tienes citas reservadas`;
    MailApp.sendEmail({ to: br.email, subject: 'BEKIM. ' + asunto, htmlBody: agendaHtml_('Hola ' + br.nombre + ', esta es tu agenda de hoy', mias, false) });
  });
  const duenio = Session.getEffectiveUser().getEmail();
  if (duenio) {
    MailApp.sendEmail({ to: duenio, subject: `BEKIM. Agenda del ${fechaTxt}: ${citas.length} cita${citas.length === 1 ? '' : 's'}`, htmlBody: agendaHtml_('Agenda completa de hoy', citas, true) });
  }
}
function agendaHtml_(titulo, citas, conBarbero) {
  const esc = s => String(s || '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const filas = citas.map(c => `<tr>
      <td style="padding:8px;border-bottom:1px solid #eee;font-weight:bold">${esc(c.hora)}</td>
      ${conBarbero ? `<td style="padding:8px;border-bottom:1px solid #eee">${esc((BARBEROS[c.barbero] || {}).nombre || c.barbero)}</td>` : ''}
      <td style="padding:8px;border-bottom:1px solid #eee">${esc(c.cliente)}<br><a href="https://wa.me/591${soloDigitos_(c.celular)}">+591 ${esc(soloDigitos_(c.celular))}</a></td>
      <td style="padding:8px;border-bottom:1px solid #eee">${esc(c.servicio)}${c.premio === 'SI' ? ' <b>(premio fidelidad)</b>' : ''}${c.nota ? '<br><i>' + esc(c.nota) + '</i>' : ''}</td>
    </tr>`).join('');
  const tabla = citas.length
    ? `<table style="border-collapse:collapse;width:100%;font-family:Arial,sans-serif;font-size:14px">
        <tr style="background:#0b0b0b;color:#fff"><th style="padding:8px;text-align:left">Hora</th>${conBarbero ? '<th style="padding:8px;text-align:left">Barbero</th>' : ''}<th style="padding:8px;text-align:left">Cliente</th><th style="padding:8px;text-align:left">Servicio</th></tr>${filas}</table>`
    : '<p>No hay citas reservadas por ahora.</p>';
  return `<div style="font-family:Arial,sans-serif;max-width:600px"><h2 style="font-weight:900">BEKIM.</h2><p>${esc(titulo)}:</p>${tabla}<p style="color:#888;font-size:12px">Enviado automáticamente por el sistema de reservas.</p></div>`;
}

// ==================== Calendario ====================

function crearEvento_(b, descuento) {
  const inicio = new Date(b.date + 'T' + b.time + ':00-04:00');   // Bolivia: UTC-4 todo el año
  const fin = new Date(inicio.getTime() + b.min * 60000);
  const barbero = BARBEROS[b.barber];
  const titulo = `${b.service} · ${b.name} (${barbero.nombre})${descuento ? ' · PREMIO' : ''}`;
  const descripcion = [
    'Reserva ' + b.id,
    'Cliente: ' + b.name + ' — +591 ' + b.phone,
    'WhatsApp: https://wa.me/591' + b.phone,
    'Servicio: ' + b.service + ' (' + b.min + ' min)',
    'Precio: Bs ' + b.price + (descuento ? ' − Bs ' + descuento + ' premio fidelidad = Bs ' + (b.price - descuento) : ''),
    'Barbero: ' + barbero.nombre,
    b.note ? 'Nota: ' + b.note : ''
  ].filter(Boolean).join('\n');
  const opciones = { description: descripcion, location: LUGAR };
  if (barbero.email) { opciones.guests = barbero.email; opciones.sendInvites = true; }
  const ev = calendario_().createEvent(titulo, inicio, fin, opciones);
  ev.addPopupReminder(30);
  return ev;
}
function borrarEvento_(eventId) {
  if (!eventId) return;
  try { const ev = calendario_().getEventById(eventId); if (ev) ev.deleteEvent(); } catch (e) {}
}
function calendario_() {
  return CALENDAR_ID === 'primary' ? CalendarApp.getDefaultCalendar() : CalendarApp.getCalendarById(CALENDAR_ID);
}

// ==================== Hojas ====================

function hoja_(nombre, columnas) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(nombre);
  if (!sh) {
    sh = ss.insertSheet(nombre);
    sh.appendRow(columnas);
    sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, columnas.length).setFontWeight('bold').setBackground('#0b0b0b').setFontColor('#ffffff');
    if (nombre === H_BLO) {
      sh.getRange('A1').setNote('Fecha (2026-12-24), día de la semana (lunes, martes…) o "todos".');
      sh.getRange('B1').setNote('Hora de inicio, ej. 13:00. Vacío = todo el día.');
      sh.getRange('C1').setNote('Hora de fin, ej. 14:00. Vacío = todo el día.');
      sh.getRange('D1').setNote('Nombre del barbero o "todos".');
    }
    if (nombre === H_RSN) sh.getRange('H1').setNote('Pon NO para que la reseña no se muestre en la página.');
    if (nombre === H_RES) sh.getRange('L1').setNote('confirmada, atendida, cancelada o no_vino. "no_vino" no suma sello de fidelidad y libera el horario.');
  }
  return sh;
}
function filas_(nombre, columnas) {
  const v = hoja_(nombre, columnas).getDataRange().getDisplayValues();
  return v.slice(1).map(r => Object.fromEntries(columnas.map((c, i) => [c, r[i]])));
}
function buscar_(id) {
  const filas = filas_(H_RES, COL_RES);
  const i = filas.findIndex(r => r.id === id);
  return i < 0 ? null : { index: i + 2, row: filas[i] };
}
function escribir_(fila, cambios) {
  const sh = hoja_(H_RES, COL_RES);
  Object.keys(cambios).forEach(k => sh.getRange(fila, COL_RES.indexOf(k) + 1).setValue(cambios[k]));
}

// ==================== Utilidades ====================

function esFecha_(v) { return Object.prototype.toString.call(v) === '[object Date]' && !isNaN(v); }
function hoy_() { return Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd'); }
function aMin_(hora) { const p = String(hora).split(':'); return Number(p[0]) * 60 + Number(p[1] || 0); }
function soloDigitos_(v) { return String(v == null ? '' : v).replace(/\D/g, ''); }
function limpiar_(b) {
  const t = (v, n) => String(v == null ? '' : v).slice(0, n);
  const out = {
    id: t(b.id, 20), date: t(b.date, 10), time: t(b.time, 5), barber: t(b.barber, 20),
    service: t(b.service, 60), min: Math.min(240, Math.max(15, Number(b.min) || 30)), price: Number(b.price) || 0,
    name: t(b.name, 60), phone: soloDigitos_(t(b.phone, 12)), note: t(b.note, 200)
  };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(out.date) || !/^\d{2}:\d{2}$/.test(out.time)) throw new Error('fecha_invalida');
  if (!/^[67]\d{7}$/.test(out.phone)) throw new Error('celular_invalido');
  return out;
}
function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

// ==================== Instalación ====================

/** Ejecútala UNA vez desde el editor: crea las hojas, pide permisos y programa el correo diario. */
function configurar() {
  hoja_(H_RES, COL_RES); hoja_(H_BLO, COL_BLO); hoja_(H_RSN, COL_RSN);
  ScriptApp.getProjectTriggers()
    .filter(t => t.getHandlerFunction() === 'enviarAgendaDiaria')
    .forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('enviarAgendaDiaria').timeBased().atHour(HORA_AGENDA).everyDays(1).inTimezone(TZ).create();
  Logger.log('Listo. Calendario: ' + calendario_().getName() + '. Correo diario a las ' + HORA_AGENDA + ':00.');
}
