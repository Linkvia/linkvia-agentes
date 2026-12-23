"""SDK de Linkvia para Python: conectar el bot o agente de un negocio.

Uso típico, sin instalar nada más (solo Python 3.9 o más nuevo):

    from linkvia import LinkviaBot

    bot = LinkviaBot(webhook_secret=os.environ["LINKVIA_WEBHOOK_SECRET"], api_key=os.environ.get("LINKVIA_API_KEY"))

    def responder(evento):
        if evento["type"] != "message":
            return None
        return f'Recibí: {evento["message"]["text"]}'

    bot.serve(responder, port=4000)

Con Flask, FastAPI o Django se usa ``bot.handle(cuerpo_crudo, encabezado_de_firma, responder)``,
que devuelve el código HTTP y el cuerpo de la respuesta.

Si el cliente escribe "¿les queda budín de mistol para el sábado?", ``evento["message"]["text"]``
trae ese texto tal cual. El celular viene en ``evento["user"]["phone"]``; el nombre, solo si el cliente lo compartió.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import re
import time
import urllib.error
import urllib.parse
import urllib.request
from typing import Any, Callable, Dict, List, Optional, Tuple, Union

__all__ = [
    "CONTRACT_VERSION",
    "DEFAULT_API_URL",
    "DEFAULT_TOLERANCE_SECONDS",
    "SIGNATURE_HEADER",
    "LinkviaBot",
    "LinkviaError",
    "ReplyStream",
    "Toast",
    "is_message",
    "sign_pase",
    "sign_payload",
    "to_actions",
    "verify_signature",
    "verify_web_app_token",
]

__version__ = "0.1.0"

CONTRACT_VERSION = "0"
DEFAULT_API_URL = "https://app.linkvia.com.ar/api"
SIGNATURE_HEADER = "linkvia-signature"
#: Tolerancia por defecto entre el ``t`` firmado y el reloj del bot.
DEFAULT_TOLERANCE_SECONDS = 300
#: Tope del cuerpo que acepta ``serve``: los eventos de Linkvia son mucho más chicos.
MAX_BODY_BYTES = 1024 * 1024

Action = Dict[str, Any]
Event = Dict[str, Any]
#: Lo que puede devolver el bot: nada, un texto, una acción, una lista de acciones o un ``Toast``.
Reply = Union[None, str, Action, List[Action], "Toast"]
#: Para tests u otro cliente HTTP: recibe método, url, encabezados y cuerpo; devuelve código y cuerpo.
Transport = Callable[[str, str, Dict[str, str], Optional[bytes]], Tuple[int, bytes]]


class LinkviaError(Exception):
    """Un error de Linkvia: firma inválida, falta la clave o la API respondió con error."""

    def __init__(self, message: str, status: int) -> None:
        super().__init__(message)
        self.status = status


class Toast:
    """Para contestar un ``buttonTap``: un aviso breve que ve el usuario y, si querés, mensajes."""

    def __init__(self, toast: str, reply: Reply = None) -> None:
        self.toast = toast
        self.reply = reply


# --- Firma ---


def _bytes(value: Union[str, bytes]) -> bytes:
    return value.encode("utf-8") if isinstance(value, str) else value


def _hmac(secret: str, timestamp: int, body: bytes) -> str:
    return hmac.new(_bytes(secret), f"{timestamp}.".encode() + body, hashlib.sha256).hexdigest()


def sign_payload(secret: str, body: Union[str, bytes], timestamp: Optional[int] = None) -> str:
    """Arma el encabezado ``linkvia-signature`` (``t=<unix>,v1=<hex>``). Sirve para tests."""
    t = int(time.time()) if timestamp is None else timestamp
    return f"t={t},v1={_hmac(secret, t, _bytes(body))}"


def verify_signature(
    secret: str,
    body: Union[str, bytes],
    header: Optional[str],
    tolerance: int = DEFAULT_TOLERANCE_SECONDS,
    now: Optional[int] = None,
) -> bool:
    """Comprueba que el evento viene de Linkvia y que no es viejo (alguien que reenvía uno capturado).

    ``body`` tiene que ser el cuerpo crudo, tal cual llegó: si se parsea y se vuelve a armar el JSON,
    la firma no coincide.
    """
    if not header:
        return False
    parts: Dict[str, str] = {}
    for piece in header.split(","):
        key, sep, value = piece.strip().partition("=")
        if sep:
            parts[key] = value
    try:
        timestamp = int(parts.get("t", ""))
    except ValueError:
        return False
    given = parts.get("v1", "")
    if not given:
        return False
    current = int(time.time()) if now is None else now
    if abs(current - timestamp) > tolerance:
        return False
    # En bytes: compare_digest con textos no ASCII tira un error en vez de devolver False.
    return hmac.compare_digest(_hmac(secret, timestamp, _bytes(body)).encode(), given.encode("utf-8"))


def verify_web_app_token(
    secret: str, token: Optional[str], now: Optional[int] = None, handle: Optional[str] = None
) -> Optional[Dict[str, Any]]:
    """Quién abrió tu mini app (acción ``webApp``).

    Tu página recibe ``#linkvia=<token>`` en la url y se lo manda a tu servidor. Devuelve
    ``{"handle", "userId", "conversationId", "messageId", "iat", "exp", "jti"}`` (``userId`` es el
    seudónimo de los eventos, nunca el teléfono) o ``None`` si el token no es tuyo, está cambiado o
    venció. Con ``handle`` exige además que sea de ese agente. ``jti`` cambia en cada apertura:
    guardalo hasta ``exp`` si querés que el token valga una sola vez.
    """
    if not secret or not isinstance(token, str) or len(token) > 4000:
        return None
    parts = token.split(".")
    # Base64url sin relleno, tal cual lo arma Linkvia: un token tiene una sola forma de escribirse.
    if len(parts) != 3 or parts[0] != "lvwa1" or not re.fullmatch(r"[A-Za-z0-9_-]+", parts[1]) or not re.fullmatch(r"[A-Za-z0-9_-]{43}", parts[2]):
        return None
    expected = hmac.new(secret.encode("utf-8"), f"linkvia/webapp/v1.{parts[1]}".encode("utf-8"), hashlib.sha256).digest()
    try:
        received = base64.urlsafe_b64decode(parts[2] + "=" * (-len(parts[2]) % 4))
        if not hmac.compare_digest(expected, received):
            return None
        session = json.loads(base64.urlsafe_b64decode(parts[1] + "=" * (-len(parts[1]) % 4)).decode("utf-8"))
    except (ValueError, UnicodeError):
        return None
    if not isinstance(session, dict) or not all(
        isinstance(session.get(k), str) and session.get(k) for k in ("handle", "userId", "conversationId", "messageId", "jti")
    ):
        return None
    iat, exp = session.get("iat"), session.get("exp")
    if not all(isinstance(n, int) and not isinstance(n, bool) for n in (iat, exp)):
        return None
    if (int(time.time()) if now is None else now) > exp:
        return None
    if handle is not None and handle.lstrip("@").lower() != session["handle"].lower():
        return None
    return {k: session[k] for k in ("handle", "userId", "conversationId", "messageId", "iat", "exp", "jti")}


#: Lo más que puede durar un pase firmado: 7 días.
PASE_MAX_SECONDS = 7 * 86400


def sign_pase(
    secret: str,
    handle: str,
    ref: str,
    expires_in_seconds: int = 3600,
    now: Optional[int] = None,
    ctwa_clid: Optional[str] = None,
) -> str:
    """Pase firmado: para que alguien entre a Linkvia ya reconocido.

    Lo arma tu servidor (nunca el navegador) con tu ``webhook_secret`` y va en el link
    (``https://app.linkvia.com.ar/@tu_agente?pase=<pase>``) o en ``data-pase`` del widget. Si es tuyo
    y no venció, tu bot recibe ``ref`` en el evento ``start`` (``start.signed.ref``). ``ref`` es tu id
    al azar que tu sistema asocia con el cliente o la charla de WhatsApp: letras, números y
    ``- _ . : /``, hasta 100, sin datos personales (ni el teléfono). Dura de 60 segundos a 7 días (por
    defecto, una hora) y es de la primera persona que lo abre. Si la persona llegó a tu WhatsApp por un
    anuncio de Meta, pasá el ``ctwa_clid`` de ese ``referral``: vuelve en ``start.signed.ctwaClid``
    (o en ``referral.ctwa_clid`` con el formato de WhatsApp) para que sigas midiendo el anuncio.
    """
    if not re.fullmatch(r"[A-Za-z0-9_.:/-]{1,100}", ref or ""):
        raise ValueError("ref lleva letras, números y - _ . : /, hasta 100")
    if ctwa_clid is not None and not re.fullmatch(r"[A-Za-z0-9_-]{1,300}", ctwa_clid):
        raise ValueError("ctwa_clid lleva letras, números, - y _, hasta 300")
    if not isinstance(expires_in_seconds, int) or not 60 <= expires_in_seconds <= PASE_MAX_SECONDS:
        raise ValueError("expires_in_seconds va de 60 segundos a 7 días")
    exp = (int(time.time()) if now is None else now) + expires_in_seconds
    body: Dict[str, Any] = {"handle": handle.lstrip("@").lower(), "ref": ref, "exp": exp}
    if ctwa_clid is not None:
        body["ctwaClid"] = ctwa_clid
    payload = json.dumps(body, separators=(",", ":"))
    data = base64.urlsafe_b64encode(payload.encode("utf-8")).decode("ascii").rstrip("=")
    sig = hmac.new(secret.encode("utf-8"), f"linkvia/pase/v1.{data}".encode("utf-8"), hashlib.sha256).digest()
    return f"lvp1.{data}.{base64.urlsafe_b64encode(sig).decode('ascii').rstrip('=')}"


# --- Respuestas ---


def to_actions(reply: Reply) -> List[Action]:
    """Pasa lo que devolvió el bot a una lista de acciones de Linkvia."""
    if reply is None:
        return []
    if isinstance(reply, Toast):
        raise TypeError("Un Toast solo se devuelve al contestar un evento, no se manda con send")
    if isinstance(reply, str):
        return [{"type": "text", "text": reply}]
    if isinstance(reply, dict):
        return [reply]
    if isinstance(reply, (list, tuple)):
        # Un texto suelto en la lista es un mensaje de texto: ``["Listo", {"type": "image", ...}]``.
        return [{"type": "text", "text": item} if isinstance(item, str) else item for item in reply]
    raise TypeError(f"No sé mandar {type(reply).__name__}: devolvé un texto, una acción o una lista de acciones")


def is_message(event: Event) -> bool:
    """Si el evento es un mensaje del usuario (lo más común)."""
    return event.get("type") == "message"


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    # urllib copia Authorization al seguir una redirección, aunque sea a otro dominio: no se siguen.
    def redirect_request(self, req, fp, code, msg, headers, newurl):  # type: ignore[no-untyped-def]
        return None


def _default_transport(timeout: float) -> Transport:
    opener = urllib.request.build_opener(_NoRedirect)

    def transport(method: str, url: str, headers: Dict[str, str], body: Optional[bytes]) -> Tuple[int, bytes]:
        request = urllib.request.Request(url, data=body, headers=headers, method=method)
        try:
            with opener.open(request, timeout=timeout) as response:
                return response.status, response.read()
        except urllib.error.HTTPError as err:
            return err.code, err.read()

    return transport


class ReplyStream:
    """Una respuesta que se escribe de a partes: el usuario la ve crecer, como en ChatGPT.

    ``write`` junta el texto y lo manda cada ``flush_seconds`` (no en cada llamada). Si el usuario tocó
    Detener, ``stopped`` pasa a ``True``: cortá ahí el modelo para no gastar.

        reply = bot.stream(conversation_id)
        for chunk in modelo:
            if reply.stopped:
                break
            reply.write(chunk)
        reply.end()
    """

    def __init__(self, bot: "LinkviaBot", message_id: str, flush_seconds: float, clock: Callable[[], float]) -> None:
        self._bot = bot
        self.message_id = message_id
        self._flush_seconds = flush_seconds
        self._clock = clock
        self._pending = ""
        self._last = clock()
        self.stopped = False

    def write(self, text: str) -> None:
        if not text or self.stopped:
            return
        self._pending += text
        if self._clock() - self._last >= self._flush_seconds:
            self.flush()

    def flush(self) -> None:
        """Manda lo que esté juntado, ya."""
        self._last = self._clock()
        if not self._pending or self.stopped:
            self._pending = ""
            return
        text, self._pending = self._pending, ""
        result = self._bot._call("POST", f"/bot/v0/stream/{urllib.parse.quote(self.message_id, safe='')}", {"text": text})
        if isinstance(result, dict) and result.get("stopped"):
            self.stopped = True

    def end(self, final_text: Optional[str] = None) -> None:
        """Manda lo que falte y la termina. Con ``final_text``, ese reemplaza todo."""
        self.flush()
        body = {} if final_text is None else {"text": final_text}
        self._bot._call("POST", f"/bot/v0/stream/{urllib.parse.quote(self.message_id, safe='')}/end", body)


class LinkviaBot:
    """El bot de un negocio conectado a Linkvia.

    :param webhook_secret: el secreto del webhook (``whsec_…``), para verificar los eventos. Un bot
        sin servidor (que usa ``poll``) no lo necesita.
    :param api_key: la clave de API del negocio (``lv_…``) o la de tu cuenta de gestor (``lvg_…``, con ``agent``). Hace falta para escribir por iniciativa propia.
    :param api_url: la dirección de la API de Linkvia, terminada en ``/api``.
    :param agent: con la clave de una cuenta de gestor (``lvg_…``), el @ del agente como el que
        escribís. Para otro de tus agentes con las mismas credenciales, ``bot.for_agent("@otro")``.
    """

    def __init__(
        self,
        webhook_secret: Optional[str] = None,
        api_key: Optional[str] = None,
        api_url: str = DEFAULT_API_URL,
        timeout: float = 30,
        transport: Optional[Transport] = None,
        agent: Optional[str] = None,
    ) -> None:
        self._agent = agent
        if not webhook_secret and not api_key:
            raise ValueError("Falta webhook_secret (o api_key, para un bot sin servidor)")
        self._webhook_secret = webhook_secret
        self._api_key = api_key
        self.api_url = api_url.rstrip("/")
        host = urllib.parse.urlsplit(self.api_url).hostname or ""
        if not self.api_url.startswith("https://") and host not in ("localhost", "127.0.0.1"):
            raise ValueError("api_url tiene que ser https (salvo localhost, para desarrollo)")
        self._timeout = timeout
        self._transport = transport or _default_transport(timeout)

    def for_agent(self, handle: str) -> "LinkviaBot":
        """Cuenta de gestor: el mismo bot, escribiendo como otro de tus agentes (``event["business"]["handle"]``)."""
        return LinkviaBot(self._webhook_secret, self._api_key, self.api_url, self._timeout, self._transport, agent=handle)

    def web_app_session(self, token: Optional[str], handle: Optional[str] = None) -> Optional[Dict[str, Any]]:
        """Quién abrió tu mini app: verifica el token con tu ``webhook_secret``.

        Con cuenta de gestor el secreto es el mismo para todos tus agentes, así que exige de cuál
        es: el de ``for_agent`` o ``handle``.
        """
        if not self._webhook_secret:
            raise LinkviaError("Falta webhook_secret para verificar el token de una mini app", 401)
        wanted = handle if handle is not None else self._agent
        if wanted is None and (self._api_key or "").startswith("lvg_"):
            raise LinkviaError('Con la clave de gestor, decí de qué agente es la mini app: bot.for_agent("@tu_agente")', 400)
        return verify_web_app_token(self._webhook_secret, token, handle=wanted)

    def pase_link(
        self,
        ref: str,
        handle: Optional[str] = None,
        start: Optional[str] = None,
        text: Optional[str] = None,
        expires_in_seconds: int = 3600,
        app_url: Optional[str] = None,
        ctwa_clid: Optional[str] = None,
    ) -> str:
        """El link a tu chat en Linkvia con un pase firmado: quien lo abre entra ya reconocido.

        Sirve, por ejemplo, para que tu bot de WhatsApp conteste una vez con este link y la charla siga
        en Linkvia: tu bot recibe ``start.signed.ref`` y sabe de qué charla viene. ``handle`` es tu
        agente (con cuenta de gestor, por defecto el de ``for_agent``). ``app_url`` es la dirección de
        la app (por defecto, la de ``api_url`` sin ``/api``). ``ctwa_clid``: el del anuncio de Meta por
        el que llegó a tu WhatsApp, si vino de uno. Necesita ``webhook_secret``.
        """
        if not self._webhook_secret:
            raise LinkviaError("Falta webhook_secret para firmar un pase", 401)
        agent = (handle if handle is not None else self._agent or "").lstrip("@").lower()
        if not agent:
            raise LinkviaError("Decí de qué agente es el link: bot.pase_link(ref, handle=\"@tu_agente\")", 400)
        params = {k: v for k, v in (("start", start), ("pase", sign_pase(self._webhook_secret, agent, ref, expires_in_seconds, ctwa_clid=ctwa_clid)), ("text", text)) if v}
        app = (app_url or (self.api_url[: -len("/api")] if self.api_url.endswith("/api") else self.api_url)).rstrip("/")
        return f"{app}/@{agent}?{urllib.parse.urlencode(params, quote_via=urllib.parse.quote)}"

    def __repr__(self) -> str:
        # Nunca mostrar las claves en logs.
        return f"LinkviaBot(api_url={self.api_url!r})"

    # --- Recibir ---

    def parse_webhook(self, raw_body: Union[str, bytes], signature: Optional[str]) -> Event:
        """Verifica la firma y devuelve el evento. Tira ``LinkviaError`` (401) si no viene de Linkvia."""
        if not self._webhook_secret:
            raise LinkviaError("Falta webhook_secret para recibir eventos en un webhook", 401)
        if not verify_signature(self._webhook_secret, raw_body, signature):
            raise LinkviaError("La firma del evento no es válida", 401)
        return json.loads(_bytes(raw_body).decode("utf-8"))

    def handle(
        self, raw_body: Union[str, bytes], signature: Optional[str], on_event: Callable[[Event], Reply]
    ) -> Tuple[int, bytes]:
        """Para cualquier framework: verifica la firma, llama a ``on_event`` y devuelve (código, cuerpo JSON).

        Linkvia espera la respuesta en menos de 10 segundos: si el agente tarda más, devolvé ``None``
        y contestá después con ``send`` o ``stream``.

            @app.post("/linkvia")
            def webhook():
                status, body = bot.handle(request.get_data(), request.headers.get("linkvia-signature"), responder)
                return body, status, {"content-type": "application/json"}
        """
        try:
            event = self.parse_webhook(raw_body, signature)
        except (LinkviaError, ValueError):
            return 401, b""
        try:
            result = on_event(event)
            if isinstance(result, Toast):
                response = {"contractVersion": CONTRACT_VERSION, "actions": to_actions(result.reply), "toast": result.toast}
            else:
                response = {"contractVersion": CONTRACT_VERSION, "actions": to_actions(result)}
        except Exception as err:  # el bot falló: Linkvia lo toma como error y reintenta
            print(f"[linkvia] El bot falló con un evento {event.get('type')}: {err!r}")
            return 500, b""
        return 200, json.dumps(response, ensure_ascii=False).encode("utf-8")

    def serve(self, on_event: Callable[[Event], Reply], port: int = 4000, host: str = "") -> None:
        """Levanta un servidor con lo que trae Python (``http.server``) y atiende el webhook en cualquier ruta."""
        from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

        bot = self

        class Webhook(BaseHTTPRequestHandler):
            timeout = 30  # una conexión que no manda nada no se queda con un hilo

            def do_POST(self) -> None:  # noqa: N802 (nombre de http.server)
                try:
                    length = int(self.headers.get("content-length") or 0)
                except ValueError:
                    length = -1
                if length < 0 or length > MAX_BODY_BYTES:
                    self.send_response(413)
                    self.send_header("content-length", "0")
                    self.send_header("connection", "close")
                    self.end_headers()
                    self.close_connection = True
                    return
                status, body = bot.handle(self.rfile.read(length), self.headers.get(SIGNATURE_HEADER), on_event)
                self.send_response(status)
                if body:
                    self.send_header("content-type", "application/json")
                self.send_header("content-length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)

            def do_GET(self) -> None:  # noqa: N802
                self.send_response(405)
                self.send_header("content-length", "0")
                self.end_headers()

            def log_message(self, format: str, *args: Any) -> None:  # sin ruido por cada pedido
                pass

        server = ThreadingHTTPServer((host, port), Webhook)
        print(f"[linkvia] Bot escuchando en http://localhost:{server.server_address[1]}")
        try:
            server.serve_forever()
        finally:
            server.server_close()

    # --- Sin servidor: pedir los eventos ---

    def get_updates(self, offset: int = 0, timeout: int = 25) -> List[Dict[str, Any]]:
        """Bot sin servidor (webhook ``linkvia:sin-servidor``): los eventos que esperan.

        Si no hay, Linkvia espera hasta ``timeout`` segundos (25 como mucho). ``offset`` confirma lo
        anterior: pasá el último ``updateId`` + 1. Cada uno es ``{"updateId": n, "event": {...}}``.
        """
        result = self._call("GET", f"/bot/v0/updates?offset={int(offset)}&timeout={int(timeout)}")
        return (result or {}).get("updates", [])

    def poll(self, on_event: Callable[[Event], Reply], timeout: int = 25, stop: Optional[Callable[[], bool]] = None) -> None:
        """El loop de un bot sin servidor: pide los eventos, llama a ``on_event`` y manda lo que
        devuelva a la charla. Sigue hasta que ``stop()`` dé True (o para siempre). Si Linkvia no
        responde, reintenta cada vez más espaciado; con la clave mal, corta."""
        offset = 0
        wait = 1.0
        # Que Linkvia conteste antes de que el pedido se corte de este lado.
        timeout = max(0, min(int(timeout), int(self._timeout) - 5))
        while not (stop and stop()):
            try:
                updates = self.get_updates(offset, timeout)
                wait = 1.0
            except LinkviaError as err:
                # Clave mal, negocio dado de baja o con webhook: reintentar no lo arregla.
                if err.status in (400, 401, 403, 404, 410):
                    raise
                updates = None
            except OSError:
                updates = None
            if updates is None:
                time.sleep(wait)
                wait = min(wait * 2, 60.0)
                continue
            for update in updates:
                offset = int(update["updateId"]) + 1
                event = update["event"]
                try:
                    reply = on_event(event)
                    if isinstance(reply, Toast):
                        reply = reply.reply
                    conversation = event.get("conversation") or {}
                    # Como con el webhook, lo que se responde a un evento `broadcast` no se muestra: no se manda.
                    if to_actions(reply) and conversation.get("id") and event.get("type") != "broadcast":
                        self.send(conversation["id"], reply)
                except Exception as err:  # noqa: BLE001 (un evento que falla no corta el loop)
                    print(f"[linkvia] El bot falló con un evento {event.get('type')}: {err}")

    # --- Escribir después ---

    def send(self, conversation_id: str, reply: Reply, notice: Optional[str] = None) -> List[Dict[str, Any]]:
        """Escribe en una conversación cuando quiera (respuesta que tardó, aviso de pedido).

        Si el usuario no escribió en las últimas 24 horas, hay un tope de mensajes por día (error 429).
        Con ``notice`` (el id de un aviso que el usuario aceptó) no hay tope. Devuelve los mensajes
        que se mandaron, con su ``id`` (para editarlos o mover una ubicación en tiempo real): uno por
        acción, salvo un texto de más de 4.096 caracteres, que se manda en varias partes (una por parte).
        """
        body: Dict[str, Any] = {"contractVersion": CONTRACT_VERSION, "conversationId": conversation_id, "actions": to_actions(reply)}
        if notice:
            body["notice"] = notice
        return self._call("POST", "/bot/v0/messages", body) or []

    def edit(self, message_id: str, action: Action) -> None:
        """Edita uno de tus mensajes de las últimas 48 horas: el usuario ve "Editado".

        Con una ``location`` mueve una ubicación en tiempo real (la que se mandó con ``live``), sin
        "Editado"; ``"live": 0`` la termina. El nombre que no se mande queda el de antes.
        """
        self._call("PATCH", f"/bot/v0/messages/{urllib.parse.quote(message_id, safe='')}", {"contractVersion": CONTRACT_VERSION, "action": action})

    def delete(self, message_id: str) -> None:
        """Borra uno de tus mensajes de las últimas 48 horas: queda "Se eliminó este mensaje"."""
        self._call("DELETE", f"/bot/v0/messages/{urllib.parse.quote(message_id, safe='')}", {})

    def react(self, message_id: str, emoji: str) -> None:
        """Reacciona con un emoji a un mensaje del usuario (de las últimas 48 horas), como un negocio
        en WhatsApp. Uno solo por mensaje: otro lo reemplaza y ``""`` lo saca. No es un mensaje: no
        le llega aviso ni cuenta para el tope. Hasta 30 por minuto en cada charla.

            bot.react(evento["message"]["id"], "👍")
        """
        self._call("PUT", f"/bot/v0/messages/{urllib.parse.quote(message_id, safe='')}/reaction", {"emoji": emoji})

    def upload_media(self, data: bytes, content_type: str, filename: Optional[str] = None) -> Dict[str, str]:
        """Sube un archivo para mandarlo después por su id, las veces que haga falta (vence a los 30 días).

            with open("carta.pdf", "rb") as f:
                media = bot.upload_media(f.read(), "application/pdf", "carta.pdf")
            bot.send(conversation_id, {"type": "document", "mediaId": media["id"], "filename": "carta.pdf"})

        Devuelve ``{"id": "…"}``. Hasta 16 MB un video y 4 MB lo demás.
        """
        query = f"?filename={urllib.parse.quote(filename, safe='')}" if filename else ""
        result = self._call("POST", f"/bot/v0/media{query}", raw=(bytes(data), content_type))
        if not isinstance(result, dict) or not result.get("id"):
            raise LinkviaError("Linkvia no devolvió el id del archivo", 502)
        return {"id": result["id"]}

    def typing(self, conversation_id: str) -> None:
        """Muestra "escribiendo…" por 15 segundos (o hasta que llegue el mensaje)."""
        self._call("POST", "/bot/v0/typing", {"conversationId": conversation_id})

    def read(self, conversation_id: str) -> None:
        """Marca la charla como leída: tildes azules."""
        self._call("POST", "/bot/v0/read", {"conversationId": conversation_id})

    def history(self, conversation_id: str, limit: int = 50) -> List[Dict[str, Any]]:
        """Los últimos mensajes de la charla, para darle contexto al agente."""
        path = f"/bot/v0/conversations/{urllib.parse.quote(conversation_id, safe='')}/messages?limit={int(limit)}"
        return self._call("GET", path)

    def stream(self, conversation_id: str, flush_seconds: float = 0.15, clock: Callable[[], float] = time.monotonic) -> ReplyStream:
        """Empieza una respuesta de a partes. Ver ``ReplyStream``."""
        result = self._call("POST", "/bot/v0/stream", {"conversationId": conversation_id})
        return ReplyStream(self, result["messageId"], flush_seconds, clock)

    # --- Configurar el agente ---

    def set_shortcuts(self, shortcuts: List[Dict[str, str]]) -> None:
        """Carga el menú de atajos del agente (de 0 a 10), reemplazando el que había.

        Al tocar un atajo llega un mensaje con ``message.choice: {id, title, kind: "shortcut"}``.
        """
        self._call("PUT", "/business/shortcuts", {"shortcuts": shortcuts})

    def propose_learning(self, text: str) -> Dict[str, Any]:
        """Propone algo que tu agente aprendió de cómo contestó el equipo (por ejemplo, después de un
        ``handback``, leyendo con ``history`` qué contestó la persona). Queda esperando a que el dueño
        lo apruebe, lo corrija o lo descarte en el panel. Sin datos de personas: con un mail, un
        teléfono o un documento, Linkvia lo rechaza (400).

            bot.propose_learning("Los sábados cerramos a las 15")
        """
        return self._call("POST", "/bot/v0/learnings", {"text": text})

    def learnings(self) -> List[Dict[str, Any]]:
        """Lo que el dueño aprobó (y quizás corrigió), para sumarlo a las instrucciones de tu agente."""
        return (self._call("GET", "/bot/v0/learnings") or {}).get("learnings", [])

    def _call(self, method: str, path: str, body: Optional[Any] = None, raw: Optional[Tuple[bytes, str]] = None) -> Any:
        if not self._api_key:
            raise LinkviaError("Falta api_key para escribir por iniciativa propia", 401)
        headers = {"authorization": f"Bearer {self._api_key}", "user-agent": f"linkvia-python/{__version__}"}
        if self._agent:
            headers["linkvia-agent"] = self._agent
        data = None
        if raw is not None:
            data, headers["content-type"] = raw
        elif body is not None:
            headers["content-type"] = "application/json"
            data = json.dumps(body, ensure_ascii=False).encode("utf-8")
        status, answer = self._transport(method, f"{self.api_url}{path}", headers, data)
        if status == 204 or not answer:
            if status >= 300:
                raise LinkviaError(f"Linkvia respondió {status}", status)
            return None
        try:
            parsed = json.loads(answer.decode("utf-8"))
        except ValueError:
            parsed = {}
        if status >= 300:  # una redirección tampoco es una respuesta válida: no se sigue
            message = parsed.get("error") if isinstance(parsed, dict) else None
            raise LinkviaError(message or f"Linkvia respondió {status}", status)
        return parsed
