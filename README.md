<p align="center"><img src="docs/linkvia-logo.svg" alt="Linkvia" height="64"></p>

<h3 align="center">La autopista para desplegar tus agentes.</h3>
<p align="center">WhatsApp te cobra cada mensaje, nosotros no.</p>

---

**Linkvia** es una app de chat igual a WhatsApp en la que del otro lado contesta el agente de un negocio. Vos conectás tu bot por webhook y el negocio paga **por conversación**, no por cada mensaje que manda el bot.

Desde octubre de 2026, Meta cobra cada respuesta de un bot de WhatsApp después de las primeras 1.000 del mes. Un agente que toma pedidos manda 6 a 12 mensajes por charla, así que la cuenta crece rápido. Con Linkvia, el mismo agente atiende sin esa factura.

## Por qué conectar tu agente acá

- **Un argumento para vender:** le mostrás a tu cliente cuánto se ahorra frente a WhatsApp.
- **Sin comisiones** sobre lo que cobrás por tus proyectos.
- **Todo lo de WhatsApp Business:** botones, listas, carrusel, catálogo, fotos, videos, audios, PDF, Word y Excel, ubicación (también en tiempo real, para el repartidor en camino), tildes de llegó y leído para tu bot, "escribiendo…".
- **Y lo que WhatsApp no tiene:** respuestas que se escriben de a partes (streaming, como ChatGPT), monitoreo cada 5 minutos con aviso si tu bot se cae (y los mensajes esperan en una cola hasta que vuelve), links de campaña (`?start=`) para saludar distinto según de dónde viene el cliente, datos del cliente solo con su permiso, **avisos con permiso** ("¿Te aviso cuando salga tu pedido?") que no cuentan para el tope, botones que no escriben en el chat, mensajes que tu bot edita o borra, y el Markdown que escriben los modelos de IA, que se ve bien sin convertirlo.
- **Chat desde la web del negocio, sin cuenta:** con el [widget](docs/widget.md), la gente le escribe a tu agente desde la web del negocio sin registrarse; si después entra con su celular, la charla sigue.
- **Una persona del negocio puede entrar a la charla:** si tu bot pide ayuda (`handoff`) o el negocio quiere atender en persona, alguien toma la conversación desde el panel, contesta con su nombre y después se la devuelve a tu bot, que recibe el aviso `handback` para ponerse al día.
- **Si tu bot ya habla con la API de WhatsApp, anda sin reescribirlo:** Linkvia manda el mismo JSON y la misma firma que Meta.

## Empezá en 5 minutos

