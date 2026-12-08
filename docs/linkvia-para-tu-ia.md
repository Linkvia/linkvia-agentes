# Linkvia: contexto para tu asistente de IA

> Pasale este archivo a tu asistente (Claude, ChatGPT, Cursor, Copilot…) y pedile, por ejemplo: "Con esto, armame en Node un bot de Linkvia para mi pizzería que muestre el menú con una lista y tome pedidos". Tiene lo necesario para escribir el bot completo.

## Qué es Linkvia

Una app de chat igual a WhatsApp en la que del otro lado contesta el agente (bot) de un negocio. El negocio conecta su propio bot por **webhook**. Linkvia le manda cada evento por `POST` y el bot contesta con un JSON de acciones.

- App del cliente: `https://app.linkvia.com.ar`.
- Panel del negocio (registro, claves, bandeja **Atención**): `https://negocios.linkvia.com.ar`. Guía para desarrolladores: `https://negocios.linkvia.com.ar/#/desarrolladores`.
- API: `https://app.linkvia.com.ar/api`.
- Link al chat de un negocio: `https://app.linkvia.com.ar/@<handle>` (con `?text=` opcional para dejar un texto escrito, o `?start=<campaña>` para un link de campaña).
- Versión del contrato: `"0"`. Va en `contractVersion` de todo lo que se manda y se recibe.

## Credenciales (las da el registro, una sola vez)

- `LINKVIA_WEBHOOK_SECRET` (`whsec_…`): para verificar la firma de los eventos.
- `LINKVIA_API_KEY` (`lv_…`): para llamar a la API con `authorization: Bearer <clave>`. Mejor todavía, la **clave del bot** (`lvb_…`, la crea el dueño en el panel, en **Seguridad y claves**): sirve solo para la API del bot (`/bot/v0/…`, `/wa/v21.0/…` y `PUT /business/shortcuts`), así que si se filtra no abre el panel.
- Hay SDK sin dependencias en el repo público `linkvia/linkvia-agentes`: `sdks/node` (`LinkViaBot`, con los tipos del contrato) y `sdks/python` (`LinkviaBot`). Si el usuario usa Node o Python, conviene usarlos.

## Reglas que el bot tiene que cumplir

1. El webhook es `https` público. Responde `200` con `content-type: application/json` en **menos de 10 segundos**.
2. **Verificar la firma de cada evento** y responder `401` si no es válida. Encabezado `linkvia-signature: t=<unix segundos>,v1=<hex>`. `v1 = HMAC-SHA256(LINKVIA_WEBHOOK_SECRET, "<t>.<cuerpo crudo>")`, calculado sobre el cuerpo **tal como llegó, antes de parsearlo**. Rechazar si `|ahora - t| > 300` segundos. Comparar en tiempo constante.
3. Si una entrega falló, Linkvia la reintenta una vez con el mismo `eventId`: ignorar los `eventId` ya procesados.
4. Si el bot falla dos veces seguidas, Linkvia lo marca caído y avisa al negocio. Los mensajes que no pudo entregar quedan en una cola (hasta 24 horas) y llegan cuando el bot vuelve, en orden, con el mismo `eventId` y `redelivered: true`. Usar `message.sentAt` para saber cuándo los escribió el cliente.
5. Nunca pedir ni guardar datos del cliente sin `requestConsent`. Si llega `consent.revoked`, dejar de usar esos datos.
6. Los links de fotos, audios y archivos están firmados y vencen a las 48 horas: no guardar la `url` para después. Guardar el archivo o pedir un link nuevo con el historial.
7. Mandar siempre links completos: los acortados (bit.ly, tinyurl.com, t.co…) no se aceptan si el negocio no está verificado, y los links marcados como phishing o virus (Google Web Risk) no llegan. Nunca pedirle al cliente un código, un PIN, una clave o los datos de la tarjeta.

## Eventos que llegan al webhook

Campos comunes: `contractVersion`, `type`, `eventId`, `business: { handle }`; `redelivered: true` si el mensaje esperó en la cola porque el bot estaba caído. Salvo `ping`, traen también `conversation: { id, channel: "app" | "widget" }` y `user: { id, sharedData }`.

