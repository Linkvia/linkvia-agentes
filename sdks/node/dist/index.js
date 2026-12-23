import { CONTRACT_VERSION, } from "./contract/index.js";
import { SIGNATURE_HEADER, signPase, standardWebhookSecret, verifySignature, verifyStandardWebhook, verifyWebAppToken } from "./contract/signature.js";
export { signPase, standardWebhookSecret, verifyStandardWebhook, verifyWebAppToken };
export class LinkViaError extends Error {
    status;
    code;
    constructor(message, status, 
    /** El código fijo de algunos rechazos (`personalData`, `promoBlocked`…), para no leer el texto. */
    code) {
        super(message);
        this.status = status;
        this.code = code;
    }
}
export const DEFAULT_API_URL = "https://app.linkvia.com.ar/api";
export class LinkViaBot {
    apiKey;
    webhookSecret;
    apiUrl;
    fetch;
    agent;
    constructor(opts) {
        this.agent = opts.agent;
        this.apiKey = opts.apiKey;
        this.webhookSecret = opts.webhookSecret;
        this.apiUrl = (opts.apiUrl ?? DEFAULT_API_URL).replace(/\/+$/, "");
        this.fetch = opts.fetch ?? fetch;
    }
    /**
     * Cuenta de gestor: el mismo bot (clave, secreto y dirección), escribiendo como otro de tus
     * agentes. En un evento, el agente es `event.business.handle`: `bot.forAgent(event.business.handle)`.
     */
    forAgent(handle) {
        return new LinkViaBot({ apiKey: this.apiKey, webhookSecret: this.webhookSecret, apiUrl: this.apiUrl, fetch: this.fetch, agent: handle });
    }
    // --- Mini apps ---
    /**
     * Quién abrió tu mini app (acción `webApp`). Tu página recibe `#linkvia=<token>` en la url y se lo
     * manda a tu servidor; acá se verifica con tu `webhookSecret`. Devuelve `undefined` si el token no
     * es tuyo, está cambiado o venció (10 minutos). Con cuenta de gestor exige además que sea del
     * agente de `forAgent` (o de `opts.handle`).
     */
    webAppSession(token, opts = {}) {
        if (!this.webhookSecret)
            throw new LinkViaError("Falta webhookSecret para verificar el token de una mini app", 401);
        // Con cuenta de gestor el secreto es el mismo para todos tus agentes: sin el @, el token de la
        // mini app de uno pasaría en la de otro. Por eso se exige siempre de cuál es.
        const handle = opts.handle ?? this.agent;
        if (handle === undefined && this.apiKey?.startsWith("lvg_")) {
            throw new LinkViaError('Con la clave de gestor, decí de qué agente es la mini app: bot.forAgent("@tu_agente").webAppSession(token)', 400);
        }
        return verifyWebAppToken(this.webhookSecret, token, { ...opts, ...(handle !== undefined && { handle }) });
    }
    // --- Pase firmado ---
    /**
     * El link a tu chat en Linkvia con un pase firmado: quien lo abre entra ya reconocido. Por ejemplo,
     * tu bot de WhatsApp contesta una vez con este link y la charla sigue en Linkvia: tu bot recibe
     * `start.signed.ref` y sabe de qué charla viene. `ref` es un id tuyo al azar (sin datos personales,
     * ni el teléfono); dura de 60 segundos a 7 días (por defecto, una hora), y es de la primera persona
     * que lo abre. Con cuenta de gestor, el agente es el de `forAgent`. `appUrl` es la dirección de la
     * app (por defecto, la de `apiUrl` sin `/api`). Si la persona llegó a tu WhatsApp por un anuncio
     * de Meta, pasá el `ctwa_clid` de ese `referral` en `ctwaClid`: vuelve en `start.signed.ctwaClid`
     * para que sigas midiendo el anuncio.
     */
    paseLink(ref, opts = {}) {
        if (!this.webhookSecret)
            throw new LinkViaError("Falta webhookSecret para firmar un pase", 401);
        const handle = (opts.handle ?? this.agent ?? "").replace(/^@/, "").toLowerCase();
        if (!handle)
            throw new LinkViaError('Decí de qué agente es el link: bot.paseLink(ref, { handle: "@tu_agente" })', 400);
        const params = new URLSearchParams();
        if (opts.start)
            params.set("start", opts.start);
        params.set("pase", signPase(this.webhookSecret, {
            handle,
            ref,
            ...(opts.expiresInSeconds !== undefined && { expiresInSeconds: opts.expiresInSeconds }),
            ...(opts.ctwaClid !== undefined && { ctwaClid: opts.ctwaClid }),
        }));
        if (opts.text)
            params.set("text", opts.text);
        const app = (opts.appUrl ?? this.apiUrl.replace(/\/api$/, "")).replace(/\/+$/, "");
        return `${app}/@${handle}?${params.toString().replace(/\+/g, "%20")}`;
    }
    // --- Recibir ---
    /** Verifica la firma y devuelve el evento. Tira un error si no viene de Linkvia. */
    parseWebhook(rawBody, signature) {
        if (!this.webhookSecret)
            throw new LinkViaError("Falta webhookSecret para recibir eventos en un webhook", 401);
        if (!verifySignature(this.webhookSecret, rawBody, signature)) {
            throw new LinkViaError("La firma del evento no es válida", 401);
        }
        return JSON.parse(rawBody);
    }
    /**
     * Un handler para `http.createServer` (o Express, que usa los mismos objetos). Verifica la
     * firma, llama a `onEvent` y contesta lo que devuelva. Linkvia espera la respuesta en menos de
     * 10 segundos: si el agente tarda más, devolvé nada y contestá después con `send` o `stream`.
     */
    handler(onEvent) {
        return async (req, res) => {
            if (req.method !== "POST") {
                res.writeHead(405).end();
                return;
            }
            // Se junta en bytes y se pasa a texto al final: sumar los pedazos como texto rompe una ñ o un
            // emoji que llegó partido entre dos paquetes, y la firma no coincide.
            const chunks = [];
            for await (const chunk of req)
                chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
            const raw = Buffer.concat(chunks).toString("utf8");
            let event;
            try {
                event = this.parseWebhook(raw, req.headers[SIGNATURE_HEADER]);
            }
            catch {
                res.writeHead(401).end();
                return;
            }
            try {
                const result = await onEvent(event);
                const response = isToast(result)
                    ? { contractVersion: CONTRACT_VERSION, actions: toActions(result.reply), toast: result.toast }
                    : { contractVersion: CONTRACT_VERSION, actions: toActions(result) };
                res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(response));
            }
            catch (err) {
                console.warn(`[linkvia] El bot falló con un evento ${event.type}: ${String(err)}`);
                res.writeHead(500).end();
            }
        };
    }
    // --- Sin servidor: pedir los eventos ---
    /**
     * Bot sin servidor (webhook `linkvia:sin-servidor` en el panel): pide los eventos que esperan. Si
     * no hay, Linkvia espera hasta `timeout` segundos (25 como mucho) a que llegue uno. `offset`
     * confirma lo anterior: pasá el último `updateId` + 1.
     */
    async getUpdates(opts = {}) {
        const query = new URLSearchParams({ offset: String(opts.offset ?? 0), timeout: String(opts.timeout ?? 25) });
        const data = (await this.call(`/bot/v0/updates?${query}`));
        return data.updates;
    }
    /**
     * El loop de un bot sin servidor: pide los eventos, llama a `onEvent` con cada uno y manda lo que
     * devuelva a su charla (como `handler`, sin el `toast` de los botones: ese solo va por webhook).
     * Sigue hasta que se corta `signal`. Si Linkvia no responde, reintenta cada vez más espaciado.
     *
     *   const bot = new LinkViaBot({ apiKey });
     *   await bot.poll(async (event) => (isMessage(event) ? `Recibí: ${event.message.text}` : undefined));
     */
    async poll(onEvent, opts = {}) {
        let offset = 0;
        let wait = 1000;
        while (!opts.signal?.aborted) {
            let updates;
            try {
                updates = await this.getUpdates({ offset, timeout: opts.timeout });
                wait = 1000;
            }
            catch (err) {
                // Clave mal, negocio dado de baja o con webhook: reintentar no lo arregla.
                if (err instanceof LinkViaError && [400, 401, 403, 404, 410].includes(err.status))
                    throw err;
                console.warn(`[linkvia] No se pudieron pedir los eventos: ${String(err)}. Reintento en ${wait / 1000} s`);
                await sleep(wait, opts.signal);
                wait = Math.min(wait * 2, 60_000);
                continue;
            }
            for (const { updateId, event } of updates) {
                offset = updateId + 1;
                try {
                    const result = await onEvent(event);
                    const reply = isToast(result) ? result.reply : result;
                    const actions = toActions(reply);
                    // Como con el webhook, lo que se responde a un evento `broadcast` no se muestra: no se manda.
                    if (actions.length && event.type !== "broadcast" && "conversation" in event && event.conversation)
                        await this.send(event.conversation.id, actions);
                }
                catch (err) {
                    console.warn(`[linkvia] El bot falló con un evento ${event.type}: ${String(err)}`);
                }
            }
        }
    }
    // --- Escribir después ---
    /**
     * Escribe en una conversación cuando quiera (respuesta que tardó, aviso de pedido). Si el usuario
     * no escribió en las últimas 24 horas, hay un tope de mensajes por día en ese chat (error 429).
     * Con `notice` (el id de un aviso que el usuario aceptó) no hay tope: el mensaje sale marcado como
     * ese aviso. Si el aviso no está vigente, error 400. Devuelve un mensaje por acción, salvo un texto
     * de más de 4.096 caracteres, que Linkvia manda en varias partes y devuelve una por parte.
     */
    async send(conversationId, reply, opts = {}) {
        return (await this.call("/bot/v0/messages", {
            contractVersion: CONTRACT_VERSION,
            conversationId,
            actions: toActions(reply),
            ...(opts.notice ? { notice: opts.notice } : {}),
        }));
    }
    /**
     * Edita uno de tus mensajes de las últimas 48 horas (texto, botones, lista, link o código): el
     * usuario ve "Editado". Sirve para un pedido que cambia de estado o un carrito con + y −.
     *
     * También mueve una ubicación en tiempo real (la que se mandó con `live`), sin "Editado":
     *
     *   const [rider] = await bot.send(conversationId, { type: "location", latitude, longitude, name: "Tu repartidor", live: 30 });
     *   await bot.edit(rider.id, { type: "location", latitude: nuevaLat, longitude: nuevaLng });
     *   await bot.edit(rider.id, { type: "location", latitude, longitude, live: 0 }); // entregado: termina
     */
    async edit(messageId, action) {
        await this.call(`/bot/v0/messages/${encodeURIComponent(messageId)}`, { contractVersion: CONTRACT_VERSION, action }, "PATCH");
    }
    /**
     * Reacciona con un emoji a un mensaje del usuario de las últimas 48 horas (el id que llegó en el
     * evento), como un negocio en WhatsApp. Con "" la saca. No es un mensaje: no avisa ni cuenta para el tope.
     */
    async react(messageId, emoji) {
        await this.call(`/bot/v0/messages/${encodeURIComponent(messageId)}/reaction`, { emoji }, "PUT");
    }
    /** Borra uno de tus mensajes de las últimas 48 horas: queda "Se eliminó este mensaje". */
    async delete(messageId) {
        await this.call(`/bot/v0/messages/${encodeURIComponent(messageId)}`, {}, "DELETE");
    }
    /**
     * Sube un archivo para mandarlo después por su id, las veces que haga falta (vence a los 30 días):
     *
     *   const { id } = await bot.uploadMedia(await readFile("carta.pdf"), { contentType: "application/pdf", filename: "carta.pdf" });
     *   await bot.send(conversationId, { type: "document", mediaId: id, filename: "carta.pdf" });
     */
    async uploadMedia(bytes, opts) {
        if (!this.apiKey)
            throw new LinkViaError("Falta apiKey para escribir por iniciativa propia", 401);
        const query = opts.filename ? `?filename=${encodeURIComponent(opts.filename)}` : "";
        const res = await this.fetch(`${this.apiUrl}/bot/v0/media${query}`, {
            method: "POST",
            headers: {
                authorization: `Bearer ${this.apiKey}`,
                ...(this.agent && { "linkvia-agent": this.agent }),
                "content-type": opts.contentType,
            },
            body: new Blob([new Uint8Array(bytes)], { type: opts.contentType }),
        });
        const data = (await res.json().catch(() => ({})));
        if (!res.ok || !data.id)
            throw new LinkViaError(data.error ?? `Linkvia respondió ${res.status}`, res.status);
        return { id: data.id };
    }
    /** Muestra "escribiendo…" por 15 segundos (o hasta que llegue el mensaje). */
    async typing(conversationId) {
        await this.call("/bot/v0/typing", { conversationId });
    }
    /** Marca la charla como leída: tildes azules. */
    async read(conversationId) {
        await this.call("/bot/v0/read", { conversationId });
    }
    /** Los últimos mensajes de la charla, para darle contexto al agente. */
    async history(conversationId, limit = 50) {
        return (await this.call(`/bot/v0/conversations/${encodeURIComponent(conversationId)}/messages?limit=${limit}`));
    }
    /**
     * Empieza una respuesta de a partes. Ejemplo con un modelo que devuelve fragmentos:
     *
     *   const reply = await bot.stream(conversationId);
     *   for await (const chunk of modelo) reply.write(chunk);
     *   await reply.end();
     */
    async stream(conversationId, opts = {}) {
        const { messageId } = (await this.call("/bot/v0/stream", { conversationId }));
        const flushMs = opts.flushMs ?? 150;
        let pending = "";
        let timer;
        // Las partes salen en orden: cada envío espera al anterior.
        let chain = Promise.resolve();
        let failure;
        const flush = () => {
            timer = undefined;
            if (!pending)
                return chain;
            const text = pending;
            pending = "";
            chain = chain
                .then(async () => {
                const res = (await this.call(`/bot/v0/stream/${messageId}`, { text }));
                if (res?.stopped)
                    stopped = true;
            })
                .catch((err) => (failure ??= err));
            return chain;
        };
        let stopped = false;
        return {
            messageId,
            get stopped() {
                return stopped;
            },
            write(text) {
                if (!text || stopped)
                    return;
                pending += text;
                timer ??= setTimeout(flush, flushMs);
            },
            end: async (finalText) => {
                clearTimeout(timer);
                await flush();
                if (failure)
                    throw failure;
                await this.call(`/bot/v0/stream/${messageId}/end`, finalText === undefined ? {} : { text: finalText });
            },
        };
    }
    // --- Configurar el agente ---
    /**
     * Carga el menú de atajos del agente (de 0 a 10), reemplazando el que había. En el chat aparece un
     * botón al lado del campo de texto; al tocar un atajo llega un mensaje con
     * `message.choice: { id, title, kind: "shortcut" }`. Con una lista vacía, el botón desaparece.
     *
     *   await bot.setShortcuts([{ id: "menu", title: "Ver la carta" }, { id: "humano", title: "Hablar con alguien" }]);
     */
    async setShortcuts(shortcuts) {
        await this.call("/business/shortcuts", { shortcuts }, "PUT");
    }
    /**
     * Propone algo que tu agente aprendió de cómo contestó el equipo (#294), por ejemplo cuando te
     * devuelven la charla (evento `handback`) y leés con `history` qué contestó la persona. Queda
     * esperando a que el dueño lo apruebe, lo corrija o lo descarte en el panel. Sin datos de personas:
     * con un mail, un teléfono o un documento, Linkvia lo rechaza (400, `code: "personalData"`).
     *
     *   await bot.proposeLearning("Los sábados cerramos a las 15");
     */
    async proposeLearning(text) {
        return (await this.call("/bot/v0/learnings", { text }));
    }
    /** Lo que el dueño aprobó (y quizás corrigió), para sumarlo a las instrucciones de tu agente. */
    async learnings() {
        return (await this.call("/bot/v0/learnings")).learnings;
    }
    async call(path, body, method) {
        if (!this.apiKey)
            throw new LinkViaError("Falta apiKey para escribir por iniciativa propia", 401);
        const res = await this.fetch(`${this.apiUrl}${path}`, {
            method: method ?? (body === undefined ? "GET" : "POST"),
            headers: {
                authorization: `Bearer ${this.apiKey}`,
                ...(this.agent && { "linkvia-agent": this.agent }),
                ...(body !== undefined && { "content-type": "application/json" }),
            },
            body: body === undefined ? undefined : JSON.stringify(body),
        });
        if (res.status === 204)
            return undefined;
        const data = (await res.json().catch(() => ({})));
        if (!res.ok)
            throw new LinkViaError(data.error ?? `Linkvia respondió ${res.status}`, res.status, typeof data.code === "string" ? data.code : undefined);
        return data;
    }
}
function sleep(ms, signal) {
    return new Promise((resolve) => {
        const timer = setTimeout(resolve, ms);
        signal?.addEventListener("abort", () => {
            clearTimeout(timer);
            resolve();
        }, { once: true });
    });
}
function isToast(reply) {
    return typeof reply === "object" && reply !== null && !Array.isArray(reply) && "toast" in reply;
}
function toActions(reply) {
    if (reply === undefined || reply === null)
        return [];
    if (typeof reply === "string")
        return [{ type: "text", text: reply }];
    return Array.isArray(reply) ? reply : [reply];
}
/** Si el evento es un mensaje del usuario (lo más común). */
export function isMessage(event) {
    return event.type === "message";
}
