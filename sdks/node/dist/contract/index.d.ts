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
export declare const CONTRACT_VERSION: "0";
/** Tipos de dato personal que un negocio puede pedir. Cada uno se consiente por separado. */
export declare const DATA_TYPES: readonly ["name", "phone", "email", "address", "orderHistory"];
export type DataType = (typeof DATA_TYPES)[number];
/** Canal por el que llegó el mensaje. El widget embebible queda para fase 2. */
export type Channel = "app" | "widget";
/**
 * Datos sensibles según la Ley 25.326 que un agente puede pedir solo si el negocio lo declaró y el
 * usuario aceptó antes del primer mensaje (#84): salud, religión, opinión política o afiliación sindical.
 */
export declare const SENSITIVE_DATA_TYPES: readonly ["health", "religion", "politics", "union"];
export type SensitiveDataType = (typeof SENSITIVE_DATA_TYPES)[number];
/**
 * Desde dónde escribió la persona. Hoy solo el widget de la web del negocio (`docs/widget.md`):
 * `page` es la página donde está pegado, sin lo que va después de `?` ni `#` (ahí suele haber
 * datos personales o de campañas), y `ref` es lo que el negocio puso en `data-ref`, por ejemplo
 * el id de un anuncio. Lo informa el navegador de la persona, así que alguien lo puede falsear:
 * sirve para dar contexto, no para dar permisos, precios especiales ni datos de otra persona.
 */
export interface BotMessageSource {
    type: "widget";
    page?: string;
    ref?: string;
}
/** Cómo entró la persona a un agente privado. */
export interface BotMembership {
    via: "link" | "list";
    link?: string;
    reference?: string;
}
/** Lo que Linkvia envía al webhook del bot. */
export interface BotInboundEvent {
    contractVersion: typeof CONTRACT_VERSION;
    type: "message";
    eventId: string;
    /**
     * El bot estaba caído cuando el usuario lo mandó: llega más tarde, en orden, con el mismo
     * `eventId` del primer intento. `message.sentAt` dice cuándo lo escribió el usuario.
     */
    redelivered?: boolean;
    business: {
        handle: string;
    };
    conversation: {
        id: string;
        channel: Channel;
    };
    /**
     * Identificador del usuario estable para este negocio (seudónimo): dos negocios ven ids distintos
     * para la misma persona. El teléfono viene aparte, en `user.phone`.
     */
    user: {
        id: string;
        /**
         * El celular con el que la persona entró a Linkvia, en formato E.164 (`+5493511234567`), ya
         * verificado. Viene siempre, como en WhatsApp, salvo con los invitados del widget (no tienen).
         * Es el mismo para todos los negocios: sirve para reconocer a un cliente que ya tenés cargado.
         */
        phone?: string;
        /**
         * Solo incluye los datos que el usuario consintió compartir con este negocio y
         * que tiene cargados en su perfil. `orderHistory` es un JSON (texto) con los últimos 10 pedidos
         * (acción `order`) que este bot le mandó en los últimos 12 meses, el más nuevo primero; `"[]"` si no hay.
         */
        sharedData: Partial<Record<DataType, string>>;
        /**
         * Solo en agentes privados: cómo entró la persona. `link` es el nombre interno del link de
         * invitación; `reference` es lo que el negocio cargó para ese celular en su lista (por ejemplo,
         * el número de socio). La persona lo vio antes de tocar Unirme. No viene en agentes públicos.
         */
        membership?: BotMembership;
        /**
         * La persona tocó "Ocultar publicidad de este agente" (#87): Linkvia descarta las acciones con
         * `sponsored` para ella, así que no gastes en mandárselas. No viene si no lo pidió.
         */
        adsOptOut?: true;
        /**
         * La persona apagó "Recibir mensajes automáticos" de tu negocio: lo que mandes por tu cuenta
         * (`POST /bot/v0/messages`) cuando no te escribió en las últimas 24 horas se rechaza, salvo los
         * avisos que aceptó (`notice`). Contestarle cuando te escribe anda como siempre. No viene si no lo apagó.
         */
        autoMessagesOff?: true;
        /**
         * Solo en agentes que declararon pedir datos sensibles (#84): el consentimiento expreso que dio
         * la persona antes del primer mensaje, con el tipo de dato y cuándo (ISO 8601). Si no está,
         * no le pidas ese dato.
         */
        consents?: {
            sensitive?: {
                type: SensitiveDataType;
                acceptedAt: string;
            };
        };
        /**
         * La persona chatea desde el widget de la web del negocio sin cuenta de Linkvia (invitado). No
         * puede compartir datos (no hay teléfono ni perfil), mandar archivos ni aceptar avisos: si los
         * pedís, le aparece que entre con su celular. Si entra, la charla sigue con el mismo
         * `conversation.id` y `user.id` pasa a ser el de su cuenta (sin `guest`). No viene si no es invitado.
         */
        guest?: true;
    };
    message: {
        id: string;
        /**
         * Lo que escribió el usuario. Si mandó una foto, es el comentario de la foto, o "📷 Foto" si no
         * escribió nada. Un GIF sin comentario llega como "🎞️ GIF", o "🎞️ GIF: <qué muestra>" si se sabe.
         */
        text: string;
        sentAt: string;
        /** El usuario lo reenvió desde otro chat (por ejemplo, la dirección que le pasó otro negocio). */
        forwarded?: boolean;
        /**
         * Si el usuario mandó una foto. `url` se descarga sin clave: está firmada y vence a las 48 horas,
         * así que conviene no publicarla. Después se pide otra con el historial o con la clave de API.
         */
        image?: {
            url: string;
            mimeType: string;
            width: number;
            height: number;
            /**
             * Si es un GIF: `url` es su primer cuadro en JPG (lo abre cualquier bot o modelo) y acá viene
             * el GIF animado, que se descarga igual. Un GIF viejo o mandado sin cuadro llega como antes,
             * con `mimeType: "image/gif"` en `url` y sin este campo.
             */
            gif?: {
                url: string;
                mimeType: string;
                width: number;
                height: number;
            };
            /** De un GIF del buscador: qué muestra, en pocas palabras (por ejemplo, "perro saludando"). */
            description?: string;
        };
        /**
         * Si el usuario mandó un mensaje de voz (`text` viene "🎤 Mensaje de voz"). Se descarga igual que las fotos.
         * `durationMs` puede venir en 0 si no se conoce (por ejemplo, un audio de otro bot que el usuario reenvió).
         */
        audio?: {
            url: string;
            mimeType: string;
            durationMs: number;
        };
        /**
         * Si el usuario mandó un video (`text` viene con el comentario o "🎥 Video"). Se descarga igual que las fotos.
         * `width`, `height` y `durationMs` pueden venir en 0 si no se conocen (por ejemplo, un video de otro bot reenviado).
         */
        video?: {
            url: string;
            mimeType: string;
            width: number;
            height: number;
            durationMs: number;
        };
        /** Si el usuario compartió su ubicación (`text` viene "📍 Ubicación"), por ejemplo para el delivery. */
        location?: {
            latitude: number;
            longitude: number;
            name?: string;
            address?: string;
        };
        /**
         * Si el usuario mandó o reenvió un archivo: PDF, Word, Excel, PowerPoint, OpenOffice o texto
         * (`text` es su comentario o "📄 nombre.pdf"). Se descarga igual que las fotos.
         */
        document?: {
            url: string;
            mimeType: string;
            filename: string;
        };
        /** Si el usuario respondió citando un mensaje anterior de la charla, cuál era (como en WhatsApp). */
        replyTo?: {
            id: string;
            from: "user" | "bot";
            text: string;
        };
        /**
         * Si el usuario tocó un botón o eligió una opción de una lista o un carrusel del bot: el `id`
         * que el bot le puso a la opción y su texto. `text` es ese mismo texto y `replyTo` es el
         * mensaje con los botones. Si tocó un atajo del menú del agente (`PUT /business/shortcuts`),
         * llega igual pero sin `replyTo` y con `kind: "shortcut"`.
         */
        choice?: {
            id: string;
            title: string;
            /** De qué salió la opción: botones, una lista, un carrusel o el menú de atajos del agente. */
            kind?: "buttons" | "list" | "carousel" | "shortcut";
        };
        /** Si escribió desde el widget de la web del negocio: en qué página y qué anuncio o producto (ver `BotMessageSource`). */
        source?: BotMessageSource;
    };
}
/**
 * Evento de prueba. Linkvia lo envía cuando el negocio pide probar la conexión.
 * El bot responde con un `BotResponse` cualquiera (lo normal es `actions: []`).
 */
