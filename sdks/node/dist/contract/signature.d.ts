export declare const SIGNATURE_HEADER = "linkvia-signature";
/** Tolerancia por defecto entre el `t` firmado y el reloj del bot. */
export declare const DEFAULT_TOLERANCE_SECONDS = 300;
export declare function signPayload(secret: string, body: string, timestamp?: number): string;
export declare function verifySignature(secret: string, body: string, header: string | undefined, opts?: {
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
