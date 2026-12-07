"use strict";

const show = (...operations) => ({ show: { operation: operations } });
const conversationId = (...operations) => ({
  displayName: "Conversación",
  name: "conversationId",
  type: "string",
  required: true,
  default: "={{ $json.conversation.id }}",
  description: "El id de la conversación; si viene del Linkvia Trigger, ya está puesto",
  displayOptions: show(...operations),
});
const messageId = (...operations) => ({
  displayName: "Mensaje",
  name: "messageId",
  type: "string",
  required: true,
  default: "",
  description: "El id de uno de tus mensajes de las últimas 48 horas",
  displayOptions: show(...operations),
});

class Linkvia {
  constructor() {
    this.description = {
      displayName: "Linkvia",
      name: "linkvia",
      icon: "file:linkvia.svg",
      group: ["output"],
      version: 1,
      subtitle: '={{$parameter["operation"]}}',
      description: "Escribe en las charlas de Linkvia: mensajes, botones, archivos, reacciones, escribiendo…, leído y difusiones",
      defaults: { name: "Linkvia" },
      inputs: ["main"],
      outputs: ["main"],
      credentials: [{ name: "linkviaApi", required: true }],
      properties: [
        {
          displayName: "Operación",
          name: "operation",
          type: "options",
          noDataExpression: true,
          options: [
            { name: "Mandar un texto", value: "sendText", action: "Mandar un texto" },
            { name: "Mandar acciones", value: "sendActions", action: "Mandar acciones (botones, listas, fotos…)" },
            { name: "Mostrar escribiendo…", value: "typing", action: "Mostrar escribiendo" },
            { name: "Marcar leído", value: "read", action: "Marcar la charla como leída" },
            { name: "Editar un mensaje", value: "edit", action: "Editar un mensaje" },
            { name: "Mover la ubicación en vivo", value: "moveLocation", action: "Mover la ubicación en tiempo real" },
            { name: "Borrar un mensaje", value: "delete", action: "Borrar un mensaje" },
            { name: "Leer el historial", value: "history", action: "Leer los últimos mensajes" },
            { name: "Reaccionar a un mensaje", value: "react", action: "Reaccionar con un emoji a un mensaje del usuario" },
            { name: "Subir un archivo", value: "uploadMedia", action: "Subir un archivo para mandarlo por su id" },
            { name: "Cargar los atajos", value: "setShortcuts", action: "Cargar el menú de atajos del agente" },
            { name: "Proponer un aprendizaje", value: "proposeLearning", action: "Proponer algo que aprendió el agente" },
            { name: "Leer los aprendizajes", value: "learnings", action: "Leer lo que el dueño aprobó" },
            { name: "Mirar el alcance de una difusión", value: "broadcastReach", action: "Mirar a quiénes les llega una difusión" },
            { name: "Mandar una difusión", value: "broadcast", action: "Mandar una difusión a un grupo de clientes" },
          ],
          default: "sendText",
        },
        conversationId("sendText", "sendActions", "typing", "read", "history"),
        messageId("edit", "delete", "moveLocation"),
        {
          displayName: "Texto",
          name: "text",
          type: "string",
          typeOptions: { rows: 3 },
          required: true,
          default: "",
          placeholder: "Hoy hay tarta de ricota de la abuela Teté hasta las 20",
          description: "Admite *negrita*, _cursiva_ y Markdown",
          displayOptions: show("sendText", "edit"),
        },
        {
          displayName: "Mensaje del usuario",
          name: "userMessageId",
          type: "string",
          required: true,
          default: "={{ $json.message.id }}",
          description: "El id de un mensaje del usuario de las últimas 48 horas; si viene del Linkvia Trigger, ya está puesto",
          displayOptions: show("react"),
        },
        {
          displayName: "Emoji",
          name: "emoji",
          type: "string",
          default: "👍",
          description: "Uno solo. Vacío saca la reacción. No es un mensaje: no le llega aviso ni cuenta para el tope",
          displayOptions: show("react"),
        },
        {
          displayName: "Campo binario",
          name: "binaryPropertyName",
          type: "string",
          required: true,
          default: "data",
          description: "El campo con el archivo (por ejemplo, el que deja Read Binary File o HTTP Request). Hasta 16 MB un video y 4 MB lo demás. El id vence a los 30 días.",
          displayOptions: show("uploadMedia"),
        },
        {
          displayName: "Atajos",
          name: "shortcuts",
          type: "json",
          required: true,
          default: '[{ "id": "menu", "title": "Ver la carta" }, { "id": "humano", "title": "Hablar con alguien" }]',
          description: "De 0 a 10, reemplazan los que había. Al tocar uno llega un mensaje con message.choice.kind = shortcut",
          displayOptions: show("setShortcuts"),
        },
        {
          displayName: "Aprendizaje",
          name: "learning",
          type: "string",
          typeOptions: { rows: 2 },
          required: true,
          default: "",
          placeholder: "Los sábados cerramos a las 15",
          description: "Queda esperando a que el dueño lo apruebe en el panel. Sin mails, teléfonos ni documentos de personas",
          displayOptions: show("proposeLearning"),
        },
        {
          displayName: "Acciones",
          name: "actions",
          type: "json",
          required: true,
          default: '[{ "type": "buttons", "text": "¿Delivery o retiro?", "buttons": [{ "id": "delivery", "title": "Delivery" }, { "id": "retiro", "title": "Retiro" }] }]',
          description: "Una acción o una lista, con el formato de la guía para desarrolladores",
          displayOptions: show("sendActions"),
        },
        {
          displayName: "Aviso",
          name: "notice",
          type: "string",
          default: "",
          placeholder: "pedido-1042",
          description: "El id de un aviso que el usuario aceptó: el mensaje no cuenta para el tope de 24 horas",
          displayOptions: show("sendText", "sendActions"),
        },
        {
          displayName: "Latitud",
          name: "latitude",
          type: "number",
          typeOptions: { numberPrecision: 6 },
          required: true,
          default: 0,
          displayOptions: show("moveLocation"),
        },
        {
          displayName: "Longitud",
          name: "longitude",
          type: "number",
          typeOptions: { numberPrecision: 6 },
          required: true,
          default: 0,
          displayOptions: show("moveLocation"),
        },
        {
          displayName: "Nombre",
          name: "name",
          type: "string",
          default: "Tu repartidor",
          displayOptions: show("moveLocation"),
        },
        {
          displayName: "Terminarla",
          name: "end",
          type: "boolean",
          default: false,
          description: "Whether to end it here (por ejemplo, al entregar el pedido)",
          displayOptions: show("moveLocation"),
        },
        {
          displayName: "Grupo",
          name: "audience",
          type: "string",
          required: true,
          default: "",
          placeholder: "los que compraron el último mes en Carlos Paz",
          description: "A quiénes, en palabras. Solo llega a quien ya le escribió al negocio. Necesita la clave de API (lv_…) y que el dueño haya prendido \"Mandar difusiones con la clave de API\"",
          displayOptions: show("broadcastReach", "broadcast"),
        },
        {
          displayName: "Mensaje",
          name: "broadcastText",
          type: "string",
          typeOptions: { rows: 3 },
          required: true,
          default: "",
          placeholder: "Este finde, 2x1 en pizzas grandes",
          description: "Hasta 1000 caracteres, sin links acortados. Llega marcado Difusión, en silencio y con \"No recibir más\"",
          displayOptions: show("broadcast"),
        },
        {
          displayName: "Tope de personas",
          name: "maxPeople",
          type: "number",
          typeOptions: { minValue: 0 },
          default: 0,
          description: "Si Linkvia entiende el grupo más grande que esto, no se manda y el nodo falla con el alcance. 0 = sin tope",
          displayOptions: show("broadcast"),
        },
        {
          displayName: "Cantidad",
          name: "limit",
          type: "number",
          typeOptions: { minValue: 1, maxValue: 200 },
          default: 50,
          displayOptions: show("history"),
        },
      ],
    };
  }