1. Registrá el negocio en [negocios.linkvia.com.ar](https://negocios.linkvia.com.ar/) y guardá el secreto del webhook.
2. Copiá un bot de ejemplo y arrancalo:

   ```bash
   LINKVIA_WEBHOOK_SECRET=whsec_... node ejemplos/node/bot.mjs
   # o
   LINKVIA_WEBHOOK_SECRET=whsec_... python3 ejemplos/python/bot.py
   ```

3. Hacelo público (por ejemplo con `cloudflared tunnel --url http://localhost:4000`) y poné esa dirección como webhook.
4. Abrí `https://app.linkvia.com.ar/@tu_handle` y escribí "hola".

La guía paso a paso está en **[docs/empezar-en-5-minutos.md](docs/empezar-en-5-minutos.md)**.

## Qué hay en este repositorio

| | |
|---|---|
| [docs/empezar-en-5-minutos.md](docs/empezar-en-5-minutos.md) | Guía corta, de cero a tu agente contestando |
| [docs/conectar-un-bot.md](docs/conectar-un-bot.md) | Referencia completa: eventos, acciones, firma, API, modo asíncrono para IA, streaming |
| [docs/whatsapp.md](docs/whatsapp.md) | Traer un bot hecho para la API de WhatsApp sin reescribirlo |
| [docs/widget.md](docs/widget.md) | Poner el chat con tu agente en la web del negocio: globito o embebido, con una línea |
| [docs/telegram.md](docs/telegram.md) | Linkvia frente a Telegram, y cómo llevar un bot de Telegram |
| [AGENTS.md](AGENTS.md) | Para el asistente de código (Claude Code, Cursor, Codex): qué leer, cómo empezar y las reglas que no se negocian |
| [docs/linkvia-para-tu-ia.md](docs/linkvia-para-tu-ia.md) | El contrato resumido para pasarle a Claude, ChatGPT o Cursor y que te escriba el bot |
| [openapi.json](https://negocios.linkvia.com.ar/openapi.json) | La referencia de la API en OpenAPI 3.1, para importar en Postman o generar un cliente. Se lee también en [negocios.linkvia.com.ar/#/desarrolladores](https://negocios.linkvia.com.ar/#/desarrolladores) |
| [ejemplos/node/bot.mjs](ejemplos/node/bot.mjs) | Bot mínimo en Node 18+, sin dependencias |
| [ejemplos/python/bot.py](ejemplos/python/bot.py) | Bot mínimo en Python 3.9+, sin dependencias |
| [sdks/node/](sdks/node/) | SDK para Node 22+, con los tipos del contrato: verifica la firma, contesta, escribe después, edita, reacciona, sube archivos, firma pases, manda respuestas de a partes y pide los mensajes sin servidor |
| [sdks/python/](sdks/python/) | SDK para Python: verifica la firma, contesta, escribe después, edita, reacciona, sube archivos, firma pases y manda respuestas de a partes |
| [sdks/n8n/](sdks/n8n/) | Nodos para n8n: un trigger con la firma verificada, un nodo para contestar, mandar difusiones y más, y cuatro flujos de ejemplo para importar |
| [sdks/make/](sdks/make/) | Cómo armar el bot en Make con sus módulos de siempre, con la verificación de la firma |
| [sdks/mcp/](sdks/mcp/) | Linkvia en tu IA (Claude, ChatGPT, Codex o Cursor): el conector `https://app.linkvia.com.ar/api/mcp` (sin instalar nada, entrás con el mail del dueño) o un servidor MCP local con la clave de API. El dueño pide sus números o manda una difusión (la manda solo con su sí) |
| [plantillas/](plantillas/) | **Agentes listos para vender** a negocios: turnos de belleza, gastronomía con delivery y take away, canchas y clases. Con panel, seña y cobro |
| [casos/](casos/) | **Ideas de agentes de consumo** con cómo cobrarlos: vencimientos, gastos, inglés, lista de compras y más |
| [docs/cobrar-con-mercado-pago.md](docs/cobrar-con-mercado-pago.md) | Cómo cobra tu agente con la cuenta de Mercado Pago del negocio |

Próximamente: plantillas para Botpress. Para un agente con IA, mirá la plantilla `agente-con-ia.json` de [n8n](sdks/n8n/) o el ejemplo de respuestas de a partes del [SDK de Node](sdks/node/).

## Vendé tu agente

Armá un agente una vez y vendéselo a muchos negocios iguales por una cuota mensual. Un local chico entra en el plan Free de Linkvia, así que lo que cobrás es casi todo margen. Empezá por una [plantilla](plantillas/): cambiás el `config.json` con los datos del negocio, lo probás con el simulador y lo conectás. Si querés que tu agente aparezca en la [Agent Store](https://www.linkvia.com.ar/agent-store.html), escribinos. Más en [Ganá dinero con tus agentes](https://www.linkvia.com.ar/emprendedores.html).

## Difusiones desde tu sistema

El negocio puede mandar un mismo mensaje (una promo, una novedad) a los clientes que ya le escribieron, desde su CRM, su tienda o una planilla: pide el grupo en palabras ("los que compraron el último mes"), ve el alcance y la manda con su clave de API, si el dueño lo habilitó en el panel. Con el evento `broadcast`, su sistema se entera de quién la recibió, la leyó, contestó o se dio de baja. Siempre con los frenos de Linkvia: solo a quien escribió, una por semana, en silencio, nunca de noche y con baja a un toque. Detalle en [docs/conectar-un-bot.md](docs/conectar-un-bot.md#difusiones-desde-tu-sistema).

## Cómo funciona, en un vistazo

```
Cliente en Linkvia ──► Linkvia ──POST firmado──► tu webhook
                                ◄── { "actions": [...] } ──┘
```

```json
{ "contractVersion": "0", "actions": [
  { "type": "text", "text": "¡Hola! ¿Qué te preparamos?" },
  { "type": "buttons", "text": "¿Delivery o retiro?", "buttons": [
    { "id": "delivery", "title": "Delivery" }, { "id": "retiro", "title": "Retiro" } ] }
] }
```

## Planes para el negocio

| Free | Pro | Enterprise |
|---|---|---|
| USD 0 | USD 19 por mes | USD 149 por mes |
| 300 conversaciones por mes | 2.000 conversaciones, después USD 0,01 cada una | 20.000 conversaciones, después USD 0,005 cada una |

Una conversación empieza cuando el cliente escribe después de 24 horas sin hablar. Lo que el agente conteste en esa charla no suma.

**Para creadores** de agentes con suscriptores que los usan todos los días (inglés, vencimientos, gastos): plan **Creador**, USD 0,08 por persona activa al mes, mínimo USD 15. Mide personas en lugar de conversaciones. Está en camino; mientras tanto se aplican los planes de arriba.

## Preguntas frecuentes

**¿Por qué elegir Linkvia en vez de Telegram?**
Porque los clientes del negocio no tienen que instalar ni pagar nada. En Argentina, para mandar el código de verificación por SMS, Telegram le pide al usuario que pague una semana de Telegram Premium con tarjeta desde Google Play, y muchos abandonan ahí. Y para que el bot atienda desde la cuenta del propio negocio (Telegram Business), el negocio tiene que pagar Telegram Premium todos los meses. En Linkvia el cliente nunca paga, el negocio arranca gratis y los clientes entran desde el link del negocio, el código les llega gratis y la app se usa igual que WhatsApp. Además, los negocios verificados llevan tilde, los links se revisan contra estafas, los datos del cliente llegan solo con su permiso y Linkvia avisa si el bot deja de responder. Más detalle y cómo llevar un bot de Telegram en [docs/telegram.md](docs/telegram.md).

**¿Tengo que dejar WhatsApp o Telegram?**
No. El mismo agente puede atender en los tres lados; cambia solo la capa que habla con cada mensajero.

## Ayuda

¿Encontraste un error en la documentación, en el SDK o en Linkvia, o te falta algo para tu agente? [Abrí un issue](../../issues/new/choose) (hay plantillas para cada caso). Para lo demás, escribinos por [WhatsApp](https://wa.me/5493541592344) al +54 9 3541 59-2344.

Los ejemplos de este repositorio tienen licencia MIT: copialos y usalos en tus proyectos, también comerciales.
