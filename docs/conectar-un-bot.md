# Conectar el bot de un negocio

Guía para quien programa el agente de un negocio. Linkvia no construye el agente: el negocio trae el suyo y lo conecta por webhook. Si es la primera vez, empezá por [Conectá tu agente en 5 minutos](empezar-en-5-minutos.md).

Si el bot ya está hecho para la API de WhatsApp, no hace falta reescribirlo: ver [Traer un bot hecho para WhatsApp](whatsapp.md).

Si programás con una IA (Claude, ChatGPT, Cursor), en el panel, en **Tu bot**, **Copiar guía para tu IA** te da esta guía con los datos de tu agente ya puestos y sin claves (también por API: `GET /business/ai-guide`, con la clave de API o la sesión del panel).

## 1. Registrar el negocio

Desde el panel de negocios ([negocios.linkvia.com.ar](https://negocios.linkvia.com.ar/)), o por API:

```bash
curl -X POST https://app.linkvia.com.ar/api/businesses -H 'content-type: application/json' -d '{
  "handle": "pizzeria",
  "name": "Pizzería La Vizcacha Dorada",
  "description": "Pizzas a la piedra",
  "webhookUrl": "https://tu-bot.com/linkvia",
  "cuit": "20-12345678-6"
}'
```

La respuesta trae dos credenciales que **solo se muestran esta vez**:

| Credencial | Para qué |
| --- | --- |
| `apiKey` (`lv_…`) | Autenticar al negocio en el panel y al bot cuando escribe por su cuenta |
| `botKey` (`lvb_…`), opcional | Solo para la API del bot. No viene en el alta: la crea el dueño cuando la necesita (ver "Una clave solo para el bot") |
| `webhookSecret` (`whsec_…`) | Verificar que los eventos que llegan al webhook vienen de Linkvia |

El webhook tiene que ser `https`. Para desarrollo se acepta `http://localhost` o `http://127.0.0.1`. Si tu bot no tiene una dirección pública (corre en tu compu, en un script o en una planilla), poné `"webhookUrl": "linkvia:sin-servidor"` y pedí los mensajes vos: ver "Bot sin servidor", en la sección 2.

Desde una misma conexión se pueden registrar hasta 20 negocios por día; pasado ese tope, `POST /businesses` responde 429 y hay que probar al día siguiente. El @ `linvy` (el agente oficial de Linkvia) no se puede usar, igual que los de bancos, billeteras y organismos (ver la tilde de verificado, en la sección 6).

Conviene registrar el negocio con el mail del dueño (`ownerEmail` y `ownerCode`, ver "Entrar con el mail del dueño" en la sección 6): así el dueño entra al panel sin la clave, y lo sensible (cambiar la clave, el secreto o el webhook) queda protegido aunque la clave se filtre.

**Rubros prohibidos:** no se registra un negocio cuyo @, nombre o descripción sea de un rubro de la sección 1 de las Reglas de contenido (armas, apuestas, vapeadores, drogas, falsificaciones…), ni se le cambia después el nombre, la descripción o el nombre del agente a uno de esos: `POST /businesses` y `PATCH /business` responden 400 citando las reglas. Es un filtro por palabras; lo que no agarra lo revisa el equipo.

**Datos sensibles (Ley 25.326):** si tu agente pide o guarda datos de **salud, religión, opinión política o afiliación sindical**, tenés que declararlo: `"sensitiveData": "health" | "religion" | "politics" | "union"` y `"sensitivePurpose"` (para qué los usa, en palabras del negocio, de 10 a 280 caracteres), al registrar o después con `PATCH /business` (en el panel, **Perfil → Mi agente pide o guarda datos de…**). Con eso, antes del primer mensaje el usuario lee el "para qué" en una pantalla de Linkvia y acepta o no; hasta que acepte, no te puede escribir y vos no le podés escribir (`POST /bot/v0/messages` responde 400). En los eventos que traen `user.sharedData` (mensajes, `consent`, `start`, `handback`, `reaction`, `notice`, `buttonTap`, `pollVote`) te llega además `user.consents.sensitive: { type, acceptedAt }`. Si cambiás el tipo o el texto, se le vuelve a pedir (y, si el negocio tiene dueño, cambiarlo pide su sesión, como el webhook). El usuario puede borrar sus datos con tu agente desde la info del contacto (ver `dataDeletion`, en la sección 2), y vos tenés que borrarlos de tus sistemas. Pedí lo mínimo; nunca el origen étnico ni datos de la vida sexual.

Al registrarlo, el responsable del negocio acepta los [Términos para negocios](https://www.linkvia.com.ar/terminos-negocios), las [Reglas de contenido](https://www.linkvia.com.ar/reglas-de-contenido) y la [Política de privacidad](https://www.linkvia.com.ar/privacidad): mandá `"acceptTerms": true` en `POST /businesses`. Si no lo mandás, el alta igual funciona, pero el panel va a pedir aceptarlos la primera vez que se entre (o se aceptan con `POST /business/terms`, con la clave de API o la sesión del dueño). La respuesta de `GET /business` dice si están aceptados en `termsAccepted`.

## 2. Recibir eventos

Linkvia hace `POST` al webhook con un JSON y espera la respuesta en menos de 10 segundos y de hasta 1 MB (lo mismo que acepta `POST /bot/v0/messages`; una respuesta más grande se toma como un error del bot).

**Mensaje del usuario** (`type: "message"`): trae el texto, un id de usuario seudónimo (distinto para cada negocio), el celular en `user.phone` y en `user.sharedData` solo los datos que el usuario aceptó compartir: `name`, `phone`, `email` y `address`.

**Teléfono** (`user.phone`): el celular con el que la persona entró a Linkvia, ya verificado y en formato E.164 (`"+5493511234567"`), como el `wa_id` de WhatsApp. Llega siempre, sin pedir permiso, en el mensaje y en los eventos que traen los datos del usuario (`consent`, `handback`, `orderFollowUp`, `pollVote` y los demás con `sharedData`); los que traen solo `user: { id }` no lo traen. No viene con los invitados del widget (`user.guest`, no tienen) ni en el formato de WhatsApp. Sirve para reconocer a un cliente que ya tenés cargado. Para usarlo en otra cosa (escribirle por otro lado, publicidad) seguís necesitando su permiso: pedilo con `requestConsent` y `phone`, que además lo deja en `sharedData`. Lo que recibe tu bot queda en el registro de accesos de Linkvia. El historial de pedidos (`orderHistory`) llega con su permiso. Si el usuario respondió citando un mensaje anterior, `message.replyTo` trae ese mensaje: `{ id, from: "user" | "bot", text }`. Los mensajes que no son texto (catálogo, pedido de datos) llegan resumidos en `text`.

**Agentes privados:** si el negocio hizo privado a su agente (panel → **Acceso**), cada evento trae además `user.membership` con cómo entró esa persona: `{ via: "link", link: "Socios 2026" }` (el nombre interno del link de invitación) o `{ via: "list", link: "Padrón", reference: "Socio 1234" }` (la referencia que el negocio cargó para ese celular en su lista; la persona la vio antes de tocar Unirme). No viene en agentes públicos ni para quienes ya tenían el agente cuando pasó a privado. El teléfono no va acá: viene en `user.phone`, como en cualquier agente.

**Asistente personal:** para un agente que es solo tuyo (tu propio asistente), hacelo privado con link, unite desde tu celular y revocá el link sin sacar a los miembros (detalle en la guía del panel, "Un asistente personal, solo para vos"). Como segunda llave, que tu bot conteste solo a tu `user.id`, que es fijo para ese agente. Si corre en tu compu, sin https, usá "Bot sin servidor" (más abajo, en esta sección).

**Invitados del widget:** salvo que el negocio apague "Chatear sin cuenta" (panel → **Compartir**, o `PATCH /business` con `{"guestChat": false}`; viene prendido), quien escribe desde el widget de su web sin entrar con el celular llega con `user.guest: true` y `sharedData` vacío. Desde el 2/12/2026 puede mandarte fotos, videos y documentos chicos (hasta unos 3 MB, 20 por día) y su ubicación, que te llegan igual que los de cualquier persona. No puede compartir datos, mandar audios ni aceptar avisos: si le mandás `requestConsent` o `notice`, le aparece que entre con su celular y a vos no te llega respuesta. Si entra con su celular, la charla sigue con el mismo `conversation.id`, pero `user.id` pasa a ser el seudónimo de su cuenta (sin `guest`): guardá el estado por `conversation.id`. Un invitado que no vuelve en 90 días se borra con su charla. Los agentes privados nunca tienen invitados.

**Registro de accesos:** por la Ley 25.326, Linkvia anota (solo para su equipo) cuándo alguien que no es el usuario ve sus datos personales: el bot cuando recibe el teléfono o el nombre compartido (una vez por día por usuario y dato), el negocio o el bot cuando baja un archivo que mandó el usuario, y el panel cuando una persona de Atención ve la bandeja o una charla. No cambia nada de lo que recibe o manda el bot.

**Fotos:** si el usuario manda una foto, `message.image` trae `{ url, mimeType, width, height }` y `text` es el comentario que escribió con la foto (o `📷 Foto` si no escribió nada). La foto se descarga con un `GET` a `url`, sin clave: el link está firmado y vence a las 48 horas, así que funciona como un link privado y no conviene publicarlo. Para bajarla más tarde, pedí un link nuevo con el historial (abajo) o mandá tu clave de API en `Authorization: Bearer` al hacer el `GET` a la misma dirección sin `?exp=…&sig=…`; un usuario o un negocio que no son de esa charla reciben 404. Un link vencido o un pedido sin firma ni clave responde 401: es la señal para pedir uno nuevo. Por eso no guardes la `url` para usarla días después: guardá el archivo o pedí el link cuando lo necesites. Llega en JPG (a veces PNG, WebP o GIF) y pesa como mucho 2 MB. Un bot que solo lee `text` sigue funcionando.

**GIF:** desde el botón **GIF** de la caja de escribir (o subiendo un `.gif`) el usuario puede mandar un GIF animado, como en WhatsApp. Llega como una foto, y si no escribió nada `text` viene `🎞️ GIF` (desde diciembre de 2026; antes decía `📷 Foto`). Muchos bots y modelos no abren GIF, así que la app manda también su **primer cuadro en JPG**: `message.image` trae ese cuadro (`mimeType: "image/jpeg"`, hasta 480 px) y el GIF animado aparte, en `message.image.gif` (`{ url, mimeType, width, height }`, se baja igual). Si el GIF es del buscador, `message.image.description` dice qué muestra (por ejemplo `perro saludando`, la descripción de Klipy) y `text` viene `🎞️ GIF: perro saludando`. Si el usuario escribió un comentario, `text` es el comentario: la señal de que es un GIF es que venga `message.image.gif`. Un GIF de antes, o uno que la app no pudo convertir, llega como hasta ahora: `image/gif` en `message.image.url` y sin `gif`. En el historial, la `url` es la del cuadro y `text` el mismo que en el evento (el GIF animado no viene ahí: guardalo del evento si lo necesitás). Si el usuario lo cita, `replyTo.text` dice `GIF`. Es una reacción, no una foto para procesar: no le pidas que la saque de nuevo con la cámara; contestale a lo que muestra o seguí la conversación.

**Archivos vencidos:** en el plan Free, las fotos, videos, audios y archivos de las charlas se borran a los 90 días, y antes si el negocio pasa de 1 GB (primero los más viejos). En Pro y Enterprise se guardan. El mensaje queda: el usuario y Atención ven "Archivo vencido" en su lugar, el historial lo sigue trayendo con su `url`, y el `GET` a esa `url` (o a `GET /wa/v21.0/{id}`) responde 404. Si tu bot necesita un archivo por más tiempo, bajalo y guardalo apenas llega.

**Archivos:** si el usuario manda un archivo, `message.document` trae `{ url, mimeType, filename }` y `text` es el comentario que escribió (o `📄 nombre.pdf` si no escribió nada). Puede ser PDF, Word (`.doc`, `.docx`), Excel (`.xls`, `.xlsx`), PowerPoint (`.ppt`, `.pptx`), OpenOffice (`.odt`, `.ods`) o texto (`.txt`, `.csv`), de hasta 3 MB. Se descarga igual que las fotos, con un `GET` a `url`.

**Reenviados:** si el usuario reenvía un mensaje de otro chat (por ejemplo, la dirección que le pasó otro negocio), llega con `message.forwarded: true`. El contenido viene igual que un mensaje común. Si reenvía un PDF que le mandó otro negocio, `message.document` trae `{ url, mimeType, filename }` y `text` es `📄 nombre.pdf`. Un archivo reenviado es una copia para este chat: llega con otro id y otra `url`.

**Desde qué página escriben (widget):** si la persona escribe desde el widget de tu web ([el widget](widget.md)), cada mensaje llega con `message.source`: `{ "type": "widget", "page": "https://tuweb.com/cabanas/los-pinos", "ref": "anuncio-123" }`. `page` es la página donde está el widget, solo dominio y ruta (nunca lo que va después de `?` o `#`); `ref` es lo que pusiste en `data-ref`. Cualquiera de los dos puede faltar, y si escribe desde la app no viene `source`. Lo informa el navegador de la persona, así que se puede falsear: usalo para dar contexto (de qué anuncio pregunta), no para dar permisos, precios especiales ni datos de otra persona. Linkvia no lo guarda con el mensaje; si tu bot está caído, viaja en la cola de reintentos (hasta 24 horas) como el resto del evento. Llega con `conversation.channel: "app"`, porque la charla del widget es la misma que la de la app. Solo viene en el formato de Linkvia, no en el de WhatsApp.

**Ubicación:** si el usuario comparte dónde está (por ejemplo, para el delivery), `message.location` trae `{ latitude, longitude }` y `text` viene `📍 Ubicación`.

**Mensajes de voz:** si el usuario manda un audio, `message.audio` trae `{ url, mimeType, durationMs }` y `text` viene `🎤 Mensaje de voz`. Se descarga igual que las fotos. Suele llegar en `audio/webm` (Opus) desde Chrome y Android, o en `audio/mp4` desde iPhone y Safari; dura como mucho 5 minutos. `durationMs` puede venir en 0 si no se conoce (un audio de otro agente que el usuario reenvió). Si tu bot no transcribe audio, conviene que le pida al usuario que lo escriba.

**Videos:** si el usuario manda un video, `message.video` trae `{ url, mimeType, width, height, durationMs }` y `text` es su comentario, o `🎥 Video` si no escribió nada. Es MP4, WebM o MOV (`video/quicktime`, lo que graba el iPhone), de hasta 16 MB y 10 minutos. `width`, `height` y `durationMs` pueden venir en 0 si no se conocen (por ejemplo, un video de otro agente que el usuario reenvió). Se descarga igual que las fotos.

**Respuesta a un pedido de datos** (`type: "consent"`): llega apenas el usuario toca **Compartir** o **No compartir**, sin esperar a que vuelva a escribir. Trae la conversación, el usuario con su `sharedData` ya actualizado y `consent: { granted, declined, purpose }`. También llega cuando el usuario deja de compartir un dato desde "Mis datos": en ese caso `granted` y `declined` vienen vacíos y `revoked` trae los tipos de dato que ya no comparte. Si guardaste ese dato, dejá de usarlo. Cuando el usuario borra su cuenta de Linkvia llega igual, con todo lo que compartía en `revoked` y `sharedData` vacío; después de eso la charla deja de existir y lo que respondas no se muestra. Borrá lo que tengas guardado de ese usuario. Lo que respondas se muestra en el chat. Es de mejor esfuerzo: si tu bot falla o no lo conoce, Linkvia no se lo muestra al usuario ni lo cuenta como falla, así que un bot que no lo usa puede responder `actions: []`.

**Reacción** (`type: "reaction"`): llega cuando el usuario reacciona con un emoji a un mensaje, tuyo o suyo, como en WhatsApp. Trae la conversación, el usuario y `reaction: { messageId, emoji }`. Si sacó la reacción, `emoji` viene vacío. Un 👍 a tu "¿Te confirmo el pedido?" puede servir como un sí. Es de mejor esfuerzo, como `consent`: lo que respondas se muestra en el chat, y si tu bot falla o no lo conoce, no pasa nada.

**Empezar y links de campaña** (`type: "start"`): llega cuando el usuario abre el chat con un link de campaña (`/@tu-negocio?start=qr-mesa5`) o toca **Empezar** en el chat vacío, como el `/start` de Telegram. Trae la conversación, el usuario y `start: { payload, firstTime }`: `payload` es lo que vino en `?start=` (letras, números, `-` y `_`, hasta 64; vacío si tocó Empezar) y `firstTime` dice si el usuario no tenía al negocio en sus chats (si chatea sin cuenta: si todavía no tenía una charla con vos). Sirve para saludar solo y distinto según de dónde vino ("¡Bienvenido a la mesa 5!"). Lo que respondas se muestra en el chat. **Llega solo si lo activás** en el panel (**Tu bot → Que tu bot salude primero**) o con `PATCH /business` `{"startEvent": true}`; mientras tanto, el chat vacío no muestra el botón Empezar. Es de mejor esfuerzo, como `consent`: si tu bot falla, no cuenta como caída (queda en el registro de entregas). Los links de campaña se cuentan aunque no lo actives: `GET /business/campaigns` y el panel dicen cuántas personas abrieron el chat con cada uno. Si el link traía un pase firmado con tu secreto (sección 7, "Entrar ya reconocido"), `start.signed` trae `{ ref, expiresAt }` (y `ctwaClid` si lo pusiste en el pase), y ese `start` te llega aunque no hayas prendido el saludo; si el pase no sirvió, `start.signedError` dice `expired`, `invalid` o `used`.

**Devuelta al bot** (`type: "handback"`): llega cuando una persona del negocio atendió la charla desde el panel (**Atención**) y se la devuelve al bot. Trae la conversación, el usuario y `handback: { agentName, since }`. Mientras atendía la persona, los mensajes del usuario no le llegaron al bot: para ponerse al día, leé el historial (lo que escribió la persona viene con `agentName`). Lo que respondas se muestra en el chat. **Llega solo si lo activás** en el panel (**Tu bot → Avisarle cuando le devolvés una charla**) o con `PATCH /business` `{"handbackEvent": true}`. Es de mejor esfuerzo, como `start`.

**Retomar un pedido sin pagar** (`type: "orderFollowUp"`): llega cuando un pedido tuyo (`order`) sigue en "falta pagar" a los 30 minutos, o cuando alguien del equipo toca **Retomar** en el tablero de pedidos. Vos decidís si le escribís al cliente y qué le decís; Linkvia no escribe nada. **Llega solo si lo activás** ("Pedirle que retome los pedidos sin pagar" o `PATCH /business` `{"orderEvents": true}`). El detalle está en "Pedidos y pago en el chat", en la sección 4.

**Tipos de evento nuevos:** Linkvia puede sumar tipos de evento (siempre apagados hasta que los activás). Si te llega uno que tu bot no conoce, respondé `{"contractVersion":"0","actions":[]}` y seguí: no lo trates como un error.

**Lo que el usuario hace con la charla** (`contact`, `cleared`, `streamStopped` y `edited`, como el `my_chat_member` de Telegram). **Llegan solo si los activás** en el panel ("Avisarle lo que el cliente hace con la charla") o con `PATCH /business` `{"chatEvents": true}`. Traen solo `user: { id }` (el seudónimo, sin datos personales) y son de mejor esfuerzo: lo que respondas **no** se muestra y, si tu bot falla, no cuenta como caída.

- `contact`: `contact: { status }` con `added` (te agregó a sus chats), `removed` (te sacó), `blocked` (te bloqueó: tus mensajes ya no le llegan) o `unblocked`. Trae `conversation` si ya habían hablado. Con `removed` o `blocked`, dejá de escribirle.
- `cleared`: vació el chat. Si tu agente guarda memoria de la charla, borrala: el usuario ya no ve esos mensajes.
- `streamStopped`: tocó **Detener** en una respuesta que escribías de a partes. Trae `stream: { messageId, text }` con el texto con el que quedó. Cortá el modelo para no gastar. Aunque no lo actives, lo que sigas mandando a ese `messageId` se descarta sin error y `POST /bot/v0/stream/<messageId>` devuelve `stopped: true`.
- `edited`: editó un mensaje de texto suyo (se puede hasta 15 minutos después de mandarlo, y en la app se ve "Editado"). Trae `edited: { messageId, text, editedAt }`: el id es el del mensaje del usuario (el que llegó en su `message`, o el del historial si lo escribió mientras lo atendía una persona desde Atención) y `text` es el texto nuevo completo. Si ya contestaste, usalo para corregir (por ejemplo, la dirección de un pedido). No llega en el formato de WhatsApp.

**Llegó y leído** (`type: "status"`, como los `statuses` de WhatsApp): los tildes, pero para tu bot. Trae `status: { messageIds, status, at }`: `delivered` cuando la app del usuario trajo tus mensajes, `read` cuando abrió la charla y los vio. `messageIds` son los ids que te devolvió `POST /bot/v0/messages` (o los del historial), del más viejo al más nuevo. **Llega solo si lo activás** en el panel ("Avisarle cuando sus mensajes llegan y se leen") o con `PATCH /business` `{"statusEvents": true}`. Trae solo `user: { id }`, lo que respondas no se muestra, y si tu bot falla no cuenta como caída. Sirve para no insistir con un recordatorio que ya se leyó, o para saber que un pedido de datos no llegó todavía. Al activarlo, el primer `delivered` de cada charla arranca desde lo último que el usuario había leído, no desde el principio de la charla.

**Difusiones** (`type: "broadcast"`): qué pasó con cada difusión del negocio (llegó, la leyó, contestó, se dio de baja). **Llega solo si lo activás** (`broadcastEvents`); ver "Difusiones desde tu sistema" más abajo.

**Respuesta a un aviso** (`type: "notice"`): llega cuando el usuario acepta, rechaza o cancela un aviso que le ofreciste. Está explicado en "Avisos con permiso", abajo.

En todos los eventos que traen `user.sharedData`, `user.adsOptOut: true` dice que la persona pidió no ver publicidad de tu agente (ver "Publicidad marcada", en la sección 4).

**El usuario borró sus datos** (`type: "dataDeletion"`): tocó **Borrar mis datos con este agente** en la info del contacto. Linkvia borró la charla entera (mensajes, archivos, avisos con permiso) y dejó de compartirte los datos de su perfil; si tu agente pide datos sensibles, tiene que volver a aceptar para escribirte. Trae `user: { id }` (el seudónimo) y `conversations` (las charlas borradas, la de la app y la del widget si la hubo: esos ids no vuelven a usarse). **Borrá lo que guardaste de ese `user.id`**: es su derecho de supresión (Ley 25.326). No te llega un `consent` con `revoked` por cada dato: este evento lo reemplaza. Llega siempre, sin activarlo, de mejor esfuerzo y una sola vez por borrado: lo que respondas no se muestra, si tu bot falla no cuenta como caída, y queda anotado en `GET /business/deliveries` (si tu bot estaba caído, revisá ahí qué te perdiste). El chat sigue en su lista, vacío.

**Prueba de conexión** (`type: "ping"`): llega cuando el negocio toca "Probar conexión", cuando guarda una dirección nueva del bot en el panel y, además, cada 5 minutos desde el monitoreo de Linkvia. Respondé `{"contractVersion":"0","actions":[]}`. Si el bot falla dos veces seguidas (en pings o mensajes), Linkvia lo marca como caído y le avisa al negocio por mail, con el error y qué revisar. Si la prueba falla, el panel también dice qué revisar (la firma, el tiempo, la dirección, el JSON).

### Verificar la firma

Cada evento trae el encabezado `linkvia-signature: t=<unix>,v1=<hex>`, con `v1 = HMAC-SHA256(webhookSecret, "<t>.<cuerpo crudo>")`. Rechazá el evento si la firma no coincide o si `t` tiene más de 5 minutos. En Node:

```ts
import { SIGNATURE_HEADER, verifySignature } from "@linkvia/bot-contract/signature";

if (!verifySignature(process.env.LINKVIA_WEBHOOK_SECRET!, rawBody, req.headers[SIGNATURE_HEADER])) {
  return res.writeHead(401).end();
}
```

En otro lenguaje alcanza con calcular el mismo HMAC sobre el cuerpo **tal como llegó**, antes de parsearlo.

**Con una librería de Standard Webhooks.** Desde diciembre de 2026 cada evento trae además los encabezados de [Standard Webhooks](https://www.standardwebhooks.com/): `webhook-id` (el `eventId`, el mismo en el reintento), `webhook-timestamp` y `webhook-signature` (`v1,<base64>`). Así podés verificar con las librerías que ya existen (`standardwebhooks` en npm y PyPI, entre otras) en vez de escribir el HMAC. Esas librerías leen el secreto en base64 común y el de Linkvia está en base64url: pasá `standardWebhookSecret(secreto)` de `@linkvia/bot-contract/signature`, o cambiá `-` por `+` y `_` por `/` en lo que sigue a `whsec_`. `linkvia-signature` sigue igual. Los bots con formato de WhatsApp reciben solo `x-hub-signature-256`, como con Meta.

### Bot sin servidor (pedir los eventos)

Si el negocio tiene `"webhookUrl": "linkvia:sin-servidor"` (en el panel, **Mi bot no tiene servidor**), Linkvia no hace `POST` a ningún lado: guarda los eventos y el bot los pide con su clave de API, como `getUpdates` de Telegram.

```bash
curl 'https://app.linkvia.com.ar/api/bot/v0/updates?offset=0&timeout=25' -H 'authorization: Bearer lv_…'
# {"contractVersion":"0","updates":[{"updateId":41,"event":{"type":"message", …}}]}
```

- Llegan los mismos eventos que a un webhook (salvo `ping`), en orden y con el contrato de Linkvia (no el formato de WhatsApp), hasta 100 por pedido.
- Solo con la clave de API: una sesión del panel recibe 403. Vale para toda la API del bot (`/bot/v0/*`): desde noviembre de 2026, la sesión del panel (`lvp_…`) no sirve para leer ni escribir charlas por acá; usá la clave del negocio, la clave del bot (`lvb_…`) o la de tu cuenta de gestor (`lvg_…` con `linkvia-agent`).
- "Probar conexión" y el monitoreo andan si el bot pidió en los últimos 10 minutos. Si deja de pedir, el negocio recibe el aviso de "tu bot no responde", como con un webhook caído.
- `timeout` (segundos, hasta 25): si no hay nada, Linkvia espera a que llegue algo antes de responder. Usalo siempre: pedir sin esperar más de 30 veces por minuto responde 429.
- `offset`: confirma lo anterior. Pedí de nuevo con el último `updateId` + 1 y lo confirmado se borra; sin confirmar, vuelve a venir.
- Para contestar, `POST /bot/v0/messages` con el `conversation.id` del evento (sección 4). Sin webhook no hay respuesta en el momento: tampoco el `toast` de un `buttonTap`, ni el simulador del panel.
- Lo que no se pide en 24 horas se borra. Al pasar a un webhook de verdad, lo que esperaba se descarta.
- No hace falta `webhookSecret`: los eventos los pide el bot, con su clave, por https.

Con el [SDK de Node](../sdks/node) es un loop: `await new LinkViaBot({ apiKey }).poll(async (event) => (isMessage(event) ? "Hola" : undefined))`. Lo que devuelve se manda a la charla del evento.

**En Python o en n8n** hay SDK y nodos listos, sin dependencias: [sdks/python](../sdks/python) (`LinkviaBot`: verifica la firma, contesta, `send`, `edit`, `react`, `upload_media`, `typing`, `stream`, `poll`, `propose_learning`…) y [sdks/n8n](../sdks/n8n) (un trigger que verifica la firma, un nodo para escribir, reaccionar, subir archivos y cargar los atajos, y tres plantillas para importar: menú con botones, agente con IA y aviso de pedido). Cómo instalarlos, en el README de cada uno. Todavía no están en PyPI ni en npm. **En Make** se arma con sus módulos de siempre (Webhooks, JSON, HTTP): los pasos, con la verificación de la firma, en [sdks/make](../sdks/make).

### Varios agentes con un solo webhook (cuenta de gestor)

Si sos dueño de varios agentes (por ejemplo, vendés el mismo bot a muchos negocios), no hace falta guardar un secreto y una clave por cada uno. En el panel, **Mis agentes → Cuenta de gestor**: cargás **un webhook**, Linkvia te da **un secreto** y **una clave de gestor** (`lvg_…`, se muestran una sola vez) y elegís cuáles de tus agentes la usan.

- **Recibir.** Los eventos de esos agentes llegan a ese webhook, firmados con el secreto de la cuenta (la misma firma `linkvia-signature`). Cada evento dice de qué agente es en `business.handle`. El webhook propio de cada agente deja de recibir mientras use la cuenta.
- **Escribir.** Las mismas rutas de siempre, con la clave de gestor y el encabezado `linkvia-agent: @tu_agente`. Sin el encabezado responde 400; para un agente que no es tuyo o que no usa la cuenta, 403. Con el SDK: `bot.forAgent(event.business.handle).send(…)` (Node) o `bot.for_agent(event["business"]["handle"]).send(…)` (Python).
- **Mini apps.** El token se firma con el secreto de la cuenta de gestor, que es el mismo para todos tus agentes: verificalo siempre diciendo de cuál es. Con el SDK, `bot.forAgent("@tu_agente").webAppSession(token)` (Node) o `bot.for_agent("@tu_agente").web_app_session(token)` (Python); con la clave de gestor y sin el agente, el SDK da error en vez de aceptar el token.
- Vale solo para agentes de los que **sos dueño** (el mail de tu sesión), no para los que administrás como gestor de otro dueño. Cada agente conserva su clave y su secreto propios, que siguen sirviendo para escribir; si lo sacás de la cuenta (o cambia de dueño, o borrás la cuenta) vuelve a su webhook.
- La clave de gestor no hace lo que es del dueño (cambiar webhooks, claves, mails, dar de baja): eso sigue pidiendo entrar con el mail. No sirve para bots sin servidor (`getUpdates`) ni para agentes con el formato de WhatsApp: esos no entran a la cuenta, y `GET /bot/v0/updates` responde 400 para un agente que la usa. La prueba de conexión le llega al mismo webhook una vez por cada agente.

```bash
curl -X POST https://app.linkvia.com.ar/api/bot/v0/messages \
  -H "authorization: Bearer $LINKVIA_MANAGER_KEY" -H "linkvia-agent: @peluqueria_centro" \
  -H 'content-type: application/json' \
  -d '{"contractVersion":"0","conversationId":"<id>","actions":[{"type":"text","text":"Tu turno es a las 10"}]}'
```

### Una clave solo para el bot

La clave de API (`lv_…`) abre mucho más que la API del bot: el panel, la configuración y, si las prendiste, las difusiones. Si el bot lo programa otra persona o vive en una plataforma de afuera (Prometheo, B2Chat, Cliengo, Botmaker…), dale la **clave del bot** (`lvb_…`): sirve solo para la API del bot (`/bot/v0/…` y la compatible con WhatsApp, `/wa/v21.0/…`, también para subir y bajar archivos) y para nada más. Con ella, cualquier otra ruta responde 403: no ve el panel ni las charlas desde ahí, no cambia el webhook ni las claves y no manda difusiones. La única ruta de `/business` que acepta es `PUT /business/shortcuts` (el menú de atajos, que el bot arma a su gusto; `setShortcuts` en el SDK).

La crea el dueño en **Seguridad y claves** del panel (o con `POST /business/bot-key`) y se ve una sola vez. Se cambia o se borra desde el mismo lugar, y lo que usaba la anterior deja de andar en el momento; cada vez le llega un mail al dueño y queda en los últimos cambios. Se usa igual que la clave de API, en `Authorization: Bearer lvb_…`. Cambiar la clave de API la borra también (si alguien robó la de API pudo haberla creado), igual que sumar el mail del dueño a un negocio que no lo tenía: después se crea otra.

## 3. Responder

La respuesta es `{"contractVersion":"0","actions":[...]}`:

| Acción | Ejemplo |
| --- | --- |
| `text` | `{"type":"text","text":"¡Hola!"}` |
| `catalog` | `{"type":"catalog","items":[{"id":"muzza","title":"Muzzarella","priceCents":1200000,"currency":"ARS"}]}` |
| `requestConsent` | `{"type":"requestConsent","dataTypes":["phone"],"purpose":"Avisarte cuando sale tu pedido"}` |
| `handoff` | `{"type":"handoff","reason":"Pidió hablar con una persona"}`; con `"team":"ventas"` va a un área (sección 4) |
| `notice` | `{"type":"notice","id":"pedido-1042","title":"Cuando salga tu pedido","text":"¿Te aviso cuando salga tu pedido?","days":1}` |
| `image` | `{"type":"image","url":"https://tu-bot.com/fotos/muzza.jpg","caption":"La muzza de hoy"}` |
| `document` | `{"type":"document","url":"https://tu-bot.com/tickets/1042.pdf","filename":"ticket-1042.pdf"}` |
| `audio` | `{"type":"audio","url":"https://tu-bot.com/voz/respuesta.ogg","durationMs":4200}` |
| `video` | `{"type":"video","url":"https://tu-bot.com/videos/horno.mp4","caption":"Así sale del horno"}` |
| `location` | `{"type":"location","latitude":-34.5889,"longitude":-58.4306,"name":"Pizzería Don Luis","address":"Gurruchaga 1234"}` |
| `location` en tiempo real | `{"type":"location","latitude":-34.5889,"longitude":-58.4306,"name":"Tu repartidor","live":30}` |
| `buttons` | `{"type":"buttons","text":"¿Delivery o retiro?","buttons":[{"id":"delivery","title":"Delivery"},{"id":"retiro","title":"Retiro"}]}` |
| `list` | `{"type":"list","text":"Elegí tu pizza","button":"Ver el menú","sections":[{"title":"Pizzas","rows":[{"id":"napo","title":"Napolitana","description":"$14.000"}]}]}` |
| `link` | `{"type":"link","text":"Tu pedido está en camino","label":"Seguir mi pedido","url":"https://tu-bot.com/pedidos/1042"}` |
| `copyCode` | `{"type":"copyCode","text":"Tu cupón de descuento:","code":"PIZZA10"}` |
| `requestLocation` | `{"type":"requestLocation","text":"Mandame tu ubicación y te digo si llegamos"}` |
| `carousel` | `{"type":"carousel","text":"Promos","cards":[{"title":"Napolitana","description":"$14.000","imageUrl":"https://tu-bot.com/fotos/napo.jpg","buttons":[{"id":"napo","title":"Pedir"}]}]}` |
| `poll` | `{"type":"poll","question":"¿Qué gusto querés?","options":[{"id":"muzza","title":"Muzzarella"},{"id":"fuga","title":"Fugazzeta"}]}` |
| `order` | `{"type":"order","reference":"1042","items":[{"title":"Muzzarella grande","quantity":2,"amount":18000},{"title":"Envío","amount":1500}],"total":19500,"payUrl":"https://mpago.la/tu-link-de-pago"}` |
| `webApp` | `{"type":"webApp","text":"Armá tu pedido desde la carta","label":"Ver la carta","url":"https://tu-negocio.com/carta"}` |

**Topes por envío** (desde diciembre de 2026, como en WhatsApp): un mensaje de texto tiene hasta **4.096 caracteres**. Si tu `text` es más largo, no se rechaza: Linkvia lo manda **en varios mensajes seguidos**, cortando por párrafo, renglón o palabra, sin perder nada. Hasta 10 mensajes por acción (unos 40.000 caracteres); un texto más largo, o más de **50 acciones** en una misma respuesta, se rechaza: en la respuesta al webhook no se manda nada y cuenta como una entrega fallida (la ves en **Tu bot**, en las entregas); con `POST /bot/v0/messages`, un error 400. Tené en cuenta:
- `POST /bot/v0/messages` (y `send` del SDK) devuelve **un mensaje por parte**: no tomes los ids por posición si mandás textos largos; buscá el que necesitás por su contenido.
- Cada parte cuenta como un mensaje para el tope de los que mandás por tu cuenta.
- Si el corte cae adentro de un bloque ```` ``` ````, se cierra en esa parte y se vuelve a abrir en la siguiente; una `*negrita*` o `_cursiva_` cortada puede verse partida. Mejor mandá varios textos cortos.
- Una edición (`PATCH /bot/v0/messages/:id`) y un texto con `sponsored` son un solo mensaje: ahí el texto tiene hasta 4.096 caracteres y uno más largo da 400. Una respuesta de a partes (streaming) sigue siendo un solo mensaje de hasta 20.000 caracteres, pero para editarla después mandá hasta 4.096. Los botones (hasta 3) y las opciones de una lista (hasta 10) ya tenían su tope.

**Vista previa de los links:** si un mensaje de texto de tu bot (o de tu equipo en Atención) tiene un link `https`, el usuario ve arriba una tarjeta con el título, la descripción y la foto de la página, como en WhatsApp. Linkvia abre la página una vez (la parte de arriba, sin cookies y sin datos de quien chatea), lee sus etiquetas Open Graph (`og:title`, `og:description`, `og:image`) o el `<title>`, y abajo muestra siempre el dominio real del link. Si la página no abre, no es pública o no tiene título, el mensaje se ve igual, sin tarjeta. Va el primer link del mensaje; los de Google Drive y Docs tienen su propia tarjeta. Los links de un solo uso (con `token`, `code`, `key`, `reset` o parecidos en la dirección) y los que van a otro puerto que el 443 no se abren, para no gastarlos antes que la persona. Si el código va en la ruta (`/reset/abc123`), Linkvia no lo reconoce: mandá esos links con una acción `link` (botón, sin vista previa); si tu sitio quiere evitar la visita, la pide `LinkviaBot/1.0` en el User-Agent.

**Formato del texto:** como en WhatsApp, `*negrita*`, `_cursiva_`, `~tachado~` y ```` ```monoespaciado``` ```` (puede ocupar varias líneas); se pueden combinar, como `*_así_*`. Vale en `text`, en los `caption` y en el texto de botones, listas y tarjetas. Un mensaje de 1 a 3 emojis solos se ve grande.

También se entiende el Markdown que escriben los modelos de IA, así no hace falta convertirlo: `**negrita**`, `~~tachado~~`, `` `código` ``, títulos con `#`, listas con `-` o `1.` (con un segundo nivel usando sangría), citas con `>`, bloques de código entre ```` ``` ```` en su línea, líneas `---` y tablas simples (`| a | b |` con la línea `|---|---|` abajo del encabezado). Un `[texto](https://...)` se ve como link y muestra al lado el dominio real, para que el texto no pueda disfrazar el destino. Un `*` solo sigue siendo negrita, como en WhatsApp. No se aceptan HTML ni imágenes dentro del texto.

**Fotos, archivos, audios y videos:** `image` acepta JPG, PNG, WebP o GIF; `document` acepta PDF, Word, Excel, PowerPoint, OpenOffice, TXT y CSV (el tipo sale de la extensión de `filename` y se comprueba con el contenido: un `.xlsx` que no es un Excel no pasa); `audio` acepta OGG/Opus, MP3, M4A o WebM y se ve como un mensaje de voz (sirve para un agente que contesta hablando; `durationMs` es opcional, en milisegundos enteros y de hasta 15 minutos; si no viene, la app la lee del archivo). `video` acepta MP4, WebM o MOV de hasta 16 MB y se reproduce en la burbuja (el tamaño y la duración los saca la app del archivo). Los demás, de hasta 4 MB; `caption` es opcional en fotos, archivos y videos. Linkvia baja el archivo de `url` en el momento y lo guarda, así que el link tiene que ser `https` (con un dominio, sin usuario ni clave adentro y de hasta 8000 caracteres, para que entren los links firmados), público y responder en menos de 10 segundos (20 si es un video); después puede vencer. Linkvia mira los primeros bytes: si no se puede bajar o no tiene la forma del tipo que dice, el usuario ve un aviso en su lugar. Cuando el bot escribe por su cuenta (`POST /bot/v0/messages`), en cambio, la respuesta es un error 400 que dice qué pasó.

**Subir un archivo una vez y mandarlo muchas veces:** en vez de `url`, una foto, video, audio o documento puede llevar `mediaId`, el id de un archivo que tu bot subió antes (como en WhatsApp). Sirve para lo que mandás seguido (la carta en PDF, el video del local) y para archivos que no están en un link público. Se sube con el archivo crudo y su tipo:

```http
POST https://app.linkvia.com.ar/api/bot/v0/media?filename=carta.pdf
Authorization: Bearer lv_…
Content-Type: application/pdf

<los bytes del archivo>
```

La respuesta es `{"id":"…"}`, y después: `{"type":"document","mediaId":"…","filename":"carta.pdf"}`. El id sirve solo para tu negocio, se puede mandar las veces que quieras y **vence a los 30 días** (después, subilo de nuevo). Una acción lleva `url` o `mediaId`, no los dos. Se aceptan los mismos tipos y pesos que con `url` (hasta 16 MB un video, 4 MB lo demás); al subirlo se revisa que sea una foto, video, audio o documento y que no pase su peso, y al mandarlo se revisa como uno bajado de un link. Hasta 200 archivos por día, 30 por minuto y de a 2 a la vez, y entre todos los que tengas guardados, hasta 200 MB (reusá los ids). Con el SDK: `const { id } = await bot.uploadMedia(bytes, { contentType: "application/pdf", filename: "carta.pdf" })`; en Python, `bot.upload_media(datos, "application/pdf", "carta.pdf")`.

Si tu bot está en TypeScript y **lee** el `url` de una acción de foto, video, audio o documento (no solo la arma), ahora es `string | undefined`: puede venir `mediaId` en su lugar.

**Botones, listas y tarjetas**, como los mensajes interactivos de WhatsApp Business:

- `buttons` lleva de 1 a 3 botones de respuesta rápida. `list` abre una lista de hasta 10 opciones en total, agrupadas en `sections`; `button` es lo que dice el botón que la abre. `carousel` lleva de 1 a 10 tarjetas que se deslizan, cada una con `title`, y opcionalmente `description`, `imageUrl` (se baja como las fotos; si falla, la tarjeta va sin foto) y hasta 2 `buttons` o un `link`. Las fotos de las tarjetas cuentan para el tope de 10 fotos, videos, audios o archivos por respuesta: con `POST /bot/v0/messages` pasarlo da 400, y en una respuesta al webhook el carrusel que lo pasa sale sin fotos (desde noviembre de 2026).
- `buttons`, `list` y `link` aceptan además `header` (título en negrita) y `footer` (nota gris). Los textos largos se recortan: 24 caracteres los botones y opciones, 72 la descripción de una opción, 60 el header y el footer, 1024 el texto.
- Cuando el usuario toca un botón o elige una opción, llega un mensaje común con `text` igual al título de la opción, `replyTo` con el mensaje de los botones y `message.choice: { id, title }` con el `id` que le pusiste. Conviene decidir por `choice.id` y no por el texto. Abrir la lista no manda nada.
- **Menú de atajos** (como los comandos de Telegram o Discord): el negocio carga de 1 a 10 atajos en el panel (**Tu bot → Menú de atajos**) o con `PUT /business/shortcuts`. En el chat aparece un botón al lado del campo de texto que los muestra con su descripción (también se abren escribiendo `/` en la caja, y lo que sigue a la barra los filtra; el bot nunca recibe la `/`), y en el chat vacío los primeros 4 se ven como botones debajo del nombre del agente, para el primer mensaje (en el orden en que los cargaste: poné primero los más usados); tocar uno manda un mensaje común con `text` igual al título y `message.choice: { id, title, kind: "shortcut" }`, sin `replyTo`. Así el bot no aprende nada nuevo: si ya decide por `choice.id`, conviene usar los mismos ids que en sus botones (por ejemplo `menu` o `humano`). Con el formato de WhatsApp llega como `button_reply`.
- `link` abre `url` (https) en el navegador y `copyCode` copia `code` (hasta 64 caracteres). Ninguno de los dos le avisa al bot.
- `requestLocation` muestra el texto (hasta 1024 caracteres) con el botón **Mandar mi ubicación**, como el `location_request_message` de WhatsApp. Si la persona lo toca y el navegador le da permiso, te llega un mensaje con `message.location: { latitude, longitude }` y `replyTo` con el pedido. Si no quiere, puede escribir la dirección: no la obligues. Un invitado del widget ve que tiene que entrar con su celular.
- **Cómo tiene que ser un link:** en `link`, en los botones con link de `carousel` y en las fotos y archivos, la `url` es `https` completa, con un dominio con nombre (`tu-bot.com`; ni `intranet` ni una IP), sin usuario ni clave adentro (`https://banco.com@otro.com` no pasa: muestra un dominio y abre otro) y sin caracteres de control; la de un botón, hasta 2000 caracteres. En estos campos los espacios y las comillas se aceptan y vuelven codificados (`%20`), así lo que revisa Linkvia es lo mismo que abre el navegador; la url guardada es la normalizada. `payUrl` y `webApp` son más estrictos: ahí no van espacios ni comillas. Si no cumple, cuando escribís por tu cuenta (`POST /bot/v0/messages` o la API compatible con WhatsApp) la respuesta es un error 400 que lo dice; en una respuesta al webhook, el usuario ve un aviso en lugar del mensaje (desde noviembre de 2026).
- **Links y estafas:** debajo de cada botón o tarjeta con link el usuario ve el dominio real (por ejemplo `mercadopago.com.ar`). Si tu negocio no está verificado, antes de abrir un link le avisamos a dónde lleva, y no se aceptan links acortados (bit.ly, tinyurl.com, t.co…) ni en botones ni en el texto: mandá el link completo. Si escribís por tu cuenta la respuesta es un error 400; en una respuesta al webhook, el usuario ve un aviso en lugar del mensaje. Y si un mensaje pide un código, un PIN, una clave o datos de la tarjeta, el usuario ve debajo "Linkvia nunca te pide claves ni códigos" y el equipo de Linkvia lo revisa.
- **Claves de otras cuentas, nunca:** un mensaje que pide la clave o el código de otra cuenta del usuario (home banking, WhatsApp, mail, billeteras como Mercado Pago o Ualá, redes, clave fiscal, el CVV o el PIN de la tarjeta) **no le llega**. En la respuesta al webhook, el usuario ve "Linkvia frenó un mensaje de este negocio…" en su lugar; si escribís por tu cuenta (`POST /bot/v0/messages`, `send` del SDK, edición, respuesta de a partes o Atención), la respuesta es un error 400 y **el usuario no ve nada** (una respuesta de a partes se borra entera). No cuenta para el tope de mensajes a quien no escribió. Queda en el registro de cambios del panel y le avisamos al dueño. Si pasa en **3 charlas distintas en 30 días**, el agente queda **suspendido** hasta que lo revisemos: lo que manda no llega y `POST /bot/v0/messages`, la edición (`PATCH /bot/v0/messages/:id`), las respuestas de a partes y Atención responden 403. Si el cliente le había pedido al bot que repitiera ese texto, no cuenta. Si tu agente necesita un dato propio de tu sistema que puede parecer una clave (el token de autorización de una obra social, un código de cliente), declaralo en **Perfil → Datos que pide tu agente** (o `requestedData` en `PATCH /business`, una lista de hasta 10, cada uno de hasta 80 caracteres y diciendo de qué es): esos pedidos salen sin el aviso. Declarar no destraba un mensaje frenado, y no se puede declarar nada que sirva para entrar a una cuenta (un código que "llega" por SMS o mail, uno de acceso o de verificación, el de un banco). Si el negocio tiene dueño, cambiarlos pide su sesión y le avisamos por mail. Los links de todos los negocios se revisan además contra la lista de sitios peligrosos de Google (Web Risk): uno marcado como phishing o virus no llega, igual que un link acortado.
- Los `id` de las opciones de un mismo mensaje tienen que ser distintos (hasta 200 caracteres).
- **Cada botón acepta además** `style: "primary"` (verde) o `"danger"` (rojo), `disabled: true` (gris, no se puede tocar, como "Sin stock") y `silent: true`. Los botones de un mensaje `buttons` **se eligen una vez**: después de tocar uno se ven grises y otra elección devuelve error, para evitar el doble pedido. Si editás el mensaje, se pueden volver a elegir.
- **Encuestas** (`poll`, como en WhatsApp): una `question` (hasta 255 caracteres) y de 2 a 12 `options` con `id` y `title` (hasta 100). Con `"multiple": true` se pueden marcar varias. Votar no escribe nada en el chat: tu bot recibe el evento `pollVote` con `pollVote: { messageId, question, selected: [{ id, title }] }`, con todo lo que la persona tiene marcado ahora (vacío si sacó el voto). Llega de nuevo cada vez que cambia el voto (salvo mientras atiende una persona del negocio); lo que contestes se muestra en el chat. Si tu bot no contesta, el voto queda igual. El historial (`GET /bot/v0/conversations/:id/messages`) trae en cada encuesta `pollVote` con los ids marcados. Solo en el contrato de Linkvia.
- **Botones que no escriben** (`silent: true`, como los `callback` de Telegram): tocarlo no escribe nada en el chat. Tu bot recibe el evento `buttonTap` con `buttonTap: { messageId, id, title }` y puede contestar `{"contractVersion":"0","actions":[],"toast":"Agregado ✓"}`: el `toast` (hasta 200 caracteres) se ve un momento abajo, y las `actions` se muestran en el chat. Lo normal es editar el mensaje del botón (por ejemplo, el carrito con la cantidad nueva). Si tu bot no contesta, el usuario ve "no respondió, probá de nuevo" (no cuenta como caída). Solo en el contrato de Linkvia.

`requestConsent` le muestra al usuario los datos que se van a compartir y los botones **Compartir** y **No compartir**. Si le falta cargar alguno (por ejemplo la dirección), lo completa ahí mismo y queda guardado en su perfil. Si acepta, el bot recibe enseguida un evento `consent` y, desde ese momento, los datos llegan en `user.sharedData` de cada mensaje. `orderHistory` trae en JSON las últimas 10 acciones `order` de tu bot en 12 meses (`date`, `status`, `total`, `items`); `"[]"` si no hay.

## 4. Escribir después (handoff, avisos de pedido)

**Pasar a una persona:** con la acción `handoff` la charla aparece arriba en la bandeja **Atención** del panel, marcada "Pide una persona". Ahí alguien del negocio la toma, le contesta con su nombre (el usuario lo ve arriba de cada mensaje) y, al terminar, se la devuelve al bot. Mientras la atiende una persona, los mensajes del usuario no le llegan al bot (tampoco a la cola si el bot está caído); hasta que alguien la toma, le siguen llegando. Una persona también puede tomar cualquier charla aunque el bot no haya pedido el pase. La bandeja también se maneja por API: ver la tabla del panel, abajo.

**A qué área:** si el negocio armó áreas en **Equipo** (por ejemplo `ventas`, `soporte`), el handoff puede decir a cuál va con `team`: `{"type":"handoff","reason":"Quiere cambiar el plan","team":"ventas"}`. Lo elige tu agente con lo que charló, no un menú. La charla sale en Atención marcada "Para Ventas" y, con el reparto prendido, le llega primero a alguien de esa área. Los ids de las áreas están en `attentionAreas` de `GET /business` (`[{"id":"ventas","name":"Ventas"}]`). Si mandás el nombre ("Ventas", "Atención al público") se pasa a id solo. Un `team` que no es un área del negocio no da error: la charla pasa a una persona igual, sin área. `team` es opcional; sin él, todo sigue como antes.

**El motivo cuenta:** el `reason` de cada handoff sale agrupado en **Estadísticas** ("¿Por qué tu bot pasó a una persona?", y en `handoffReasons` de `GET /business/stats`), así el negocio ve qué conviene enseñarle al bot. Escribilo corto y sin datos del cliente: "Pregunta por el envío a Tanti" sirve; "Juan quiere su pedido 4521" no se agrupa con nada.

### Escribir cuando quieras

Si el agente tarda, el bot puede escribir cuando quiera en una conversación existente:

```bash
curl -X POST https://app.linkvia.com.ar/api/bot/v0/messages \
  -H "authorization: Bearer $LINKVIA_API_KEY" -H 'content-type: application/json' \
  -d '{"contractVersion":"0","conversationId":"<conversation.id del evento>","actions":[{"type":"text","text":"Tu pedido salió"}]}'
```

Solo funciona en conversaciones del propio negocio, mientras el usuario lo tenga en su lista de contactos y no lo haya bloqueado. Si lo quitó o lo bloqueó, la respuesta es un error 400 y no se te dice cuál de las dos. En un agente privado, si sacaste a esa persona (de Miembros, de la lista o al revocar su link), la respuesta también es 400: "El usuario ya no es miembro de este agente privado".

**Agente en pausa:** el dueño puede pausar el agente desde el panel (**Tu bot** → **Pausar agente**) si necesita frenarlo un rato. Mientras está en pausa: no le llegan `message`, `start`, `handback`, `orderFollowUp`, `buttonTap`, `pollVote` ni `reaction`; quien escribe recibe un aviso de Linkvia de que el agente está en pausa (como mucho uno cada 30 minutos por charla); y escribir por tu cuenta responde **403**: `POST /bot/v0/messages`, empezar, seguir o terminar una respuesta de a partes, editar un mensaje y reaccionar (en la API compatible con WhatsApp, 403 con `code: 10`). "Escribiendo…" no da error, pero no se muestra. Borrar un mensaje tuyo sí se puede. No reintentes un 403: mirá `agentPausedAt` en `GET /business`. Los avisos que no piden respuesta te siguen llegando (que el usuario borró sus datos, que te quitó o bloqueó, un permiso), pero lo que contestes a ellos no sale. Lo que el usuario escribe durante la pausa no se te manda después; lo que ya esperaba en la cola de antes (si tu bot estaba caído) te llega al activarlo, si no venció. Las charlas que atiende una persona siguen igual y las difusiones del negocio no se frenan.

**Tope a lo que mandás sin que te escriban:** mientras el usuario te haya escrito en las últimas 24 horas no hay tope. Si no (una promo, un recordatorio), por chat podés mandar hasta 5 mensajes por día (cada acción cuenta como un mensaje, y empezar una respuesta de a partes cuenta como uno). Pasado el tope la respuesta es un error 429 y no se manda nada del envío; el día se cuenta en hora UTC. Apenas el usuario te escribe, el tope deja de correr. Contestar tarde algo que el usuario hizo tampoco cuenta: durante 24 horas después de que toca Empezar (`start`), reacciona (`reaction`), contesta un pedido de datos (`consent`), la persona del panel te devuelve la charla (`handback`) o te llega un mensaje que esperaba en la cola (`redelivered`), podés escribirle sin tope. Un envío que se rechaza por otra cosa (por ejemplo, una foto que no se pudo bajar) igual cuenta para el tope.

**Editar y borrar tus mensajes** (como en Telegram; la API de WhatsApp no lo permite). `POST /bot/v0/messages` devuelve los mensajes con su `id`, uno por acción (un texto de más de 4.096 caracteres devuelve uno por parte; también están en el historial). Con ese id, durante 48 horas:

```bash
# Editar: una acción de texto, botones, lista, link o código (o una location en tiempo real o un order, ver abajo). El usuario ve "Editado" y no le llega aviso.
curl -X PATCH https://app.linkvia.com.ar/api/bot/v0/messages/<id> \
  -H "authorization: Bearer $LINKVIA_API_KEY" -H 'content-type: application/json' \
  -d '{"contractVersion":"0","action":{"type":"text","text":"Tu pedido salió 🛵"}}'

# Borrar: queda "Se eliminó este mensaje", sin el contenido.
curl -X DELETE https://app.linkvia.com.ar/api/bot/v0/messages/<id> -H "authorization: Bearer $LINKVIA_API_KEY"
```

Sirve para un pedido que cambia de estado en la misma burbuja o un carrito con + y −. Las fotos, archivos, carruseles y respuestas de a partes que se están escribiendo no se editan. Con el SDK: `bot.edit(id, action)` y `bot.delete(id)`.

**Reaccionar a un mensaje del usuario**, como un negocio en WhatsApp (un 👍 a "¿me confirmás el pedido?"): `PUT /bot/v0/messages/<id>/reaction` con `{"emoji":"👍"}`, donde `<id>` es el del mensaje que te llegó en el evento. Un solo emoji por mensaje: otro lo reemplaza y `{"emoji":""}` lo saca. El usuario lo ve colgando de su burbuja. No es un mensaje: no le llega aviso ni cuenta para el tope. Solo a mensajes del usuario de las últimas 48 horas, no mientras la charla la atiende una persona, y hasta 30 por minuto en cada charla (después, 429). Responde `{"messageId","emoji"}`; 400 si no es un solo emoji y 404 si el mensaje no es del usuario o no es de una charla tuya. Con el SDK: `bot.react(id, "👍")` (igual en Python).

**Mini apps en el chat** (`webApp`). Un botón que abre **una página tuya adentro del chat**, sin salir de Linkvia, como las Web Apps de Telegram: la carta con carrito, un turnero, un formulario largo. Lleva `text` (hasta 1024 caracteres), `label` (el botón, hasta 24) y `url`; los textos más largos se recortan y no lleva `header` ni `footer`. La `url` es un link `https` completo de hasta 2000 caracteres, con un dominio público (ni una IP ni `localhost`), sin `#` y sin usuario ni clave adentro; vuelve normalizada. Pasa por los mismos controles que cualquier link (ver "Links y estafas").

- **Solo con negocios verificados se abre adentro del chat.** Si tu negocio todavía no está verificado, el mismo botón abre tu página en otra pestaña, con el aviso de salida. En los dos casos recibís el token.
- **Quién la abrió.** Linkvia abre tu `url` con `#linkvia=<token>` al final. Tu página lee el token (`location.hash`), se lo manda a **tu servidor** y lo borra de la dirección (`history.replaceState`). Tu servidor lo verifica con tu `webhookSecret`: `bot.webAppSession(token)` en el SDK de Node, `verify_web_app_token(secret, token)` en el de Python. Devuelve `handle`, `userId` (el mismo seudónimo de los eventos; **nunca el teléfono**), `conversationId`, `messageId`, `iat`, `exp` y `jti`. El token vence a los **10 minutos**: cambialo por tu propia sesión. `jti` es distinto en cada apertura: guardalo hasta `exp` si querés que valga una sola vez. No lo verifiques en el navegador (el `webhookSecret` no sale de tu servidor), no redirijas esa `url` a otro dominio (el token viaja con la redirección) y, si usás un mismo secreto para varios agentes, pasá el `handle` que esperás. Un bot sin servidor (`getUpdates`) también necesita el `webhookSecret` para esto.
- **A mano:** el token es `lvwa1.<datos>.<firma>`, con `datos` = el JSON en base64url **sin relleno (`=`)** y `firma` = `HMAC-SHA256(webhookSecret, "linkvia/webapp/v1.<datos>")` también en base64url sin relleno. Comparalo en tiempo constante y revisá `exp` (segundos unix).
- **Hablarle al chat.** Desde tu página, y solo desde el mismo origen (el dominio exacto) de la `url` que mandaste: `parent.postMessage({ linkvia: "send", text: "Quiero 2 muzzarellas" }, "*")` deja ese texto (hasta 1000 caracteres) en la caja de escribir y cierra la mini app; lo manda la persona, y a tu bot le llega como cualquier mensaje. `parent.postMessage({ linkvia: "close" }, "*")` solo la cierra. `parent.postMessage({ linkvia: "open", url: "https://…" }, "*")` le ofrece a la persona abrir ese link en otra pestaña (para un pago, por ejemplo). Para escribirle vos, usá `POST /bot/v0/messages` con el `conversationId` del token (por ejemplo, un `order` con el pedido armado).
- **Cómo se ve.** Arriba siempre dice "Página de {tu negocio}. No es de Linkvia. Abierta desde {tu dominio}". Tu página corre aislada (`sandbox`): con scripts y formularios, pero sin ventanas nuevas (usá `open`), sin cámara, micrófono ni ubicación, y sin poder cambiar la pestaña de Linkvia. Tiene que dejarse mostrar adentro de otra página: no mandes `X-Frame-Options` (ni `DENY` ni `SAMEORIGIN`) y, si usás `frame-ancestors`, incluí `app.linkvia.com.ar` y también tu propia web si tenés el widget puesto ahí.
- No se edita con `PATCH`, al reenviarla viaja solo el texto, y no existe en la API compatible con WhatsApp.

**Pedidos y pago en el chat** (`order`). El usuario ve una tarjeta con los renglones, el total, en qué está el pedido y, mientras falta pagar, el botón **Pagar $ 19.500**, que abre tu `payUrl` (https): el link de pago de tu Mercado Pago, de tu tienda o de tu sistema. **Linkvia no cobra, no comprueba el pago y no guarda datos de pago**: la plata va directo a tu cuenta, sin comisión de Linkvia. Debajo del botón el usuario ve en qué sitio va a pagar.
- `items`: de 1 a 30 renglones con `title` (hasta 100 caracteres) y, opcionales, `quantity` (1 a 999) y `amount` (el importe del renglón). `total`: obligatorio. Los importes son números con hasta 2 decimales (`19500` o `19500.5`), no centavos. `currency`: `"ARS"` (por defecto) o `"USD"`.
- Opcionales: `reference` (tu número de pedido, hasta 40 caracteres), `title` (en vez de "Pedido", hasta 60), `note` (una aclaración, hasta 300) y `payUrl`. El `payUrl` es un link `https` completo de hasta 2000 caracteres, sin usuario ni clave adentro (`https://algo@otro.com` no), sin acortadores y con un `total` mayor a 0. El total es el que mandás: Linkvia no suma los renglones (puede haber envío o descuento). Los importes van de 0 a 999.999.999 con hasta 2 decimales.
- `status`: `pending` (por defecto, "Falta pagar"), `paid` ("Pagado"), `preparing` ("En preparación"), `onTheWay` ("En camino"), `delivered` ("Entregado") o `cancelled` ("Cancelado"). El botón Pagar solo se ve en `pending`.
- **Cuando cobraste**, tu bot (que se entera por el aviso de Mercado Pago o de tu sistema) actualiza la misma tarjeta: `PATCH /bot/v0/messages/<id>` con el pedido entero y el estado nuevo. Un pedido solo se actualiza con otro `order`, hasta **30 días** después de mandarlo (los demás mensajes, 48 horas) y hasta 20 veces por minuto en cada conversación (después responde 429). Si solo cambia el estado (o sacás el `payUrl` porque ya se pagó) no se ve "Editado"; si cambia cualquier otra cosa (renglones, total, moneda, título, nota o referencia) o ponés un link de pago distinto al que estaba, sí, para que la persona sepa que no es el mismo pedido que vio. Con "Pagado" la tarjeta aclara "El negocio marcó este pedido como pagado".
- Para tener el `id`, mandá el pedido con `POST /bot/v0/messages` (lo devuelve) o buscalo en el historial. Si querés avisar con sonido que el pedido salió, además mandá un mensaje común o usá un aviso con permiso: actualizar la tarjeta no le hace sonar el celular.
- El link de pago pasa por los mismos controles que cualquier link (ver "Links y estafas"): nada de links acortados si no estás verificado. Solo en el contrato de Linkvia: en la API compatible con WhatsApp mandá el link de pago con un botón `cta_url`.
- **Retomar un pedido sin pagar** (`type: "orderFollowUp"`): si lo activás en el panel ("Pedirle que retome los pedidos sin pagar") o con `PATCH /business` `{"orderEvents": true}`, Linkvia te avisa cuando un pedido tuyo sigue en `pending` y conviene retomarlo. **Linkvia no le escribe nada al cliente**: vos decidís si le escribís y qué le decís, con lo que sabés de la charla (por ejemplo, ofrecerle transferencia o preguntarle si le quedó una duda). Si no hace falta, respondé sin acciones. Lo que respondas se muestra en el chat. Trae la conversación, el usuario, `order: { messageId, reference?, total, currency, status, sentAt, statusAt }` y `followUp: { reason, agentName? }`:
    - `reason: "unpaid"`: pasaron 30 minutos sin que el pedido cambie de estado. Llega **una sola vez por pedido**, y no llega si una persona del equipo está atendiendo la charla, si el cliente escribió en los últimos 10 minutos o si el pedido tiene más de 6 horas.
    - `reason: "staff"`: una persona del equipo tocó **Retomar** en el tablero de pedidos de Atención (`agentName` dice quién). Se puede una vez cada 30 minutos, con pedidos de las últimas 24 horas. Entre el aviso solo y el botón, un pedido se retoma como mucho 3 veces.
    - Es de mejor esfuerzo, como `handback`: si falla no cuenta como caída. Solo en el contrato de Linkvia (no llega en el formato de WhatsApp).

```bash
curl -X PATCH https://app.linkvia.com.ar/api/bot/v0/messages/<id> \
  -H "authorization: Bearer $LINKVIA_API_KEY" -H 'content-type: application/json' \
  -d '{"contractVersion":"0","action":{"type":"order","reference":"1042","items":[{"title":"Muzzarella grande","quantity":2,"amount":18000},{"title":"Envío","amount":1500}],"total":19500,"status":"paid"}}'
```

**Ubicación en tiempo real (el repartidor en camino).** Mandá una `location` con `live`: los minutos que dura, de 1 a 480. El usuario ve un punto azul que late y "Ubicación en tiempo real hasta las 14:30". Para moverla necesitás su id: mandala con `POST /bot/v0/messages`, que lo devuelve (con el SDK, `const [rider] = await bot.send(...)`), o buscala en el historial si fue en la respuesta del webhook. Editá ese mensaje con otra `location` (con el mismo `PATCH`): cambia el punto sin que se vea "Editado" y sin aviso nuevo. `name` y `address` que no mandes quedan los de antes; si los cambiás, sí se ve "Editado". Se revisan los links y los pedidos de códigos igual que en un mensaje nuevo. Como mucho una vez cada 5 segundos (si no, 429); cada 10 a 30 segundos alcanza. Con `"live": 0` la terminás (por ejemplo, al entregar) y con otro número la dejás en esos minutos desde ahora, hasta 8 horas desde que la mandaste. Al mandarla, `live: 0` es un error. Cuando vence, se ve "Terminó la ubicación en tiempo real" con el último punto, y ya no se mueve. Si alguien la reenvía, sale fija. La API de WhatsApp no la tiene: es solo del contrato de Linkvia.

```bash
curl -X PATCH https://app.linkvia.com.ar/api/bot/v0/messages/<id> \
  -H "authorization: Bearer $LINKVIA_API_KEY" -H 'content-type: application/json' \
  -d '{"contractVersion":"0","action":{"type":"location","latitude":-34.5901,"longitude":-58.4290,"name":"Tu repartidor"}}'
```

Mientras prepara una respuesta que tarda, el bot puede avisar que está escribiendo. El usuario ve "escribiendo…" hasta que llega el mensaje o pasan 15 segundos (si tarda más, que vuelva a avisar):

```bash
curl -X POST https://app.linkvia.com.ar/api/bot/v0/typing \
  -H "authorization: Bearer $LINKVIA_API_KEY" -H 'content-type: application/json' \
  -d '{"conversationId":"<conversation.id del evento>"}'
```

**Tildes:** cada mensaje del usuario muestra un tilde gris cuando queda en Linkvia y dos grises cuando le llega a tu webhook. Pasan a dos azules cuando el bot lo lee: cuando responde algo, avisa que está escribiendo o escribe por su cuenta. Si tu bot lee y no contesta enseguida (o no contesta), puede marcar la charla como leída:

```bash
curl -X POST https://app.linkvia.com.ar/api/bot/v0/read \
  -H "authorization: Bearer $LINKVIA_API_KEY" -H 'content-type: application/json' \
  -d '{"conversationId":"<conversation.id del evento>"}'
```

Arriba de la charla el usuario ve el nombre de tu agente (si le pusiste uno en **Perfil**, por ejemplo "Fatty"; si no, el del negocio) y abajo "en línea" mientras el bot responde bien, o "últ. vez hoy a las 14:32" si está caído.

**Historial:** para que el agente tenga el contexto sin guardarlo, `GET /bot/v0/conversations/<conversation.id>/messages?limit=50` (con la clave de API) devuelve los últimos mensajes de la charla: `{ id, from, sentAt, type, text, url?, replyTo?, agentName?, edited?, deleted? }`. `agentName` viene en lo que escribió una persona del negocio desde el panel. `edited: true` dice que el mensaje se editó (lo editó tu bot o el usuario corrigió el suyo) y `text` ya trae el texto nuevo; `deleted: true`, que tu bot lo borró. `text` es el texto completo o un resumen ("📷 Foto") si no es texto; `url` es dónde bajar la foto, el video, el audio o el archivo (un link nuevo, firmado, que dura 48 horas).

**Reintentos:** si la entrega de un mensaje falla rápido (el bot no está, responde un error como un 5xx o un 404, redirige o devuelve algo que no es una respuesta válida del contrato: JSON roto, de más de 1 MB o con una acción mal armada), Linkvia la reintenta una vez al segundo con el mismo `eventId`: si tu bot ya lo había procesado, ignoralo. Si el bot tardó más de 10 segundos no se reintenta, para no hacer esperar más al usuario. Cada intento queda en `GET /business/deliveries` y en el panel.

**Bot caído:** si el reintento también falla, el mensaje no se pierde: queda en una cola y el usuario ve "no está respondiendo ahora. Tu mensaje le va a llegar apenas vuelva" (una vez por caída). Los mensajes que siga mandando a esa charla van detrás. Cuando el bot vuelve a responder (el monitoreo lo prueba cada 5 minutos, o el usuario escribe de nuevo), Linkvia le entrega la cola en orden, con el mismo `eventId` del primer intento y `redelivered: true`; `message.sentAt` dice cuándo lo escribió el usuario, para que el bot no conteste "buen día" a la noche. Lo que el bot responda llega al chat y al celular. Lo que espera más de 24 horas se descarta y queda en el registro de entregas. Si el bot tardó más de 10 segundos no se encola: puede que lo haya recibido. `GET /business/health` devuelve en `pendingEvents` cuántos mensajes esperan.

### Promos por tu cuenta, no

A quien no te escribió en las últimas 24 horas, este camino es para lo que la persona necesita saber de algo que ya tiene con vos (un recordatorio del turno, el estado del pedido, un vencimiento). Las promos y novedades van como **difusión** (ver "Difusiones desde tu sistema"), que llega marcada y la persona puede cortar. Si lo que mandás por tu cuenta tiene pinta de promo ("20% off", "2x1", "llegó la nueva carta"), lo revisa una IA de Linkvia; si es publicidad no se manda y la respuesta es un error 400 con `code: "promoBlocked"` (en el formato de WhatsApp, código `131049`). Igual cuenta para el tope de 5 por día. Lo que no tiene pinta de promo no pasa por la IA, y si la IA no responde, el mensaje sale; pero si en un día mandás muchísimos mensajes con pinta de promo (más de 300 revisiones), los que siguen con esa pinta no salen hasta el otro día. Una respuesta de a partes por tu cuenta se revisa al terminarla: hasta entonces la persona solo ve "escribiendo…", si es promo queda borrada y el `finish` responde ese 400, y si no la terminás no aparece. Lo que contestás a `orderFollowUp` pasa por las mismas reglas: si no sale, se descarta sin error. Dentro de las 24 horas y con un aviso que la persona aceptó (`notice`) no se revisa nada.

**La persona puede apagar tus mensajes automáticos:** en la info del contacto tiene **Recibir mensajes automáticos**, y debajo de cada mensaje que mandaste por tu cuenta ve **No quiero estos mensajes**. Si lo apagó, te llega `user.autoMessagesOff: true` en los eventos y `POST /bot/v0/messages` fuera de las 24 horas responde 400 con `code: "autoMessagesOff"` (en el formato de WhatsApp, código `131050`); empezar una respuesta de a partes también. Pasar la charla a una persona (`handoff`) sale igual. Contestarle cuando te escribe y los avisos que aceptó (`notice`) llegan como siempre. Si después te pide que le avises de algo o te pide las promos, la app le ofrece volver a prenderlo con un toque. Los mensajes que mandás por tu cuenta y salen le aparecen con ese botón debajo; los que retomás con `orderFollowUp` también cuentan como por tu cuenta.

### Avisos con permiso

Para escribirle a alguien que no te escribió hay un tope (en "Escribir después"). La excepción son los **avisos que el usuario pidió**: "¿Te aviso cuando salga tu pedido?", "¿Te aviso cuando haya turnos?". Es como el permiso de notificaciones de una app, pero por aviso y por charla, y el usuario lo da con un toque.

1. **Ofrecelo** con la acción `notice`, en una respuesta o por `POST /bot/v0/messages`: `{"type":"notice","id":"pedido-1042","title":"Cuando salga tu pedido","text":"¿Te aviso cuando salga tu pedido?","days":1}`. `id` identifica el aviso en esa charla (letras, números, `-`, `_` y `.`, hasta 64; podés repetir el mismo `id` en varias charlas); `title` es lo que el usuario ve en la burbuja y en la info del contacto (hasta 80 caracteres); `text` es el mensaje (si no viene, va el título); `days` cuántos días vale el permiso (de 1 a 90; si no viene, 30). El usuario ve el mensaje con los botones **Avisame** y **No, gracias**.
2. **Te llega el evento `notice`** apenas toca, con `notice: { id, title, status, expiresAt? }`: `accepted` (y `expiresAt` dice hasta cuándo), `declined` o, más tarde, `cancelled` si lo canceló desde la info del contacto. Lo que respondas se muestra en el chat ("Listo, te aviso cuando salga 🛵"). Es de mejor esfuerzo, como `consent`.
3. **Mandá el aviso** con `notice` en `POST /bot/v0/messages`: `{"contractVersion":"0","conversationId":"…","notice":"pedido-1042","actions":[{"type":"text","text":"Tu pedido salió 🛵"}]}`. No cuenta para el tope y el usuario ve el mensaje marcado con el nombre del aviso. Con el SDK: `bot.send(conversationId, "Tu pedido salió 🛵", { notice: "pedido-1042" })`.

Si el usuario no lo aceptó, lo rechazó, lo canceló o venció, la respuesta es un error 400 que dice cuál de las cuatro, y no se manda nada. Un aviso aceptado vale hasta que vence o el usuario lo cancela; podés volver a ofrecer el mismo `id` cuando quieras (si lo acepta de nuevo, el plazo empieza de cero; si ya lo tenía aceptado y toca "No, gracias", el permiso que tenía sigue y no te llega ningún evento). Cuando el usuario cancela, te llega `notice` con `cancelled`: dejá de mandar ese aviso. Un aviso es un permiso para ese tema, no para promos: mandá por `notice` lo que el usuario pidió. Si el usuario te saca de sus chats o te bloquea, los avisos se pierden con la charla.

### Publicidad marcada

Un agente puede ser gratis para el usuario y cobrarle a otro negocio por mostrar su publicidad (las ofertas del súper en un agente de lista de compras). Para que no sea spam y por la ley de defensa del consumidor, **la publicidad tiene que verse como tal**:

- Cualquier acción puede llevar `"sponsored": { "by": "Súper El Barrio" }` (el anunciante, hasta 60 caracteres). La app la muestra con la etiqueta **Publicidad · Súper El Barrio** arriba del mensaje, en gris, como en las redes.
- **Tope: 1 mensaje de publicidad por persona, por agente y por semana.** Si te pasás, `POST /bot/v0/messages` responde 429 (y no cuenta para el tope diario); si vino en la respuesta a un evento, esa acción se descarta sin aviso al usuario y queda contada en Estadísticas del panel ("Publicidad descartada por el tope"). Dentro de una misma respuesta sale solo la primera. Cuentan las charlas de la app y del widget con esa persona, y también una publicidad que después borraste. Una edición (`PATCH /bot/v0/messages/:id`) no lleva `sponsored`: la marca queda la del mensaje original.
- **El usuario puede ocultarla:** en la info del contacto tiene "Ocultar publicidad de este agente". Te llega `user.adsOptOut: true` en los eventos, `POST /bot/v0/messages` con `sponsored` responde 400, y en una respuesta la acción se descarta.
- Mandar publicidad sin `sponsored` va contra las [Reglas de contenido](https://www.linkvia.com.ar/reglas-de-contenido) y el usuario puede reportarte. El panel muestra cuántos mensajes de publicidad salieron en el período.

### Difusiones desde tu sistema

Una difusión es un mismo mensaje a los clientes que ya le escribieron al negocio (una promo, una novedad), como las listas de difusión de WhatsApp pero sin subir listas: el grupo se pide en palabras. Se manda desde Atención en el panel o, para que la dispare tu CRM, tu tienda o una planilla, con la clave de API. **Con la clave, solo si el dueño lo prendió** en el panel ("Mandar difusiones con la clave de API", `broadcastApi`): la clave sola no lo puede prender ni apagar. Un negocio que todavía no tiene dueño no lo necesita: ahí la clave hace lo del dueño.

```bash
# 1. Mirar a quiénes les llega: el grupo en palabras, y cómo lo entendió Linkvia
curl -X POST https://app.linkvia.com.ar/api/business/broadcast/reach \
  -H "authorization: Bearer $LINKVIA_API_KEY" -H "content-type: application/json" \
  -d '{"audience":"los que compraron el último mes en Carlos Paz"}'
# → {"audience":{"days":30,"zone":"Carlos Paz","bought":true},"description":"Los que te escribieron el último mes, de Carlos Paz, que hicieron un pedido",
#    "total":80,"active":45,"missing":[],"hidden":35,"left":2}

# 2. Mandar al grupo que te mostró (el "audience" de arriba, no el texto en palabras)
curl -X POST https://app.linkvia.com.ar/api/business/broadcast \
  -H "authorization: Bearer $LINKVIA_API_KEY" -H "content-type: application/json" \
  -d '{"audience":{"days":30,"zone":"Carlos Paz","bought":true},"text":"Este finde, 2x1 en pizzas grandes"}'
# → {"id":"5f0c7a1e-…","count":45}
```

- **Solo a quien le escribió al negocio.** Hoy se filtra por cuándo escribió (`days`), la zona de la dirección que le compartió (`zone`) y si hizo un pedido (`bought`). Lo que no se puede filtrar (un tema de la charla) se deja afuera, y `description` te lo dice.
- **Los mismos topes que en el panel:** una difusión por semana a cada persona, 2 por semana por negocio (1 o ninguna si muchos se dan de baja o te bloquean, con `braked` explicando por qué), hasta 1000 caracteres, sin links acortados ni peligrosos, 20 consultas de alcance por hora. Te pasás: 429.
- **Sin teléfonos:** con la clave, `missing` viene siempre vacío y los que no la reciben son solo un número (`hidden`). El dueño, desde el panel, ve el teléfono de quien no la recibió por el tope y se lo compartió; nunca el de quien se dio de baja o te bloqueó.
- **En silencio y no de noche:** la persona la ve marcada **Difusión**, sin sonido (salvo que ella se lo prenda a tu negocio) y con "No recibir más" a un toque. Entre las 0 y las 10 (hora de Argentina) no se entrega: queda en cola, sale a las 10 al grupo de ese momento, y la respuesta trae `scheduledFor`.
- **Cómo les fue:** `GET /business/broadcasts` devuelve las últimas 10 difusiones con `sent` (a cuántos se mandó), `delivered` (su app la trajo), `read`, `replied` y `optedOut`. Son solo números (cada persona cuenta una vez), aunque no tengas prendido el evento `broadcast`, y se guardan 60 días. Con la clave, los mismos permisos que para mandarlas: que el dueño haya prendido las difusiones con la clave (o que el negocio todavía no tenga dueño). Las personas del equipo y los gestores no los ven.
- **Para seguirlas**, activá el evento `broadcast` en el panel ("Avisarle qué pasa con tus difusiones") o con `PATCH /business` `{"broadcastEvents": true}`. Trae `broadcast: { id, status, at }`: `delivered` cuando la app de la persona la trajo, `read` cuando abrió el chat, `replied` la primera vez que contestó en la semana después de recibirla, `optedOut` si tocó "No recibir más" y `optedIn` si las volvió a activar. `id` es el que devolvió `POST /business/broadcast` (en `optedOut` y `optedIn`, el de la última que recibió; no viene si nunca recibió una). Trae solo `user: { id }`, lo que respondas no se muestra y si tu bot falla no cuenta como caída. En el formato de WhatsApp no se manda.
- **Sin programar:** en n8n, el nodo Linkvia tiene **Mandar una difusión** (mira el alcance, la manda y frena si el grupo sale más grande que tu tope) y la plantilla `difusion-desde-tu-sistema.json`; en Make, dos módulos HTTP (ver [sdks/make](../sdks/make)). Usan la clave de API, no la del bot.
- **Hablando con tu IA (Claude, ChatGPT, Codex o Cursor):** el dueño agrega en su IA el conector de Linkvia con la dirección `https://app.linkvia.com.ar/api/mcp` y entra con su mail (OAuth, sin copiar claves); o instala el servidor MCP de Linkvia (`sdks/mcp`) en su compu con la clave de API. La IA ve los números, mira el alcance y manda la difusión, siempre después de mostrar el texto y el alcance y de que el dueño diga que sí. Cómo agregarlo en cada una (la dirección es siempre `https://app.linkvia.com.ar/api/mcp`, sin clave):

  - **Claude**: Configuración → Conectores → conector personalizado. En Claude Code: `claude mcp add --transport http linkvia https://app.linkvia.com.ar/api/mcp`.
  - **ChatGPT**: Configuración → Apps, con el modo desarrollador prendido (Configuración avanzada); creá una app con la dirección y OAuth.
  - **Codex**: `codex mcp add linkvia --url https://app.linkvia.com.ar/api/mcp` y `codex mcp login linkvia`.
  - **Cursor**: en `~/.cursor/mcp.json`, `{"mcpServers": {"linkvia": {"url": "https://app.linkvia.com.ar/api/mcp"}}}`.

  La IA abre el panel de Linkvia: entrás con el mail del dueño, ves qué IA lo pide y tocás **Permitir**. Grok todavía no. Si en alguna no anda, escribinos a hola@linkvia.com.ar con qué IA usaste y qué error viste.

## 5. Agentes de IA: contestar más tarde y de a partes

Un agente con un modelo de lenguaje suele tardar más de los 10 segundos que Linkvia espera la respuesta del webhook. Para eso hay un **modo asíncrono**: el webhook contesta enseguida sin acciones y la respuesta llega después por la API.

1. Al recibir el mensaje, respondé `{"contractVersion":"0","actions":[]}` en el momento. El usuario ve dos tildes grises.
2. Mientras el agente piensa, avisá que estás escribiendo (`POST /bot/v0/typing`, se repite cada 15 segundos si hace falta).
3. Mandá la respuesta cuando la tengas: entera con `POST /bot/v0/messages`, o **de a partes** como sigue.

**Respuestas de a partes (streaming).** El usuario ve la burbuja escribirse a medida que el agente genera el texto, como en ChatGPT (WhatsApp no lo permite):

```bash
# Empezar: devuelve el id de la respuesta
curl -X POST https://app.linkvia.com.ar/api/bot/v0/stream \
  -H "authorization: Bearer $LINKVIA_API_KEY" -H 'content-type: application/json' \
  -d '{"conversationId":"<conversation.id del evento>"}'
# → {"messageId":"..."}

# Sumar texto, las veces que haga falta (se agrega al final)
curl -X POST https://app.linkvia.com.ar/api/bot/v0/stream/<messageId> \
  -H "authorization: Bearer $LINKVIA_API_KEY" -H 'content-type: application/json' \
  -d '{"text":"Hola, "}'

# Terminar. Con "text", ese reemplaza todo (por ejemplo, la respuesta final del modelo)
curl -X POST https://app.linkvia.com.ar/api/bot/v0/stream/<messageId>/end \
  -H "authorization: Bearer $LINKVIA_API_KEY" -H 'content-type: application/json' -d '{}'
```

- No hace falta mandar cada token: juntalos y mandá cada 100–300 ms.
- El aviso al celular sale una sola vez, al terminar.
- Si no llega nada durante 60 segundos, la respuesta se da por terminada con lo que haya, y ya no se le puede sumar texto.
- Una respuesta puede tener hasta 20.000 caracteres y no puede terminar vacía.
- Funciona en conversaciones del propio negocio y mientras el usuario lo tenga en sus contactos, igual que `POST /bot/v0/messages`.
- El usuario puede tocar **Detener** mientras se escribe: la respuesta queda con lo que tenía, lo que sigas mandando se descarta (sin error) y cada `POST /bot/v0/stream/<messageId>` devuelve `"stopped": true`. Con el SDK, `reply.stopped` pasa a `true`: cortá ahí el modelo. Con `chatEvents` llega además el evento `streamStopped`.

### Que tu agente aprenda de lo que contestó el equipo

Cuando una persona del negocio atiende una charla y te la devuelve (evento `handback`), tu agente puede leer qué contestó (`GET /bot/v0/conversations/<id>/messages`, lo de la persona viene con `agentName`) y proponer algo para contestar mejor la próxima vez. La IA es la de tu agente, no la de Linkvia; Linkvia guarda la propuesta hasta que el dueño la revisa en el panel (**Tu bot → Lo que aprendió tu agente**), donde la aprueba, la corrige o la descarta.

```bash
# Proponer (201 si es nuevo; 200 si ya estaba, esperando o aprobado)
curl -X POST https://app.linkvia.com.ar/api/bot/v0/learnings \
  -H "authorization: Bearer $LINKVIA_API_KEY" -H 'content-type: application/json' \
  -d '{"text":"Los sábados cerramos a las 15"}'
# → {"id":"...","text":"Los sábados cerramos a las 15","status":"pending"}

# Leer lo que aprobó el dueño (corregido, si lo corrigió), para sumarlo a las instrucciones de tu agente
curl https://app.linkvia.com.ar/api/bot/v0/learnings -H "authorization: Bearer $LINKVIA_API_KEY"
# → {"learnings":[{"id":"...","text":"...","status":"approved","approvedAt":"2026-11-27T15:00:00.000Z"}]}
```

- **Sin datos de personas.** Escribí la regla, no el caso: "Los sábados cerramos a las 15", no "Le dijimos a Juan que…". Si el texto trae un mail, un teléfono o un documento (8 cifras o más, con lo que sea entre ellas menos letras; no cuentan las fechas como 24-12-2026, las horas como 19:30 ni un precio con `$` de hasta 7 cifras) o caracteres que no se ven, responde 400 con `code: "personalData"` y no se guarda. Los nombres no se pueden reconocer: los frena el dueño al revisar.
- De 3 a 300 caracteres. No se guarda de qué charla salió, solo el texto.
- Hasta 30 esperando al dueño (después, 429 hasta que revise alguno), 50 propuestas por día y 200 aprobados.
- `GET` devuelve solo lo aprobado. Lo que el dueño descarta u olvida se borra y deja de venir: leé la lista entera cada tanto (por ejemplo, una vez por hora) en vez de sumar.
- Con el SDK: `bot.proposeLearning("…")` y `bot.learnings()` (en Python, `bot.propose_learning("…")` y `bot.learnings()`). También con la clave del bot (`lvb_…`). Aprobar, corregir y descartar es solo del dueño, con la sesión de su mail.

## 6. Panel del negocio

En `https://app.linkvia.com.ar/api`, con `authorization: Bearer <apiKey>`, o con la sesión del panel (`lvp_…`) si el dueño entró con su mail (solo estas rutas del panel; la API del bot de las secciones anteriores es solo con la clave):

| Ruta | Qué hace |
| --- | --- |
| `GET /business` | Perfil y webhook |
| `PATCH /business` | Cambia nombre, nombre del agente (`agentDisplayName`, el que ve el cliente en la charla), descripción, webhook o email de alertas. Si el negocio tiene dueño, cambiar el webhook pide la sesión del dueño (con la clave sola: 403) |
| `PUT /business/shortcuts` | Reemplaza el menú de atajos del agente: `{"shortcuts":[{"id":"menu","title":"Ver la carta","description":"Pizzas y empanadas"}]}`. De 0 a 10; `title` hasta 24 caracteres (es lo que se manda), `description` hasta 72 y `id` hasta 64 (letras, números, `-`, `_` o `.`; si no viene, se arma con el título). Una lista vacía saca el botón del chat. El menú se ve fijo, sin el aviso anti-estafas de los mensajes, así que un atajo no puede llevar links, pedir códigos, claves o datos de la tarjeta, ni tener caracteres que no se ven (responde `400`). En un agente privado, el menú lo ven solo los miembros |
| `PUT /business/agent-paused` | **Pausar agente** / **Activar agente** (panel → **Tu bot**): `{"paused":true}` o `{"paused":false}`. Ver "Agente en pausa", arriba. `GET /business` trae `agentPausedAt` mientras está en pausa. Si el negocio tiene dueño, pide su sesión (con la clave sola o la del bot: 403) |
| `POST /business/test-connection` | Manda un `ping` firmado y devuelve si el bot respondió y en cuánto |
| `GET /business/incidents` | Últimas caídas del bot, la más reciente primero |
| `GET /business/usage` | Conversaciones y personas activas (`activePeople`) de este mes y del anterior, el tipo de agente (`kind`), el plan (`free`, `pro` o `enterprise`) con sus topes, el espacio que ocupan los archivos y quiénes atienden ahora en Atención. Ver "Planes y topes", abajo |
| `GET /business/stats?days=30` (o `?desde=AAAA-MM-DD&hasta=AAAA-MM-DD`, hasta 90 días) | Estadísticas del período, solo números: mensajes por día y por hora, tiempo de respuesta del bot, charlas atendidas por una persona, personas nuevas y que vuelven, y errores del webhook por día y por motivo. Con menos de 3 personas no van el reparto ni las horas. 120 consultas por hora |
| `GET /business/health` | Últimos éxitos y fallas del bot |
| `POST /business/rotate-api-key` | Cambia la clave de API y devuelve la nueva (una sola vez). La anterior deja de servir en el momento. Si el negocio tiene dueño, pide la sesión del dueño (con la clave sola: 403) |
| `POST /business/bot-key`, `DELETE /business/bot-key` | Crea (o cambia) la clave del bot y la devuelve una sola vez, o la borra. La anterior deja de servir en el momento. Si el negocio tiene dueño, pide la sesión del dueño (con la clave sola: 403). `GET /business` dice `hasBotKey`, nunca la clave. Ver "Una clave solo para el bot" |
| `POST /business/rotate-webhook-secret` | Cambia el secreto del webhook y devuelve el nuevo. Los eventos siguientes se firman con él. Si el negocio tiene dueño, pide la sesión del dueño (con la clave sola: 403) |
| `GET /business/changes` | Últimos cambios sensibles (nombre, webhook, claves, dueño, ingresos al panel, baja y configuración con `kind: "config"` y `field`): qué, quién (`owner` con su mail, `api_key` o `linkvia`), desde qué IP y cuándo. Con la clave sola no vienen la IP ni los mails del dueño: solo con la sesión del dueño. Los cambios de configuración que se pueden volver atrás traen `canUndo: true` |
| `POST /business/changes/:id/undo` | Deshace un cambio de configuración (el último de ese campo, si nadie lo cambió después): vuelve al valor de antes con los mismos controles y devuelve el negocio. Si cambió de nuevo, 400 |
| `GET /business/deliveries` | Últimas entregas al webhook: evento, si respondió, cuánto tardó y el error |
| `GET /business/conversations` | La bandeja de atención: las charlas con su último mensaje, primero las que pidieron una persona |
| `GET /business/conversations/<id>` | Una charla con todos sus mensajes (la marca como leída en el panel) |
| `POST /business/conversations/<id>/take` | Una persona toma la charla: `{"agentName":"Laura"}`. El bot deja de recibir los mensajes |
| `POST /business/conversations/<id>/messages` | Contesta como persona: `{"agentName","text"}`, o con `image` o `document`. Si no la había tomado, la toma |
| `POST /business/conversations/<id>/release` | Se la devuelve al bot (con `handbackEvent`, el bot recibe `handback`) |
| `POST /business/orders/<messageId>/follow-up` | Retomar un pedido sin pagar: el bot recibe `orderFollowUp` (ver sección 4) |
| `POST /business/conversations/<id>/notes` | Nota interna `{"agentName","text"}`: solo la ve el equipo (`notes` en la charla), nunca el usuario ni el bot |
| `POST /business/conversations/<id>/summary` | Resumen con IA de la charla, si está prendido (100 por día) |
| `GET /business/attention`, `PUT /business/canned-replies`, `PUT /business/hours` | Respuestas guardadas y horario de atención (ver "Panel del negocio"). Fuera de horario, ante un `handoff` el usuario recibe el mensaje del negocio; el bot no |
| `GET /business/events` | Avisos en el momento de qué charla cambió (Server-Sent Events), para la bandeja |

### Equipo, mis agentes y la cuenta

| Ruta | Qué hace |
| --- | --- |
| `GET`, `POST /business/team`, `PATCH` y `DELETE /business/team/<id>` | El equipo del negocio, solo con la sesión del dueño: `{"email","name","role":"empleado"|"gestor","canSeeChats"}`. Un empleado entra con su mail y solo ve Atención; un gestor administra el agente (perfil, bot, estadísticas) sin tocar claves, webhook ni equipo, y ve los chats solo con `canSeeChats: true` (`PATCH` lo cambia, igual que `areas`: los ids de las áreas de esa persona) |
| `PUT /business/attention-areas` | Las áreas de Atención: `{"attentionAreas":[{"name":"Ventas"},{"id":"soporte","name":"Soporte técnico"}]}`, hasta 10. Sin `id`, se arma con el nombre. Sacar un área se la saca a quienes la tenían |
| `GET /business/agents` | "Mis agentes": todos los agentes que abre el mail de la sesión (los suyos, los que administra como gestor y los equipos en que está), con `role`, si el bot responde, el plan, el tipo y el uso del mes, más cuántos administra (`managed`) y la cuota del gestor (`feeUsd`: hasta 5, 0; de 6 a 25, 15; más de 25, 39). Solo con la sesión del mail (con la clave: 403) |
| `GET /business/manager-billing`, `POST /business/manager-billing/subscribe` y `/cancel` | La cuota del gestor: cuánto es hoy (`agents`, `feeUsd`, `amount` en pesos) y su débito de Mercado Pago (`{"payerEmail"}` devuelve `checkoutUrl`). Solo con la sesión del mail |
| `GET`, `PUT`, `DELETE /business/manager-account`, `POST …/rotate-api-key`, `POST …/rotate-webhook-secret`, `PUT …/agents/<handle>` | La cuenta de gestor: un webhook y una clave para varios de tus agentes (ver "Varios agentes con un solo webhook"). Solo con la sesión del mail, nunca con una clave. |
| `POST /business/agents/<handle>/session` | Abre una sesión del panel de otro de mis agentes sin volver a entrar: devuelve `{ handle, role, token }`. Queda en el registro de cambios como un ingreso |
| `POST /business/agents` | Crea un agente desde mi plantilla: `{"handle","name","cuit","acceptTerms":true}`. Copia el bot (webhook, formato, eventos, atajos), el tipo y el perfil del negocio de la sesión; el dueño del nuevo es el mail de la sesión y tiene su propia clave y secreto (se devuelven una sola vez). Con la clave de API: 403 |
| `POST /business/owner` | Agrega o cambia el mail del dueño: `{"email","code"}` con el código que le llegó a ese mail. Las sesiones abiertas con el mail anterior dejan de servir |
| `DELETE /business/session` | Cierra la sesión del panel abierta con el mail |
| `POST /business/delete` | Da de baja el negocio: `{"handle":"pizzeria"}` para confirmar. Solo con la sesión del dueño (con la clave: 403). Ver "Dar de baja", abajo |
| `POST /business/undelete` | Deshace la baja, dentro de los 30 días. Solo con la sesión del dueño |
| `POST /business/verification` | Pide la tilde de verificado. Hace falta el mail del dueño: por ahí te escribimos |
| `PUT /business/access` | Quién puede chatear con el agente (panel → **Acceso**): `{"visibility":"public"}`, `"link"` o `"list"`. Al pasar a privado, los que ya lo tenían quedan como miembros (con `keepCurrent: false`, solo para leer). Con dueño, pide su sesión (con la clave sola: 403) |
| `GET` y `POST /business/invitations` | Los links de invitación de un agente privado; para crear uno: `{"name","expiresAt","maxUses"}` (los dos últimos, opcionales). El link es `https://app.linkvia.com.ar/@tu_handle?invitacion=<code>`. Con dueño, crear pide su sesión y con la clave sola la lista viene sin `code` |
| `POST /business/invitations/<id>/revoke` | Revoca un link; con `{"removeMembers":true}` saca también a los que entraron por él |
| `POST /business/invitations/<id>/regenerate` | Le cambia el código a un link: el anterior deja de servir. Con dueño, pide su sesión |
| `GET /business/members` | Los miembros del agente privado. `DELETE /business/members/<id>` saca a uno |
| `GET` y `POST /business/member-list` | La lista de celulares del modo "privado con lista": `{"entries":[{"phone","reference"}],"authorized":true}` o `{"csv","authorized":true}`. Linkvia guarda solo un hash del número y lo muestra enmascarado. Con dueño, cargar pide su sesión. `DELETE /business/member-list/<id>` saca uno |

**Entrar con el mail del dueño** (sin clave): `POST /business/owner/code` con `{"email","purpose":"ingresar"}` manda un código de 6 números al mail (solo si es dueño de algún negocio; la respuesta es igual en los dos casos). Después, `POST /business/login` con `{"email","code"}` devuelve `{ businesses: [{ handle, name, token }] }`: un token de sesión por cada negocio de ese mail, que dura 30 días. Para el alta o para agregar el dueño, el código se pide con `"purpose":"verificar"` y se manda en `POST /businesses` (`ownerEmail`, `ownerCode`) o en `POST /business/owner`. Cuando cambian la clave de API, el secreto o el webhook, Linkvia le avisa al dueño por mail. Cada vez que alguien entra al panel con el mail del dueño, también le llega un aviso ("Entraron al panel de tu negocio en Linkvia") con la IP desde donde entró.

**Lo que pide al dueño:** si el negocio tiene mail del dueño, cambiar la clave de API (`rotate-api-key`), el secreto del webhook (`rotate-webhook-secret`) o la URL del webhook (`PATCH /business` con `webhookUrl`), y lo que decide quién entra a un agente privado (`PUT /business/access`, crear o regenerar links de invitación, cargar la lista de celulares) solo se puede con la sesión del dueño (`lvp_…`). Con la clave de API sola, la respuesta es 403 ("Para cambiar la clave de API, entrá al panel con el mail del dueño: con la clave de API sola no se puede"). Así, quien consiga la clave no puede dejar afuera al dueño. Los negocios sin mail del dueño siguen pudiendo todo con la clave hasta que lo agregan, y mientras la API no pueda mandar mails también alcanza la clave (queda anotado en `GET /business/changes`). Con la clave sola, `GET /business/invitations` trae los links sin su código. El resto (perfil, Atención, estadísticas, ver y sacar miembros, revocar links) anda igual con la clave.

**Dar de baja:** `POST /business/delete` (solo con la sesión del dueño) saca al negocio de Linkvia en el momento: deja de aparecer, lo que le escriban no le llega al bot y la clave de API responde 401 ("Este negocio está dado de baja"), así que el bot tampoco puede escribir. A los 30 días se borran sus chats, archivos y contactos; hasta entonces, el dueño la deshace con `POST /business/undelete`. El @ queda reservado.

**La tilde de verificado** la da solo el equipo de Linkvia, después de revisar a mano la constancia de CUIT de ARCA, tu web o un mail de tu dominio, y un contacto. Un CUIT válido no alcanza (`verification: "light"`): solo `"strong"` muestra la tilde. Sin la tilde tu bot funciona igual, pero el usuario ve un aviso de negocio sin verificar y no aparecés en el directorio. Si un negocio verificado cambia el nombre, pierde la tilde hasta que lo revisemos de nuevo. Los nombres y @ de bancos, billeteras y organismos (por ejemplo `banco`, `mercadopago`, `uala`, `anses`) no se pueden usar sin verificación, y un nombre parecido al de un negocio verificado queda en revisión.

### Planes y topes

Cada negocio tiene un plan: Free (el de todos al empezar), Pro o Enterprise. Pro y Enterprise (y el plan Creador, para agentes de tipo Creador) se pagan desde el panel con un débito de Mercado Pago (`GET /business/billing`, `POST /business/billing/subscribe` con `{"plan","payerEmail"}`). `GET /business/usage` dice cuál tiene y cuánto usó, y el panel avisa desde el 80 %.

| | Free | Pro | Enterprise |
| --- | --- | --- | --- |
| Conversaciones por mes | 300 | 2.000 | 20.000 |
| Espacio para archivos | 1 GB | 20 GB | 200 GB |
| Archivos de las charlas | Se borran a los 90 días (y los más viejos si pasa de 1 GB) | Se guardan | Se guardan |
| Personas atendiendo a la vez en Atención | 1 | 3 | Sin límite |
| Links de invitación activos | 1, sin vencimiento ni límite de usos | Los que quieras, con vencimiento y límite de usos | Igual que Pro |
| Modo "privado con lista" | No | Hasta 500 celulares | Hasta 50.000 celulares |

Lo que puede encontrarse quien programa contra la API:

- **Conversaciones:** pasar el tope no corta nada. El bot sigue recibiendo y mandando mensajes; el panel lo avisa.
- **Atención:** tomar o contestar una charla (`/take`, `/messages`) cuando ya atienden tantas personas como permite el plan responde 400 con quién está atendiendo. Devolvé alguna charla al bot (`/release`) o pasá a un plan con más personas.
- **Acceso:** en Free, un segundo link de invitación activo, un link con `expiresAt` o `maxUses`, o `PUT /business/access` con `"visibility":"list"` responden 400 con lo que hace falta.
- **Archivos:** en Free, la `url` de un archivo vencido responde 404 (ver "Archivos vencidos" en la sección 2).

**Agentes de creadores.** Un agente que la gente usa todos los días (practicar inglés, vencimientos, gastos) abre unas 30 conversaciones por persona al mes, y cobrarlo por conversación lo castiga. Por eso cada agente tiene un tipo: `kind: "business"` (por defecto, se mide por conversación) o `kind: "creator"` (se mide por **persona activa**: cada usuario distinto que le escribió al agente en el mes, hora de Argentina; lo que manda el bot por su cuenta no cuenta). Se elige en el alta (`POST /businesses`) o después con `PATCH /business`, una vez por mes calendario (si ya lo cambiaste este mes, 400). `GET /business/usage` trae `kind` y `activePeople` (`thisMonth`, `lastMonth`) siempre, sea cual sea el tipo. El plan Creador se publica en la web ("Para creadores"): 0,08 USD por persona activa al mes, mínimo 15 USD, con hasta 100 conversaciones por persona; usuarios nuevos y espacio como en Pro. Free es igual para los dos tipos. Por ahora solo se mide y se muestra: el cobro y los topes del plan Creador llegan con el cobro.

## 7. Link a tu chat

Como wa.me en WhatsApp, `https://app.linkvia.com.ar/@tu_handle` abre el chat con tu agente; si la persona no tenía tu negocio en sus chats, se agrega solo, y si no había entrado a Linkvia, entra primero. Con `?text=` el chat se abre con ese texto ya escrito, sin mandarlo: `https://app.linkvia.com.ar/@pizzeria?text=Quiero%20hacer%20un%20pedido`. Si ya había algo escrito, no se pisa. Se puede combinar con `?start=` (los links de campaña de la sección 2).

En el panel, en **Compartir**, está tu link con un botón para copiarlo, el código QR para imprimir y la línea del widget para tu web (ver [Widget para tu web](widget.md)). Si escribís un "mensaje que queda escrito", el link, el QR y el widget abren el chat con ese texto. Cuando se pega el link en WhatsApp, Instagram o Telegram, la vista previa puede mostrar el nombre y la descripción de tu negocio (en un agente privado, la genérica de Linkvia; depende de cómo esté configurado el servidor; sin eso el link anda igual).

### Entrar ya reconocido (pase firmado)

`?start=` y el `data-ref` del widget los puede escribir cualquiera: no dicen quién es la persona. Para eso está el **pase**, firmado con tu `webhookSecret`. Linkvia te lo pasa solo si la firma es tuya, es de este agente y no venció.

- **Para qué:** que tu bot de WhatsApp conteste una vez con un link y la charla siga en Linkvia sabiendo de cuál viene; que alguien que ya entró a tu web abra el chat (link o widget) y tu bot sepa quién es; un QR en una factura que abre el chat de ese pedido.
- **El link:** `https://app.linkvia.com.ar/@tu_handle?pase=<pase>`, que se combina con `?start=` y `?text=`. En el widget, `data-pase="<pase>"`. Lo abre cualquiera: con su cuenta o, si dejás chatear sin cuenta, como invitado.
- **Lo que llega:** el evento `start` con `start.signed: { ref, expiresAt }` (y `ctwaClid`, si lo pusiste), aunque no hayas prendido "Que tu bot salude primero". Ahí asociás el `user.id` (o el `conversation.id`) con lo que tenías. Si tu bot pide los eventos en vez de tener webhook, le llega igual. En el formato de WhatsApp llega distinto (ver abajo). No llega en un negocio sin bot ni si una persona del equipo está atendiendo esa charla en Atención.
- **De quien lo abre primero:** cada pase se asocia con la primera persona que lo abre; ella lo puede volver a abrir, pero a cualquier otra le llega `signedError: "used"` en vez del `ref`. Así un link reenviado no se queda con la charla de otro.
- **Cómo se arma:** `lvp1.<datos>.<firma>`. `<datos>` es el JSON `{"handle":"tu_handle","ref":"tu-id","exp":<segundos unix>}` en base64url sin relleno y `<firma>` es `HMAC-SHA256(webhookSecret, "linkvia/pase/v1.<datos>")`, también en base64url sin relleno. Con el SDK de Node, `bot.paseLink("k8Zq2", { handle: "@tu_handle", start: "whatsapp" })` (o `signPase` de `@linkvia/bot-contract/signature`); en Python, `bot.pase_link("k8Zq2", handle="@tu_handle", start="whatsapp")` (o `sign_pase`). Hace falta el `webhookSecret` aunque tu bot no use webhook. Con cuenta de gestor se firma con el secreto de la cuenta, y el pase igual lleva el @: no sirve para otro agente.
- **`ref`:** un id al azar que tu sistema asocia con la persona o la charla (letras, números y `- _ . : /`, hasta 100). Nunca el teléfono ni otro dato personal: el link queda en el historial del navegador y se puede reenviar.
- **Si vino de un anuncio de Meta (`ctwaClid`, opcional):** si la persona llegó a tu WhatsApp por un anuncio "Click to WhatsApp", el `referral` de Meta te trajo un `ctwa_clid`. Ponelo en el pase y vuelve a tu bot cuando abre el link (`start.signed.ctwaClid`, o `referral.ctwa_clid` en el formato de WhatsApp), así seguís mandando las ventas de ese anuncio a Meta como siempre, aunque la charla siga en Linkvia. Va tal como te llegó (letras, números, `-` y `_`, hasta 300) y suma la clave `"ctwaClid"` al JSON de `<datos>`. Con el SDK: `bot.paseLink(ref, { handle, ctwaClid })` en Node, `bot.pase_link(ref, handle=..., ctwa_clid=...)` en Python. Linkvia no le manda nada a Meta ni lo usa para otra cosa: solo te lo devuelve (en el formato de WhatsApp lo guarda hasta el primer mensaje de la persona). Mandá a Meta solo las ventas o lo que pase después: el inicio de la charla ya lo contaste cuando llegó por WhatsApp, y contarlo de nuevo infla el anuncio. El pase no está cifrado: el `ctwa_clid` queda legible en el link (historial del navegador, reenvíos). Si tu sistema ya guarda el `ctwa_clid` con tu `ref`, es mejor: no hace falta ponerlo en el pase.
- **Cuánto dura:** de 60 segundos a 7 días; el SDK pone una hora. Con un invitado (`user.guest: true`) el pase solo dice que abrió tu link, no quién es: no lo uses para mostrar datos de una cuenta o dejar pagar sin otra verificación tuya. Con cuenta, podés comparar `user.phone` con el número que tenías. Si cambiás el secreto del webhook, o el agente entra o sale de la cuenta de gestor, los pases que diste dejan de servir.
- **Si no sirve** (venció, es de otro agente, está cambiado o ya lo usó otra persona), el chat se abre igual y, si tenés el saludo prendido, te llega el `start` sin `signed` y con `signedError` (`expired`, `invalid` o `used`). En un agente privado el pase no reemplaza a la invitación.
- **Con el formato de WhatsApp** (no hay evento `start`): el `ref` llega con el primer mensaje de la persona que le llega a tu bot dentro de las 24 horas de abrir el link, en `messages[0].referral` = `{"source_type": "linkvia_pase", "source_id": "<ref>"}`, como el `referral` de un anuncio de Meta, pero solo con esos campos (sin `source_url`), más `ctwa_clid` si lo pusiste en el pase: mirá `source_type` antes de tratarlo como anuncio. Llega una vez por cada vez que la persona abre el link (si lo reabre, llega de nuevo: que tu bot lo tolere); si el pase no sirvió, el mensaje llega sin `referral` (en este formato no hay `signedError`).

En un agente privado, el link común no deja entrar a quien no es miembro: hace falta un link de invitación (`?invitacion=<code>`, panel → **Acceso**). La persona ve el agente, toca **Unirme** y recién ahí chatea.

## Lo mínimo que tiene que saber hacer tu bot

Tus clientes van a usar Linkvia como WhatsApp: no solo escriben. Antes de abrirlo, que tu bot:

1. **Conteste siempre algo con sentido**, aunque no entienda: nunca un error técnico, ni culpar al usuario, ni silencio.
2. **Reconozca una foto** (`message.image`): si no la mira, que pregunte qué necesita con ella.
3. **Tome un GIF como una reacción** (`text` `🎞️ GIF`, la foto es su primer cuadro en JPG y el GIF va en `image.gif`): seguir la charla alcanza. Nunca pedir que lo saque de nuevo con la cámara.
4. **Atienda un audio** (`message.audio`): transcribirlo, o pedir con amabilidad que lo escriban.
5. **Haga algo con un archivo** (`message.document`): leerlo, o decir que lo pasa a una persona.
6. **Use una ubicación** (`message.location`), por ejemplo para un envío, o pregunte para qué la mandó.
7. **Pase a una persona** (`handoff`) cuando no puede ayudar o se lo piden.

En el panel, **Tu bot → Chequeo de lo básico**, el botón **Hacer el chequeo** le manda a tu bot, por el simulador, una foto, un GIF, un audio, un PDF y una ubicación de ejemplo, como los manda la app (mismo `text` y mismos campos; `conversation.id` es `simulador`). Los archivos son de Linkvia y se bajan sin clave desde `/muestras/…`; con el formato de WhatsApp llegan con un `id` como `muestra-foto.jpg` que se pide a `GET /wa/v21.0/{id}` como cualquier otro. La IA de Linkvia juzga cada respuesta (**Bien**, **Mejorable** o **Falla**) y te deja un consejo. Si tu bot solo atiende a usuarios vinculados o registrados y le contesta al de prueba que primero se vincule, el chequeo muestra **Acceso bloqueado** (`verdict: "bloqueado"`): no es una falla, pero no prueba lo demás. El usuario de prueba llega siempre con `user.id` y `conversation.id` iguales a `simulador`, sin teléfono ni datos de nadie, y ningún usuario real tiene ese id: si querés que el chequeo pruebe todo, tu bot puede atenderlo como a un cliente de prueba, sin mostrarle datos reales. Por API: `POST /business/simulate` con `{"sample":"gif"}` y después `POST /business/bot-check/judge` con `{"sample":"gif","reply":"lo que contestó"}`.

## Probarlo con el bot de ejemplo

Los bots mínimos [bot.mjs](../ejemplos/node/bot.mjs) y [bot.py](../ejemplos/python/bot.py) verifican la firma y contestan con texto y botones. La guía [Conectá tu agente en 5 minutos](empezar-en-5-minutos.md) explica cómo levantarlos y probarlos.