- `user.id`: id seudónimo, distinto para cada negocio. Guardar el estado del cliente con este id (o por `conversation.id`).
- `user.phone`: el celular con el que entró a Linkvia, verificado, en E.164 (`"+5493511234567"`), como el `wa_id` de WhatsApp. Llega siempre en los eventos que traen `sharedData`, sin pedir permiso; no viene para invitados del widget. Sirve para reconocer a un cliente que ya está en el sistema del negocio; para usarlo en otra cosa (escribirle por otro lado, publicidad) hay que pedir permiso con `requestConsent` y `phone`.
- `user.sharedData`: solo los datos que el cliente aceptó compartir: `name`, `phone`, `email`, `address`.
- `user.guest: true`: escribe desde el widget de la web del negocio sin cuenta. `sharedData` vacío; puede mandar fotos, videos y documentos chicos (hasta ~3 MB, 20 por día) y su ubicación, pero no compartir datos, mandar audios ni aceptar avisos. Si después entra con su celular, sigue el mismo `conversation.id` pero cambia `user.id`: guardar el estado por `conversation.id`.
- `user.membership` (solo agentes privados): cómo entró, `{ via: "link", link }` o `{ via: "list", link, reference }`.
- `user.adsOptOut: true`: pidió no ver publicidad de este agente. `user.consents.sensitive: { type, acceptedAt }`: aceptó que el agente use datos sensibles declarados por el negocio.

### `type: "message"`

```json
{
  "contractVersion": "0", "type": "message", "eventId": "evt_1",
  "business": { "handle": "donluis" },
  "conversation": { "id": "conv_1", "channel": "app" },
  "user": { "id": "usr_1", "phone": "+5493511234567", "sharedData": { "name": "Ana" } },
  "message": { "id": "msg_1", "text": "hola", "sentAt": "2026-10-21T20:41:00.000Z" }
}
```

`message` puede traer además:
- `choice: { id, title, kind }`: el cliente tocó un botón, una opción o un atajo del menú (`kind: "shortcut"`). Decidir por `choice.id`.
- `replyTo: { id, from: "user" | "bot", text }`: citó un mensaje.
- `image: { url, mimeType, width, height }`, `audio: { url, mimeType, durationMs }`, `video: { url, mimeType, width, height, durationMs }` (MP4, WebM o MOV, hasta 16 MB), `document: { url, mimeType, filename }` (PDF, Word, Excel, PowerPoint, OpenOffice, TXT o CSV, hasta 3 MB): se bajan con `GET url` sin clave (el link está firmado y vence a las 48 horas; después, `GET` a la misma dirección sin `?exp=…&sig=…` con `authorization: Bearer <LINKVIA_API_KEY>`, o un link nuevo desde el historial; un link vencido responde 401). En ese caso `text` es el comentario o un resumen ("📷 Foto", "🎤 Mensaje de voz", "🎥 Video", "📄 nombre.pdf"). En el plan Free los archivos se borran a los 90 días: si hacen falta, bajarlos al llegar.
- `location: { latitude, longitude }` (`text` = "📍 Ubicación"); si responde a un `requestLocation`, trae `replyTo` con el pedido.
- `forwarded: true`: lo reenvió de otro chat.
- GIF: llega como `image` con `mimeType: "image/gif"` y `text` = "🎞️ GIF" si no escribió nada. Es una reacción, no una foto para procesar: contestar a la charla, no pedirle que saque una foto.
- `source: { type: "widget", page?, ref? }`: escribió desde el widget de la web del negocio (`page` = la página, `ref` = el `data-ref` del widget). Lo informa el navegador: usarlo como contexto, nunca para dar permisos o precios.

### Los otros eventos