export interface BotPingEvent {
    contractVersion: typeof CONTRACT_VERSION;
    type: "ping";
    eventId: string;
    business: {
        handle: string;
    };
}
/**
 * El usuario contestó un `requestConsent` del bot. Llega en cuanto toca Compartir o
 * No compartir, así el bot puede seguir sin esperar a que el usuario vuelva a
 * escribir. `user.sharedData` ya incluye los datos recién compartidos.
 *
 * Es de mejor esfuerzo: si el bot falla o no lo reconoce, Linkvia no se lo muestra
 * al usuario ni lo cuenta como falla. Un bot que no lo usa puede responder
 * `actions: []`.
 */
export interface BotConsentEvent {
    contractVersion: typeof CONTRACT_VERSION;
    type: "consent";
    eventId: string;
    business: {
        handle: string;
    };
    conversation: {
        id: string;
        channel: Channel;
    };
    user: BotInboundEvent["user"];
    consent: {
        /** Tipos de dato que el usuario aceptó compartir. */
        granted: DataType[];
        /** Tipos de dato que el usuario no quiso compartir. */
        declined: DataType[];
        /**
         * Tipos de dato que el usuario dejó de compartir desde "Mis datos". El bot no
         * debería seguir usando lo que tenga guardado de esos datos.
         */
        revoked?: DataType[];
        /** El propósito que el bot indicó al pedirlos. */
        purpose: string;
    };
}
/**
 * El usuario reaccionó con un emoji a un mensaje de la charla, como en WhatsApp. `emoji`
 * viene vacío si sacó la reacción. Es de mejor esfuerzo, como `consent`: lo que el bot
 * responda se muestra en el chat, y si falla no pasa nada.
 */