  async execute() {
    const items = this.getInputData();
    const credentials = await this.getCredentials("linkviaApi");
    const base = String(credentials.apiUrl || "https://app.linkvia.com.ar/api").replace(/\/+$/, "");
    const out = [];
    for (let i = 0; i < items.length; i++) {
      try {
        if (this.getNodeParameter("operation", i) === "uploadMedia") {
          out.push({ json: await uploadMedia(this, i, base), pairedItem: { item: i } });
          continue;
        }
        if (this.getNodeParameter("operation", i) === "broadcast") {
          out.push({ json: await broadcast(this, i, base), pairedItem: { item: i } });
          continue;
        }
        const request = buildRequest(this, i);
        const response = await this.helpers.httpRequestWithAuthentication.call(this, "linkviaApi", {
          method: request.method,
          url: base + request.path,
          ...(request.body !== undefined && { body: request.body }),
          json: true,
        });
        const json = Array.isArray(response) ? { messages: response } : response && typeof response === "object" ? response : { ok: true };
        out.push({ json, pairedItem: { item: i } });
      } catch (error) {
        if (this.continueOnFail()) {
          out.push({ json: { error: error.message }, pairedItem: { item: i } });
          continue;
        }
        throw error;
      }
    }
    return [out];
  }
}

async function uploadMedia(ctx, i, base) {
  const field = String(ctx.getNodeParameter("binaryPropertyName", i, "data"));
  const binary = ctx.helpers.assertBinaryData(i, field);
  const bytes = await ctx.helpers.getBinaryDataBuffer(i, field);
  const contentType = binary.mimeType || "application/octet-stream";
  const query = binary.fileName ? `?filename=${encodeURIComponent(binary.fileName)}` : "";
  const response = await ctx.helpers.httpRequestWithAuthentication.call(ctx, "linkviaApi", {
    method: "POST",
    url: `${base}/bot/v0/media${query}`,
    headers: { "content-type": contentType },
    body: bytes,
    json: false,
  });
  const data = Buffer.isBuffer(response) ? JSON.parse(response.toString("utf8")) : typeof response === "string" ? JSON.parse(response) : response;
  if (!data || typeof data.id !== "string") throw new Error("Linkvia no devolvió el id del archivo");
  return { id: data.id, mimeType: contentType, ...(binary.fileName && { filename: binary.fileName }) };
}

