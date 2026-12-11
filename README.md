# BEKIM. Hair Concept — Sistema de reservas

Frontend de demostración del sistema de reservas para la barbería BEKIM. Hair Concept (Urban Barber), Tarija – Bolivia.

## Qué incluye

- **Inicio:** turnos libres del día, servicios con precios en Bs y equipo de barberos.
- **Reserva en 4 pasos:** servicio → barbero (o sin preferencia) → fecha y hora → confirmación.
- **Cuenta con celular + PIN:** la primera vez el cliente pone su nombre y crea un PIN de 4 números; con eso entra desde cualquier celular y ve sus citas y sellos.
- **Mis reservas:** el cliente ve, reprograma y cancela sus citas.
- **Agregar al calendario:** Google Calendar o archivo .ics para el calendario del celular (iPhone/Android/Outlook), con aviso 1 hora antes.
- **Confirmación por WhatsApp:** al reservar, un botón abre WhatsApp con los datos de la cita para enviarlos a la barbería.
- **BEKIM. Club (fidelidad):** cada corte suma un sello al celular del cliente; el corte 10 tiene Bs 40 de descuento, que se aplica al reservar.
- **Seña por WhatsApp:** al confirmar, el cliente envía la reserva al WhatsApp de la barbería y pide el QR para la seña (`SENA_BS`, 0 = sin seña).
- **Galería de trabajos:** cada barbero entra al Panel con su PIN y sube sus fotos y videos desde el celular (se guardan en Google Drive); botón para reservar con ese barbero.
- **Servicios y precios administrables** desde el Panel.
- **Barberos administrables:** el administrador agrega, edita o da de baja barberos (nombre, especialidad, Gmail y PIN) desde el Panel.
- **Reseñas:** después de la cita, el cliente califica con estrellas desde "Mis reservas"; el promedio aparece en cada barbero.
- **Horarios bloqueados:** almuerzos, días libres y feriados desde la hoja de Google (en demo: almuerzo de Marco 13:00–14:00).
- **App instalable:** se agrega a la pantalla de inicio del celular con el ícono de BEKIM. (Android e iPhone).
- **Agenda diaria por correo:** cada barbero recibe sus citas del día a las 7:00 (requiere el Apps Script).
- **Panel de la barbería (con PIN):** agenda por día y por barbero, citas, ingreso estimado, ocupación y confirmación de citas pendientes.

## Citas en el Google Calendar de cada barbero

Con el backend de `apps-script/` (Google Apps Script, gratis), cada reserva se guarda en una hoja de Google y se agrega al Google Calendar del barbero que la atiende. Reprogramar o cancelar también actualiza el calendario. Instalación paso a paso: [`apps-script/INSTALAR.md`](apps-script/INSTALAR.md).

## Configuración

Al inicio del `<script>` en `index.html`:

- `BARBERIA_WA`: número de WhatsApp de la barbería (59157888461).
- `DEMO_ADMIN_PIN`: PIN de administrador solo en modo demo (1234). El real va en `ADMIN_PIN` dentro de `apps-script/Code.gs`.
- `APPS_SCRIPT_URL`: URL del Apps Script. Vacío = modo demo (todo se guarda en el navegador).

## Cómo verlo

Es una sola página estática. Abre `index.html` en el navegador o publícala con GitHub Pages (Settings → Pages → rama `main`).

## Estado

Sin `APPS_SCRIPT_URL` la página funciona en modo demostración (datos en el navegador). Con la URL del Apps Script funciona en modo real con Google Sheets, Calendar, Drive y Gmail. Instalación: `apps-script/INSTALAR.md`.