export interface BotReactionEvent {
    contractVersion: typeof CONTRACT_VERSION;
    type: "reaction";
    eventId: string;
    business: {
        handle: string;
    };
    conversation: {
        id: string;
        channel: Channel;
    };
    user: BotInboundEvent["user"];
    reaction: {
        /** El mensaje al que reaccionó: uno del bot o uno propio. */
        messageId: string;
        emoji: string;
    };
}
/**
 * El usuario abrió el chat con un link de campaña (`/@negocio?start=qr-mesa5`) o tocó
 * **Empezar** en el chat vacío, como el `/start` de Telegram. Sirve para que el bot salude
 * solo y sepa de dónde vino la persona. Llega solo si el negocio lo activó en el panel.
 *
 * Es de mejor esfuerzo, como `consent`: lo que el bot responda se muestra en el chat, y si
 * falla no se cuenta como caída.
 */
export interface BotStartEvent {
    contractVersion: typeof CONTRACT_VERSION;
    type: "start";
    eventId: string;
    business: {
        handle: string;
    };
    conversation: {
        id: string;
        channel: Channel;
    };
    user: BotInboundEvent["user"];
    start: {
        /** Lo que vino en `?start=`: letras, números, `-` y `_`, hasta 64. Vacío si tocó Empezar. */
        payload: string;
        /** El usuario no tenía al negocio en sus chats: es la primera vez que le habla. */
        firstTime: boolean;
        /**
         * Entró con un pase que firmó tu servidor (`?pase=` en el link o `data-pase` en el widget): el
         * `ref` que pusiste y hasta cuándo valía. Solo viene si la firma es tuya y no venció: ahí podés
         * asociar este `user.id` con tu cliente o con su charla de WhatsApp. `ctwaClid` viene si lo
         * pusiste en el pase: el id del clic en el anuncio de Meta, para seguir midiendo ese anuncio.
         */
        signed?: {
            ref: string;
            expiresAt: string;
            ctwaClid?: string;
        };
        /**
         * Vino un pase pero no sirvió: `expired` (venció), `invalid` (no es tuyo o está cambiado) o
         * `used` (ya lo abrió otra persona: cada pase es de quien lo abre primero).
         */
        signedError?: "expired" | "invalid" | "used";
    };
}
/**
 * Una persona del negocio atendió la charla desde el panel y se la devolvió al bot. Mientras la
 * atendía, los mensajes del usuario no le llegaron al bot: para ponerse al día puede leer la
 * charla con `GET /bot/v0/conversations/:id/messages`. Llega solo si el negocio lo activó en el panel.
 *
 * Es de mejor esfuerzo, como `start`: lo que el bot responda se muestra en el chat, y si falla
 * no se cuenta como caída.
 */
export interface BotHandbackEvent {
    contractVersion: typeof CONTRACT_VERSION;
    type: "handback";
    eventId: string;
    business: {
        handle: string;
    };
    conversation: {
        id: string;
        channel: Channel;
    };
    user: BotInboundEvent["user"];
    handback: {
        /** El nombre con el que atendió la persona. */
        agentName: string;
        /** Desde cuándo la atendía (ISO 8601). */
        since: string;
    };
}
/**
 * Un pedido tuyo (acción `order`) sigue en "falta pagar" y conviene retomarlo: vos decidís si le
 * escribís al cliente y qué le decís, con lo que sabés de la charla (por ejemplo, ofrecerle otra forma
 * de pago o preguntarle si le quedó alguna duda). Si no hace falta, respondé sin acciones.
 *
 * - `reason: "unpaid"`: pasaron 30 minutos sin que el pedido cambie de estado. Llega una sola vez por
 *   pedido, y no si una persona del equipo está atendiendo la charla o el cliente escribió hace poco.
 * - `reason: "staff"`: una persona del equipo tocó **Retomar** en el tablero de pedidos de Atención
 *   (`agentName` dice quién).
 *
 * Llega solo si el negocio lo activó en el panel (`orderEvents`). Es de mejor esfuerzo, como
 * `handback`: lo que el bot responda se muestra en el chat, y si falla no se cuenta como caída.
 */
export interface BotOrderFollowUpEvent {
    contractVersion: typeof CONTRACT_VERSION;
    type: "orderFollowUp";
    eventId: string;
    business: {
        handle: string;
    };
    conversation: {
        id: string;
        channel: Channel;
    };
    user: BotInboundEvent["user"];
    order: {
        /** El id del mensaje del pedido: con él lo editás (`PATCH /bot/v0/messages/:id`). */
        messageId: string;
        reference?: string;
        total: number;
        currency: OrderCurrency;
        status: OrderStatus;
        /** Cuándo lo mandaste y desde cuándo está en este estado (ISO 8601). */
        sentAt: string;
        statusAt: string;
    };
    followUp: {
        reason: "unpaid" | "staff";
        /** Quién tocó Retomar, si fue una persona del equipo. */
        agentName?: string;
    };
}
/**
 * El usuario agregó al negocio a sus chats, lo sacó, lo bloqueó o lo desbloqueó (como el
 * `my_chat_member` de Telegram). Con `removed` o `blocked` conviene dejar de escribirle: con
 * `blocked`, `POST /bot/v0/messages` ya no llega. Llega solo si el negocio activó `chatEvents` en el
 * panel. `user` trae solo el id: sin datos personales, aunque los haya compartido.
 *
 * Es de mejor esfuerzo: lo que el bot responda no se muestra y, si falla, no cuenta como caída.
 */
