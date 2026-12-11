# BEKIM. Hair Concept — Sistema de reservas

Frontend de demostración del sistema de reservas para la barbería BEKIM. Hair Concept (Urban Barber), Tarija – Bolivia.

## Qué incluye

- **Inicio:** turnos libres del día, servicios con precios en Bs y equipo de barberos.
- **Reserva en 4 pasos:** servicio → barbero (o sin preferencia) → fecha y hora → confirmación.
- **Registro por número de celular (+591):** código de 4 dígitos, sin contraseña. La primera vez pide el nombre.
- **Mis reservas:** el cliente ve, reprograma y cancela sus citas.
- **Agregar al calendario:** Google Calendar o archivo .ics para el calendario del celular (iPhone/Android/Outlook), con aviso 1 hora antes.
- **Confirmación por WhatsApp:** al reservar, un botón abre WhatsApp con los datos de la cita para enviarlos a la barbería.
- **Panel de la barbería (con PIN):** agenda por día y por barbero, citas, ingreso estimado, ocupación y confirmación de citas pendientes.

## Citas en el Google Calendar de cada barbero

Con el backend de `apps-script/` (Google Apps Script, gratis), cada reserva se guarda en una hoja de Google y se agrega al Google Calendar del barbero que la atiende. Reprogramar o cancelar también actualiza el calendario. Instalación paso a paso: [`apps-script/INSTALAR.md`](apps-script/INSTALAR.md).

## Configuración

Al inicio del `<script>` en `index.html`:

- `BARBERIA_WA`: número de WhatsApp de la barbería (59157888461).
- `PANEL_PIN`: PIN del panel (demo: 1234).
- `APPS_SCRIPT_URL`: URL del Apps Script. Vacío = modo demo (todo se guarda en el navegador).

## Cómo verlo

Es una sola página estática. Abre `index.html` en el navegador o publícala con GitHub Pages (Settings → Pages → rama `main`).

## Estado

Demo: los datos se guardan en el navegador (`localStorage`) y el código de verificación se muestra en pantalla en lugar de enviarse por SMS. Para producción falta conectar una base de datos (p. ej. Supabase) y un servicio de SMS/WhatsApp.
