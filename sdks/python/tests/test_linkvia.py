import base64
import hashlib
import hmac
import json
import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from linkvia import (  # noqa: E402
    LinkviaBot,
    LinkviaError,
    Toast,
    sign_pase,
    sign_payload,
    to_actions,
    verify_signature,
    verify_web_app_token,
)

SECRET = "whsec_prueba"
EVENT = {
    "contractVersion": "0",
    "type": "message",
    "eventId": "ev1",
    "business": {"handle": "pizzeria"},
    "conversation": {"id": "conv-1", "channel": "app"},
    "user": {"id": "seudo", "sharedData": {}},
    "message": {"id": "m1", "text": "¿Tienen muzza?", "sentAt": "2026-11-05T12:00:00.000Z"},
}


class FakeApi:
    """Hace de API de Linkvia: guarda los pedidos y contesta lo que se le indique."""

    def __init__(self, *responses):
        self.calls = []
        self.responses = list(responses)

    def __call__(self, method, url, headers, body):
        if body and headers.get("content-type") == "application/json":
            body = json.loads(body)
        self.calls.append((method, url, headers, body or None))
        return self.responses.pop(0) if self.responses else (200, b"{}")


class Firma(unittest.TestCase):
    def test_firma_y_verifica(self):
        header = sign_payload(SECRET, '{"a":1}', timestamp=1000)
        self.assertTrue(header.startswith("t=1000,v1="))
        self.assertTrue(verify_signature(SECRET, '{"a":1}', header, now=1000))
        self.assertTrue(verify_signature(SECRET, b'{"a":1}', header, now=1200))

    def test_rechaza_otro_cuerpo_otro_secreto_viejos_y_basura(self):
        header = sign_payload(SECRET, "{}", timestamp=1000)
        self.assertFalse(verify_signature(SECRET, "{ }", header, now=1000))
        self.assertFalse(verify_signature("whsec_otro", "{}", header, now=1000))
        self.assertFalse(verify_signature(SECRET, "{}", header, now=1301))
        for bad in [None, "", "t=abc,v1=00", "t=1000", "v1=00", "basura", "t=1000,v1=ñ"]:
            self.assertFalse(verify_signature(SECRET, "{}", bad, now=1000), bad)

    def test_token_de_mini_app(self):
        # Armado como lo arma Linkvia (packages/bot-contract/src/signature.ts).
        data = base64.urlsafe_b64encode(json.dumps({"handle": "pizzeria", "userId": "u1", "conversationId": "c1", "messageId": "m1", "iat": 1000, "exp": 1600, "jti": "abc"}).encode()).decode().rstrip("=")
        sig = base64.urlsafe_b64encode(hmac.new(SECRET.encode(), f"linkvia/webapp/v1.{data}".encode(), hashlib.sha256).digest()).decode().rstrip("=")
        token = f"lvwa1.{data}.{sig}"
        self.assertEqual(verify_web_app_token(SECRET, token, now=1600)["userId"], "u1")
        self.assertIsNone(verify_web_app_token(SECRET, token, now=1601))
        self.assertEqual(verify_web_app_token(SECRET, token, now=1000, handle="@Pizzeria")["jti"], "abc")
        self.assertIsNone(verify_web_app_token(SECRET, token, now=1000, handle="otro"))
        self.assertIsNone(verify_web_app_token("whsec_otro", token, now=1000))
        # Con la clave de gestor el secreto es compartido: hay que decir de qué agente es.
        gestor = LinkviaBot(webhook_secret=SECRET, api_key="lvg_x")
        with self.assertRaises(LinkviaError):
            gestor.web_app_session(token)
        self.assertIsNone(gestor.for_agent("@otro").web_app_session(token))
        self.assertIsNone(LinkviaBot(webhook_secret=SECRET).web_app_session("basura"))
        for bad in [None, "", "lvwa1.a", f"lvwa1.{data}.ñ", f"otro.{data}.{sig}", f"lvwa1.{data}x.{sig}"]:
            self.assertIsNone(verify_web_app_token(SECRET, bad, now=1000), bad)

    def test_acepta_tildes_en_el_cuerpo(self):
        body = json.dumps(EVENT, ensure_ascii=False)
        self.assertTrue(verify_signature(SECRET, body.encode("utf-8"), sign_payload(SECRET, body)))


