/**
 * Firma de los eventos que Linkvia envía al webhook del bot.
 *
 * Encabezado: `linkvia-signature: t=<segundos unix>,v1=<hex>`, donde
 * `v1 = HMAC-SHA256(webhookSecret, "<t>.<cuerpo crudo>")`. El bot recalcula la
 * firma con su `webhookSecret` y rechaza el evento si no coincide o si `t` es
 * demasiado viejo (evita que alguien reenvíe un evento capturado).
 *
 * Usa `node:crypto`, por eso vive aparte de `index.ts`: importalo como
 * `@linkvia/bot-contract/signature`.
 */
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
export const SIGNATURE_HEADER = "linkvia-signature";
/** Tolerancia por defecto entre el `t` firmado y el reloj del bot. */
export const DEFAULT_TOLERANCE_SECONDS = 300;
export function signPayload(secret, body, timestamp = Math.floor(Date.now() / 1000)) {
    return `t=${timestamp},v1=${hmac(secret, timestamp, body)}`;
}
export function verifySignature(secret, body, header, opts = {}) {
    if (!header)
        return false;
    const parts = Object.fromEntries(header.split(",").map((p) => p.trim().split("=", 2)));
    const timestamp = Number(parts.t);
    const given = parts.v1;
    if (!Number.isInteger(timestamp) || !given)
        return false;
    const now = opts.now ?? Math.floor(Date.now() / 1000);
    if (Math.abs(now - timestamp) > (opts.toleranceSeconds ?? DEFAULT_TOLERANCE_SECONDS))
        return false;
    const expected = Buffer.from(hmac(secret, timestamp, body), "hex");
    const received = Buffer.from(given, "hex");
    return expected.length === received.length && timingSafeEqual(expected, received);
}
function hmac(secret, timestamp, body) {
    return createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex");
}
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
export const STANDARD_WEBHOOK_HEADERS = { id: "webhook-id", timestamp: "webhook-timestamp", signature: "webhook-signature" };
export function signStandardWebhook(secret, id, body, timestamp = Math.floor(Date.now() / 1000)) {
    return `v1,${standardHmac(secret, id, timestamp, body).toString("base64")}`;
}
/**
 * El secreto del webhook escrito como lo piden las librerías de Standard Webhooks (`whsec_` + base64
 * común): `new Webhook(standardWebhookSecret(process.env.LINKVIA_WEBHOOK_SECRET))`.
 */
export function standardWebhookSecret(secret) {
    return `whsec_${standardKey(secret).toString("base64")}`;
}
/** Verifica los encabezados de Standard Webhooks (lo mismo que hacen las librerías). */
export function verifyStandardWebhook(secret, body, headers, opts = {}) {
    const timestamp = Number(headers.timestamp);
    if (!headers.id || !headers.signature || !Number.isInteger(timestamp))
        return false;
    const now = opts.now ?? Math.floor(Date.now() / 1000);
    if (Math.abs(now - timestamp) > (opts.toleranceSeconds ?? DEFAULT_TOLERANCE_SECONDS))
        return false;
    const expected = standardHmac(secret, headers.id, timestamp, body);
    // Puede venir más de una firma separada por espacios (cuando se rota la clave): alcanza con una.
    return headers.signature.split(" ").some((part) => {
        const [version, given] = part.split(",", 2);
        if (version !== "v1" || !given)
            return false;
        const received = Buffer.from(given, "base64");
        return received.length === expected.length && timingSafeEqual(received, expected);
    });
}
function standardKey(secret) {
    return Buffer.from(secret.replace(/^whsec_/, ""), "base64url");
}
function standardHmac(secret, id, timestamp, body) {
    return createHmac("sha256", standardKey(secret)).update(`${id}.${timestamp}.${body}`).digest();
}
/** Cuánto vale el token de una mini app (acción `webApp`). */
export const WEB_APP_TOKEN_SECONDS = 600;
const WEB_APP_PREFIX = "lvwa1";
/**
 * Token de una mini app: `lvwa1.<datos en base64url>.<firma en base64url>`, donde la firma es
 * `HMAC-SHA256(webhookSecret, "linkvia/webapp/v1.<datos>")`. Linkvia lo agrega a la url como
 * `#linkvia=<token>`; tu página lo manda a tu servidor y ahí se verifica (nunca en el navegador:
 * el `webhookSecret` no sale de tu servidor).
 */
export function signWebAppToken(secret, session, now = Math.floor(Date.now() / 1000)) {
    const full = { ...session, iat: now, exp: now + WEB_APP_TOKEN_SECONDS, jti: randomBytes(12).toString("base64url") };
    const data = Buffer.from(JSON.stringify(full)).toString("base64url");
    return `${WEB_APP_PREFIX}.${data}.${webAppHmac(secret, data).toString("base64url")}`;
}
/**
 * Devuelve quién abrió la mini app, o `undefined` si el token no es tuyo, está cambiado o venció.
 * Con `handle` exige además que sea de ese agente (hace falta si varios agentes comparten secreto).
 */
