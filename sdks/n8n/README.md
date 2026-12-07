# Nodos de Linkvia para n8n

Para armar el agente de un negocio en n8n sin nodos genéricos: el **Linkvia Trigger** recibe los mensajes con la firma ya verificada y el nodo **Linkvia** contesta.

Cuando estén en npm (todavía no), se instalan desde n8n: **Settings → Community nodes → Install** con `n8n-nodes-linkvia`. Mientras tanto, en un n8n propio, como paquete en la carpeta de nodos de n8n:

```bash
cd /ruta/al/repo/sdks/n8n && npm pack          # arma n8n-nodes-linkvia-0.1.0.tgz
mkdir -p ~/.n8n/nodes && cd ~/.n8n/nodes
npm install /ruta/al/repo/sdks/n8n/n8n-nodes-linkvia-0.1.0.tgz
# reiniciá n8n
```

Con Docker, lo mismo dentro de `/home/node/.n8n/nodes`. No tiene dependencias. No lo copies en `~/.n8n/custom`: ahí n8n le cambia el nombre a los nodos y las plantillas no los encuentran.

## Credencial "Linkvia API"

| Campo | De dónde sale |
| --- | --- |
| Clave del bot o de API | Mejor la **clave del bot** (`lvb_…`): la crea el dueño en el panel, en **Seguridad y claves**, y solo sirve para la API del bot, así que si se filtra desde n8n no abre el panel. También anda la clave de API del negocio (`lv_…`), la del alta. La usa el nodo Linkvia para escribir. |
| Secreto del webhook (`whsec_…`) | El alta o el panel (**Seguridad y claves**). El trigger rechaza (401) lo que no esté firmado con él. |
| Dirección de la API | `https://app.linkvia.com.ar/api` |

## Linkvia Trigger

1. Sumá el nodo y copiá su **Production URL** en el panel del negocio (**Tu bot → Webhook de tu bot**). Activá el flujo.
2. Elegí qué eventos corren el flujo (por defecto, los mensajes). Los pings de Linkvia y los eventos no elegidos se contestan solos.
3. Elegí cómo contestar:
   - **Al recibir, sin acciones** (por defecto): Linkvia recibe el OK enseguida y el flujo escribe cuando quiera con el nodo Linkvia. Sirve para agentes de IA que tardan.
   - **Con lo que devuelve el último nodo**: el flujo contesta en la misma llamada; su último nodo devuelve `{"contractVersion":"0","actions":[…]}`, en menos de 10 segundos.
   - **Con el nodo Respond to Webhook (versión 1)**: lo mismo, pero con ese nodo. Las versiones nuevas de Respond to Webhook solo andan después del nodo Webhook de n8n, así que conviene la opción anterior.

El evento sale tal cual llega (ver `docs/conectar-un-bot.md`): `{{ $json.message.text }}`, `{{ $json.conversation.id }}`, `{{ $json.message.choice.id }}`…

## Linkvia