class Recibir(unittest.TestCase):
    def setUp(self):
        self.bot = LinkviaBot(webhook_secret=SECRET)
        self.body = json.dumps(EVENT, ensure_ascii=False).encode("utf-8")
        self.header = sign_payload(SECRET, self.body)

    def test_contesta_un_texto(self):
        status, body = self.bot.handle(self.body, self.header, lambda e: f'Recibí: {e["message"]["text"]}')
        self.assertEqual(status, 200)
        self.assertEqual(json.loads(body), {"contractVersion": "0", "actions": [{"type": "text", "text": "Recibí: ¿Tienen muzza?"}]})

    def test_nada_acciones_y_toast(self):
        self.assertEqual(json.loads(self.bot.handle(self.body, self.header, lambda e: None)[1])["actions"], [])
        buttons = {"type": "buttons", "text": "¿Delivery?", "buttons": [{"id": "si", "title": "Sí"}]}
        self.assertEqual(json.loads(self.bot.handle(self.body, self.header, lambda e: buttons)[1])["actions"], [buttons])
        toast = json.loads(self.bot.handle(self.body, self.header, lambda e: Toast("Anotado", "Listo"))[1])
        self.assertEqual(toast, {"contractVersion": "0", "actions": [{"type": "text", "text": "Listo"}], "toast": "Anotado"})

    def test_sin_firma_401_y_no_llama_al_bot(self):
        called = []
        self.assertEqual(self.bot.handle(self.body, None, called.append), (401, b""))
        self.assertEqual(self.bot.handle(self.body, sign_payload("otro", self.body), called.append), (401, b""))
        self.assertEqual(called, [])
        with self.assertRaises(LinkviaError):
            self.bot.parse_webhook(self.body, "t=1,v1=00")

    def test_si_el_bot_falla_500(self):
        def boom(_):
            raise RuntimeError("se cayó el modelo")

        self.assertEqual(self.bot.handle(self.body, self.header, boom), (500, b""))

    def test_no_muestra_las_claves(self):
        bot = LinkviaBot(webhook_secret=SECRET, api_key="lv_secreta")
        self.assertNotIn("lv_secreta", repr(bot))
        self.assertNotIn(SECRET, repr(bot))