export interface BotContactEvent {
    contractVersion: typeof CONTRACT_VERSION;
    type: "contact";
    eventId: string;
    business: {
        handle: string;
    };
    /** La charla, si ya habían hablado. */
    conversation?: {
        id: string;
        channel: Channel;
    };
    user: {
        id: string;
    };
    contact: {
        status: "added" | "removed" | "blocked" | "unblocked";
    };
}
/**
 * El usuario vació el chat ("Vaciar chat"). Si el agente guarda memoria de la charla, es el momento
 * de borrarla: el usuario ya no ve esos mensajes. Llega solo con `chatEvents`, de mejor esfuerzo y
 * sin mostrar lo que el bot responda.
 */
export interface BotClearedEvent {
    contractVersion: typeof CONTRACT_VERSION;
    type: "cleared";
    eventId: string;
    business: {
        handle: string;
    };
    conversation: {
        id: string;
        channel: Channel;
    };
    user: {
        id: string;
    };
}
/**
 * El usuario tocó Detener en una respuesta que el bot escribía de a partes (`/bot/v0/stream`). La
 * respuesta queda con el texto que tenía y lo que el bot siga mandando a ese `messageId` se descarta
 * (sin error, para no romper bots que no lo conocen): conviene cortar el modelo para no gastar.
 * Llega solo con `chatEvents`, de mejor esfuerzo y sin mostrar lo que el bot responda.
 */
export interface BotStreamStoppedEvent {
    contractVersion: typeof CONTRACT_VERSION;
    type: "streamStopped";
    eventId: string;
    business: {
        handle: string;
    };
    conversation: {
        id: string;
        channel: Channel;
    };
    user: {
        id: string;
    };
    stream: {
        messageId: string;
        /** El texto con el que quedó la respuesta. */
        text: string;
    };
}
/**
 * El usuario editó un mensaje de texto suyo (hasta 15 minutos después de mandarlo, como en
 * WhatsApp): en el chat se ve con "Editado". Si el agente ya contestó, puede usar el texto nuevo
 * (por ejemplo, corregir la dirección de un pedido). Llega solo con `chatEvents`, de mejor esfuerzo
 * y sin mostrar lo que el bot responda. No llega en el formato de WhatsApp.
 */
export interface BotEditedEvent {
    contractVersion: typeof CONTRACT_VERSION;
    type: "edited";
    eventId: string;
    business: {
        handle: string;
    };
    conversation: {
        id: string;
        channel: Channel;
    };
    user: {
        id: string;
    };
    edited: {
        /** El mensaje del usuario, con el mismo id que llegó en su `message`. */
        messageId: string;
        /** El texto nuevo, completo. */
        text: string;
        /** Cuándo lo editó (ISO 8601). */
        editedAt: string;
    };
}
/**
 * El usuario tocó un botón `silent`: no se escribió nada en el chat. El bot puede contestar con
 * `toast` (un aviso breve que ve el usuario, como "Agregado ✓"), con acciones (se muestran en el
 * chat) y editar el mensaje con `PATCH /bot/v0/messages/:id`. Es de mejor esfuerzo: si el bot falla,
 * el usuario ve "No se pudo, probá de nuevo" y no cuenta como caída.
 */
export interface BotButtonTapEvent {
    contractVersion: typeof CONTRACT_VERSION;
    type: "buttonTap";
    eventId: string;
    business: {
        handle: string;
    };
    conversation: {
        id: string;
        channel: Channel;
    };
    user: BotInboundEvent["user"];
    buttonTap: {
        /** El mensaje del bot que tiene el botón. */
        messageId: string;
        id: string;
        title: string;
    };
}
/**
 * El usuario votó en una encuesta del bot (acción `poll`), o cambió o sacó su voto. `selected` trae
 * todas las opciones que tiene marcadas ahora (vacío: sacó el voto). No escribe nada en el chat. El
 * bot puede contestar con acciones, que se muestran en el chat. Solo en el contrato de Linkvia.
 */
export interface BotPollVoteEvent {
    contractVersion: typeof CONTRACT_VERSION;
    type: "pollVote";
    eventId: string;
    business: {
        handle: string;
    };
    conversation: {
        id: string;
        channel: Channel;
    };
    user: BotInboundEvent["user"];
    pollVote: {
        /** El mensaje del bot con la encuesta. */
        messageId: string;
        question: string;
        selected: PollOption[];
    };
}
/**
 * Al usuario le llegaron (o leyó) mensajes del bot (#54): los tildes, pero para el bot. `delivered`
 * cuando su app los trajo; `read` cuando abrió el chat. Llega solo si el negocio activa
 * `statusEvents`, de mejor esfuerzo y sin mostrar lo que el bot responda. Trae solo `user: { id }`.
 * En el formato de WhatsApp van como `statuses`, igual que los manda Meta.
 */
export interface BotStatusEvent {
    contractVersion: typeof CONTRACT_VERSION;
    type: "status";
    eventId: string;
    business: {
        handle: string;
    };
    conversation: {
        id: string;
        channel: Channel;
    };
    user: {
        id: string;
    };
    status: {
        /** Los mensajes del bot que cambiaron de estado, del más viejo al más nuevo. */
        messageIds: string[];
        status: "delivered" | "read";
        /** Cuándo (ISO 8601). */
        at: string;
    };
}
/**
 * El usuario contestó un aviso que el bot le ofreció (acción `notice`, #53): lo aceptó con un toque,
 * dijo que no, o lo canceló después desde la info del contacto. Con `accepted`, el bot puede
 * escribirle con `notice: "<id>"` en `POST /bot/v0/messages` sin que cuente para el tope de mensajes
 * a quien no escribió, hasta que venza o el usuario lo cancele. Llega en cuanto toca, y lo que el
 * bot responda se muestra ("Listo, te aviso cuando salga"). Es de mejor esfuerzo.
 */