/**
 * Una difusión, como en el panel: primero el alcance (el grupo en palabras, como lo entendió
 * Linkvia) y después se manda a ese grupo. Con "Tope de personas", si el grupo salió más grande, no se manda.
 */
async function broadcast(ctx, i, base) {
  const call = (path, body) =>
    ctx.helpers.httpRequestWithAuthentication.call(ctx, "linkviaApi", { method: "POST", url: base + path, body, json: true });
  const reach = await call("/business/broadcast/reach", { audience: String(ctx.getNodeParameter("audience", i)) });
  const max = Number(ctx.getNodeParameter("maxPeople", i, 0)) || 0;
  if (max > 0 && Number(reach.active) > max) {
    throw new Error(`No se mandó: el grupo ("${reach.description}") llega a ${reach.active} ${Number(reach.active) === 1 ? "persona" : "personas"} y el tope es ${max}`);
  }
  if (!Number(reach.active)) return { ...reach, count: 0, sent: false };
  const sent = await call("/business/broadcast", { audience: reach.audience, text: String(ctx.getNodeParameter("broadcastText", i)) });
  return { ...reach, ...sent, sent: true };
}

function parseShortcuts(value) {
  const parsed = typeof value === "string" ? JSON.parse(value) : value;
  if (!Array.isArray(parsed) || parsed.some((s) => !s || typeof s !== "object" || typeof s.title !== "string")) {
    throw new Error('Los atajos van en una lista y cada uno necesita un "title"');
  }
  return parsed;
}

function parseActions(value) {
  const parsed = typeof value === "string" ? JSON.parse(value) : value;
  const actions = Array.isArray(parsed) ? parsed : [parsed];
  if (!actions.length || actions.some((a) => !a || typeof a !== "object" || typeof a.type !== "string")) {
    throw new Error('Cada acción necesita un "type" (text, buttons, list, image…)');
  }
  return actions;
}

function buildRequest(ctx, i) {
  const operation = ctx.getNodeParameter("operation", i);
  const id = (name) => encodeURIComponent(String(ctx.getNodeParameter(name, i)));
  const conversation = () => String(ctx.getNodeParameter("conversationId", i));
  const send = (actions) => {
    const notice = ctx.getNodeParameter("notice", i, "");
    return {
      method: "POST",
      path: "/bot/v0/messages",
      body: { contractVersion: "0", conversationId: conversation(), actions, ...(notice && { notice }) },
    };
  };
  switch (operation) {
    case "sendText":
      return send([{ type: "text", text: String(ctx.getNodeParameter("text", i)) }]);
    case "sendActions":
      return send(parseActions(ctx.getNodeParameter("actions", i)));
    case "typing":
      return { method: "POST", path: "/bot/v0/typing", body: { conversationId: conversation() } };
    case "read":
      return { method: "POST", path: "/bot/v0/read", body: { conversationId: conversation() } };
    case "edit":
      return {
        method: "PATCH",
        path: `/bot/v0/messages/${id("messageId")}`,
        body: { contractVersion: "0", action: { type: "text", text: String(ctx.getNodeParameter("text", i)) } },
      };
    case "moveLocation": {
      const name = String(ctx.getNodeParameter("name", i, "")).trim();
      const action = {
        type: "location",
        latitude: Number(ctx.getNodeParameter("latitude", i)),
        longitude: Number(ctx.getNodeParameter("longitude", i)),
        ...(name && { name }),
        ...(ctx.getNodeParameter("end", i, false) && { live: 0 }),
      };
      return { method: "PATCH", path: `/bot/v0/messages/${id("messageId")}`, body: { contractVersion: "0", action } };
    }
    case "delete":
      return { method: "DELETE", path: `/bot/v0/messages/${id("messageId")}`, body: {} };
    case "history":
      return {
        method: "GET",
        path: `/bot/v0/conversations/${id("conversationId")}/messages?limit=${Number(ctx.getNodeParameter("limit", i, 50))}`,
      };
    case "react":
      return {
        method: "PUT",
        path: `/bot/v0/messages/${id("userMessageId")}/reaction`,
        body: { emoji: String(ctx.getNodeParameter("emoji", i, "")) },
      };
    case "setShortcuts":
      return { method: "PUT", path: "/business/shortcuts", body: { shortcuts: parseShortcuts(ctx.getNodeParameter("shortcuts", i)) } };
    case "proposeLearning":
      return { method: "POST", path: "/bot/v0/learnings", body: { text: String(ctx.getNodeParameter("learning", i)) } };
    case "learnings":
      return { method: "GET", path: "/bot/v0/learnings" };
    case "broadcastReach":
      return { method: "POST", path: "/business/broadcast/reach", body: { audience: String(ctx.getNodeParameter("audience", i)) } };
    default:
      throw new Error(`Operación desconocida: ${operation}`);
  }
}

module.exports = { Linkvia };