class Escribir(unittest.TestCase):
    def bot(self, *responses):
        api = FakeApi(*responses)
        return LinkviaBot(webhook_secret=SECRET, api_key="lv_x", api_url="https://linkvia.test/api/", transport=api), api

    def test_send_con_y_sin_aviso(self):
        bot, api = self.bot()
        bot.send("conv-1", "Tu pedido salió 🛵", notice="pedido-1042")
        method, url, headers, body = api.calls[0]
        self.assertEqual((method, url), ("POST", "https://linkvia.test/api/bot/v0/messages"))
        self.assertEqual(headers["authorization"], "Bearer lv_x")
        self.assertEqual(body, {"contractVersion": "0", "conversationId": "conv-1", "actions": [{"type": "text", "text": "Tu pedido salió 🛵"}], "notice": "pedido-1042"})
        bot.send("conv-1", [{"type": "text", "text": "a"}])
        self.assertNotIn("notice", api.calls[1][3])

    def test_cuenta_de_gestor_dice_para_que_agente_escribe(self):
        bot, api = self.bot()
        bot.send("conv-1", "hola")
        self.assertNotIn("linkvia-agent", api.calls[0][2])
        bot.for_agent("@pelu").send("conv-1", "hola")
        self.assertEqual(api.calls[1][2]["linkvia-agent"], "@pelu")
        self.assertEqual(api.calls[1][2]["authorization"], "Bearer lv_x")

    def test_send_devuelve_los_mensajes_para_mover_la_ubicacion(self):
        bot, api = self.bot((201, b'[{"id":"m9","from":"bot"}]'), (200, b"{}"))
        [sent] = bot.send("conv-1", {"type": "location", "latitude": -34.6, "longitude": -58.4, "live": 30})
        bot.edit(sent["id"], {"type": "location", "latitude": -34.61, "longitude": -58.41})
        self.assertEqual(api.calls[1][:2], ("PATCH", "https://linkvia.test/api/bot/v0/messages/m9"))

    def test_edit_delete_typing_read_history_atajos(self):
        bot, api = self.bot((200, b"{}"), (204, b""), (200, b"{}"), (200, b"{}"), (200, b'[{"id":"m1"}]'), (200, b"{}"))
        bot.edit("m/1", {"type": "text", "text": "Salió"})
        bot.delete("m1")
        bot.typing("conv-1")
        bot.read("conv-1")
        self.assertEqual(bot.history("conv 1", limit=10), [{"id": "m1"}])
        bot.set_shortcuts([{"id": "menu", "title": "Ver la carta"}])
        self.assertEqual(
            [(m, u.replace("https://linkvia.test/api", "")) for m, u, _, _ in api.calls],
            [
                ("PATCH", "/bot/v0/messages/m%2F1"),
                ("DELETE", "/bot/v0/messages/m1"),
                ("POST", "/bot/v0/typing"),
                ("POST", "/bot/v0/read"),
                ("GET", "/bot/v0/conversations/conv%201/messages?limit=10"),
                ("PUT", "/business/shortcuts"),
            ],
        )
        self.assertEqual(api.calls[0][3], {"contractVersion": "0", "action": {"type": "text", "text": "Salió"}})
        self.assertIsNone(api.calls[4][3])

    def test_errores_de_la_api(self):
        bot, _ = self.bot((429, b'{"error":"Tope de mensajes"}'))
        with self.assertRaises(LinkviaError) as ctx:
            bot.send("conv-1", "x")
        self.assertEqual((ctx.exception.status, str(ctx.exception)), (429, "Tope de mensajes"))
        bot, _ = self.bot((502, b"<html>"))
        with self.assertRaises(LinkviaError) as ctx:
            bot.typing("conv-1")
        self.assertEqual(ctx.exception.status, 502)

    def test_sin_clave_no_escribe(self):
        with self.assertRaises(LinkviaError):
            LinkviaBot(webhook_secret=SECRET).send("conv-1", "x")

    def test_stream_junta_texto_y_corta_si_tocan_detener(self):
        now = [0.0]
        bot, api = self.bot((200, b'{"messageId":"r1"}'), (200, b"{}"), (200, b'{"stopped":true}'))
        reply = bot.stream("conv-1", clock=lambda: now[0])
        reply.write("Ho")
        reply.write("la")
        self.assertEqual(len(api.calls), 1)  # todavía no pasó el tiempo: se junta
        now[0] = 1
        reply.write(", ¿qué")
        self.assertEqual(api.calls[1][3], {"text": "Hola, ¿qué"})
        now[0] = 2
        reply.write(" tal?")
        self.assertTrue(reply.stopped)
        reply.write(" (descartado)")
        reply.end()
        self.assertEqual(api.calls[3][1], "https://linkvia.test/api/bot/v0/stream/r1/end")
        self.assertEqual(len(api.calls), 4)

    def test_stream_end_con_texto_final(self):
        bot, api = self.bot((200, b'{"messageId":"r1"}'))
        reply = bot.stream("conv-1")
        reply.write("borrador")
        reply.end("Respuesta final")
        self.assertEqual(api.calls[1][3], {"text": "borrador"})
        self.assertEqual(api.calls[2][3], {"text": "Respuesta final"})


