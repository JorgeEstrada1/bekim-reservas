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
 *  - Barberos: el administrador los agrega/edita desde el panel de la página (hoja "Barberos").
 *  - Galería: cada barbero sube sus fotos y videos desde el panel (se guardan en Google Drive).
 *  - Servicios y precios: el administrador los maneja desde el panel (hoja "Servicios").
 *  - Clientes: se registran con su celular y un PIN de 4 dígitos (hoja "Clientes"; el PIN se guarda cifrado).
 *
 * Instalación: ver apps-script/INSTALAR.md
 */

// ===================== CONFIGURACIÓN =====================
// PIN del administrador (4 a 8 números). Con él se entra al panel para manejar barberos, galería y agenda.
// Los barberos, sus PIN y sus correos se manejan desde el panel de la página (hoja "Barberos").
const ADMIN_PIN = '';
const CALENDAR_ID = 'primary';   // 'primary' = calendario principal de la cuenta que instala el script
const LUGAR = 'BEKIM. Hair Concept, F78C+XPQ, Tarija, Bolivia';
const TZ = 'America/La_Paz';
const FIDELIDAD_META = 10;       // el corte número 10 tiene premio
const PREMIO_DESCUENTO_BS = 40;  // descuento del premio (Bs 40 = corte clásico gratis)
const HORA_AGENDA = 7;           // hora del correo diario con la agenda (0-23)
// ========================================================

const H_RES = 'Reservas', H_BLO = 'Bloqueos', H_RSN = 'Reseñas', H_BAR = 'Barberos', H_GAL = 'Galeria', H_CLI = 'Clientes', H_SRV = 'Servicios';
const COL_RES = ['id', 'fecha', 'hora', 'barbero', 'servicio', 'servicioId', 'minutos', 'precio', 'descuento', 'cliente', 'celular', 'nota', 'estado', 'premio', 'eventId', 'actualizado'];
const COL_BLO = ['dia', 'desde', 'hasta', 'barbero', 'motivo'];
const COL_RSN = ['fecha', 'reserva', 'barbero', 'estrellas', 'comentario', 'nombre', 'celular', 'publicar'];
const COL_BAR = ['id', 'nombre', 'especialidad', 'pin', 'email', 'activo', 'orden'];
const COL_GAL = ['id', 'barbero', 'tipo', 'archivo', 'titulo', 'fecha', 'visible'];
const COL_CLI = ['celular', 'nombre', 'pin', 'token', 'creado'];
const COL_SRV = ['id', 'nombre', 'descripcion', 'minutos', 'precio', 'activo', 'orden'];
const MAX_MB = 25;   // tamaño máximo por archivo subido
// Servicios con los que arranca la hoja "Servicios" (después se cambian desde el panel).
const SERVICIOS_INICIALES = [
  ['corte', 'Corte clásico', 'Tijera y máquina, lavado incluido', 30, 40],
  ['fade', 'Fade / Degradado', 'Low, mid o high fade a detalle', 45, 50],
  ['barba', 'Perfilado de barba', 'Navaja, toalla caliente y aceite', 30, 30],
  ['combo', 'Corte + Barba', 'El combo completo', 60, 70],
  ['nino', 'Corte niño', 'Menores de 12 años', 30, 30]
];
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
    reviews: resenasPublicas_(),
    barbers: barberos_().map(b => ({ id: b.id, name: b.nombre, role: b.especialidad })),
    services: servicios_().map(x => ({ id: x.id, name: x.nombre, desc: x.descripcion, min: x.minutos, price: x.precio })),
    gallery: galeria_()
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
    if (d.action === 'cliente_estado') return json_(clienteEstado_(d));
    if (d.action === 'registrar') return json_(registrar_(d));
    if (d.action === 'ingresar') return json_(ingresar_(d));
    if (d.action === 'guardar_servicio') return json_(guardarServicio_(d));
    // Desde aquí, acciones del cliente: requieren su sesión (celular + token)
    const phone = soloDigitos_(d.phone || (d.booking && d.booking.phone));
    if (['crear', 'cancelar', 'reprogramar', 'resena', 'mis_reservas'].indexOf(d.action) >= 0 && !clienteValido_(phone, d.token)) return json_({ ok: false, error: 'sesion' });
    if (d.action === 'crear') return json_(crear_(limpiar_(d.booking), !!d.premio));
    if (d.action === 'cancelar') return json_(cancelar_(String(d.id), phone));
    if (d.action === 'reprogramar') return json_(reprogramar_(limpiar_(d.booking)));
    if (d.action === 'resena') return json_(resena_(d));
    if (d.action === 'mis_reservas') return json_(misReservas_(phone));
    if (d.action === 'login') return json_(login_(d));
    if (d.action === 'guardar_barbero') return json_(guardarBarbero_(d));
    if (d.action === 'subir') return json_(subir_(d));
    if (d.action === 'borrar_archivo') return json_(borrarArchivo_(d));
    if (d.action === 'agenda') return json_(agendaPanel_(d));
    return json_({ ok: false, error: 'accion_desconocida' });
  } catch (err) {
    return json_({ ok: false, error: String(err.message || err) });
  } finally {
    lock.releaseLock();
  }
}

