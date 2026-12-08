/**
 * Contrato de API entre Linkvia y el bot de cada negocio ("bring your own agent").
 *
 * Linkvia envía cada mensaje del usuario al webhook del bot con un `BotInboundEvent`
 * y espera como respuesta un `BotResponse`. El bot nunca recibe datos de otros
 * negocios ni datos personales para los que el usuario no dio consentimiento.
 *
 * Cada envío lleva el encabezado `linkvia-signature` (ver `./signature.ts`) para que
 * el bot compruebe que el evento viene de Linkvia.
 *
 * Además de responder en el momento, el bot puede mandar mensajes después (por
 * ejemplo, cuando una persona del negocio toma la conversación) con un
 * `BotOutboundMessage` a `POST /bot/v0/messages`, autenticado con la clave de API
 * del negocio.
 *
 * Versión 0: borrador para discutir. Cualquier cambio que rompa compatibilidad
 * sube `CONTRACT_VERSION`.
 */
export const CONTRACT_VERSION = "0";
/** Tipos de dato personal que un negocio puede pedir. Cada uno se consiente por separado. */
export const DATA_TYPES = ["name", "phone", "email", "address", "orderHistory"];
/**
 * Datos sensibles según la Ley 25.326 que un agente puede pedir solo si el negocio lo declaró y el
 * usuario aceptó antes del primer mensaje (#84): salud, religión, opinión política o afiliación sindical.
 */
export const SENSITIVE_DATA_TYPES = ["health", "religion", "politics", "union"];
/**
 * En qué está un pedido (acción `order`). Lo dice el bot: Linkvia no cobra ni comprueba el pago.
 * `pending` es "falta pagar" (se ve el botón Pagar si hay `payUrl`); los demás no lo muestran.
 */
export const ORDER_STATUSES = ["pending", "paid", "preparing", "onTheWay", "delivered", "cancelled"];
/** Las monedas de un pedido. */
export const ORDER_CURRENCIES = ["ARS", "USD"];
/** Hasta cuántos renglones tiene un pedido, y el total más grande que se acepta. */
export const ORDER_MAX_ITEMS = 30;
export const ORDER_MAX_TOTAL = 999_999_999;
/** Hasta cuántas opciones tiene una encuesta (como en WhatsApp). */
export const POLL_MAX_OPTIONS = 12;
/** Hasta cuántos caracteres tiene el nombre del anunciante en `sponsored.by`. */
export const SPONSORED_BY_MAX = 60;
/** Lo más que dura un audio del bot: 15 minutos, como los de la persona. */
export const MAX_BOT_AUDIO_MS = 15 * 60 * 1000;
/** Lo más que dura una ubicación en tiempo real, en minutos (8 horas, como en WhatsApp). */
export const MAX_LIVE_MINUTES = 480;
/** Los tipos de mensaje que el bot puede editar, y a los que puede pasar al editar. */
export const EDITABLE_TYPES = ["text", "buttons", "list", "link", "copyCode"];
/** Validación mínima en tiempo de ejecución de una respuesta del bot. */
export function parseBotResponse(value) {
    if (typeof value !== "object" || value === null) {
        throw new BotContractError("La respuesta del bot no es un objeto");
    }
    const v = value;
    if (v.contractVersion !== CONTRACT_VERSION) {
        throw new BotContractError(`Versión de contrato no soportada: ${String(v.contractVersion)}`);
    }
    if (!Array.isArray(v.actions)) {
        throw new BotContractError("Falta el campo actions");
    }
    if (v.actions.length > MAX_ACTIONS) {
        throw new BotContractError(`Hasta ${MAX_ACTIONS} acciones por envío (llegaron ${v.actions.length})`);
    }
    const actions = v.actions.map(parseAction).flatMap(splitLongText);
    // live: 0 solo sirve al editar (termina una ubicación en tiempo real); al mandar, es un error.
    if (actions.some((a) => a.type === "location" && a.live === 0)) {
        throw new BotContractError(`live va de 1 a ${MAX_LIVE_MINUTES} minutos al mandar una ubicación; 0 solo sirve al editarla, para terminarla`);
    }
    const toast = typeof v.toast === "string" && v.toast.trim() ? { toast: v.toast.trim().slice(0, 200) } : {};
    return { contractVersion: CONTRACT_VERSION, actions, ...toast };
}
/**
 * Topes por envío (#373). Como en WhatsApp, un mensaje de texto tiene hasta 4.096 caracteres: si el
 * bot manda uno más largo, no se rechaza, se corta en varios mensajes seguidos (por párrafo, renglón o
 * palabra). Un texto de más de `MAX_TEXT_PARTS` mensajes sí se rechaza, igual que un envío de más de
 * `MAX_ACTIONS` acciones. Los botones (3) y las opciones de una lista (10) ya tenían su tope.
 */