class SinServidor(unittest.TestCase):
    def test_reacciona_a_un_mensaje_del_usuario(self):
        api = FakeApi((200, b'{"messageId":"m 1","emoji":"\xf0\x9f\x91\x8d"}'))
        bot = LinkviaBot(api_key="lv_x", transport=api)
        bot.react("m 1", "👍")
        method, url, headers, body = api.calls[0]
        self.assertEqual((method, url, body), ("PUT", "https://app.linkvia.com.ar/api/bot/v0/messages/m%201/reaction", {"emoji": "👍"}))
        self.assertEqual(headers["authorization"], "Bearer lv_x")

    def test_sube_un_archivo_y_devuelve_su_id(self):
        api = FakeApi((201, b'{"id":"med_1"}'))
        bot = LinkviaBot(api_key="lvb_x", transport=api)
        self.assertEqual(bot.upload_media(b"%PDF-1.4", "application/pdf", "carta del día.pdf"), {"id": "med_1"})
        method, url, headers, body = api.calls[0]
        self.assertEqual((method, url), ("POST", "https://app.linkvia.com.ar/api/bot/v0/media?filename=carta%20del%20d%C3%ADa.pdf"))
        self.assertEqual((headers["content-type"], body), ("application/pdf", b"%PDF-1.4"))
        with self.assertRaises(LinkviaError) as err:
            LinkviaBot(api_key="lv_x", transport=FakeApi((413, b'{"error":"El archivo pesa demasiado"}'))).upload_media(b"x", "image/png")
        self.assertEqual(err.exception.status, 413)

    def test_aprendizajes(self):
        api = FakeApi((201, b'{"id":"a1","text":"Los s\xc3\xa1bados cerramos a las 15","status":"pending"}'), (200, b'{"learnings":[{"id":"a1","status":"approved"}]}'))
        bot = LinkviaBot(api_key="lv_x", transport=api)
        self.assertEqual(bot.propose_learning("Los sábados cerramos a las 15")["status"], "pending")
        self.assertEqual(bot.learnings(), [{"id": "a1", "status": "approved"}])
        self.assertEqual([(c[0], c[1].rsplit("/api", 1)[1], c[3]) for c in api.calls], [
            ("POST", "/bot/v0/learnings", {"text": "Los sábados cerramos a las 15"}),
            ("GET", "/bot/v0/learnings", None),
        ])

    def test_poll_pide_contesta_y_confirma(self):
        evento = {"type": "message", "conversation": {"id": "conv-1"}, "message": {"text": "hola"}}
        api = FakeApi(
            (200, json.dumps({"contractVersion": "0", "updates": [{"updateId": 7, "event": evento}]}).encode()),
            (201, b"[]"),
            (200, b'{"contractVersion": "0", "updates": []}'),
        )
        bot = LinkviaBot(api_key="lv_x", api_url="https://linkvia.test/api", transport=api)
        vueltas = []
        bot.poll(lambda e: "Recibí: " + e["message"]["text"], timeout=5, stop=lambda: vueltas.append(1) or len(vueltas) > 2)
        self.assertEqual(api.calls[0][:2], ("GET", "https://linkvia.test/api/bot/v0/updates?offset=0&timeout=5"))
        self.assertEqual(api.calls[1][3]["actions"], [{"type": "text", "text": "Recibí: hola"}])
        self.assertEqual(api.calls[2][:2], ("GET", "https://linkvia.test/api/bot/v0/updates?offset=8&timeout=5"))

    def test_poll_no_contesta_a_un_evento_broadcast(self):
        evento = {"type": "broadcast", "conversation": {"id": "conv-1"}, "broadcast": {"id": "d1", "status": "read", "at": "2026-11-20T13:00:00Z"}}
        api = FakeApi(
            (200, json.dumps({"contractVersion": "0", "updates": [{"updateId": 3, "event": evento}]}).encode()),
            (200, b'{"contractVersion": "0", "updates": []}'),
        )
        bot = LinkviaBot(api_key="lv_x", api_url="https://linkvia.test/api", transport=api)
        vueltas = []
        bot.poll(lambda e: "respuesta", timeout=5, stop=lambda: vueltas.append(1) or len(vueltas) > 2)
        self.assertEqual([c[1] for c in api.calls if c[0] == "POST"], [])

    def test_sin_secreto_no_recibe_webhooks(self):
        bot = LinkviaBot(api_key="lv_x", api_url="https://linkvia.test/api", transport=FakeApi())
        with self.assertRaises(LinkviaError):
            bot.parse_webhook("{}", None)
        with self.assertRaises(ValueError):
            LinkviaBot()


class Seguridad(unittest.TestCase):
    def test_api_url_https_salvo_localhost(self):
        with self.assertRaises(ValueError):
            LinkviaBot(webhook_secret=SECRET, api_url="http://linkvia.test/api")
        LinkviaBot(webhook_secret=SECRET, api_url="http://localhost:3000")

    def test_no_sigue_redirecciones_con_la_clave(self):
        import http.server
        import threading

        hits = []

        class Server(http.server.BaseHTTPRequestHandler):
            def do_POST(self):
                hits.append(self.path)
                self.send_response(302)
                self.send_header("location", "/robado")
                self.send_header("content-length", "0")
                self.end_headers()

            do_GET = do_POST

            def log_message(self, *args):
                pass

        server = http.server.HTTPServer(("127.0.0.1", 0), Server)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            bot = LinkviaBot(webhook_secret=SECRET, api_key="lv_x", api_url=f"http://127.0.0.1:{server.server_address[1]}")
            with self.assertRaises(LinkviaError) as ctx:
                bot.typing("conv-1")
            self.assertEqual(ctx.exception.status, 302)
            self.assertEqual(hits, ["/bot/v0/typing"])
        finally:
            server.shutdown()
            server.server_close()

    def test_serve_rechaza_cuerpos_enormes(self):
        import http.client
        import threading

        bot = LinkviaBot(webhook_secret=SECRET)
        from http.server import ThreadingHTTPServer
        import linkvia

        # serve() bloquea: se levanta en un hilo con puerto libre y se le pega con un largo falso.
        original = ThreadingHTTPServer.__init__
        servers = []

        def capture(self, *args, **kwargs):
            original(self, *args, **kwargs)
            servers.append(self)

        ThreadingHTTPServer.__init__ = capture
        try:
            threading.Thread(target=bot.serve, args=(lambda e: None,), kwargs={"port": 0, "host": "127.0.0.1"}, daemon=True).start()
            while not servers:
                pass
        finally:
            ThreadingHTTPServer.__init__ = original
        server = servers[0]
        try:
            for length in [str(linkvia.MAX_BODY_BYTES + 1), "-1"]:
                conn = http.client.HTTPConnection("127.0.0.1", server.server_address[1], timeout=5)
                conn.putrequest("POST", "/")
                conn.putheader("content-length", length)
                conn.endheaders()
                self.assertEqual(conn.getresponse().status, 413)
                conn.close()
        finally:
            server.shutdown()


