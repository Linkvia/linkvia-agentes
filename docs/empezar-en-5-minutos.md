# Conectá tu agente a Linkvia en 5 minutos

Linkvia es un chat igual a WhatsApp donde del otro lado contesta el agente de un negocio. Vos traés tu bot y Linkvia le manda cada mensaje del cliente. El negocio paga por conversación y no por cada mensaje que manda el bot.

Esta guía arma un bot que saluda, muestra botones y pasa a una persona. Después le ponés tu lógica o tu modelo de IA.

## Lo que necesitás

- Node 18 o más nuevo, o Python 3.9 o más nuevo. No hay que instalar ningún paquete.
- Una dirección `https` pública para tu bot. Para probar desde tu compu alcanza con un túnel gratis (paso 3).

## 1. Registrá el negocio

Entrá a [negocios.linkvia.com.ar](https://negocios.linkvia.com.ar/) y completá:

- **Nombre** y **@handle**: el `@handle` es la dirección del chat, por ejemplo `@donluis`.
- **CUIT** del negocio: es opcional. La tilde de verificado la da el equipo de Linkvia después de revisar a mano la constancia de CUIT, la web o un mail del dominio y un contacto; la pedís después desde el panel, en **Perfil**. Sin la tilde el bot anda igual, pero el cliente ve un aviso de negocio sin verificar.
- **Webhook de tu bot**: la dirección donde va a escuchar tu bot. Si todavía no la tenés, poné cualquiera y la cambiás después en el panel, en **Tu bot**. Si tu bot corre en tu compu sin una dirección https, prendé **Mi bot no tiene servidor** y pide los mensajes con su clave.
- **Tu mail**: con ese mail entrás al panel; te llega un código para confirmarlo.
- **Tu bot está hecho para**: dejá **Linkvia**. Si ya tenés un bot para la API de WhatsApp, elegí esa opción y mirá [Traer un bot hecho para WhatsApp](whatsapp.md): anda sin reescribirlo.

Al registrarte te aparecen dos claves **una sola vez**. Guardalas:

| Clave | Para qué |
|---|---|
| `whsec_…` (secreto del webhook) | Que tu bot compruebe que los mensajes vienen de Linkvia |
| `lv_…` (clave de API) | Que tu bot escriba por su cuenta, más tarde (paso 6) |

## 2. Copiá el bot

Elegí uno y guardalo en una carpeta vacía:

- **Node:** [ejemplos/node/bot.mjs](../ejemplos/node/bot.mjs)
- **Python:** [ejemplos/python/bot.py](../ejemplos/python/bot.py)

Arrancalo con tu secreto:

```bash
LINKVIA_WEBHOOK_SECRET=whsec_... node bot.mjs
# o
LINKVIA_WEBHOOK_SECRET=whsec_... python3 bot.py
```

Queda escuchando en `http://localhost:4000`.

## 3. Hacelo público

Para probar desde tu compu, abrí un túnel en otra terminal. Por ejemplo, con [cloudflared](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/do-more-with-tunnels/trycloudflare/) (gratis y sin cuenta):

```bash
cloudflared tunnel --url http://localhost:4000
```

Te da una dirección como `https://algo-al-azar.trycloudflare.com`. Ponela como **Webhook de tu bot** en el panel del negocio, en **Tu bot**, y tocá **Probar conexión**.

Para dejarlo andando de verdad, subí el bot a cualquier servicio que corra Node o Python (Render, Railway, Fly.io, tu propio servidor) y poné esa dirección.

## 4. Probá la conexión

En el panel tocá **Probar conexión**. Linkvia le manda un `ping` a tu bot y te muestra si respondió y en cuánto tiempo. Desde ese momento lo revisa cada 5 minutos: si tu bot deja de contestar, le avisa al negocio.

## 5. Chateá con tu agente

Abrí `https://app.linkvia.com.ar/@tu_handle` desde el celular y escribí "hola". Tu bot contesta con dos botones: **Ver el menú** y **Hablar con alguien**.

Ese mismo link es el que el negocio comparte con sus clientes o pone en un QR, como el wa.me de WhatsApp. Con `?text=` el chat se abre con un texto ya escrito: `https://app.linkvia.com.ar/@donluis?text=Quiero%20hacer%20un%20pedido`. Con `?start=` es un link de campaña (`https://app.linkvia.com.ar/@donluis?start=qr-mesa5`): el panel cuenta cuántos abrieron el chat con cada uno y, si lo activás, tu bot recibe el evento `start` para saludar distinto.

## Cómo funciona

Linkvia hace un `POST` a tu webhook por cada mensaje:

```json
{
  "contractVersion": "0",
  "type": "message",
  "eventId": "evt_…",
  "business": { "handle": "donluis" },
  "conversation": { "id": "conv_…", "channel": "app" },
  "user": { "id": "usr_…", "phone": "+5493511234567", "sharedData": {} },
  "message": { "id": "msg_…", "text": "hola", "sentAt": "2026-10-21T20:41:00.000Z" }
}
```

Tu bot contesta en menos de 10 segundos con las acciones a mostrar:

```json
{ "contractVersion": "0", "actions": [{ "type": "text", "text": "¡Hola! ¿Qué te preparamos?" }] }
```

- `user.id` es un id distinto para cada negocio: guardá tus datos con ese id. `user.phone` es el celular con el que el cliente entró a Linkvia, verificado, como el `wa_id` de WhatsApp (no viene si escribe sin cuenta desde el widget). Sirve para reconocer a un cliente que ya tenés cargado; para usarlo en otra cosa, pedile permiso.
- Los otros datos del cliente (nombre, email, dirección) llegan en `user.sharedData` solo si aceptó compartirlos con tu negocio. Para pedirlos usá la acción `requestConsent`.
- Cuando el cliente toca un botón, llega un mensaje con `message.choice.id`, el `id` que le pusiste al botón.
- Además de `message`, pueden llegar `ping`, `consent`, `reaction` y, si los activás en el panel, `start` (el cliente abrió el chat con un link de campaña o tocó **Empezar**) y `handback` (una persona del negocio te devuelve la charla). Si no los usás, contestá `"actions": []`.
- Si tu bot se cae, los mensajes no se pierden: esperan en una cola hasta 24 horas y te llegan cuando vuelve, con `redelivered: true`.
- Mandá links completos: los acortados (bit.ly, tinyurl.com…) no se aceptan si el negocio no está verificado, y los links peligrosos se bloquean.
- Cada pedido trae el encabezado `linkvia-signature: t=<unix>,v1=<hex>`, con `v1 = HMAC-SHA256(secreto, "<t>.<cuerpo tal como llegó>")`. Los bots de ejemplo ya lo verifican. No lo saques: sin eso, cualquiera podría hacerse pasar por Linkvia.

### Lo que tu bot puede mandar

| Acción | Para qué |
|---|---|
| `text` | Un mensaje. Acepta `*negrita*`, `_cursiva_` y `~tachado~` como WhatsApp |
| `buttons` | Hasta 3 botones de respuesta rápida |
| `list` | Una lista de hasta 10 opciones, por ejemplo el menú |
| `carousel` | Tarjetas con foto que se deslizan |
| `catalog` | Productos con precio |
| `image`, `document`, `location` | Una foto, un PDF o una ubicación |
| `link`, `copyCode` | Un botón que abre una página o copia un código (cupón, alias) |
| `requestConsent` | Pedirle al cliente un dato (teléfono, dirección…) con su permiso |
| `handoff` | Pasarle la charla a una persona del negocio |

Los campos de cada una están en la [guía completa](conectar-un-bot.md#3-responder).

## 6. Si tu agente usa IA y tarda

Un modelo de lenguaje suele tardar más de 10 segundos. En ese caso:

1. Contestá el webhook enseguida con `"actions": []`.
2. Avisá que estás escribiendo: `POST https://app.linkvia.com.ar/api/bot/v0/typing` con `{"conversationId": "…"}`.
3. Mandá la respuesta cuando la tengas: `POST https://app.linkvia.com.ar/api/bot/v0/messages` con `{"contractVersion":"0","conversationId":"…","actions":[…]}`.

Las dos llamadas llevan el encabezado `authorization: Bearer lv_…`. Si el cliente no te escribió en las últimas 24 horas (una promo, un recordatorio), podés mandarle hasta 5 mensajes por día en ese chat. También podés mandar la respuesta de a partes, para que el cliente la vea escribirse como en ChatGPT, y pedir el historial de la charla para darle contexto a tu modelo. Está todo en la [guía completa](conectar-un-bot.md#5-agentes-de-ia-contestar-más-tarde-y-de-a-partes).

## Con un SDK

Si preferís no escribir la firma y las llamadas a mano, hay SDK sin dependencias para [Node](../sdks/node) y [Python](../sdks/python), y nodos para [n8n](../sdks/n8n). En [Make](../sdks/make) se arma con sus módulos de siempre.

```js
import http from "node:http";
import { LinkViaBot, isMessage } from "@linkvia/sdk"; // npm install ./sdks/node

const bot = new LinkViaBot({ webhookSecret: process.env.LINKVIA_WEBHOOK_SECRET, apiKey: process.env.LINKVIA_API_KEY });
http.createServer(bot.handler((evento) => (isMessage(evento) ? `Recibí: ${evento.message.text}` : undefined))).listen(4000);
```

## ¿Lo armás con una IA?

Pasale a tu asistente (Claude, ChatGPT, Cursor…) el archivo [linkvia-para-tu-ia.md](linkvia-para-tu-ia.md) junto con lo que querés que haga tu agente. Tiene todo lo que necesita para escribir el bot.

## ¿Dudas?

Escribinos por WhatsApp al +54 9 3541 59-2344 (https://wa.me/5493541592344).