- `ping`: prueba de conexión y monitoreo cada 5 minutos. Responder `{"contractVersion":"0","actions":[]}`.
- `consent`: el cliente respondió un `requestConsent`. Trae `consent: { granted: [], declined: [], revoked?: [], purpose }` y `user.sharedData` ya actualizado. Lo que se responda se muestra en el chat.
- `reaction`: trae `reaction: { messageId, emoji }`. `emoji` vacío significa que la sacó.
- `start`: el cliente abrió el chat con un link de campaña (`/@<handle>?start=qr-patio-aljibe7`) o tocó **Empezar** en el chat vacío, como el `/start` de Telegram. Trae `start: { payload, firstTime }`: `payload` es lo que vino en `?start=` (letras, números, `-` y `_`, hasta 64; vacío si tocó Empezar) y `firstTime` dice si no tenía al negocio en sus chats. Sirve para saludar solo. Llega solo si el negocio lo activó (`PATCH /business` `{"startEvent": true}`). Si el link trajo un pase firmado (`?pase=`, o `data-pase` en el widget), también llega `start.signed: { ref, expiresAt }` aunque el saludo esté apagado, o `signedError` (`expired`, `invalid`, `used`) si no sirve. El pase es `lvp1.<datos>.<firma>`: `<datos>` = JSON `{"handle","ref","exp"}` en base64url sin relleno y `<firma>` = HMAC-SHA256(webhookSecret, "linkvia/pase/v1.<datos>") en base64url; con el SDK, `signPase` (Node) o `sign_pase` (Python). `ref` es un id al azar, nunca el teléfono.
- `handback`: una persona del negocio atendió la charla desde el panel y se la devolvió al bot. Trae `handback: { agentName, since }`. Mientras tanto el bot no recibió los mensajes: leer el historial para ponerse al día. Llega solo si el negocio lo activó (`PATCH /business` `{"handbackEvent": true}`).

- `pollVote`: votó en una encuesta (`poll`). Trae `pollVote: { messageId, question, selected: [{ id, title }] }` con todo lo que tiene marcado ahora (vacío si sacó el voto). Llega de nuevo cada vez que cambia. Lo que se responda se muestra.
- `orderFollowUp`: un pedido (`order`) sigue en `pending`. Trae `order: { messageId, reference?, total, currency, status, sentAt, statusAt }` y `followUp: { reason: "unpaid" | "staff", agentName? }`. Linkvia no le escribe nada al cliente: el bot decide si le escribe y qué. Llega solo si el negocio lo activó (`PATCH /business` `{"orderEvents": true}`).
- `buttonTap`: el cliente tocó un botón con `silent: true` (no escribe nada en el chat). Trae `buttonTap: { messageId, id, title }`. Responder `{"contractVersion":"0","actions":[],"toast":"Agregado ✓"}` (el `toast` se ve un momento) y, si hace falta, editar el mensaje del botón.
- `notice`: el cliente aceptó, rechazó o canceló un aviso ofrecido con la acción `notice`. Trae `notice: { id, title, status: "accepted" | "declined" | "cancelled", expiresAt? }`.
- `status`: tildes para el bot, como los `statuses` de WhatsApp. Trae `status: { messageIds, status: "delivered" | "read", at }`. Llega solo si el negocio lo activó (`PATCH /business` `{"statusEvents": true}`).
- `broadcast`: qué pasó con una difusión del negocio. Trae `broadcast: { id?, status: "delivered" | "read" | "replied" | "optedOut" | "optedIn", at }` (`replied` = primera respuesta en la semana después de recibirla; `optedOut` = tocó "No recibir más"; `id` es el que devolvió `POST /business/broadcast`). Llega solo si el negocio lo activó (`PATCH /business` `{"broadcastEvents": true}`) y nunca en el formato de WhatsApp.
- `contact` (`contact: { status: "added" | "removed" | "blocked" | "unblocked" }`), `cleared` (vació el chat: borrar la memoria de la charla), `streamStopped` (tocó **Detener** en una respuesta de a partes; trae `stream: { messageId, text }`: cortar el modelo) y `edited` (corrigió un mensaje suyo; trae `edited: { messageId, text, editedAt }` con el texto nuevo completo). Llegan solo si el negocio lo activó (`PATCH /business` `{"chatEvents": true}`).
- `dataDeletion`: el cliente borró sus datos con el agente. Trae `user: { id }` y `conversations` (ids borradas). **Borrar todo lo guardado de ese `user.id`** (Ley 25.326). Llega siempre.

Linkvia puede sumar tipos de evento nuevos (siempre apagados hasta que el negocio los activa): a uno desconocido, responder `{"contractVersion":"0","actions":[]}` sin tratarlo como error.