export interface BotNoticeEvent {
    contractVersion: typeof CONTRACT_VERSION;
    type: "notice";
    eventId: string;
    business: {
        handle: string;
    };
    conversation: {
        id: string;
        channel: Channel;
    };
    user: BotInboundEvent["user"];
    notice: {
        /** El `id` que el bot le puso al ofrecerlo. */
        id: string;
        title: string;
        status: "accepted" | "declined" | "cancelled";
        /** Con `accepted`: hasta cuándo vale (ISO 8601). */
        expiresAt?: string;
    };
}
/**
 * El usuario borró sus datos con este agente desde la info del contacto (#84, Ley 25.326): Linkvia
 * borró la charla con sus mensajes y archivos, y dejó de compartirle los datos del perfil. El bot
 * tiene que borrar lo que guardó de ese `user.id`. Llega siempre (no hay que activarlo), de mejor
 * esfuerzo y sin mostrar lo que el bot responda. Trae solo `user: { id }`; `conversations` son las
 * charlas que se borraron (la de la app y, si la hubo, la del widget; esos ids no vuelven a usarse).
 * No llega un `consent` con `revoked` por cada dato: este evento lo reemplaza.
 */
export interface BotDataDeletionEvent {
    contractVersion: typeof CONTRACT_VERSION;
    type: "dataDeletion";
    eventId: string;
    business: {
        handle: string;
    };
    conversations: {
        id: string;
        channel: Channel;
    }[];
    user: {
        id: string;
    };
}
/**
 * Lo que pasó con una difusión del negocio, para seguirla desde su sistema (un CRM, una planilla):
 * `delivered` cuando la app del usuario la trajo, `read` cuando abrió el chat, `replied` la primera
 * vez que contestó después de recibirla, `optedOut` si tocó "No recibir más" (u `optedIn` si las
 * volvió a activar desde la info del contacto). Llega solo si el negocio activa `broadcastEvents`,
 * de mejor esfuerzo y sin mostrar lo que el bot responda. Trae solo `user: { id }` (el seudónimo de
 * siempre). `broadcast.id` es el que devolvió `POST /business/broadcast`; en `optedOut` y `optedIn`
 * es el de la última difusión que recibió, y no viene si nunca recibió una. Solo con el contrato de
 * Linkvia (en el formato de WhatsApp no llega).
 */
export interface BotBroadcastEvent {
    contractVersion: typeof CONTRACT_VERSION;
    type: "broadcast";
    eventId: string;
    business: {
        handle: string;
    };
    conversation: {
        id: string;
        channel: Channel;
    };
    user: {
        id: string;
    };
    broadcast: {
        id?: string;
        status: "delivered" | "read" | "replied" | "optedOut" | "optedIn";
        /** Cuándo (ISO 8601). */
        at: string;
    };
}
/** Todo lo que puede llegar al webhook del bot. */
export type BotEvent = BotBroadcastEvent | BotDataDeletionEvent | BotStatusEvent | BotNoticeEvent | BotButtonTapEvent | BotPollVoteEvent | BotInboundEvent | BotPingEvent | BotConsentEvent | BotReactionEvent | BotStartEvent | BotHandbackEvent | BotOrderFollowUpEvent | BotContactEvent | BotClearedEvent | BotStreamStoppedEvent | BotEditedEvent;
export interface CatalogItem {
    id: string;
    title: string;
    description?: string;
    /** Precio en centavos de la moneda indicada. */
    priceCents?: number;
    currency?: string;
    imageUrl?: string;
}
/** Un botón de respuesta rápida. El `id` vuelve en `message.choice` cuando el usuario lo toca. */
export interface ReplyButton {
    id: string;
    /** Lo que dice el botón, hasta 24 caracteres. */
    title: string;
    /**
     * No escribe nada en el chat (como los botones `callback` de Telegram): el bot recibe el evento
     * `buttonTap` y puede contestar con un `toast` (un aviso breve) y editar el mensaje, por ejemplo
     * un carrito con + y −. Solo en el contrato de Linkvia.
     */
    silent?: boolean;
    /** El color del botón: `primary` (verde) o `danger` (rojo). Sin esto, el de siempre. */
    style?: "primary" | "danger";
    /** Se ve gris y no se puede tocar (por ejemplo, "Sin stock"). */
    disabled?: boolean;
}
/** Una opción de una encuesta. El `id` vuelve en el evento `pollVote`. */
export interface PollOption {
    id: string;
    /** Hasta 100 caracteres. */
    title: string;
}
/**
 * En qué está un pedido (acción `order`). Lo dice el bot: Linkvia no cobra ni comprueba el pago.
 * `pending` es "falta pagar" (se ve el botón Pagar si hay `payUrl`); los demás no lo muestran.
 */
