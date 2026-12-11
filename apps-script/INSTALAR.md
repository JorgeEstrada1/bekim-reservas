# Conectar las reservas con Google Calendar

Cuando un cliente reserva en la página:

1. La reserva se guarda en una **hoja de Google** ("Reservas").
2. Se crea la cita en el **Google Calendar** de la barbería y se **invita al barbero** que la atiende, así le aparece en su calendario con aviso.
3. Si el cliente reprograma o cancela, la hoja y el calendario se actualizan solos.
4. La página bloquea los horarios ya ocupados aunque se hayan reservado desde otro celular.

Es gratis y no necesita servidor. Se instala una sola vez, unos 10 minutos.

## 1. Crear la hoja

Con la **cuenta de Google de la barbería** (la que va a tener el calendario principal), abre **sheets.new** y ponle de nombre `BEKIM Reservas`.

## 2. Pegar el código

1. En la hoja: **Extensiones → Apps Script**.
2. Borra todo lo que aparece y pega el contenido de `Code.gs`.
3. Arriba, en `BARBEROS`, pon el Gmail de cada barbero, por ejemplo:
   ```js
   diego: { nombre: 'Diego', email: 'diego.bekim@gmail.com' },
   ```
   Si un barbero no tiene Gmail, déjalo vacío: sus citas igual quedan en el calendario de la barbería.
4. Guarda (ícono del disquete).

## 3. Dar permisos

1. En la barra de arriba elige la función **probar** y toca **Ejecutar**.
2. Google pide permisos: **Revisar permisos** → elige la cuenta → **Configuración avanzada** → **Ir a ... (no seguro)** → **Permitir**.
   (Sale "no seguro" porque el script es tuyo y no está verificado por Google; es normal.)
3. En la hoja aparece una pestaña nueva llamada **Reservas**.

## 4. Publicarlo

1. **Implementar → Nueva implementación**.
2. En el engranaje elige **Aplicación web**.
3. Ejecutar como: **Yo**. Quién tiene acceso: **Cualquier usuario**.
4. **Implementar** y copia la **URL de la aplicación web** (termina en `/exec`).

## 5. Conectar la página

En `index.html`, pega la URL aquí:

```js
const APPS_SCRIPT_URL = 'https://script.google.com/macros/s/XXXX/exec';
```

Sube el cambio a GitHub y listo. Desde ese momento la página deja de usar los datos de ejemplo y guarda las reservas reales.

## Para los barberos

- La primera cita les llega como invitación por correo. En Google Calendar → Configuración → **Agregar invitaciones a mi calendario: Siempre**, así todas aparecen solas.
- Cada cita trae el nombre del cliente, su celular, un enlace directo a su WhatsApp, el servicio y la nota.

## Si cambias el código después

**Implementar → Gestionar implementaciones → lápiz (editar) → Versión: Nueva versión → Implementar.** La URL no cambia.

## A tener en cuenta

- Cualquiera con la URL podría crear reservas, igual que con un formulario público. Para cancelar o reprogramar se pide el celular con el que se reservó.
- Google permite unas 5.000 citas de calendario por día en cuentas gratis: sobra para una barbería.