`consent`, `reaction`, `start`, `handback`, `pollVote`, `orderFollowUp`, `buttonTap`, `notice`, `status`, `broadcast`, `contact`, `cleared`, `streamStopped`, `edited` y `dataDeletion` son de mejor esfuerzo: si el bot falla o no los conoce, no cuenta como caída. Un bot que no los usa puede responder `actions: []`. En `status`, `broadcast`, `contact`, `cleared`, `streamStopped`, `edited` y `dataDeletion` lo que se responda no se muestra.

## Respuesta del webhook

```json
{ "contractVersion": "0", "actions": [ { "type": "text", "text": "¡Hola!" } ] }
```

## Acciones

| `type` | Campos |
|---|---|
| `text` | `text` (formato WhatsApp: `*negrita*`, `_cursiva_`, `~tachado~`, ```` ``` ````; también el Markdown de los modelos de IA: `**negrita**`, títulos, listas, tablas simples, `[texto](https://…)`; sin HTML) |
| `buttons` | `text`, `buttons: [{ id, title, style?: "primary" \| "danger", disabled?, silent? }]` (1 a 3), opcional `header`, `footer`. Se eligen una sola vez |
| `list` | `text`, `button` (lo que dice el botón que la abre), `sections: [{ title?, rows: [{ id, title, description? }] }]` (hasta 10 filas en total), opcional `header`, `footer` |
| `carousel` | `text?`, `cards: [{ title, description?, imageUrl?, buttons?: [{ id, title }] (hasta 2) o link?: { label, url } }]` (1 a 10) |
| `catalog` | `items: [{ id, title, description?, priceCents?, currency?, imageUrl? }]` (`priceCents` en centavos) |
| `image` | `url` (https, JPG/PNG/WebP/GIF, hasta 4 MB) o `mediaId` (ver `POST /bot/v0/media`), `caption?` |
| `document` | `url` (https, PDF, Word, Excel, PowerPoint, OpenOffice, TXT o CSV, hasta 4 MB), `filename` (de su extensión sale el tipo), `caption?` |
| `audio` | `url` (https, OGG/Opus, MP3, M4A o WebM, hasta 4 MB), `durationMs?`. Se ve como mensaje de voz |
| `video` | `url` (https, MP4, WebM o MOV, hasta 16 MB), `caption?` |
| `location` | `latitude`, `longitude`, `name?`, `address?`, `live?` (minutos, 1 a 480: ubicación en tiempo real; se mueve editando el mensaje con `PATCH /bot/v0/messages/{id}`) |
| `requestLocation` | `text`: muestra el botón **Mandar mi ubicación** |
| `notice` | `id`, `title`, `text`, `days`: ofrece un aviso con permiso ("¿Te aviso cuando salga tu pedido?") |
| `link` | `text`, `label`, `url` (https), opcional `header`, `footer` |
| `copyCode` | `text`, `code` (hasta 64 caracteres) |
| `requestConsent` | `dataTypes: ["name" \| "phone" \| "email" \| "address"]`, `purpose` (para qué, en palabras del cliente) |
| `handoff` | `reason?`, `team?` (un área del negocio, por ejemplo `"ventas"`): pasa la charla a una persona del negocio. Aparece arriba en la bandeja **Atención** del panel; mientras una persona la atiende, el bot no recibe los mensajes del cliente |
| `poll` | `question` (hasta 255), `options: [{ id, title }]` (2 a 12, títulos hasta 100), `multiple?`. Votar no escribe en el chat: llega `pollVote` |
| `order` | Tarjeta de pedido con botón **Pagar**: `items: [{ title, quantity?, amount? }]` (1 a 30), `total` (pesos con hasta 2 decimales, no centavos), `currency?` (`"ARS"` o `"USD"`), `reference?`, `title?`, `note?`, `payUrl?` (https, el link de pago del negocio: Linkvia no cobra ni guarda datos de pago), `status?` (`pending`, `paid`, `preparing`, `onTheWay`, `delivered`, `cancelled`). Se actualiza hasta 30 días con `PATCH /bot/v0/messages/{id}` y el pedido entero |
| `webApp` | `text`, `label`, `url` (https): un botón que abre una página del negocio adentro del chat (solo negocios verificados; si no, en otra pestaña). La página recibe `#linkvia=<token>`; el servidor del bot lo verifica con el `webhookSecret` (en los SDK, `bot.webAppSession(token)` o `verify_web_app_token`) y obtiene `{ handle, userId, conversationId, messageId, exp, jti }` |

`image`, `document`, `audio` y `video` aceptan `mediaId` en vez de `url`. Cada botón de `buttons` acepta además `silent: true`: tocarlo no escribe en el chat y llega `buttonTap`.

Cualquier acción puede llevar `sponsored: { by: "Anunciante" }` si es publicidad (se ve marcada; tope 1 por persona, agente y semana). Mandar publicidad sin marcar va contra las reglas.

Límites: 24 caracteres en títulos de botones y opciones, 72 en descripciones de opciones, 60 en `header` y `footer`, 1024 en el `text` de las acciones con botones, listas, tarjetas o códigos (las que no son `text`). Los `id` de un mismo mensaje tienen que ser distintos.

Topes por envío (como en WhatsApp): un mensaje de texto tiene hasta 4.096 caracteres; uno más largo no se rechaza, Linkvia lo manda en varios mensajes seguidos (hasta 10 por acción) y `POST /bot/v0/messages` devuelve un mensaje por parte. Hasta 50 acciones por respuesta, 3 botones y 10 opciones de lista. Una edición o un texto con `sponsored` tiene hasta 4.096 caracteres (uno más largo da 400).

## API (para escribir por iniciativa propia)

Toda la API, con ejemplos, está en OpenAPI en `https://negocios.linkvia.com.ar/openapi.json`.

Base `https://app.linkvia.com.ar/api`, encabezados `authorization: Bearer <LINKVIA_API_KEY>` y `content-type: application/json`. Solo en conversaciones del propio negocio, mientras el cliente lo tenga en sus chats y no lo haya bloqueado (si no, error 400).

**Tope sin que te escriban:** si el cliente escribió en las últimas 24 horas, no hay tope. Si no (promos, recordatorios), hasta 5 mensajes por día y por chat (cada acción cuenta como uno; el día va en hora UTC); pasado el tope, error 429 y no se manda nada. Durante 24 horas después de un `start`, `reaction`, `consent`, `handback` o un mensaje `redelivered` tampoco hay tope.

| Método y ruta | Cuerpo | Para qué |
|---|---|---|
| `POST /bot/v0/messages` | `{ contractVersion: "0", conversationId, actions: [...] }` | Mandar un mensaje después (respuesta de IA, aviso de pedido) |
| `POST /bot/v0/messages` con `notice: "<id>"` | `{ contractVersion: "0", conversationId, notice, actions: [...] }` | Mandar un aviso que el cliente aceptó. No cuenta para el tope |
| `PATCH /bot/v0/messages/{id}` | `{ contractVersion: "0", action: {...} }` | Editar un mensaje del bot (texto, botones, lista, link, código o ubicación en tiempo real). El cliente ve "Editado" |
| `DELETE /bot/v0/messages/{id}` | | Borrar un mensaje del bot: queda "Se eliminó este mensaje" |
| `POST /bot/v0/typing` | `{ conversationId }` | Mostrar "escribiendo…" durante 15 segundos |
| `POST /bot/v0/read` | `{ conversationId }` | Marcar la charla como leída (tildes azules) |
| `GET /bot/v0/conversations/{id}/messages?limit=50` | | Historial: `[{ id, from, sentAt, type, text, url?, replyTo?, agentName? }]` (`agentName` = lo escribió una persona del negocio; `url` es un link nuevo que dura 48 horas) |
| `POST /bot/v0/stream` | `{ conversationId }` | Empezar una respuesta de a partes. Devuelve `{ messageId }` |
| `POST /bot/v0/stream/{messageId}` | `{ text }` | Sumar texto al final (mandar cada 100 a 300 ms, no por token). Si responde `stopped: true`, el cliente tocó Detener: cortar el modelo |
| `POST /bot/v0/stream/{messageId}/end` | `{}` o `{ text }` | Terminarla. Con `text`, ese reemplaza todo. Sin nada en 60 s se cierra sola |
| `PUT /bot/v0/messages/{id}/reaction` | `{ emoji }` | Reaccionar a un mensaje del cliente de las últimas 48 horas (`""` la saca). No es un mensaje: no avisa ni cuenta para el tope |
| `POST /bot/v0/media?filename=carta.pdf` | los bytes del archivo, con su `content-type` | Subir un archivo una vez y mandarlo por `mediaId` las veces que haga falta. Devuelve `{ id }`; vence a los 30 días |
| `PUT /business/shortcuts` | `{ shortcuts: [{ id, title, description? }] }` (0 a 10) | El menú de atajos del agente. Al tocar uno llega un `message` con `choice.kind: "shortcut"` |
| `POST /bot/v0/learnings` | `{ text }` | Proponer algo que el agente aprendió de cómo contestó el equipo (después de un `handback`). El dueño lo aprueba en el panel. Sin datos de personas (400) |
| `GET /bot/v0/learnings` | | Lo que el dueño aprobó, para sumarlo a las instrucciones del agente |
| `GET /bot/v0/updates?offset=0&timeout=25` | | Solo para un bot **sin servidor** (webhook `linkvia:sin-servidor`): pide los eventos, como `getUpdates` de Telegram. `offset` = último `updateId` + 1 confirma los anteriores |

### Difusiones (un mismo mensaje a los clientes que ya escribieron)

Solo con la clave si el dueño prendió "Mandar difusiones con la clave de API" en el panel (si no, 403; un negocio sin dueño no lo necesita). Primero el alcance, después el envío al `audience` que devolvió el alcance:

| Método y ruta | Cuerpo | Para qué |
|---|---|---|
| `POST /business/broadcast/reach` | `{ audience: "los que compraron el último mes en Carlos Paz" }` | Cómo entendió el grupo (`audience`, `description`), cuántos entran (`total`) y cuántos la reciben (`active`). Nunca trae teléfonos. 20 por hora |
| `POST /business/broadcast` | `{ audience: {...}, text }` | Mandarla. Devuelve `{ id, count, scheduledFor? }` |

Topes: una por semana a cada persona y 2 por semana por negocio (menos si muchos se dan de baja; 429). Solo personas que alguna vez le escribieron al negocio: no se suben listas. Llegan marcadas "Difusión", sin sonido y con "No recibir más" a un toque. De 0 a 10 (hora de Argentina) quedan en cola y salen a las 10 (`scheduledFor`). Para seguirlas, el evento `broadcast`.

## Patrón para agentes de IA que tardan más de 10 segundos

1. Al llegar el `message`, responder el webhook al instante con `actions: []`.
2. En segundo plano: `POST /bot/v0/typing`, pedir el historial si hace falta, llamar al modelo.
3. Mandar la respuesta con `POST /bot/v0/messages` o de a partes con `/bot/v0/stream`.

## Bot mínimo de referencia (Node 18+, sin dependencias)

```js
import { createServer } from "node:http";
import { createHmac, timingSafeEqual } from "node:crypto";

const SECRET = process.env.LINKVIA_WEBHOOK_SECRET;

function firmaValida(cuerpo, encabezado = "") {
  const p = Object.fromEntries(encabezado.split(",").map((x) => x.trim().split("=", 2)));
  const t = Number(p.t);
  if (!t || !p.v1 || Math.abs(Date.now() / 1000 - t) > 300) return false;
  const esperada = createHmac("sha256", SECRET).update(`${t}.${cuerpo}`).digest();
  const recibida = Buffer.from(p.v1, "hex");
  return esperada.length === recibida.length && timingSafeEqual(esperada, recibida);
}

createServer(async (req, res) => {
  let cuerpo = "";
  for await (const parte of req) cuerpo += parte;
  if (req.method !== "POST" || !firmaValida(cuerpo, req.headers["linkvia-signature"])) return res.writeHead(401).end();
  const evento = JSON.parse(cuerpo);
  const actions = evento.type === "message" ? [{ type: "text", text: `Recibí: ${evento.message.text}` }] : [];
  res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ contractVersion: "0", actions }));
}).listen(process.env.PORT || 4000);
```

## Si el bot ya está hecho para la API de WhatsApp

No hace falta reescribirlo. En el panel se elige "La API de WhatsApp" y en el bot se cambia la base `https://graph.facebook.com/v21.0` por `https://app.linkvia.com.ar/api/wa/v21.0`, el `phone_number_id` por el handle, el token por `LINKVIA_API_KEY` y el app secret y el verify token por `LINKVIA_WEBHOOK_SECRET`. Linkvia manda el mismo JSON y la misma firma `X-Hub-Signature-256` que Meta.