export function verifyWebAppToken(secret, token, opts = {}) {
    if (!secret || typeof token !== "string" || token.length > 4000)
        return undefined;
    const [prefix, data, signature, ...extra] = token.split(".");
    // Base64url sin relleno, tal cual lo arma Linkvia: un token tiene una sola forma de escribirse.
    if (prefix !== WEB_APP_PREFIX || !data || !signature || extra.length || !/^[A-Za-z0-9_-]+$/.test(data) || !/^[A-Za-z0-9_-]{43}$/.test(signature))
        return undefined;
    const expected = webAppHmac(secret, data);
    const received = Buffer.from(signature, "base64url");
    if (expected.length !== received.length || !timingSafeEqual(expected, received))
        return undefined;
    try {
        const s = JSON.parse(Buffer.from(data, "base64url").toString("utf8"));
        const texts = [s.handle, s.userId, s.conversationId, s.messageId, s.jti];
        if (!texts.every((t) => typeof t === "string" && t) || !Number.isSafeInteger(s.iat) || !Number.isSafeInteger(s.exp))
            return undefined;
        if ((opts.now ?? Math.floor(Date.now() / 1000)) > s.exp)
            return undefined;
        if (opts.handle !== undefined && opts.handle.replace(/^@/, "").toLowerCase() !== s.handle.toLowerCase())
            return undefined;
        return { handle: s.handle, userId: s.userId, conversationId: s.conversationId, messageId: s.messageId, iat: s.iat, exp: s.exp, jti: s.jti };
    }
    catch {
        return undefined;
    }
}
function webAppHmac(secret, data) {
    return createHmac("sha256", secret).update(`linkvia/webapp/v1.${data}`).digest();
}
/** Lo más que puede durar un pase: 7 días. */
export const PASE_MAX_SECONDS = 7 * 86_400;
/** Lo que dura un pase si no decís otra cosa: una hora. */
export const PASE_DEFAULT_SECONDS = 3_600;
/** Tolerancia con el reloj del servidor del negocio al mirar la duración máxima. */
const PASE_CLOCK_SKEW_SECONDS = 300;
/** Lo que acepta `ref` en un pase: un id tuyo sin espacios, como `data-ref`. */
export const PASE_REF_RE = /^[A-Za-z0-9_.:/-]{1,100}$/;
/**
 * Lo que acepta `ctwaClid` en un pase: el id del clic en un anuncio de Meta que lleva a WhatsApp
 * (`referral.ctwa_clid`), tal como te llegó.
 */
export const PASE_CTWA_CLID_RE = /^[A-Za-z0-9_-]{1,300}$/;
const PASE_PREFIX = "lvp1";
/**
 * Pase firmado: lo arma TU servidor para que alguien entre a Linkvia ya reconocido (un link, un QR,
 * el widget de tu web, o el link que tu bot de WhatsApp manda para seguir la charla en Linkvia).
 * Es `lvp1.<datos en base64url>.<firma en base64url>`, con la firma
 * `HMAC-SHA256(webhookSecret, "linkvia/pase/v1.<datos>")`. Linkvia lo verifica con tu secreto y te
 * manda `start.signed.ref` solo si es tuyo y no venció. Nunca lo armes en el navegador: el
 * `webhookSecret` no sale de tu servidor.
 */
export function signPase(secret, pase, now = Math.floor(Date.now() / 1000)) {
    const handle = pase.handle.replace(/^@/, "").toLowerCase();
    if (!PASE_REF_RE.test(pase.ref))
        throw new Error("ref lleva letras, números y - _ . : /, hasta 100");
    if (pase.ctwaClid !== undefined && !PASE_CTWA_CLID_RE.test(pase.ctwaClid))
        throw new Error("ctwaClid lleva letras, números, - y _, hasta 300");
    const seconds = pase.expiresInSeconds ?? PASE_DEFAULT_SECONDS;
    if (!Number.isInteger(seconds) || seconds < 60 || seconds > PASE_MAX_SECONDS)
        throw new Error("expiresInSeconds va de 60 segundos a 7 días");
    const body = { handle, ref: pase.ref, exp: now + seconds, ...(pase.ctwaClid !== undefined && { ctwaClid: pase.ctwaClid }) };
    const data = Buffer.from(JSON.stringify(body)).toString("base64url");
    return `${PASE_PREFIX}.${data}.${paseHmac(secret, data).toString("base64url")}`;
}
/**
 * Lo que acepta Linkvia como pase en un link (sin verificar la firma): para filtrar antes. Hasta 800
 * en los datos, para que entre un `ctwaClid` largo.
 */
export const PASE_RE = /^lvp1\.[A-Za-z0-9_-]{10,800}\.[A-Za-z0-9_-]{43}$/;
/**
 * Verifica un pase con el secreto del negocio. `expired` si la firma es buena pero venció (o dice
 * durar más de 7 días); `invalid` si no es de este agente o está cambiado.
 */
export function readPase(secret, token, opts) {
    const invalid = { error: "invalid" };
    if (!secret || typeof token !== "string" || !PASE_RE.test(token))
        return invalid;
    const [, data, signature] = token.split(".");
    const expected = paseHmac(secret, data);
    const received = Buffer.from(signature, "base64url");
    if (expected.length !== received.length || !timingSafeEqual(expected, received))
        return invalid;
    let p;
    try {
        p = JSON.parse(Buffer.from(data, "base64url").toString("utf8"));
    }
    catch {
        return invalid;
    }
    if (typeof p !== "object" || p === null || typeof p.handle !== "string" || typeof p.ref !== "string" || !PASE_REF_RE.test(p.ref) || !Number.isSafeInteger(p.exp))
        return invalid;
    if (p.ctwaClid !== undefined && (typeof p.ctwaClid !== "string" || !PASE_CTWA_CLID_RE.test(p.ctwaClid)))
        return invalid;
    if (p.handle.toLowerCase() !== opts.handle.replace(/^@/, "").toLowerCase())
        return invalid;
    const now = opts.now ?? Math.floor(Date.now() / 1000);
    if (now > p.exp || p.exp - now > PASE_MAX_SECONDS + PASE_CLOCK_SKEW_SECONDS)
        return { error: "expired" };
    return { pase: { handle: p.handle.toLowerCase(), ref: p.ref, exp: p.exp, ...(p.ctwaClid !== undefined && { ctwaClid: p.ctwaClid }) } };
}
function paseHmac(secret, data) {
    return createHmac("sha256", secret).update(`linkvia/pase/v1.${data}`).digest();
}
