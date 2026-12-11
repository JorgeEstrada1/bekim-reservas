# Instalar la parte de Google (una sola vez, ~10 minutos)

Con esto, la página deja el modo demo y funciona de verdad:

- Las reservas se guardan en una **hoja de Google** y llegan al **Google Calendar** de cada barbero.
- Reprogramar y cancelar actualiza la hoja y el calendario.
- Los horarios ocupados se bloquean aunque se hayan reservado desde otro celular.
- **Fidelidad:** el corte número 10 de cada cliente tiene Bs 40 de descuento.
- **Bloqueos:** almuerzos, días libres y feriados desde la hoja **Bloqueos**.
- **Reseñas:** llegan a la hoja **Reseñas** y se muestran en la página.
- **Agenda diaria:** a las 7:00 cada barbero recibe por correo sus citas del día.
- **Barberos:** el administrador los agrega, edita o da de baja desde el **Panel** de la página.
- **Galería:** cada barbero entra al Panel con su PIN y sube sus fotos y videos (se guardan en Google Drive).

Usa la **cuenta de Google de la barbería**: las citas, la hoja y las fotos quedan a su nombre.

## 1. Crear la hoja

Abre **sheets.new** y ponle de nombre `BEKIM Reservas`.

## 2. Pegar el código

1. En la hoja: **Extensiones → Apps Script**.
2. Borra todo lo que aparece y pega el contenido de `Code.gs`.
3. Arriba del todo, en `ADMIN_PIN`, pon el PIN del administrador (4 a 8 números), por ejemplo:
   ```js
   const ADMIN_PIN = '482913';
   ```
   Ese PIN es para entrar al Panel como administrador. No lo compartas con los barberos: cada uno tendrá el suyo.
4. Guarda (ícono del disquete).

## 3. Dar permisos

1. En la barra de arriba elige la función **configurar** y toca **Ejecutar**.
2. Google pide permisos: **Revisar permisos** → elige la cuenta de la barbería → **Configuración avanzada** → **Ir a … (no seguro)** → **Permitir**.
   Sale "no seguro" porque el script es de la barbería y Google no lo revisó; es normal. Pide acceso a la hoja, al calendario, al correo (para la agenda diaria) y a Drive (para la galería).
3. En la hoja aparecen las pestañas **Reservas, Bloqueos, Reseñas, Barberos y Galeria**, en Drive se crea la carpeta **BEKIM Galería** y queda programado el correo de las 7:00.

## 4. Publicarlo

1. **Implementar → Nueva implementación**.
2. En el engranaje elige **Aplicación web**.
3. Ejecutar como: **Yo**. Quién tiene acceso: **Cualquier usuario**.
4. **Implementar** y copia la **URL de la aplicación web** (termina en `/exec`).

## 5. Conectar la página

En `index.html` pega la URL:

```js
const APPS_SCRIPT_URL = 'https://script.google.com/macros/s/XXXX/exec';
```

Sube el cambio a GitHub. Desde ese momento la página deja los datos de ejemplo.

## 6. Agregar a los barberos

1. En la página: **Panel → Administrador** y entra con el `ADMIN_PIN`.
2. Pestaña **Barberos → + Agregar barbero**: nombre, especialidad, su Gmail y un PIN para él.
3. Pásale a cada barbero su PIN. Con él entra a **Panel → Barbero** para ver su agenda y subir sus fotos y videos.

## Uso diario (dueño)

**Bloquear horarios** — en la pestaña **Bloqueos**, una fila por bloqueo:

| dia | desde | hasta | barbero | motivo |
|---|---|---|---|---|
| todos | 13:00 | 14:00 | Marco | almuerzo |
| lunes | | | Luis | día libre |
| 2026-12-25 | | | todos | Navidad |

- **dia:** una fecha (2026-12-25), un día de la semana (lunes, martes…) o `todos`.
- **desde / hasta:** vacío = el día completo.
- **barbero:** su nombre o `todos`. Para quitar el bloqueo, borra la fila.

**Si un cliente no vino:** en **Reservas**, cambia su **estado** a `no_vino` (no suma sello de fidelidad).

**Ocultar una reseña o una foto:** pon `NO` en la columna **publicar** (Reseñas) o **visible** (Galeria). También se pueden borrar fotos desde el Panel.

## Para los barberos

- La primera cita les llega como invitación por correo. En Google Calendar → Configuración → **Agregar invitaciones a mi calendario: Siempre**, así todas aparecen solas.
- Cada cita trae el nombre del cliente, su celular, un enlace a su WhatsApp, el servicio y la nota.
- Las fotos se comprimen solas; los videos pueden pesar hasta 25 MB.

## Si cambias el código después

**Implementar → Gestionar implementaciones → lápiz (editar) → Versión: Nueva versión → Implementar.** La URL no cambia.

## Seguridad

- Los PIN se revisan en Google, no en la página. Después de 8 intentos fallidos, ese acceso se bloquea 15 minutos.
- Cualquiera con la URL podría crear reservas, igual que con un formulario público. Para cancelar, reprogramar o calificar se pide el celular con el que se reservó.
- Las fotos y videos de la carpeta BEKIM Galería quedan visibles para cualquiera con el enlace (así se muestran en la página).
