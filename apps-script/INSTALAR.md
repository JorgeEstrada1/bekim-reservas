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
- **Servicios y precios:** el administrador los cambia desde el Panel; el precio siempre sale de la hoja.
- **Clientes:** se registran con su celular y un PIN de 4 números que ellos crean (se guarda cifrado). Con eso entran desde cualquier celular y ven sus citas y sellos.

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
3. En la hoja aparecen las pestañas **Reservas, Bloqueos, Reseñas, Barberos, Galeria, Clientes y Servicios** (con 5 servicios para empezar), en Drive se crea la carpeta **BEKIM Galería** y queda programado el correo de las 7:00.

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

## 6. Cargar barberos, servicios y precios

1. En la página: **Panel → Administrador** y entra con el `ADMIN_PIN`.
2. Pestaña **Servicios**: revisa nombres, duración y precios reales; agrega u oculta los que hagan falta.
3. Pestaña **Barberos → + Agregar barbero**: nombre, especialidad, su Gmail y un PIN para él.
4. Pásale a cada barbero su PIN. Con él entra a **Panel → Barbero** para ver su agenda y subir sus fotos y videos.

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

**Si un cliente olvidó su PIN:** te escribe por WhatsApp desde la página. En la pestaña **Clientes** borra la fila de su número: vuelve a registrarse con el mismo celular y conserva sus citas y sellos.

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
- Para reservar, cancelar, reprogramar o calificar, el cliente tiene que haber entrado con su celular y su PIN. El PIN se guarda cifrado y se bloquea 15 minutos después de 6 intentos fallidos.
- Los precios y duraciones los pone la hoja "Servicios": aunque alguien modifique la página, se cobra lo de la hoja.
- Las fotos y videos de la carpeta BEKIM Galería quedan visibles para cualquiera con el enlace (así se muestran en la página).