export const MAX_TEXT_LENGTH = 4096;
export const MAX_TEXT_PARTS = 10;
export const MAX_ACTIONS = 50;
/** Corta un texto largo en partes de hasta `max` caracteres, buscando un corte natural. */
export function splitText(text, max = MAX_TEXT_LENGTH) {
    if (!Number.isInteger(max) || max < 16)
        throw new RangeError("max tiene que ser un entero de 16 o más");
    // Se deja lugar para cerrar y volver a abrir un bloque ``` que quede cortado.
    max -= 6;
    const parts = [];
    let rest = text;
    while (rest.length > max) {
        const window = rest.slice(0, max);
        let cut = -1;
        for (const sep of ["\n\n", "\n", ". ", " "]) {
            const at = window.lastIndexOf(sep);
            // Un corte demasiado al principio dejaría una parte casi vacía: mejor cortar más adelante.
            if (at >= max / 2) {
                cut = at + sep.length;
                break;
            }
        }
        if (cut === -1) {
            cut = max;
            // No partir un emoji ni otro carácter de dos mitades (par sustituto).
            const code = rest.charCodeAt(cut - 1);
            if (code >= 0xd800 && code <= 0xdbff)
                cut -= 1;
        }
        const part = rest.slice(0, cut).trimEnd();
        if (part.trim())
            parts.push(part);
        // Solo los saltos de línea del corte: los espacios del principio pueden ser sangría.
        rest = rest.slice(cut).replace(/^\n+/, "");
    }
    if (rest.trim())
        parts.push(rest);
    // Un bloque monoespaciado (```) que quedó abierto se cierra en esa parte y se vuelve a abrir en la siguiente.
    let open = false;
    return parts.map((part) => {
        const fixed = open ? "```" + part : part;
        open = ((fixed.match(/```/g) ?? []).length % 2 === 1);
        return open ? fixed + "```" : fixed;
    });
}
function splitLongText(action) {
    if (action.type !== "text" || action.text.length <= MAX_TEXT_LENGTH)
        return [action];
    const parts = splitText(action.text);
    if (parts.length === 0)
        throw new BotContractError("La acción text necesita un texto");
    if (parts.length > MAX_TEXT_PARTS) {
        throw new BotContractError(`El texto es muy largo: hasta ${MAX_TEXT_PARTS * MAX_TEXT_LENGTH} caracteres por acción (se manda en mensajes de ${MAX_TEXT_LENGTH})`);
    }
    // Una publicidad es un solo mensaje por envío (#87): no se corta.
    if (action.sponsored)
        throw new BotContractError(`Un texto con sponsored tiene hasta ${MAX_TEXT_LENGTH} caracteres (es un solo mensaje)`);
    return parts.map((text) => ({ type: "text", text }));
}
/** Validación de una edición de un mensaje del bot. */
export function parseBotMessageEdit(value) {
    if (typeof value !== "object" || value === null)
        throw new BotContractError("La edición no es un objeto");
    const v = value;
    if (v.contractVersion !== CONTRACT_VERSION) {
        throw new BotContractError(`Versión de contrato no soportada: ${String(v.contractVersion)}`);
    }
    const action = parseAction(v.action);
    // Una edición cambia un solo mensaje: no se puede cortar en varios.
    if (action.type === "text" && action.text.length > MAX_TEXT_LENGTH) {
        throw new BotContractError(`Al editar, el texto tiene hasta ${MAX_TEXT_LENGTH} caracteres (es un solo mensaje)`);
    }
    if (!EDITABLE_TYPES.includes(action.type) && action.type !== "location" && action.type !== "order") {
        throw new BotContractError(`Se edita con texto, botones, lista, link o código (o una location, para mover una ubicación en tiempo real, o un order, para actualizar un pedido), no con ${action.type}`);
    }
    // La marca de publicidad (#87) no se cambia editando: un mensaje común no se vuelve publicidad ni al revés.
    if (action.sponsored)
        throw new BotContractError("La edición no lleva sponsored: la marca de publicidad queda la del mensaje original");
    return { contractVersion: CONTRACT_VERSION, action: action };
}
/** Validación de un mensaje que el bot manda por su cuenta. */
export function parseBotOutboundMessage(value) {
    const { actions } = parseBotResponse(value);
    const conversationId = value.conversationId;
    if (typeof conversationId !== "string" || conversationId.length === 0) {
        throw new BotContractError("Falta el campo conversationId");
    }
    if (actions.length === 0)
        throw new BotContractError("El mensaje no tiene acciones");
    const notice = value.notice;
    if (notice !== undefined && !isNoticeId(notice))
        throw new BotContractError("notice tiene que ser el id de un aviso (letras, números, -, _ o .)");
    return { contractVersion: CONTRACT_VERSION, conversationId, actions, ...(typeof notice === "string" && { notice }) };
}
/** Cuánto vale un aviso con permiso si el bot no dice otra cosa, y el máximo. */
export const NOTICE_DEFAULT_DAYS = 30;
export const NOTICE_MAX_DAYS = 90;
function isNoticeId(v) {
    return typeof v === "string" && /^[A-Za-z0-9._-]{1,64}$/.test(v);
}
function parseAction(raw) {
    if (typeof raw !== "object" || raw === null) {
        throw new BotContractError("Acción inválida");
    }
    const a = raw;
    const action = parseActionBody(a);
    if (a.sponsored === undefined)
        return action;
    const by = typeof a.sponsored === "object" && a.sponsored !== null ? a.sponsored.by : undefined;
    if (typeof by !== "string" || !by.trim())
        throw new BotContractError("sponsored necesita el nombre del anunciante en by");
    if (/[\p{Cc}\p{Cf}]/u.test(by))
        throw new BotContractError("sponsored.by tiene caracteres que no se ven");
    return { ...action, sponsored: { by: by.trim().slice(0, SPONSORED_BY_MAX) } };
}
function parseActionBody(a) {
    switch (a.type) {
        case "text":
            if (typeof a.text !== "string" || a.text.length === 0) {
                throw new BotContractError("La acción text necesita un texto");
            }
            return { type: "text", text: a.text };
        case "catalog":
            if (!Array.isArray(a.items))
                throw new BotContractError("La acción catalog necesita items");
            return { type: "catalog", items: a.items };
        case "requestConsent": {
            const dataTypes = a.dataTypes;
            if (!Array.isArray(dataTypes) ||
                dataTypes.length === 0 ||
                !dataTypes.every((d) => DATA_TYPES.includes(d))) {
                throw new BotContractError("requestConsent necesita tipos de dato válidos");
            }
            if (typeof a.purpose !== "string" || a.purpose.length === 0) {
                throw new BotContractError("requestConsent necesita un propósito");
            }
            return { type: "requestConsent", dataTypes: dataTypes, purpose: a.purpose };
        }
        case "handoff": {
            // `team` nunca frena el pase: antes de existir se ignoraba, y una IA puede mandar "Ventas" en vez de "ventas".
            const team = teamId(a.team);
            return { type: "handoff", reason: typeof a.reason === "string" ? a.reason : undefined, ...(team && { team }) };
        }
        case "notice": {
            if (!isNoticeId(a.id))
                throw new BotContractError("La acción notice necesita un id (letras, números, -, _ o .; hasta 64)");
            if (typeof a.title !== "string" || !a.title.trim() || a.title.trim().length > 80) {
                throw new BotContractError("La acción notice necesita un título de hasta 80 caracteres");
            }
            if (a.text !== undefined && (typeof a.text !== "string" || a.text.length > 1000)) {
                throw new BotContractError("El texto de la acción notice tiene que ser un texto de hasta 1000 caracteres");
            }
            if (a.days !== undefined && (typeof a.days !== "number" || !Number.isInteger(a.days) || a.days < 1 || a.days > NOTICE_MAX_DAYS)) {
                throw new BotContractError(`days tiene que ser un entero de 1 a ${NOTICE_MAX_DAYS}`);
            }
            return {
                type: "notice",
                id: a.id,
                title: a.title.trim(),
                ...(typeof a.text === "string" && a.text.trim() && { text: a.text.trim() }),
                ...(typeof a.days === "number" && { days: a.days }),
            };
        }
        case "location": {
            const { latitude, longitude } = a;
            if (!isCoordinate(latitude, 90) || !isCoordinate(longitude, 180)) {
                throw new BotContractError("La acción location necesita latitude y longitude válidas");
            }
            const text = (key) => typeof a[key] === "string" && a[key].trim() ? { [key]: a[key].trim().slice(0, 200) } : {};
            if (a.live !== undefined && !(Number.isInteger(a.live) && a.live >= 0 && a.live <= MAX_LIVE_MINUTES)) {
                throw new BotContractError(`live son los minutos de la ubicación en tiempo real: de 1 a ${MAX_LIVE_MINUTES} (0, al editar, la termina)`);
            }
            return { type: "location", latitude, longitude, ...text("name"), ...text("address"), ...(a.live !== undefined && { live: a.live }) };
        }
        case "image":
        case "document":
        case "audio":
        case "video": {
            const source = mediaSource(a);
            if (a.type === "audio") {
                if (a.durationMs !== undefined && !(Number.isInteger(a.durationMs) && a.durationMs > 0 && a.durationMs <= MAX_BOT_AUDIO_MS)) {
                    throw new BotContractError("durationMs es la duración del audio en milisegundos, hasta 15 minutos");
                }
                return { type: "audio", ...source, ...(a.durationMs !== undefined && { durationMs: a.durationMs }) };
            }
            const caption = typeof a.caption === "string" && a.caption.trim() ? { caption: a.caption.trim() } : {};
            if (a.type === "image")
                return { type: "image", ...source, ...caption };
            if (a.type === "video")
                return { type: "video", ...source, ...caption };
            if (typeof a.filename !== "string" || !a.filename.trim()) {
                throw new BotContractError("La acción document necesita un filename");
            }
            return { type: "document", ...source, filename: a.filename.trim().slice(0, 120), ...caption };
        }
        case "buttons": {
            const buttons = replyButtons(a.buttons, 1, 3, "buttons");
            return { type: "buttons", ...interactiveText(a, "buttons"), buttons };
        }
        case "list": {
            if (!Array.isArray(a.sections) || a.sections.length === 0)
                throw new BotContractError("La acción list necesita sections");
            const sections = a.sections.map((raw) => {
                const sec = (raw ?? {});
                if (!Array.isArray(sec.rows) || sec.rows.length === 0)
                    throw new BotContractError("Cada sección de la lista necesita rows");
                const rows = sec.rows.map((r) => {
                    const row = (r ?? {});
                    return { id: optionId(row.id, "list"), title: required(row.title, 24, "Cada opción de la lista necesita un title"), ...optional(row, "description", 72) };
                });
                return { ...optional(sec, "title", 24), rows };
            });
            const ids = sections.flatMap((sec) => sec.rows.map((r) => r.id));
            if (ids.length > 10)
                throw new BotContractError("La lista puede tener hasta 10 opciones");
            if (new Set(ids).size !== ids.length)
                throw new BotContractError("Las opciones de la lista necesitan ids distintos");
            return { type: "list", ...interactiveText(a, "list"), button: required(a.button, 24, "La acción list necesita el texto del button"), sections };
        }
        case "link":
            return {
                type: "link",
                ...interactiveText(a, "link"),
                ...linkButton(a.label, a.url, "link"),
            };
        case "webApp":
            if (!isHttpsUrl(a.url) || a.url.includes("#")) {
                throw new BotContractError("La acción webApp necesita una url https completa, sin # (hasta 2000 caracteres, sin usuario ni clave)");
            }
            {
                // Un dominio con nombre: ni una IP ni un equipo de la red de quien la abre.
                const host = new URL(a.url).hostname;
                if (host.length > 100 || host.endsWith(".") || host.startsWith("[") || /^[\d.]+$/.test(host) || /(^|\.)(localhost|local|internal|lan|home)$/i.test(host)) {
                    throw new BotContractError("La url de webApp necesita un dominio público (hasta 100 caracteres), no una IP ni un nombre de red local");
                }
            }
            return {
                type: "webApp",
                text: required(a.text, 1024, "La acción webApp necesita un text"),
                label: plain(required(a.label, 24, "La acción webApp necesita un label"), "La acción webApp necesita un label"),
                url: new URL(a.url).href,
            };
        case "copyCode":
            return {
                type: "copyCode",
                text: required(a.text, 1024, "La acción copyCode necesita un text"),
                code: required(a.code, 64, "La acción copyCode necesita un code"),
            };
        case "requestLocation":
            return { type: "requestLocation", text: required(a.text, 1024, "La acción requestLocation necesita un text") };
        case "poll": {
            if (!Array.isArray(a.options) || a.options.length < 2 || a.options.length > POLL_MAX_OPTIONS) {
                throw new BotContractError(`La acción poll lleva de 2 a ${POLL_MAX_OPTIONS} options`);
            }
            const options = a.options.map((raw) => {
                const o = (raw ?? {});
                return { id: optionId(o.id, "poll"), title: required(o.title, 100, "Cada opción de la encuesta necesita un title") };
            });
            if (new Set(options.map((o) => o.id)).size !== options.length)
                throw new BotContractError("Las opciones de la encuesta necesitan ids distintos");
            if (a.multiple !== undefined && typeof a.multiple !== "boolean")
                throw new BotContractError("multiple es true o false");
            return { type: "poll", question: required(a.question, 255, "La acción poll necesita una question"), options, ...(a.multiple === true && { multiple: true }) };
        }
        case "order": {
            if (!Array.isArray(a.items) || a.items.length === 0 || a.items.length > ORDER_MAX_ITEMS) {
                throw new BotContractError(`La acción order lleva de 1 a ${ORDER_MAX_ITEMS} items`);
            }
            const items = a.items.map((raw) => {
                const i = (raw ?? {});
                if (i.quantity !== undefined && (typeof i.quantity !== "number" || !Number.isInteger(i.quantity) || i.quantity < 1 || i.quantity > 999)) {
                    throw new BotContractError("quantity es un número entero de 1 a 999");
                }
                return {
                    title: plain(required(i.title, 100, "Cada renglón del pedido necesita un title"), "Cada renglón del pedido necesita un title"),
                    ...(typeof i.quantity === "number" && i.quantity > 1 && { quantity: i.quantity }),
                    ...(i.amount !== undefined && { amount: money(i.amount, "amount") }),
                };
            });
            if (a.currency !== undefined && !ORDER_CURRENCIES.includes(a.currency)) {
                throw new BotContractError(`currency es una de: ${ORDER_CURRENCIES.join(", ")}`);
            }
            if (a.status !== undefined && !ORDER_STATUSES.includes(a.status)) {
                throw new BotContractError(`status es uno de: ${ORDER_STATUSES.join(", ")}`);
            }
            if (a.payUrl !== undefined && !isHttpsUrl(a.payUrl)) {
                throw new BotContractError("payUrl tiene que ser una url https completa (hasta 2000 caracteres, sin usuario ni clave)");
            }
            for (const key of ["reference", "title", "note"]) {
                if (a[key] !== undefined && typeof a[key] !== "string")
                    throw new BotContractError(`${key} es un texto (entre comillas)`);
            }
            const total = money(a.total, "total");
            if (a.payUrl !== undefined && total === 0)
                throw new BotContractError("Un pedido con payUrl necesita un total mayor a 0");
            return {
                type: "order",
                items,
                total,
                ...(a.currency === "USD" && { currency: "USD" }),
                ...(typeof a.status === "string" && a.status !== "pending" && { status: a.status }),
                ...plainOptional(a, "reference", 40),
                ...plainOptional(a, "title", 60),
                ...plainOptional(a, "note", 300),
                ...(typeof a.payUrl === "string" && { payUrl: new URL(a.payUrl).href }),
            };
        }
        case "carousel": {
            if (!Array.isArray(a.cards) || a.cards.length === 0 || a.cards.length > 10) {
                throw new BotContractError("La acción carousel necesita de 1 a 10 cards");
            }
            const cards = a.cards.map((raw) => {
                const card = (raw ?? {});
                const imageUrl = card.imageUrl === undefined ? undefined : safeHttpsUrl(card.imageUrl, MAX_FILE_URL);
                if (card.imageUrl !== undefined && !imageUrl) {
                    throw new BotContractError("La foto de una tarjeta necesita una url https completa, sin usuario ni clave");
                }
                if (card.buttons !== undefined && card.link !== undefined) {
                    throw new BotContractError("Una tarjeta lleva botones o un link, no los dos");
                }
                const link = card.link;
                return {
                    title: required(card.title, 60, "Cada tarjeta necesita un title"),
                    ...optional(card, "description", 160),
                    ...(imageUrl && { imageUrl }),
                    ...(card.buttons !== undefined && { buttons: replyButtons(card.buttons, 1, 2, "carousel") }),
                    ...(link && { link: linkButton(link.label, link.url, "carousel") }),
                };
            });
            const ids = cards.flatMap((c) => c.buttons?.map((b) => b.id) ?? []);
            if (new Set(ids).size !== ids.length)
                throw new BotContractError("Los botones del carrusel necesitan ids distintos");
            return { type: "carousel", ...optional(a, "text", 1024), cards };
        }
        default:
            throw new BotContractError(`Tipo de acción desconocido: ${String(a.type)}`);
    }
}
/** Un importe: un número de 0 a `ORDER_MAX_TOTAL`, con hasta 2 decimales. */
function money(value, field) {
    if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > ORDER_MAX_TOTAL) {
        throw new BotContractError(`${field} es un número de 0 a ${ORDER_MAX_TOTAL}`);
    }
    if (Math.abs(value * 100 - Math.round(value * 100)) > 1e-6)
        throw new BotContractError(`${field} lleva hasta 2 decimales`);
    return Math.round(value * 100) / 100;
}
/**
 * Una url https que se puede revisar entera: sin usuario ni clave (`https://banco@otro.example`),
 * sin espacios y sin los caracteres que cortan un link (`<`, `>`, comillas dobles, barra invertida).
 * Así el link que revisa Linkvia es el mismo que abre el navegador.
 */
export function isHttpsUrl(value) {
    if (typeof value !== "string" || value.length > 2000 || !/^https:\/\/[^\s<>"\\\u0000-\u001f\u007f]+$/i.test(value))
        return false;
    try {
        const url = new URL(value);
        return url.protocol === "https:" && !url.username && !url.password && url.hostname.includes(".");
    }
    catch {
        return false;
    }
}
/** Los links firmados de archivos (S3, Drive) pueden ser largos. */
const MAX_FILE_URL = 8000;
/** Un archivo subido con `POST /bot/v0/media`: el id que devolvió (letras, números y `-`). */
const MEDIA_ID = /^[A-Za-z0-9-]{8,64}$/;
/** El `url` o el `mediaId` de una foto, video, audio o documento: uno de los dos. */
function mediaSource(a) {
    if (a.mediaId !== undefined) {
        if (a.url !== undefined)
            throw new BotContractError(`La acción ${String(a.type)} lleva url o mediaId, no los dos`);
        if (typeof a.mediaId !== "string" || !MEDIA_ID.test(a.mediaId)) {
            throw new BotContractError("mediaId es el id que devolvió POST /bot/v0/media");
        }
        return { mediaId: a.mediaId };
    }
    const url = safeHttpsUrl(a.url, MAX_FILE_URL);
    if (!url)
        throw new BotContractError(`La acción ${String(a.type)} necesita una url https completa, sin usuario ni clave (o el mediaId de un archivo subido)`);
    return { url };
}
/**
 * Los links y archivos que manda el bot (#200): https, con un dominio, sin usuario ni clave
 * (`https://banco.example"@estafa.example` se ve como un dominio y abre otro) y sin caracteres de
 * control. Devuelve la url normalizada (espacios, comillas y `<` `>` codificados), así lo que
 * revisa el control de links es exactamente lo que abre el navegador. Si no sirve, `undefined`.
 */
export function safeHttpsUrl(value, max) {
    // Un salto de línea al final (bots con IA que no recortan) no es una trampa: se saca.
    if (typeof value !== "string")
        return undefined;
    const raw = value.trim();
    if (raw.length > max || !/^https:\/\//i.test(raw) || /[\u0000-\u001f\u007f]/.test(raw))
        return undefined;
    try {
        const url = new URL(raw);
        if (url.protocol !== "https:" || url.username || url.password)
            return undefined;
        // Un dominio con nombre: ni `intranet` ni una IP.
        if (!url.hostname.includes(".") || /^[\d.]+$/.test(url.hostname) || url.hostname.startsWith("["))
            return undefined;
        return url.href.length <= max ? url.href : undefined;
    }
    catch {
        return undefined;
    }
}
/** Saca los caracteres invisibles que dan vuelta o esconden el texto (control y dirección). */
function plain(value, error) {
    const clean = value.replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, "").trim();
    if (!clean)
        throw new BotContractError(error);
    return clean;
}
function plainOptional(obj, key, max) {
    const v = optional(obj, key, max)[key];
    const clean = v?.replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, "").trim();
    return clean ? { [key]: clean } : {};
}
/** Un texto obligatorio, sin espacios de más y cortado al largo máximo. */
function required(value, max, error) {
    if (typeof value !== "string" || !value.trim())
        throw new BotContractError(error);
    return value.trim().slice(0, max);
}
/** Un texto opcional: si viene vacío no se incluye. */
function optional(obj, key, max) {
    const v = obj[key];
    return typeof v === "string" && v.trim() ? { [key]: v.trim().slice(0, max) } : {};
}
function optionId(value, action) {
    if (typeof value !== "string" || !value.trim() || value.length > 200) {
        throw new BotContractError(`Cada opción de ${action} necesita un id (hasta 200 caracteres)`);
    }
    return value;
}
function interactiveText(a, action) {
    return {
        text: required(a.text, 1024, `La acción ${action} necesita un text`),
        ...optional(a, "header", 60),
        ...optional(a, "footer", 60),
    };
}
function replyButtons(raw, min, max, action) {
    if (!Array.isArray(raw) || raw.length < min || raw.length > max) {
        throw new BotContractError(`La acción ${action} lleva de ${min} a ${max} botones`);
    }
    const buttons = raw.map((r) => {
        const b = (r ?? {});
        if (b.style !== undefined && b.style !== "primary" && b.style !== "danger") {
            throw new BotContractError(`El style de un botón es "primary" o "danger"`);
        }
        return {
            id: optionId(b.id, action),
            title: required(b.title, 24, `Cada botón de ${action} necesita un title`),
            ...(b.silent === true && { silent: true }),
            ...(b.style !== undefined && { style: b.style }),
            ...(b.disabled === true && { disabled: true }),
        };
    });
    if (new Set(buttons.map((b) => b.id)).size !== buttons.length) {
        throw new BotContractError(`Los botones de ${action} necesitan ids distintos`);
    }
    return buttons;
}
function linkButton(label, url, action) {
    const safe = safeHttpsUrl(url, 2000);
    if (!safe)
        throw new BotContractError(`El link de ${action} necesita una url https completa (hasta 2000 caracteres, sin usuario ni clave)`);
    return { label: required(label, 24, `El link de ${action} necesita un label`), url: safe };
}
/** Una latitud (hasta 90) o longitud (hasta 180) en grados. */
export function isCoordinate(value, max) {
    return typeof value === "number" && Number.isFinite(value) && Math.abs(value) <= max;
}
export class BotContractError extends Error {
    name = "BotContractError";
}
/**
 * El área de un `handoff`, como id ("Atención al público" → "atencion-al-publico"). Lo que no se
 * puede leer como id se descarta: la charla pasa a una persona igual, sin área.
 */
function teamId(value) {
    if (typeof value !== "string" || value.length > 200)
        return undefined;
    const id = value
        .normalize("NFD")
        .replace(/[̀-ͯ]/g, "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 32)
        .replace(/-+$/, "");
    return id || undefined;
}