export declare const ORDER_STATUSES: readonly ["pending", "paid", "preparing", "onTheWay", "delivered", "cancelled"];
export type OrderStatus = (typeof ORDER_STATUSES)[number];
/** Las monedas de un pedido. */
export declare const ORDER_CURRENCIES: readonly ["ARS", "USD"];
export type OrderCurrency = (typeof ORDER_CURRENCIES)[number];
/** Un renglón de un pedido. */
export interface OrderItem {
    /** Hasta 100 caracteres. */
    title: string;
    /** Cuántos, de 1 a 999. Sin esto es 1. */
    quantity?: number;
    /** El importe del renglón (por todas las unidades), con hasta 2 decimales. Opcional. */
    amount?: number;
}
/** Hasta cuántos renglones tiene un pedido, y el total más grande que se acepta. */
export declare const ORDER_MAX_ITEMS = 30;
export declare const ORDER_MAX_TOTAL = 999999999;
/** Hasta cuántas opciones tiene una encuesta (como en WhatsApp). */
export declare const POLL_MAX_OPTIONS = 12;
/** Una opción de una lista. */
export interface ListRow {
    id: string;
    /** Hasta 24 caracteres. */
    title: string;
    /** Una línea debajo, hasta 72 caracteres. */
    description?: string;
}
export interface ListSection {
    /** El título de la sección, como "Pizzas" o "Bebidas". */
    title?: string;
    rows: ListRow[];
}
/** Una tarjeta del carrusel: foto opcional, título, descripción y sus botones o un link. */
export interface CarouselCard {
    title: string;
    description?: string;
    /** JPG, PNG, WebP o GIF, https y público. Linkvia la descarga como las fotos; si no puede, la tarjeta va sin foto. */
    imageUrl?: string;
    /** Hasta 2 botones de respuesta rápida. */
    buttons?: ReplyButton[];
    /** O un botón que abre una página. */
    link?: {
        label: string;
        url: string;
    };
}
/** Lo que tienen en común los mensajes con botones: el texto, y arriba y abajo un título y una nota. */
interface InteractiveText {
    /** El texto del mensaje, hasta 1024 caracteres. */
    text: string;
    /** Un título en negrita arriba, hasta 60 caracteres. */
    header?: string;
    /** Una nota gris abajo, hasta 60 caracteres. */
    footer?: string;
}
/** Hasta cuántos caracteres tiene el nombre del anunciante en `sponsored.by`. */
export declare const SPONSORED_BY_MAX = 60;
/**
 * Publicidad marcada (#87): cualquier acción puede ser un mensaje de publicidad de otro negocio
 * (por ejemplo, las ofertas del súper en un agente de lista de compras). La app la muestra con la
 * etiqueta "Publicidad · {by}" arriba del mensaje. Como máximo 1 por persona, por agente y por
 * semana: si te pasás, `POST /bot/v0/messages` responde 429 y, en la respuesta a un evento, esa
 * acción se descarta y queda en las estadísticas del panel. Si la persona pidió no ver publicidad
 * de tu agente (`user.adsOptOut`), se descarta también. Mandar publicidad sin marcarla va contra
 * las Reglas de contenido.
 */
export interface Sponsored {
    /** El anunciante, como lo ve el usuario: "Súper El Barrio". Hasta 60 caracteres. */
    by: string;
}
/**
 * De dónde sale el archivo de una foto, video, audio o documento: un link (`url`, https y público:
 * Linkvia lo baja y lo guarda) o un archivo que el bot ya subió con `POST /bot/v0/media`
 * (`mediaId`, vale 30 días y se puede usar muchas veces). Uno de los dos, no los dos.
 */
