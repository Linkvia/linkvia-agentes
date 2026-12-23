import type { IncomingMessage, ServerResponse } from "node:http";
import { type BotAction, type BotEvent, type BotInboundEvent, type BotMessageEdit, type BotUpdates } from "./contract/index.ts";
import { signPase, standardWebhookSecret, verifyStandardWebhook, verifyWebAppToken, type WebAppSession } from "./contract/signature.ts";
export type * from "./contract/index.ts";
export { signPase, standardWebhookSecret, verifyStandardWebhook, verifyWebAppToken, type WebAppSession };
/**
 * SDK para conectar el bot o agente de un negocio a Linkvia. Uso típico:
 *
 *   const bot = new LinkViaBot({ apiKey, webhookSecret });
 *   http.createServer(bot.handler(async (event) => {
 *     if (event.type !== "message") return;
 *     return `Recibí: ${event.message.text}`;
 *   })).listen(4000);
 */
export interface LinkViaBotOptions {
    /** La clave de API del negocio (`lv_…`) o la de tu cuenta de gestor (`lvg_…`, con `agent`). Hace falta para escribir por iniciativa propia. */
    apiKey?: string;
    /**
     * El secreto del webhook (`whsec_…`), para verificar que los eventos vienen de Linkvia. Un bot sin
     * servidor (que usa `poll`) no lo necesita: los eventos los pide él con su clave de API.
     */
    webhookSecret?: string;
    /**
     * Con la clave de una cuenta de gestor (`lvg_…`): el @ del agente como el que escribís. Para
     * escribir como otro de tus agentes con las mismas credenciales, `bot.forAgent("@otro")`.
     */
    agent?: string;
    /** La dirección de la API de Linkvia, terminada en /api. */
    apiUrl?: string;
    /** Para tests: otro fetch. */
    fetch?: typeof fetch;
}
/** Lo que puede devolver el handler: nada, un texto o acciones de Linkvia. */
export type Reply = void | undefined | string | BotAction | BotAction[] | ToastReply;
/** Para contestar un `buttonTap`: un aviso breve que ve el usuario y, si querés, mensajes. */
export interface ToastReply {
    toast: string;
    reply?: Exclude<Reply, ToastReply>;
}
/** Un mensaje de la charla, como lo devuelve el historial. */
export interface HistoryMessage {
    id: string;
    from: "user" | "bot" | "system";
    sentAt: string;
    type: string;
    text: string;
    url?: string;
    replyTo?: string;
}
/** Un mensaje que mandaste, con su id para editarlo, borrarlo o mover una ubicación en tiempo real. */
export interface SentMessage {
    id: string;
    from: "bot" | "system";
    sentAt: string;
}
/** Una respuesta que se escribe de a partes: el usuario la ve crecer, como en ChatGPT. */
export interface ReplyStream {
    readonly messageId: string;
    /** Suma texto. Se junta y se manda cada `flushMs` (por defecto 150 ms), no en cada llamada. */
    write(text: string): void;
    /** Manda lo que falte y la termina. Con `finalText`, ese reemplaza todo. */
    end(finalText?: string): Promise<void>;
    /**
     * El usuario tocó Detener: lo que se escriba de acá en más se descarta. Conviene cortar el modelo
     * para no gastar (con `chatEvents` llega además el evento `streamStopped`).
     *
     *   for await (const chunk of modelo) { if (reply.stopped) break; reply.write(chunk); }
     */
    readonly stopped: boolean;
}
export declare class LinkViaError extends Error {
    readonly status: number;
    /** El código fijo de algunos rechazos (`personalData`, `promoBlocked`…), para no leer el texto. */
    readonly code?: string | undefined;
    constructor(message: string, status: number, 
    /** El código fijo de algunos rechazos (`personalData`, `promoBlocked`…), para no leer el texto. */
    code?: string | undefined);
}
export declare const DEFAULT_API_URL = "https://app.linkvia.com.ar/api";
export declare class LinkViaBot {
    private apiKey?;
    private webhookSecret?;
    private apiUrl;
    private fetch;
    private agent?;
    constructor(opts: LinkViaBotOptions);
    /**
     * Cuenta de gestor: el mismo bot (clave, secreto y dirección), escribiendo como otro de tus
     * agentes. En un evento, el agente es `event.business.handle`: `bot.forAgent(event.business.handle)`.
     */
    forAgent(handle: string): LinkViaBot;
    /**
     * Quién abrió tu mini app (acción `webApp`). Tu página recibe `#linkvia=<token>` en la url y se lo
     * manda a tu servidor; acá se verifica con tu `webhookSecret`. Devuelve `undefined` si el token no
     * es tuyo, está cambiado o venció (10 minutos). Con cuenta de gestor exige además que sea del
     * agente de `forAgent` (o de `opts.handle`).
     */
    webAppSession(token: string | undefined, opts?: {
        handle?: string;
    }): WebAppSession | undefined;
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
    paseLink(ref: string, opts?: {
        handle?: string;
        start?: string;
        text?: string;
        expiresInSeconds?: number;
        appUrl?: string;
        ctwaClid?: string;
    }): string;
    /** Verifica la firma y devuelve el evento. Tira un error si no viene de Linkvia. */
    parseWebhook(rawBody: string, signature: string | undefined): BotEvent;
    /**
     * Un handler para `http.createServer` (o Express, que usa los mismos objetos). Verifica la
     * firma, llama a `onEvent` y contesta lo que devuelva. Linkvia espera la respuesta en menos de
     * 10 segundos: si el agente tarda más, devolvé nada y contestá después con `send` o `stream`.
     */
    handler(onEvent: (event: BotEvent) => Promise<Reply> | Reply): (req: IncomingMessage, res: ServerResponse) => Promise<void>;
    /**
     * Bot sin servidor (webhook `linkvia:sin-servidor` en el panel): pide los eventos que esperan. Si
     * no hay, Linkvia espera hasta `timeout` segundos (25 como mucho) a que llegue uno. `offset`
     * confirma lo anterior: pasá el último `updateId` + 1.
     */
    getUpdates(opts?: {
        offset?: number;
        timeout?: number;
    }): Promise<BotUpdates["updates"]>;
    /**
     * El loop de un bot sin servidor: pide los eventos, llama a `onEvent` con cada uno y manda lo que
     * devuelva a su charla (como `handler`, sin el `toast` de los botones: ese solo va por webhook).
     * Sigue hasta que se corta `signal`. Si Linkvia no responde, reintenta cada vez más espaciado.
     *
     *   const bot = new LinkViaBot({ apiKey });
     *   await bot.poll(async (event) => (isMessage(event) ? `Recibí: ${event.message.text}` : undefined));
     */
    poll(onEvent: (event: BotEvent) => Promise<Reply> | Reply, opts?: {
        signal?: AbortSignal;
        timeout?: number;
    }): Promise<void>;
    /**
     * Escribe en una conversación cuando quiera (respuesta que tardó, aviso de pedido). Si el usuario
     * no escribió en las últimas 24 horas, hay un tope de mensajes por día en ese chat (error 429).
     * Con `notice` (el id de un aviso que el usuario aceptó) no hay tope: el mensaje sale marcado como
     * ese aviso. Si el aviso no está vigente, error 400. Devuelve un mensaje por acción, salvo un texto
     * de más de 4.096 caracteres, que Linkvia manda en varias partes y devuelve una por parte.
     */
    send(conversationId: string, reply: Exclude<Reply, void | undefined | ToastReply>, opts?: {
        notice?: string;
    }): Promise<SentMessage[]>;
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
    edit(messageId: string, action: BotMessageEdit["action"]): Promise<void>;
    /**
     * Reacciona con un emoji a un mensaje del usuario de las últimas 48 horas (el id que llegó en el
     * evento), como un negocio en WhatsApp. Con "" la saca. No es un mensaje: no avisa ni cuenta para el tope.
     */
    react(messageId: string, emoji: string): Promise<void>;
    /** Borra uno de tus mensajes de las últimas 48 horas: queda "Se eliminó este mensaje". */
    delete(messageId: string): Promise<void>;
    /**
     * Sube un archivo para mandarlo después por su id, las veces que haga falta (vence a los 30 días):
     *
     *   const { id } = await bot.uploadMedia(await readFile("carta.pdf"), { contentType: "application/pdf", filename: "carta.pdf" });
     *   await bot.send(conversationId, { type: "document", mediaId: id, filename: "carta.pdf" });
     */
    uploadMedia(bytes: Uint8Array, opts: {
        contentType: string;
        filename?: string;
    }): Promise<{
        id: string;
    }>;
    /** Muestra "escribiendo…" por 15 segundos (o hasta que llegue el mensaje). */
    typing(conversationId: string): Promise<void>;
    /** Marca la charla como leída: tildes azules. */
    read(conversationId: string): Promise<void>;
    /** Los últimos mensajes de la charla, para darle contexto al agente. */
    history(conversationId: string, limit?: number): Promise<HistoryMessage[]>;
    /**
     * Empieza una respuesta de a partes. Ejemplo con un modelo que devuelve fragmentos:
     *
     *   const reply = await bot.stream(conversationId);
     *   for await (const chunk of modelo) reply.write(chunk);
     *   await reply.end();
     */
    stream(conversationId: string, opts?: {
        flushMs?: number;
    }): Promise<ReplyStream>;
    /**
     * Carga el menú de atajos del agente (de 0 a 10), reemplazando el que había. En el chat aparece un
     * botón al lado del campo de texto; al tocar un atajo llega un mensaje con
     * `message.choice: { id, title, kind: "shortcut" }`. Con una lista vacía, el botón desaparece.
     *
     *   await bot.setShortcuts([{ id: "menu", title: "Ver la carta" }, { id: "humano", title: "Hablar con alguien" }]);
     */
    setShortcuts(shortcuts: {
        id?: string;
        title: string;
        description?: string;
    }[]): Promise<void>;
    /**
     * Propone algo que tu agente aprendió de cómo contestó el equipo (#294), por ejemplo cuando te
     * devuelven la charla (evento `handback`) y leés con `history` qué contestó la persona. Queda
     * esperando a que el dueño lo apruebe, lo corrija o lo descarte en el panel. Sin datos de personas:
     * con un mail, un teléfono o un documento, Linkvia lo rechaza (400, `code: "personalData"`).
     *
     *   await bot.proposeLearning("Los sábados cerramos a las 15");
     */
    proposeLearning(text: string): Promise<Learning>;
    /** Lo que el dueño aprobó (y quizás corrigió), para sumarlo a las instrucciones de tu agente. */
    learnings(): Promise<Learning[]>;
    private call;
}
/** Algo que aprendió tu agente: `pending` mientras espera al dueño, `approved` cuando lo aprobó. */
export interface Learning {
    id: string;
    text: string;
    status: "pending" | "approved";
    approvedAt?: string;
}
/** Si el evento es un mensaje del usuario (lo más común). */
export declare function isMessage(event: BotEvent): event is BotInboundEvent;