| Operación | Qué hace |
| --- | --- |
| Mandar un texto | `POST /bot/v0/messages` con un texto (admite Markdown). Con **Aviso**, el id de un aviso aceptado. |
| Mandar acciones | Una acción o una lista en JSON: botones, listas, fotos, `requestLocation`, carrusel… |
| Mostrar escribiendo… | "escribiendo…" por 15 segundos |
| Marcar leído | Tildes azules |
| Editar / Borrar un mensaje | Uno de tus mensajes de las últimas 48 horas |
| Mover la ubicación en vivo | Mueve una ubicación en tiempo real (la del repartidor), como mucho cada 5 segundos. Con **Terminarla**, se corta en ese punto. Se empieza con **Mandar acciones**: `{"type":"location","latitude":…,"longitude":…,"name":"Tu repartidor","live":30}`, y el id sale en `messages[0].id`. |
| Leer el historial | Los últimos mensajes, en `messages`, para darle contexto al agente |
| Reaccionar a un mensaje | Un emoji colgando del mensaje del usuario (vacío lo saca), como un negocio en WhatsApp. No es un mensaje: no le llega aviso ni cuenta para el tope. El id ya viene del trigger. |
| Subir un archivo | Sube el archivo de un campo binario (de Read Binary File, HTTP Request…) y devuelve su `id`. Después lo mandás con **Mandar acciones**: `{"type":"document","mediaId":"{{ $json.id }}","filename":"carta.pdf"}` (o `image`, `video`, `audio`). Vence a los 30 días. |
| Cargar los atajos | El menú de atajos del agente (de 0 a 10), en JSON. Al tocar uno llega un mensaje con `message.choice.kind` = `shortcut`. |
| Mirar el alcance de una difusión | El **Grupo** en palabras ("los que compraron el último mes en Carlos Paz") y cómo lo entendió Linkvia: `description`, `active` (a cuántos les llega), `hidden` (los que no, por el tope semanal o porque se dieron de baja) y `left` (difusiones que te quedan esta semana). No manda nada. |
| Mandar una difusión | Mira el alcance y manda el **Mensaje** a ese grupo, como en el panel: marcado **Difusión**, en silencio y con "No recibir más". Con **Tope de personas**, si el grupo salió más grande, no se manda y el nodo falla con el alcance. Devuelve el alcance más `id`, `count`, `sent` y, si es de noche, `scheduledFor`. Para seguir qué pasa con ella, prendé el evento `broadcast` y elegilo en el Linkvia Trigger. |
| Proponer un aprendizaje / Leer los aprendizajes | Lo que tu agente aprendió de cómo contestó el equipo: queda esperando a que el dueño lo apruebe en el panel. Leelos para sumarlos a las instrucciones de tu agente. |

Las difusiones usan la **clave de API** del negocio (`lv_…`), no la del bot, y piden que el dueño haya prendido **Mandar difusiones con la clave de API** en el panel (Atención). Tienen los mismos topes que el panel: una por semana a cada persona, 2 por semana por negocio, hasta 1000 caracteres, sin links acortados y 20 consultas de alcance por hora. Hacé una credencial "Linkvia API" aparte con esa clave y usala solo en estos nodos.

**Conversación** viene puesta como `{{ $json.conversation.id }}`: si el nodo va después del trigger, no hay que tocarla.

## Plantillas

En `plantillas/` hay cuatro flujos listos para importar (**Workflows → Import from File**). Al abrirlos, elegí tu credencial "Linkvia API" en los nodos de Linkvia, activá el flujo y copiá la Production URL del trigger en el panel.

| Plantilla | Qué hace |
| --- | --- |
| `menu-con-botones.json` | Contesta con botones (horarios, precios, hablar con alguien), una lista de precios y el pase a una persona del equipo (`handoff`). Todo en un nodo Code: cambiá los textos por los de tu negocio. |
| `agente-con-ia.json` | Un agente con Claude: muestra "escribiendo…", lee los últimos 20 mensajes, se los pasa a la API de Anthropic y contesta. Necesita una credencial "Header Auth" con `x-api-key` y tu clave de Anthropic. Cambiá el texto de `SISTEMA` por lo que tiene que saber tu agente. |
| `difusion-desde-tu-sistema.json` | Para tu CRM, tu tienda o una planilla: un webhook propio (con una clave en un encabezado) que recibe `{"grupo", "mensaje", "tope"}` y manda la difusión. Contesta con el alcance y el `id`. Sin `tope`, no manda a más de 500. |
| `aviso-de-pedido.json` | Para tu sistema de pedidos: un webhook propio (con una clave en un encabezado) que recibe `{"conversationId", "pedido", "minutos", "aviso"}` y le escribe al cliente que su pedido salió. |

Las tres primeras se probaron en n8n 2.46 con eventos firmados como los manda Linkvia; la de difusión, con un n8n de mentira contra la API.

## Tests

`pnpm test` los prueba con un n8n de mentira (`packages/sdk/src/n8n.test.ts`).
