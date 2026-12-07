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
