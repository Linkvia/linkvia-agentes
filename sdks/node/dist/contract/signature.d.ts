export declare const SIGNATURE_HEADER = "linkvia-signature";
/** Tolerancia por defecto entre el `t` firmado y el reloj del bot. */
export declare const DEFAULT_TOLERANCE_SECONDS = 300;
export declare function signPayload(secret: string, body: string, timestamp?: number): string;
export declare function verifySignature(secret: string, body: string, header: string | undefined, opts?: {
    toleranceSeconds?: number;
    now?: number;
}): boolean;
/**
 * La misma firma, además, con la especificación Standard Webhooks (https://www.standardwebhooks.com/),
 * para verificar con las librerías que ya existen (`standardwebhooks` en npm y PyPI, Svix y otras).
 * Va en tres encabezados más, al lado de `linkvia-signature`, que sigue igual:
 *
 * - `webhook-id`: el `eventId` del evento (el mismo en el reintento).
 * - `webhook-timestamp`: segundos unix.
 * - `webhook-signature`: `v1,<base64 de HMAC-SHA256(clave, "<id>.<timestamp>.<cuerpo crudo>")>`.
 *
 * La clave son los bytes del secreto después de `whsec_`, leídos como base64url (así lo arma
 * Linkvia). Las librerías esperan base64 común: pasales `standardWebhookSecret(secreto)`.
 */
export declare const STANDARD_WEBHOOK_HEADERS: {
    readonly id: "webhook-id";
    readonly timestamp: "webhook-timestamp";
    readonly signature: "webhook-signature";
};
export declare function signStandardWebhook(secret: string, id: string, body: string, timestamp?: number): string;
/**
 * El secreto del webhook escrito como lo piden las librerías de Standard Webhooks (`whsec_` + base64
 * común): `new Webhook(standardWebhookSecret(process.env.LINKVIA_WEBHOOK_SECRET))`.
 */
export declare function standardWebhookSecret(secret: string): string;
/** Verifica los encabezados de Standard Webhooks (lo mismo que hacen las librerías). */
export declare function verifyStandardWebhook(secret: string, body: string, headers: {
    id?: string;
    timestamp?: string;
    signature?: string;
}, opts?: {
    toleranceSeconds?: number;
    now?: number;
}): boolean;
/** Cuánto vale el token de una mini app (acción `webApp`). */
export declare const WEB_APP_TOKEN_SECONDS = 600;
/** Lo que dice el token de una mini app: quién la abrió y desde qué charla. Nunca el teléfono. */
export interface WebAppSession {
    /** El @ del negocio. */
    handle: string;
    /** El seudónimo de la persona: el mismo `user.id` de los eventos. */
    userId: string;
    conversationId: string;
    /** El mensaje `webApp` que se tocó. */
    messageId: string;
    /** Cuándo se abrió y cuándo vence, en segundos unix. */
    iat: number;
    exp: number;
    /** Distinto en cada apertura: guardalo hasta `exp` si querés que el token valga una sola vez. */
    jti: string;
}
/**
 * Token de una mini app: `lvwa1.<datos en base64url>.<firma en base64url>`, donde la firma es
 * `HMAC-SHA256(webhookSecret, "linkvia/webapp/v1.<datos>")`. Linkvia lo agrega a la url como
 * `#linkvia=<token>`; tu página lo manda a tu servidor y ahí se verifica (nunca en el navegador:
 * el `webhookSecret` no sale de tu servidor).
 */
export declare function signWebAppToken(secret: string, session: Omit<WebAppSession, "iat" | "exp" | "jti">, now?: number): string;
/**
 * Devuelve quién abrió la mini app, o `undefined` si el token no es tuyo, está cambiado o venció.
 * Con `handle` exige además que sea de ese agente (hace falta si varios agentes comparten secreto).
 */
export declare function verifyWebAppToken(secret: string, token: string | undefined, opts?: {
    now?: number;
    handle?: string;
}): WebAppSession | undefined;
/** Lo más que puede durar un pase: 7 días. */
export declare const PASE_MAX_SECONDS: number;
/** Lo que dura un pase si no decís otra cosa: una hora. */
export declare const PASE_DEFAULT_SECONDS = 3600;
/** Lo que acepta `ref` en un pase: un id tuyo sin espacios, como `data-ref`. */
export declare const PASE_REF_RE: RegExp;
/**
 * Lo que acepta `ctwaClid` en un pase: el id del clic en un anuncio de Meta que lleva a WhatsApp
 * (`referral.ctwa_clid`), tal como te llegó.
 */
export declare const PASE_CTWA_CLID_RE: RegExp;
/** Lo que dice un pase: de qué agente es, quién es la persona para tu sistema y hasta cuándo vale. */
export interface Pase {
    /** El @ del negocio, sin @. */
    handle: string;
    /** Tu id para esa persona o esa charla (el cliente de tu sistema, la charla de WhatsApp). */
    ref: string;
    /** Hasta cuándo vale, en segundos unix. */
    exp: number;
    /**
     * El `ctwa_clid` del anuncio de Meta por el que la persona llegó a tu WhatsApp, si lo pusiste:
     * vuelve a tu bot con el pase para que sigas midiendo las ventas de ese anuncio.
     */
    ctwaClid?: string;
}
/**
 * Pase firmado: lo arma TU servidor para que alguien entre a Linkvia ya reconocido (un link, un QR,
 * el widget de tu web, o el link que tu bot de WhatsApp manda para seguir la charla en Linkvia).
 * Es `lvp1.<datos en base64url>.<firma en base64url>`, con la firma
 * `HMAC-SHA256(webhookSecret, "linkvia/pase/v1.<datos>")`. Linkvia lo verifica con tu secreto y te
 * manda `start.signed.ref` solo si es tuyo y no venció. Nunca lo armes en el navegador: el
 * `webhookSecret` no sale de tu servidor.
 */
export declare function signPase(secret: string, pase: {
    handle: string;
    ref: string;
    expiresInSeconds?: number;
    ctwaClid?: string;
}, now?: number): string;
/**
 * Lo que acepta Linkvia como pase en un link (sin verificar la firma): para filtrar antes. Hasta 800
 * en los datos, para que entre un `ctwaClid` largo.
 */
export declare const PASE_RE: RegExp;
/**
 * Verifica un pase con el secreto del negocio. `expired` si la firma es buena pero venció (o dice
 * durar más de 7 días); `invalid` si no es de este agente o está cambiado.
 */
export declare function readPase(secret: string, token: string, opts: {
    handle: string;
    now?: number;
}): {
    pase: Pase;
} | {
    error: "expired" | "invalid";
};