class Acciones(unittest.TestCase):
    def test_to_actions(self):
        self.assertEqual(to_actions(None), [])
        self.assertEqual(to_actions("hola"), [{"type": "text", "text": "hola"}])
        # Un texto suelto adentro de la lista también es un mensaje de texto.
        self.assertEqual(to_actions(["Listo", {"type": "handoff"}]), [{"type": "text", "text": "Listo"}, {"type": "handoff"}])
        with self.assertRaises(TypeError):
            to_actions(3)
        with self.assertRaises(TypeError):
            to_actions(Toast("x"))


if __name__ == "__main__":
    unittest.main()


class Pase(unittest.TestCase):
    # El mismo pase que arma signPase de @linkvia/bot-contract/signature con estos datos.
    ESPERADO = (
        "lvp1.eyJoYW5kbGUiOiJwaXp6ZXJpYSIsInJlZiI6IndhLTU0OTM1MTEyMzQ1NjciLCJleHAiOjQ2MDB9"
        ".ea9ozhN8BbCr2R371dbD0pIfcC-0GwxynKIIE3eGRZI"
    )

    def test_firma_igual_que_node(self):
        self.assertEqual(sign_pase(SECRET, "@Pizzeria", "wa-5493511234567", 3600, now=1000), self.ESPERADO)

    def test_ctwa_clid_firma_igual_que_node(self):
        # signPase(SECRET, { handle: "@Pizzeria", ref: "wa-1", ctwaClid: "ARAkLk-clid_1" }, 1000) en Node.
        esperado = (
            "lvp1.eyJoYW5kbGUiOiJwaXp6ZXJpYSIsInJlZiI6IndhLTEiLCJleHAiOjQ2MDAsImN0d2FDbGlkIjoiQVJBa0xrLWNsaWRfMSJ9"
            ".HdfIYRi8p6oCh49HgnMr90B9hCoO7gsaaaU_-qbXG6s"
        )
        self.assertEqual(sign_pase(SECRET, "@Pizzeria", "wa-1", 3600, now=1000, ctwa_clid="ARAkLk-clid_1"), esperado)
        with self.assertRaises(ValueError):
            sign_pase(SECRET, "pizzeria", "x", ctwa_clid="con espacio")
        link = LinkviaBot(webhook_secret=SECRET).pase_link("wa-1", handle="pizzeria", ctwa_clid="ARAkLk-clid_1")
        self.assertIn("pase=lvp1.", link)

    def test_rechaza_ref_raro_y_duracion_larga(self):
        with self.assertRaises(ValueError):
            sign_pase(SECRET, "pizzeria", "con espacio")
        with self.assertRaises(ValueError):
            sign_pase(SECRET, "pizzeria", "x", 8 * 86400)

    def test_link_con_pase(self):
        link = LinkviaBot(webhook_secret=SECRET).pase_link("wa-1", handle="@Pizzeria", start="whatsapp", text="Sigo acá")
        self.assertTrue(link.startswith("https://app.linkvia.com.ar/@pizzeria?start=whatsapp&pase=lvp1."))
        self.assertTrue(link.endswith("&text=Sigo%20ac%C3%A1"))
        with self.assertRaises(LinkviaError):
            LinkviaBot(webhook_secret=SECRET).pase_link("wa-1")
        self.assertIn("/@otro?pase=", LinkviaBot(webhook_secret=SECRET, agent="@otro").pase_link("wa-1"))
        self.assertTrue(LinkviaBot(webhook_secret=SECRET).pase_link("x", handle="a_b", app_url="http://localhost:5173/").startswith("http://localhost:5173/@a_b?pase="))

