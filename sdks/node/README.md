# @linkvia/sdk

Para conectar el bot o agente de un negocio a Linkvia en Node (22 o más nuevo).

```ts
import http from "node:http";
import { LinkViaBot, isMessage } from "@linkvia/sdk";

const bot = new LinkViaBot({
  apiKey: process.env.LINKVIA_API_KEY,          // lv_… (o la clave del bot, lvb_…)
  webhookSecret: process.env.LINKVIA_WEBHOOK_SECRET!, // whsec_…
  apiUrl: "https://app.linkvia.com.ar/api",
});

http
  .createServer(
    bot.handler(async (event) => {
      if (!isMessage(event)) return;
      // Contestar al toque: un texto o acciones de Linkvia (botones, listas, fotos…).
      if (event.message.text === "hola") return "¡Hola! ¿Qué querés pedir?";

      // Un agente que tarda: contestar después y de a partes.
      void (async () => {
        await bot.typing(event.conversation.id);
        const contexto = await bot.history(event.conversation.id, 20);
        const reply = await bot.stream(event.conversation.id);
        for await (const chunk of tuModelo(contexto)) reply.write(chunk);
        await reply.end();
      })();
    }),
  )
  .listen(4000);
```

- `handler` verifica la firma de cada evento y contesta lo que devuelvas (`string`, una acción o varias). Sin firma válida responde 401.
- `send(conversationId, respuesta)`, `typing`, `read` y `history` usan la clave de API. Con la clave del bot (`lvb_…`, solo la API del bot) anda todo el SDK, `setShortcuts` incluido.
- `stream` junta lo que le escribís y lo manda cada 150 ms; `end()` la termina y recién ahí le llega el aviso al celular.
- Si el usuario no te escribió en las últimas 24 horas, `send` y `stream` tienen un tope de mensajes por día en ese chat: pasado el tope tiran un `LinkViaError` con `status` 429.
- En un agente privado, `event.user.membership` dice cómo entró la persona (`via: "link"` o `"list"`, con el nombre del link y la referencia de la lista). Si la sacaste, `send` tira un `LinkViaError` con `status` 400.
- Si la persona escribe sin cuenta desde el widget del negocio, `event.user.guest` es `true`: no tiene datos para compartir ni acepta avisos, y si entra con su celular el `user.id` cambia (la `conversationId` no).
- En el plan Free, los archivos de las charlas vencen a los 90 días: si los necesitás, bajalos apenas llegan (después, su `url` responde 404).
- Los tipos del contrato (`BotEvent`, `BotAction`, …) se exportan desde acá.

**Sin servidor:** si tu bot corre en una compu o un script, sin dirección pública, poné `linkvia:sin-servidor` como webhook (en el panel, "Mi bot no tiene servidor") y en vez de `handler` usá `poll`. No hace falta `webhookSecret`.

```ts
const bot = new LinkViaBot({ apiKey: process.env.LINKVIA_API_KEY });
await bot.poll(async (event) => (isMessage(event) ? `Recibí: ${event.message.text}` : undefined));
```

`poll` pide los eventos (espera hasta 25 segundos a que llegue uno), llama a tu función y manda lo que devuelva a la charla. Para cortarlo, pasale `{ signal }` de un `AbortController`. `getUpdates({ offset, timeout })` es el pedido suelto.

**Más cosas que hace tu bot:**

```ts
await bot.react(event.message.id, "👍");                     // una reacción a su mensaje: sin aviso ni tope
const { id } = await bot.uploadMedia(pdf, { contentType: "application/pdf", filename: "carta.pdf" });
await bot.send(conversationId, [{ type: "text", text: "Te paso la carta" }, { type: "document", mediaId: id, filename: "carta.pdf" }]);
const [rider] = await bot.send(conversationId, { type: "location", latitude: -34.59, longitude: -58.43, name: "Tu repartidor", live: 30 });
await bot.edit(rider.id, { type: "location", latitude: -34.591, longitude: -58.429 }); // lo mueve, sin "Editado"
await bot.setShortcuts([{ id: "menu", title: "Ver la carta" }]);
await bot.proposeLearning("Los sábados cerramos a las 15"); // el dueño lo aprueba en el panel
const aprobados = await bot.learnings();
```

La guía completa está en `docs/conectar-un-bot.md`. Todavía no está publicado en npm: mientras tanto, copiá la carpeta `sdks/node` del repositorio público [linkvia/linkvia-agentes](https://github.com/linkvia/linkvia-agentes) a tu proyecto e instalala con `npm install ./sdks/node` (no tiene dependencias).

## Mini apps

Con la acción `webApp` tu página se abre adentro del chat con `#linkvia=<token>`. Tu página manda ese token a tu servidor y ahí:

```ts
const session = bot.webAppSession(token); // { handle, userId, conversationId, messageId, iat, exp, jti } o undefined
```

`userId` es el mismo seudónimo de los eventos. El token vence a los 10 minutos.

## Pase firmado: entrar ya reconocido

Un link a tu chat que tu bot reconoce, firmado con tu `webhookSecret` (por ejemplo, para que tu bot de WhatsApp conteste una vez y la charla siga en Linkvia):

```ts
const link = bot.paseLink(ref, { handle: "@tu_handle", start: "whatsapp" }); // ref: un id al azar que guardás con el wa_id
// Al abrirlo, tu bot recibe el evento start con start.signed.ref === ref.
```

Para el widget, `signPase(webhookSecret, { handle, ref, expiresInSeconds })` arma el pase para `data-pase`. Dura de 60 segundos a 7 días (por defecto, una hora) y es de la primera persona que lo abre. `ref` es un id al azar tuyo, nunca el teléfono. Hace falta el `webhookSecret` aunque tu bot no use webhook; `appUrl` cambia la dirección de la app (por defecto, la de `apiUrl` sin `/api`). Si la persona llegó a tu WhatsApp por un anuncio de Meta, pasá el `ctwa_clid` de ese `referral` en `ctwaClid`: vuelve en `start.signed.ctwaClid` para que sigas midiendo el anuncio.

