# BEKIM. Hair Concept — Sistema de reservas

Frontend de demostración del sistema de reservas para la barbería BEKIM. Hair Concept (Urban Barber), Tarija – Bolivia.

## Qué incluye

- **Inicio:** turnos libres del día, servicios con precios en Bs y equipo de barberos.
- **Reserva en 4 pasos:** servicio → barbero (o sin preferencia) → fecha y hora → confirmación.
- **Registro por número de celular (+591):** código de 4 dígitos, sin contraseña. La primera vez pide el nombre.
- **Mis reservas:** el cliente ve y cancela sus citas.
- **Panel de la barbería:** agenda por día y por barbero, citas, ingreso estimado, ocupación y confirmación de citas pendientes.

## Cómo verlo

Es una sola página estática. Abre `index.html` en el navegador o publícala con GitHub Pages (Settings → Pages → rama `main`).

## Estado

Demo: los datos se guardan en el navegador (`localStorage`) y el código de verificación se muestra en pantalla en lugar de enviarse por SMS. Para producción falta conectar una base de datos (p. ej. Supabase) y un servicio de SMS/WhatsApp.
