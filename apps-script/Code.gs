/**
 * BEKIM. Hair Concept — Backend de reservas con Google Apps Script
 *
 * Qué hace:
 *  - Guarda cada reserva en la hoja "Reservas" de la Google Sheet donde vive este script.
 *  - Crea la cita en el Google Calendar de la barbería e invita al barbero que corresponde,
 *    así le aparece en SU calendario con notificación.
 *  - Si el cliente cancela o reprograma desde la página, actualiza la hoja y el calendario.
 *  - Le dice a la página qué horarios ya están ocupados (sin datos personales).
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
const HOJA = 'Reservas';
// ========================================================

const COLUMNAS = ['id', 'fecha', 'hora', 'barbero', 'servicio', 'minutos', 'precio', 'cliente', 'celular', 'nota', 'estado', 'eventId', 'actualizado'];

/** GET: horarios ocupados desde hoy (sin nombres ni celulares). */
function doGet() {
  const hoy = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');
  const ocupados = leerFilas_()
    .filter(r => r.estado !== 'cancelada' && r.fecha >= hoy)
    .map(r => ({ date: r.fecha, time: r.hora, barber: r.barbero, min: Number(r.minutos) || 30 }));
  return json_({ ok: true, taken: ocupados });
}

/** POST: { action: 'crear' | 'cancelar' | 'reprogramar', booking | id, phone } */
function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const d = JSON.parse(e.postData.contents);
    if (d.action === 'crear') return json_(crear_(limpiar_(d.booking)));
    if (d.action === 'cancelar') return json_(cancelar_(String(d.id), String(d.phone)));
    if (d.action === 'reprogramar') return json_(reprogramar_(limpiar_(d.booking)));
    return json_({ ok: false, error: 'accion_desconocida' });
  } catch (err) {
    return json_({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}

function crear_(b) {
  if (!BARBEROS[b.barber]) return { ok: false, error: 'barbero_invalido' };
  if (ocupado_(b.date, b.time, b.barber, b.min, null)) return { ok: false, error: 'ocupado' };
  const ev = crearEvento_(b);
  hoja_().appendRow([b.id, "'" + b.date, "'" + b.time, b.barber, b.service, b.min, b.price, b.name, "'" + b.phone, b.note, 'confirmada', ev.getId(), new Date()]);
  return { ok: true, id: b.id };
}

function cancelar_(id, phone) {
  const f = buscar_(id);
  if (!f) return { ok: false, error: 'no_existe' };
  if (String(f.row.celular).replace(/\D/g, '') !== phone.replace(/\D/g, '')) return { ok: false, error: 'no_autorizado' };
  borrarEvento_(f.row.eventId);
  escribir_(f.index, { estado: 'cancelada', actualizado: new Date() });
  return { ok: true };
}

function reprogramar_(b) {
  const f = buscar_(b.id);
  if (!f) return { ok: false, error: 'no_existe' };
  if (String(f.row.celular).replace(/\D/g, '') !== b.phone) return { ok: false, error: 'no_autorizado' };
  if (!BARBEROS[b.barber]) return { ok: false, error: 'barbero_invalido' };
  if (ocupado_(b.date, b.time, b.barber, b.min, b.id)) return { ok: false, error: 'ocupado' };
  borrarEvento_(f.row.eventId);
  const ev = crearEvento_(b);
  escribir_(f.index, { fecha: "'" + b.date, hora: "'" + b.time, barbero: b.barber, estado: 'confirmada', eventId: ev.getId(), actualizado: new Date() });
  return { ok: true };
}

// ---------- Calendario ----------
function crearEvento_(b) {
  const inicio = fechaHora_(b.date, b.time);
  const fin = new Date(inicio.getTime() + b.min * 60000);
  const barbero = BARBEROS[b.barber];
  const titulo = `${b.service} · ${b.name} (${barbero.nombre})`;
  const descripcion = [
    'Reserva ' + b.id,
    'Cliente: ' + b.name + ' — +591 ' + b.phone,
    'WhatsApp: https://wa.me/591' + b.phone,
    'Servicio: ' + b.service + ' (Bs ' + b.price + ', ' + b.min + ' min)',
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
function fechaHora_(fecha, hora) {
  // Bolivia: UTC-4 todo el año
  return new Date(fecha + 'T' + hora + ':00-04:00');
}

// ---------- Hoja ----------
function hoja_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(HOJA);
  if (!sh) {
    sh = ss.insertSheet(HOJA);
    sh.appendRow(COLUMNAS);
    sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, COLUMNAS.length).setFontWeight('bold');
  }
  return sh;
}
function leerFilas_() {
  const v = hoja_().getDataRange().getDisplayValues();
  return v.slice(1).map(r => Object.fromEntries(COLUMNAS.map((c, i) => [c, r[i]])));
}
function buscar_(id) {
  const filas = leerFilas_();
  const i = filas.findIndex(r => r.id === id);
  return i < 0 ? null : { index: i + 2, row: filas[i] };
}
function escribir_(fila, cambios) {
  const sh = hoja_();
  Object.keys(cambios).forEach(k => sh.getRange(fila, COLUMNAS.indexOf(k) + 1).setValue(cambios[k]));
}
function aMin_(hora) { const p = hora.split(':'); return Number(p[0]) * 60 + Number(p[1]); }
/** Choque de horario con otra cita activa del mismo barbero (respeta la duración). */
function ocupado_(fecha, hora, barbero, min, ignorarId) {
  const a = aMin_(hora), b = a + min;
  return leerFilas_().some(r => r.estado !== 'cancelada' && r.fecha === fecha && r.barbero === barbero && r.id !== ignorarId &&
    aMin_(r.hora) < b && a < aMin_(r.hora) + (Number(r.minutos) || 30));
}

// ---------- Utilidades ----------
function limpiar_(b) {
  const t = (v, n) => String(v == null ? '' : v).slice(0, n);
  const out = {
    id: t(b.id, 20), date: t(b.date, 10), time: t(b.time, 5), barber: t(b.barber, 20),
    service: t(b.service, 60), min: Math.min(240, Math.max(15, Number(b.min) || 30)), price: Number(b.price) || 0,
    name: t(b.name, 60), phone: t(b.phone, 12).replace(/\D/g, ''), note: t(b.note, 200)
  };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(out.date) || !/^\d{2}:\d{2}$/.test(out.time)) throw new Error('fecha_invalida');
  if (!/^[67]\d{7}$/.test(out.phone)) throw new Error('celular_invalido');
  return out;
}
function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

/** Ejecuta esto una vez desde el editor para dar permisos y probar. */
function probar() {
  hoja_();
  Logger.log('Calendario: ' + calendario_().getName());
  Logger.log(JSON.stringify(doGet().getContent()));
}