// ==================== Reservas ====================

function crear_(b, quierePremio) {
  if (!barbero_(b.barber)) return { ok: false, error: 'barbero_invalido' };
  const sv = servicio_(b.serviceId);
  if (!sv) return { ok: false, error: 'servicio_invalido' };
  b.service = sv.nombre; b.min = sv.minutos; b.price = sv.precio;
  const c = cliente_(b.phone); if (c) b.name = c.row.nombre;
  if (ocupado_(b.date, b.time, b.barber, b.min, null)) return { ok: false, error: 'ocupado' };
  let descuento = 0;
  if (quierePremio) {
    if (!fidelidad_(b.phone, filas_(H_RES, COL_RES)).premio) return { ok: false, error: 'sin_premio' };
    descuento = Math.min(b.price, PREMIO_DESCUENTO_BS);
  }
  const ev = crearEvento_(b, descuento);
  if (buscar_(b.id)) return { ok: false, error: 'duplicada' };
  hoja_(H_RES, COL_RES).appendRow([b.id, "'" + b.date, "'" + b.time, b.barber, b.service, b.serviceId, b.min, b.price, descuento,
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
  if (!barbero_(b.barber)) return { ok: false, error: 'barbero_invalido' };
  b.service = f.row.servicio; b.min = Number(f.row.minutos) || 30; b.price = Number(f.row.precio) || 0; b.name = f.row.cliente; b.note = b.note || f.row.nota;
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
  const br = barberos_(true).find(b => b.id === s || b.nombre.toLowerCase() === s);
  return br ? br.id : 'todos';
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
  barberos_().forEach(br => {
    if (!br.email) return;
    const mias = citas.filter(c => c.barbero === br.id);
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
      ${conBarbero ? `<td style="padding:8px;border-bottom:1px solid #eee">${esc((barbero_(c.barbero, true) || {}).nombre || c.barbero)}</td>` : ''}
      <td style="padding:8px;border-bottom:1px solid #eee">${esc(c.cliente)}<br><a href="https://wa.me/591${soloDigitos_(c.celular)}">+591 ${esc(soloDigitos_(c.celular))}</a></td>
      <td style="padding:8px;border-bottom:1px solid #eee">${esc(c.servicio)}${c.premio === 'SI' ? ' <b>(premio fidelidad)</b>' : ''}${c.nota ? '<br><i>' + esc(c.nota) + '</i>' : ''}</td>
    </tr>`).join('');
  const tabla = citas.length
    ? `<table style="border-collapse:collapse;width:100%;font-family:Arial,sans-serif;font-size:14px">
        <tr style="background:#0b0b0b;color:#fff"><th style="padding:8px;text-align:left">Hora</th>${conBarbero ? '<th style="padding:8px;text-align:left">Barbero</th>' : ''}<th style="padding:8px;text-align:left">Cliente</th><th style="padding:8px;text-align:left">Servicio</th></tr>${filas}</table>`
    : '<p>No hay citas reservadas por ahora.</p>';
  return `<div style="font-family:Arial,sans-serif;max-width:600px"><h2 style="font-weight:900">BEKIM.</h2><p>${esc(titulo)}:</p>${tabla}<p style="color:#888;font-size:12px">Enviado automáticamente por el sistema de reservas.</p></div>`;
}

// ==================== Barberos (los maneja el administrador) ====================

/** Barberos activos (o todos con incluirInactivos), ordenados. */
function barberos_(incluirInactivos) {
  return filas_(H_BAR, COL_BAR)
    .filter(r => r.id && (incluirInactivos || String(r.activo).toUpperCase() !== 'NO'))
    .sort((a, b) => (Number(a.orden) || 99) - (Number(b.orden) || 99))
    .map(r => ({ id: r.id, nombre: r.nombre, especialidad: r.especialidad, pin: soloDigitos_(r.pin), email: String(r.email || '').trim(), activo: String(r.activo).toUpperCase() !== 'NO', orden: r.orden }));
}
function barbero_(id, incluirInactivos) { return barberos_(incluirInactivos).find(b => b.id === id) || null; }

/** Verifica PIN. rol 'admin' o 'barbero' (con barber = id). Bloquea tras varios intentos fallidos. */
function verificar_(rol, barber, pin) {
  const cache = CacheService.getScriptCache();
  const clave = 'fallos_' + rol + '_' + (barber || '');
  const fallos = Number(cache.get(clave) || 0);
  if (fallos >= 8) return { ok: false, error: 'bloqueado' };
  pin = soloDigitos_(pin);
  let ok = false;
  if (rol === 'admin') ok = !!ADMIN_PIN && pin === ADMIN_PIN;
  if (rol === 'barbero') { const b = barbero_(String(barber || '')); ok = !!b && !!b.pin && pin === b.pin; }
  if (!ok) { cache.put(clave, String(fallos + 1), 900); return { ok: false, error: 'pin_incorrecto' }; }
  cache.remove(clave);
  return { ok: true };
}
function login_(d) {
  const v = verificar_(d.rol, d.barber, d.pin);
  if (!v.ok) return v;
  const out = { ok: true, rol: d.rol };
  if (d.rol === 'admin') out.services = servicios_(true).map(x => ({ id: x.id, name: x.nombre, desc: x.descripcion, min: x.minutos, price: x.precio, active: x.activo }));
  if (d.rol === 'admin') out.barbers = barberos_(true).map(b => ({ id: b.id, name: b.nombre, role: b.especialidad, email: b.email, hasPin: !!b.pin, active: b.activo }));
  return out;
}
/** El admin crea o edita un barbero. */
function guardarBarbero_(d) {
  const v = verificar_('admin', '', d.pin);
  if (!v.ok) return v;
  const b = d.barber || {};
  const nombre = String(b.name || '').trim().slice(0, 40);
  if (nombre.length < 2) return { ok: false, error: 'nombre_invalido' };
  const pinB = soloDigitos_(b.pin);
  if (pinB && !/^\d{4,8}$/.test(pinB)) return { ok: false, error: 'pin_invalido' };
  const email = String(b.email || '').trim().slice(0, 80);
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { ok: false, error: 'email_invalido' };
  const sh = hoja_(H_BAR, COL_BAR);
  const filas = filas_(H_BAR, COL_BAR);
  let i = b.id ? filas.findIndex(r => r.id === b.id) : -1;
  if (i < 0) {
    const base = nombre.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '').slice(0, 12) || 'barbero';
    let id = base, n = 2;
    while (filas.some(r => r.id === id)) id = base + n++;
    sh.appendRow([id, nombre, String(b.role || '').slice(0, 40), "'" + (pinB || ''), email, 'SI', filas.length + 1]);
    return { ok: true, id: id };
  }
  const fila = i + 2, set = (c, v) => sh.getRange(fila, COL_BAR.indexOf(c) + 1).setValue(v);
  set('nombre', nombre); set('especialidad', String(b.role || '').slice(0, 40)); set('email', email);
  if (pinB) set('pin', "'" + pinB);
  if (typeof b.active === 'boolean') set('activo', b.active ? 'SI' : 'NO');
  return { ok: true, id: b.id };
}

// ==================== Clientes (celular + PIN) ====================

function sal_() {
  const props = PropertiesService.getScriptProperties();
  let s = props.getProperty('SAL');
  if (!s) { s = Utilities.getUuid(); props.setProperty('SAL', s); }
  return s;
}
function hash_(phone, pin) {
  const raw = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, sal_() + '|' + phone + '|' + pin);
  return raw.map(b => ('0' + (b & 255).toString(16)).slice(-2)).join('');
}
function cliente_(phone) {
  const filas = filas_(H_CLI, COL_CLI);
  const i = filas.findIndex(r => soloDigitos_(r.celular) === phone);
  return i < 0 ? null : { index: i + 2, row: filas[i] };
}
function clienteValido_(phone, token) {
  if (!phone || !token) return false;
  const c = cliente_(phone);
  return !!c && !!c.row.token && c.row.token === String(token);
}
function celularValido_(phone) { return /^[67]\d{7}$/.test(phone); }
function clienteEstado_(d) {
  const phone = soloDigitos_(d.phone);
  if (!celularValido_(phone)) return { ok: false, error: 'celular_invalido' };
  return { ok: true, existe: !!cliente_(phone) };
}
function registrar_(d) {
  const phone = soloDigitos_(d.phone), pin = soloDigitos_(d.pin), nombre = String(d.name || '').trim().replace(/\s+/g, ' ').slice(0, 60);
  if (!celularValido_(phone)) return { ok: false, error: 'celular_invalido' };
  if (!/^\d{4}$/.test(pin)) return { ok: false, error: 'pin_invalido' };
  if (nombre.length < 3) return { ok: false, error: 'nombre_invalido' };
  if (cliente_(phone)) return { ok: false, error: 'ya_existe' };
  const token = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
  hoja_(H_CLI, COL_CLI).appendRow(["'" + phone, nombre, hash_(phone, pin), token, new Date()]);
  return { ok: true, token: token, name: nombre };
}
function ingresar_(d) {
  const phone = soloDigitos_(d.phone), pin = soloDigitos_(d.pin);
  const cache = CacheService.getScriptCache(), clave = 'cli_' + phone;
  const fallos = Number(cache.get(clave) || 0);
  if (fallos >= 6) return { ok: false, error: 'bloqueado' };
  const c = cliente_(phone);
  if (!c) return { ok: false, error: 'no_existe' };
  if (c.row.pin !== hash_(phone, pin)) { cache.put(clave, String(fallos + 1), 900); return { ok: false, error: 'pin_incorrecto' }; }
  cache.remove(clave);
  let token = c.row.token;
  if (!token) { token = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, ''); hoja_(H_CLI, COL_CLI).getRange(c.index, COL_CLI.indexOf('token') + 1).setValue(token); }
  return { ok: true, token: token, name: c.row.nombre };
}
/** Citas del cliente (para "Mis reservas" en cualquier celular). */
function misReservas_(phone) {
  const calificadas = filas_(H_RSN, COL_RSN).map(r => r.reserva);
  const lista = filas_(H_RES, COL_RES).filter(r => soloDigitos_(r.celular) === phone).slice(-40)
    .map(r => ({ id: r.id, date: r.fecha, time: r.hora, barber: r.barbero, service: r.servicioId || r.servicio, serviceName: r.servicio,
      min: Number(r.minutos) || 30, price: Number(r.precio) || 0, descuento: Number(r.descuento) || 0, premio: r.premio === 'SI',
      note: r.nota, status: r.estado === 'cancelada' ? 'off' : 'ok', noShow: r.estado === 'no_vino', rated: calificadas.indexOf(r.id) >= 0 }));
  return { ok: true, reservas: lista };
}

// ==================== Servicios (los maneja el administrador) ====================

function servicios_(incluirInactivos) {
  return filas_(H_SRV, COL_SRV)
    .filter(r => r.id && (incluirInactivos || String(r.activo).toUpperCase() !== 'NO'))
    .sort((a, b) => (Number(a.orden) || 99) - (Number(b.orden) || 99))
    .map(r => ({ id: r.id, nombre: r.nombre, descripcion: r.descripcion, minutos: Number(r.minutos) || 30, precio: Number(r.precio) || 0, activo: String(r.activo).toUpperCase() !== 'NO' }));
}
function servicio_(id) { return servicios_().find(x => x.id === String(id || '')) || null; }
function guardarServicio_(d) {
  const v = verificar_('admin', '', d.pin);
  if (!v.ok) return v;
  const x = d.service || {};
  const nombre = String(x.name || '').trim().slice(0, 40);
  const min = Math.round(Number(x.min));
  const precio = Math.round(Number(x.price));
  if (nombre.length < 2) return { ok: false, error: 'nombre_invalido' };
  if (!(min >= 10 && min <= 240)) return { ok: false, error: 'minutos_invalidos' };
  if (!(precio >= 0 && precio <= 5000)) return { ok: false, error: 'precio_invalido' };
  const desc = String(x.desc || '').trim().slice(0, 80);
  const sh = hoja_(H_SRV, COL_SRV), filas = filas_(H_SRV, COL_SRV);
  const i = x.id ? filas.findIndex(r => r.id === x.id) : -1;
  if (i < 0) {
    const base = nombre.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '').slice(0, 12) || 'servicio';
    let id = base, n = 2;
    while (filas.some(r => r.id === id)) id = base + n++;
    sh.appendRow([id, nombre, desc, min, precio, 'SI', filas.length + 1]);
    return { ok: true, id: id };
  }
  const fila = i + 2, set = (c, val) => sh.getRange(fila, COL_SRV.indexOf(c) + 1).setValue(val);
  set('nombre', nombre); set('descripcion', desc); set('minutos', min); set('precio', precio);
  if (typeof x.active === 'boolean') set('activo', x.active ? 'SI' : 'NO');
  return { ok: true, id: x.id };
}

// ==================== Galería (cada barbero sube lo suyo) ====================

function carpeta_() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('CARPETA_GALERIA');
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) {} }
  const f = DriveApp.createFolder('BEKIM Galería');
  props.setProperty('CARPETA_GALERIA', f.getId());
  return f;
}
function galeria_() {
  return filas_(H_GAL, COL_GAL)
    .filter(r => r.archivo && String(r.visible).toUpperCase() !== 'NO')
    .reverse().slice(0, 60)
    .map(r => r.tipo === 'video'
      ? { id: r.id, barber: r.barbero, title: r.titulo, video: 'https://drive.google.com/file/d/' + r.archivo + '/preview', thumb: 'https://drive.google.com/thumbnail?id=' + r.archivo + '&sz=w600' }
      : { id: r.id, barber: r.barbero, title: r.titulo, src: 'https://lh3.googleusercontent.com/d/' + r.archivo + '=w1200', thumb: 'https://lh3.googleusercontent.com/d/' + r.archivo + '=w600' });
}
/** Sube una foto o video. Lo puede hacer el barbero (con su PIN) o el admin (para cualquier barbero). */
function subir_(d) {
  const esAdmin = d.rol === 'admin';
  const v = verificar_(esAdmin ? 'admin' : 'barbero', d.barber, d.pin);
  if (!v.ok) return v;
  const barber = String(d.barber || '');
  if (!barbero_(barber)) return { ok: false, error: 'barbero_invalido' };
  const mime = String(d.mime || '');
  const tipo = /^video\/(mp4|quicktime|webm)$/.test(mime) ? 'video' : /^image\/(jpeg|png|webp)$/.test(mime) ? 'foto' : '';
  if (!tipo) return { ok: false, error: 'formato_invalido' };
  const bytes = Utilities.base64Decode(String(d.data || ''));
  if (!bytes.length || bytes.length > MAX_MB * 1024 * 1024) return { ok: false, error: 'archivo_muy_grande' };
  const titulo = String(d.title || '').trim().slice(0, 60) || (tipo === 'video' ? 'Video' : 'Corte');
  const id = 'G' + Date.now().toString(36).toUpperCase() + Math.floor(Math.random() * 1296).toString(36).toUpperCase();
  const ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'video/mp4': 'mp4', 'video/quicktime': 'mov', 'video/webm': 'webm' }[mime];
  const file = carpeta_().createFile(Utilities.newBlob(bytes, mime, barber + '-' + id + '.' + ext));
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  hoja_(H_GAL, COL_GAL).appendRow([id, barber, tipo, file.getId(), titulo, "'" + hoy_(), 'SI']);
  return { ok: true, item: galeria_().find(g => g.id === id) };
}
/** Borra una foto o video: el barbero solo los suyos, el admin cualquiera. */
function borrarArchivo_(d) {
  const esAdmin = d.rol === 'admin';
  const v = verificar_(esAdmin ? 'admin' : 'barbero', d.barber, d.pin);
  if (!v.ok) return v;
  const filas = filas_(H_GAL, COL_GAL);
  const i = filas.findIndex(r => r.id === String(d.id));
  if (i < 0) return { ok: false, error: 'no_existe' };
  if (!esAdmin && filas[i].barbero !== String(d.barber)) return { ok: false, error: 'no_autorizado' };
  try { DriveApp.getFileById(filas[i].archivo).setTrashed(true); } catch (e) {}
  hoja_(H_GAL, COL_GAL).getRange(i + 2, COL_GAL.indexOf('visible') + 1).setValue('NO');
  return { ok: true };
}

/** Citas de un día para el panel (admin: todas; barbero: las suyas). */
function agendaPanel_(d) {
  const esAdmin = d.rol === 'admin';
  const v = verificar_(esAdmin ? 'admin' : 'barbero', d.barber, d.pin);
  if (!v.ok) return v;
  const fecha = /^\d{4}-\d{2}-\d{2}$/.test(String(d.fecha)) ? String(d.fecha) : hoy_();
  const citas = filas_(H_RES, COL_RES)
    .filter(r => r.fecha === fecha && r.estado !== 'cancelada' && (esAdmin || r.barbero === String(d.barber)))
    .map(r => ({ id: r.id, date: r.fecha, time: r.hora, barber: r.barbero, service: r.servicioId || r.servicio, serviceName: r.servicio, min: Number(r.minutos) || 30,
      price: Number(r.precio) || 0, descuento: Number(r.descuento) || 0, name: r.cliente, phone: soloDigitos_(r.celular), note: r.nota, estado: r.estado }));
  return { ok: true, citas: citas };
}

// ==================== Calendario ====================

function crearEvento_(b, descuento) {
  const inicio = new Date(b.date + 'T' + b.time + ':00-04:00');   // Bolivia: UTC-4 todo el año
  const fin = new Date(inicio.getTime() + b.min * 60000);
  const barbero = barbero_(b.barber);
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
    if (nombre === H_BAR) sh.getRange('A1').setNote('Los barberos se manejan desde el panel de la página (entrando con el PIN de administrador).');
    if (nombre === H_GAL) sh.getRange('G1').setNote('Pon NO para ocultar una foto o video de la página.');
    if (nombre === H_CLI) sh.getRange('A1').setNote('Si un cliente olvidó su PIN, borra su fila: se vuelve a registrar con el mismo celular y conserva sus citas y sellos.');
    if (nombre === H_SRV) sh.getRange('A1').setNote('Los servicios y precios se manejan desde el panel de la página (administrador).');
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
    service: t(b.service, 60), serviceId: t(b.serviceId, 20), min: Math.min(240, Math.max(15, Number(b.min) || 30)), price: Number(b.price) || 0,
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
  if (!/^\d{4,8}$/.test(ADMIN_PIN)) throw new Error('Primero pon un PIN de administrador (4 a 8 números) en ADMIN_PIN, arriba del todo.');
  hoja_(H_RES, COL_RES); hoja_(H_BLO, COL_BLO); hoja_(H_RSN, COL_RSN); hoja_(H_BAR, COL_BAR); hoja_(H_GAL, COL_GAL); hoja_(H_CLI, COL_CLI);
  if (!filas_(H_SRV, COL_SRV).length) SERVICIOS_INICIALES.forEach((x, i) => hoja_(H_SRV, COL_SRV).appendRow([x[0], x[1], x[2], x[3], x[4], 'SI', i + 1]));
  sal_();
  carpeta_();
  ScriptApp.getProjectTriggers()
    .filter(t => t.getHandlerFunction() === 'enviarAgendaDiaria')
    .forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('enviarAgendaDiaria').timeBased().atHour(HORA_AGENDA).everyDays(1).inTimezone(TZ).create();
  Logger.log('Listo. Calendario: ' + calendario_().getName() + '. Correo diario a las ' + HORA_AGENDA + ':00. Carpeta de la galería: ' + carpeta_().getUrl());
}
