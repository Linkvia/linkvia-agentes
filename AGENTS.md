# AGENTS.md: guía para la IA que programa un bot de Linkvia

Este archivo es para el asistente de código (Claude Code, Cursor, Codex, Copilot…) de quien arma un agente para Linkvia. Linkvia es una app de chat igual a WhatsApp: el negocio conecta su bot por **webhook**, Linkvia le manda cada evento por `POST` y el bot contesta con un JSON de acciones.

## Leé primero

1. [`docs/linkvia-para-tu-ia.md`](docs/linkvia-para-tu-ia.md): el contrato resumido. Alcanza para escribir el bot completo.
2. [`docs/conectar-un-bot.md`](docs/conectar-un-bot.md): la referencia entera, si falta algún detalle (eventos, acciones, API, modo asíncrono, streaming).
3. Si el bot ya existe para la API de WhatsApp: [`docs/whatsapp.md`](docs/whatsapp.md). Si es para la web del negocio: [`docs/widget.md`](docs/widget.md).

Si el dueño del negocio ya está en el panel, en **Tu bot → Copiar guía para tu IA** tiene la misma guía con los datos de su agente ya puestos (sin claves).

## Cómo empezar

- Node o Python sin dependencias: partí de [`ejemplos/node/bot.mjs`](ejemplos/node/bot.mjs) o [`ejemplos/python/bot.py`](ejemplos/python/bot.py). Con SDK: [`sdks/node/`](sdks/node/) o [`sdks/python/`](sdks/python/). Sin programar: [`sdks/n8n/`](sdks/n8n/) o [`sdks/make/`](sdks/make/).
- Para un negocio típico, mirá si ya hay una [plantilla](plantillas/) (turnos, gastronomía, canchas): suele alcanzar con cambiar su `config.json`.
- Si no tenés servidor público, el bot puede pedir los eventos con `GET /bot/v0/updates` (como `getUpdates` de Telegram): está en la referencia, "Bot sin servidor".

## Reglas que no se negocian

1. **Verificá la firma** (`linkvia-signature`) sobre el cuerpo crudo, antes de parsearlo, con `LINKVIA_WEBHOOK_SECRET`, comparando en tiempo constante y rechazando firmas de más de 5 minutos. Si no coincide, `401`.
2. Contestá `200` con JSON en **menos de 10 segundos**. Si el modelo de IA tarda más, contestá `{"contractVersion":"0","actions":[]}` y escribí después con `POST /bot/v0/messages`.
3. Ignorá los `eventId` repetidos (Linkvia reintenta una vez).
4. **Las claves van en variables de entorno**, nunca en el código, en los commits ni en los logs: `LINKVIA_WEBHOOK_SECRET` (`whsec_…`) y la **clave del bot** (`lvb_…`), que solo abre la API del bot. La clave de API del negocio (`lv_…`) abre todo el negocio: usala solo si hace falta algo que la del bot no puede. En este repo, `node scripts/buscar-claves.mjs` (también corre en cada PR) frena las claves que se suban por error.
5. Datos del cliente solo con su permiso (`requestConsent`). `user.id` es un seudónimo por negocio; `user.phone` llega para reconocer al cliente, no para escribirle por otro lado ni para publicidad.
6. Nunca le pidas al cliente un código, un PIN, una contraseña ni los datos de la tarjeta: Linkvia frena a los agentes que piden claves. Para cobrar, mandá el link de pago del negocio (ver [`docs/cobrar-con-mercado-pago.md`](docs/cobrar-con-mercado-pago.md)).
7. Links completos, nunca acortados. Los links de archivos que llegan vencen a las 48 horas: no los guardes.
8. Si el bot no sabe o el cliente pide una persona, usá la acción `handoff`: alguien del negocio toma la charla desde el panel y después te la devuelve (`handback`).

## Probar

- Abrí `https://app.linkvia.com.ar/@<handle>` y escribile al bot. En el panel, **Tu bot** tiene un simulador ("Probar mi bot") y **Hacer el chequeo**, que revisa lo básico.
- Los tests de tu bot pueden firmar eventos de prueba con el mismo HMAC (ver la sección de firma en la referencia).