export type BotMediaSource = {
    url: string;
    mediaId?: undefined;
} | {
    mediaId: string;
    url?: undefined;
};
/** Acciones que el bot puede devolver en una respuesta. Cualquiera puede llevar `sponsored`. */
export type BotAction = BotActionBody & {
    sponsored?: Sponsored;
};
type BotActionBody = {
    type: "text";
    text: string;
} | {
    type: "catalog";
    items: CatalogItem[];
} | {
    type: "requestConsent";
    dataTypes: DataType[];
    /** Para qué se usan los datos. Se muestra al usuario y se guarda con el consentimiento. */
    purpose: string;
}
/**
 * Pide una persona del negocio: la charla queda esperando en Atención. `team` (opcional) es el id
 * de un área del negocio (como `ventas` o `cocina`, las carga el negocio en el panel): la charla
 * va marcada para esa área y el reparto automático se la da primero a alguien de ahí. Lo decide
 * el bot según lo que se habla, nunca con un menú. Un `team` que el negocio no tiene se ignora.
 */
 | {
    type: "handoff";
    reason?: string;
    team?: string;
}
/**
 * Ofrece un aviso con permiso (#53): "¿Te aviso cuando salga tu pedido?". El usuario lo acepta con
 * un toque y el bot recibe el evento `notice`. `id` identifica el aviso en esta charla (hasta 64
 * caracteres: letras, números, `-`, `_` o `.`); `title` es lo que el usuario ve y lo que queda en
 * la info del contacto (hasta 80); `text` es el mensaje (si no viene, se usa el título); `days`
 * cuántos días vale el permiso (1 a 90, por defecto 30).
 */
 | {
    type: "notice";
    id: string;
    title: string;
    text?: string;
    days?: number;
}
/**
 * Una foto (JPG, PNG, WebP o GIF de hasta 4 MB). Linkvia la descarga de `url` (https,
 * pública) y la guarda, así que el link puede vencer después.
 */
 | ({
    type: "image";
    caption?: string;
} & BotMediaSource)
/**
 * Un archivo de hasta 4 MB, como la carta, una factura o la lista de precios: PDF, Word, Excel,
 * PowerPoint, OpenOffice, TXT o CSV. El tipo sale de la extensión de `filename` y se comprueba con
 * el contenido. Se descarga igual que las fotos.
 */
 | ({
    type: "document";
    filename: string;
    caption?: string;
} & BotMediaSource)
/**
 * Un mensaje de voz (OGG/Opus, MP3, M4A o WebM de hasta 4 MB), como el que graba la persona.
 * Sirve para un agente que contesta hablando. `durationMs` es opcional: si no viene, la app la lee
 * del archivo.
 */
 | ({
    type: "audio";
    durationMs?: number;
} & BotMediaSource)
/** Un video corto (MP4, WebM o MOV de hasta 16 MB), como el de un plato o un producto. Se descarga igual que las fotos. */
 | ({
    type: "video";
    caption?: string;
} & BotMediaSource)
/**
 * Un punto en el mapa, como el local del negocio. `name` y `address` se ven debajo del mapa.
 * Con `live` (minutos, de 1 a 480) es una ubicación en tiempo real, como la del repartidor: el bot
 * la mueve editando el mensaje con otra `location` (ver `BotMessageEdit`) y el usuario ve el punto
 * moverse hasta que vence. Al editar, `live: 0` la termina y otro número la deja en esos minutos
 * desde ahora; `name` y `address` que no se manden quedan los de antes.
 */
 | {
    type: "location";
    latitude: number;
    longitude: number;
    name?: string;
    address?: string;
    live?: number;
}
/** Un mensaje con 1 a 3 botones de respuesta rápida, como "¿Delivery o retiro?". */
 | ({
    type: "buttons";
    buttons: ReplyButton[];
} & InteractiveText)
/**
 * Un mensaje con una lista de opciones (hasta 10 en total), agrupadas en secciones. `button`
 * es lo que dice el botón que la abre, como "Ver la carta" (hasta 24 caracteres).
 */
 | ({
    type: "list";
    button: string;
    sections: ListSection[];
} & InteractiveText)
/** Un mensaje con un botón que abre una página (https), como "Seguir mi pedido". No manda nada al bot. */
 | ({
    type: "link";
    label: string;
    url: string;
} & InteractiveText)
/**
 * Una mini app: un botón que abre una página tuya (https) adentro del chat, sin salir de Linkvia,
 * como las Web Apps de Telegram (la carta con carrito, un turnero, un formulario). Linkvia le
 * agrega a la url `#linkvia=<token>`: un token firmado con tu `webhookSecret` que dice quién la
 * abrió (el mismo `user.id` seudónimo de los eventos, nunca el teléfono) y vence en 10 minutos.
 * Se verifica con `verifyWebAppToken` de `@linkvia/bot-contract/signature`. La `url` no lleva `#`.
 */
 | {
    type: "webApp";
    text: string;
    label: string;
    url: string;
}
/** Un mensaje con un código para copiar, como un cupón o un número de seguimiento. No manda nada al bot. */
 | {
    type: "copyCode";
    text: string;
    code: string;
}
/**
 * Pide la ubicación con un botón "Mandar mi ubicación", como el `location_request_message` de
 * WhatsApp (para un delivery). Si la persona la manda, llega como un mensaje con `message.location`
 * y `replyTo` igual al id de este pedido.
 */
 | {
    type: "requestLocation";
    text: string;
}
/** De 1 a 10 tarjetas que se deslizan de costado, con un texto opcional arriba. */
 | {
    type: "carousel";
    text?: string;
    cards: CarouselCard[];
}
/**
 * Una encuesta, como en WhatsApp: una pregunta (hasta 255 caracteres) y de 2 a 12 opciones. Con
 * `multiple`, la persona puede marcar varias. Al votar (o cambiar el voto) llega `pollVote`.
 */
 | {
    type: "poll";
    question: string;
    options: PollOption[];
    multiple?: boolean;
}
/**
 * Un pedido con su total y cómo pagarlo: la persona lo ve como una tarjeta con los renglones, el
 * total, en qué está ("Falta pagar", "Pagado", "En camino"…) y, mientras falta pagar, el botón
 * Pagar que abre `payUrl` (https; por ejemplo el link de pago de Mercado Pago del negocio).
 * Linkvia no cobra ni comprueba el pago: cuando el negocio lo cobra, el bot edita el mensaje con el
 * mismo pedido y `status: "paid"` (ver `BotMessageEdit`). `reference` es el número de pedido del
 * negocio (hasta 40 caracteres); `note`, una aclaración (hasta 300). Solo en el contrato de Linkvia.
 */
 | {
    type: "order";
    items: OrderItem[];
    total: number;
    currency?: OrderCurrency;
    status?: OrderStatus;
    reference?: string;
    title?: string;
    note?: string;
    payUrl?: string;
};
/** Las acciones que traen un archivo para descargar. */
export type BotMediaAction = Extract<BotAction, {
    type: "image" | "document" | "audio" | "video";
}>;
/** Lo que el bot devuelve a Linkvia. */
export interface BotResponse {
    contractVersion: typeof CONTRACT_VERSION;
    actions: BotAction[];
    /** Solo al contestar un `buttonTap`: un aviso breve que ve el usuario (hasta 200 caracteres). */
    toast?: string;
}
/**
 * Lo que el bot manda para editar uno de sus mensajes (`PATCH /bot/v0/messages/:id`): una sola
 * acción de texto, botones, lista, link o código. El usuario ve "Editado", como en WhatsApp.
 */
export interface BotMessageEdit {
    contractVersion: typeof CONTRACT_VERSION;
    /**
     * Una `location` solo mueve una ubicación en tiempo real que sigue activa (y no muestra "Editado").
     * Un `order` solo actualiza un pedido (mensaje `order`): se manda el pedido entero con el `status`
     * nuevo, hasta 30 días después de mandarlo. Si solo cambia el estado (o se saca `payUrl`) no se ve
     * "Editado"; si cambia cualquier otra cosa (renglones, total, moneda, título, nota, referencia) o
     * el link de pago pasa a ser otro, sí.
     */
    action: Extract<BotAction, {
        type: "text" | "buttons" | "list" | "link" | "copyCode" | "location" | "order";
    }>;
}
/** Lo más que dura un audio del bot: 15 minutos, como los de la persona. */
export declare const MAX_BOT_AUDIO_MS: number;
/** Lo más que dura una ubicación en tiempo real, en minutos (8 horas, como en WhatsApp). */
export declare const MAX_LIVE_MINUTES = 480;
/** Los tipos de mensaje que el bot puede editar, y a los que puede pasar al editar. */
export declare const EDITABLE_TYPES: readonly ["text", "buttons", "list", "link", "copyCode"];
/** Mensaje que el bot manda por iniciativa propia a una conversación existente. */
export interface BotOutboundMessage {
    contractVersion: typeof CONTRACT_VERSION;
    /** El `conversation.id` que el bot recibió en un `BotInboundEvent`. */
    conversationId: string;
    actions: BotAction[];
    /**
     * El `id` de un aviso que el usuario aceptó (#53): el mensaje sale como ese aviso, no cuenta para
     * el tope de mensajes a quien no escribió y el usuario lo ve marcado con el título del aviso. Si
     * el usuario no lo aceptó, lo canceló o venció, responde 400.
     */
    notice?: string;
}
/**
 * Lo que devuelve `GET /bot/v0/updates` a un bot sin servidor (webhook `linkvia:sin-servidor`): los
 * mismos eventos que llegarían al webhook, en orden y con su número. Para confirmarlos, pedí de nuevo
 * con `offset` = el último `updateId` + 1. Lo que no se pide en 24 horas se borra.
 */
export interface BotUpdates {
    contractVersion: typeof CONTRACT_VERSION;
    updates: {
        updateId: number;
        event: BotEvent;
    }[];
}
/** Validación mínima en tiempo de ejecución de una respuesta del bot. */
export declare function parseBotResponse(value: unknown): BotResponse;
/**
 * Topes por envío (#373). Como en WhatsApp, un mensaje de texto tiene hasta 4.096 caracteres: si el
 * bot manda uno más largo, no se rechaza, se corta en varios mensajes seguidos (por párrafo, renglón o
 * palabra). Un texto de más de `MAX_TEXT_PARTS` mensajes sí se rechaza, igual que un envío de más de
 * `MAX_ACTIONS` acciones. Los botones (3) y las opciones de una lista (10) ya tenían su tope.
 */
export declare const MAX_TEXT_LENGTH = 4096;
export declare const MAX_TEXT_PARTS = 10;
export declare const MAX_ACTIONS = 50;
/** Corta un texto largo en partes de hasta `max` caracteres, buscando un corte natural. */
export declare function splitText(text: string, max?: number): string[];
/** Validación de una edición de un mensaje del bot. */
export declare function parseBotMessageEdit(value: unknown): BotMessageEdit;
/** Validación de un mensaje que el bot manda por su cuenta. */
export declare function parseBotOutboundMessage(value: unknown): BotOutboundMessage;
/** Cuánto vale un aviso con permiso si el bot no dice otra cosa, y el máximo. */
export declare const NOTICE_DEFAULT_DAYS = 30;
export declare const NOTICE_MAX_DAYS = 90;
/**
 * Una url https que se puede revisar entera: sin usuario ni clave (`https://banco@otro.example`),
 * sin espacios y sin los caracteres que cortan un link (`<`, `>`, comillas dobles, barra invertida).
 * Así el link que revisa Linkvia es el mismo que abre el navegador.
 */
export declare function isHttpsUrl(value: unknown): value is string;
/**
 * Los links y archivos que manda el bot (#200): https, con un dominio, sin usuario ni clave
 * (`https://banco.example"@estafa.example` se ve como un dominio y abre otro) y sin caracteres de
 * control. Devuelve la url normalizada (espacios, comillas y `<` `>` codificados), así lo que
 * revisa el control de links es exactamente lo que abre el navegador. Si no sirve, `undefined`.
 */
export declare function safeHttpsUrl(value: unknown, max: number): string | undefined;
/** Una latitud (hasta 90) o longitud (hasta 180) en grados. */
export declare function isCoordinate(value: unknown, max: number): value is number;
export declare class BotContractError extends Error {
    name: string;
}
export {};
