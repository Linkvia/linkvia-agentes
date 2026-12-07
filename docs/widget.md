# Widget de Linkvia para tu web

Con una línea de código, tu web tiene un botón de chat con tu agente, como el botón de WhatsApp. La persona toca el botón, entra con su celular (o, si lo prendés, chatea sin cuenta) y habla con tu agente. La charla es la misma que en la app de Linkvia: si después abre la app, sigue ahí, y tu negocio queda en su lista de chats.

## Ponerlo en tu web

Pegá esta línea en tu página, antes de `</body>` (también anda en el `<head>`). Cambiá `pizzeria` por el @ de tu negocio:

```html
<script src="https://app.linkvia.com.ar/widget.js" data-handle="pizzeria" async></script>
```

Aparece un globito abajo a la derecha. En el panel del negocio, en **QR y botón para tu web**, la línea ya sale armada con tus opciones y un botón para copiarla.

Si tu web está en WordPress, Tienda Nube, Wix u otro armador: buscá la opción para "agregar código personalizado" o "scripts en el pie de página" y pegala ahí.

## No hace más lenta tu web

El widget está hecho para no tocar la velocidad de tu sitio ni tu puntaje de PageSpeed:

- Pesa menos de 6 KB comprimido (un test lo controla en cada cambio: el límite es 5,75 KB).
- Se carga con `async`: nunca frena el resto de la página. Se dibuja cuando el navegador está libre.
- No usa librerías, fuentes ni imágenes de afuera: los íconos van dentro del mismo archivo.
- El chat (la app de Linkvia en un iframe) se carga recién cuando la persona toca el botón. Antes de eso no hay ningún pedido a Linkvia, ni cookies, ni nada guardado en el navegador. Al pasar el mouse por el botón el navegador prepara la conexión, así abre más rápido.
- El botón flota sobre la página: no mueve nada de lugar (sin saltos de diseño).
- Si Linkvia estuviera caído, tu web sigue igual; solo el chat no abriría.
- Va dentro de un shadow DOM: tus estilos no lo rompen y los suyos no tocan tu página. No crea variables globales.

## Dos formatos

**Globito flotante** (el de siempre): un botón redondo en una esquina que abre el chat en un panel. En el celular el chat ocupa toda la pantalla, con una cruz arriba para cerrarlo.

**Chat dentro de la página:** el chat va en un lugar de tu página que vos elegís, por ejemplo en la sección "Hacé tu pedido". Poné un contenedor donde quieras el chat y apuntá el widget a él:

```html
<div id="linkvia-chat"></div>
<script src="https://app.linkvia.com.ar/widget.js" data-handle="pizzeria" data-mode="inline" data-target="#linkvia-chat" async></script>
```

Antes de que la persona lo toque, el recuadro muestra una **charla de muestra** que se va escribiendo sola, en loop: la persona tipea, el agente aparece "escribiendo…" y contesta. Así se entiende de un vistazo para qué sirve. Al tocarlo se carga el chat de verdad. Las frases las elegís con `data-demo`, separadas por `|` y turnándose (la persona, tu agente, la persona…; hasta 6 frases de 140 letras):

```html
<script src="https://app.linkvia.com.ar/widget.js" data-handle="pizzeria" data-mode="inline" data-target="#linkvia-chat"
  data-demo="Hola, ¿tienen delivery?|¡Hola! Sí, hasta las 23 h. ¿Qué te gustaría pedir?" async></script>
```

Sin `data-demo` usamos unas frases que sirven para cualquier rubro. La muestra no pide nada a la red, se mueve solo mientras está en pantalla y, si la persona tiene activado "reducir movimiento", se ve quieta con todas las frases.

¿Preferís otra cosa? Con `data-load="click"` se ve un recuadro con tu ícono y un botón "Abrir el chat". Con `data-load="visible"` no hay nada antes: el chat se carga solo cuando el recuadro aparece en pantalla. Sin `data-target`, el chat va justo donde está el `<script>`.

## Opciones

Todas son atributos `data-` del `<script>`. Solo `data-handle` es obligatorio.

| Atributo | Para qué | Ejemplo |
|---|---|---|
| `data-handle` | El @ de tu negocio | `pizzeria` |
| `data-text` | Un mensaje que queda escrito (la persona lo puede cambiar antes de mandarlo) | `Hola, quiero hacer un pedido` |
| `data-start` | Nombre de campaña, para ver en el panel cuántos chats vinieron de la web | `web-home` |
| `data-ref` | Qué anuncio, producto o sección es esta página. Tu bot lo recibe en cada mensaje. Letras, números y `- _ . : /`, hasta 100 | `anuncio-123` |
| `data-pase` | Un pase firmado para quien ya entró a tu web: tu bot sabe quién es (ver abajo). Se arma del lado de tu sistema en cada página, nunca en el navegador | `lvp1.eyJo…` |
| `data-mode` | `bubble` (globito, por defecto) o `inline` (dentro de la página) | `inline` |
| `data-target` | En `inline`: dónde va el chat (selector CSS) | `#linkvia-chat` |
| `data-load` | En `inline`, qué se ve antes del chat: `demo` (charla de muestra, por defecto), `click` (botón) o `visible` (el chat ya cargado) | `click` |
| `data-demo` | En `inline` con `demo`: las frases de la muestra, separadas por `\|` | `Hola\|¡Hola! ¿En qué te ayudo?` |
| `data-greet` | En el globito: un mensaje que aparece al lado del botón, como si te escribiera el negocio (hasta 200 letras). Va una vez por página y se va si la persona lo cierra; si lo toca, se abre el chat. No se guarda ni le llega a tu bot | `¿Te ayudo a elegir?` |
| `data-greet-after` | Cuántos segundos espera para mostrarlo, de 0 a 600 (10 por defecto) | `20` |
| `data-greet-path` | Solo en esa página y las de adentro (`/menu` vale para `/menu/pizzas`, no para `/menues`). Sin esto, en todas | `/menu` |
| `data-notify` | En el globito, `on`: si la persona cerró el chat y le respondés, el botón muestra cuántos mensajes nuevos tiene y "Nuevo mensaje de" quien respondió (tu agente o la persona del equipo). El texto del mensaje no se muestra. Apagado por defecto; en el panel se prende con **Avisar los mensajes nuevos con el chat cerrado** | `on` |
| `data-preset` | Estilo listo: `linkvia` (por defecto) o `whatsapp` (ícono de teléfono, verde `#25D366`) | `whatsapp` |
| `data-color` | Color del botón: `#rrggbb`, `rgb(...)`, `hsl(...)` o un nombre | `#ff6b4a` |
| `data-icon-color` | Color del ícono (blanco por defecto) | `#111b21` |
| `data-icon` | `linkvia`, `whatsapp`, `chat`, o la dirección de tu propio ícono (SVG o PNG) | `/img/logo.svg` |
| `data-position` | `right` (por defecto) o `left` | `left` |
| `data-size` | Tamaño del globito en píxeles, de 40 a 96 (60 por defecto) | `56` |
| `data-offset` | Distancia al borde, en píxeles (20 por defecto). También `data-offset-x` y `data-offset-y` | `24` |
| `data-width`, `data-height` | Tamaño del panel (globito) o del chat (inline). En px, %, vh, vw o rem | `420`, `70vh` |
| `data-launcher-text` | En el globito: un texto al lado del ícono y el botón pasa a ser alargado, como una pastilla (hasta 30 letras). Con el chat abierto vuelve a ser la cruz redonda | `Pedí por chat` |
| `data-launcher` | En el globito, `none`: no se dibuja el botón y el chat se abre solo desde tu web (ver "Abrirlo desde tu página"). Con el chat abierto aparece la cruz para cerrarlo | `none` |
| `data-label` | Lo que lee un lector de pantalla y el cartelito al pasar el mouse | `Pedí por chat` |

Un mensaje automático a los 20 segundos en la carta:

```html
<script src="https://app.linkvia.com.ar/widget.js" data-handle="pizzeria" data-greet="¿Te ayudo a elegir?" data-greet-after="20" data-greet-path="/menu" async></script>
```

Un botón con texto, que se entiende sin mirar el ícono:

```html
<script src="https://app.linkvia.com.ar/widget.js" data-handle="pizzeria" data-launcher-text="Pedí por chat" async></script>
```

Si tu web ya tiene su botón "Hacé tu pedido", sin globito: el chat se abre desde ese botón con `linkvia:open`.

```html
<script src="https://app.linkvia.com.ar/widget.js" data-handle="pizzeria" data-launcher="none" async></script>
<button onclick="document.dispatchEvent(new CustomEvent('linkvia:open'))">Hacé tu pedido</button>
```

Un ejemplo con todo al estilo del botón de WhatsApp, a la izquierda y un poco más chico:

```html
<script src="https://app.linkvia.com.ar/widget.js" data-handle="pizzeria" data-preset="whatsapp" data-position="left" data-size="52" async></script>
```

En el globito, el menú del chat (⋮) tiene **Ampliar ventana**: el panel se agranda hasta casi toda la pantalla, y **Achicar ventana** lo vuelve a su tamaño. Quien chatea sin cuenta también puede **Buscar en la conversación** y **Descargar conversación** (un .txt en su equipo).

Si ponés un ícono propio con `data-icon`, esa imagen se baja al cargar la página (es la única excepción a "nada antes del clic"); conviene que sea un SVG chico. Un valor que no se entiende (un color mal escrito, por ejemplo) se ignora y queda el de por defecto.

## Abrirlo desde tu página

Para que un botón o un link tuyo ("Escribinos") abra el chat, mandá un evento. No hace falta ninguna variable global:

```html
<button onclick="document.dispatchEvent(new CustomEvent('linkvia:open'))">Escribinos</button>
```

También están `linkvia:close` y `linkvia:toggle`. Si tenés más de un widget en la misma página, indicá cuál: `new CustomEvent('linkvia:open', { detail: { handle: 'pizzeria' } })`. Con el teclado, `Esc` cierra el chat.

## Chatear sin cuenta (invitados)

Viene prendido: la gente te puede escribir desde tu web sin entrar con el celular. También vale para tu link (`/@tu-negocio`) y tu QR: quien lo abre sin tener cuenta en Linkvia elige **Chatear sin cuenta** o **Entrar con mi celular**, y como invitado ve solo tu chat. Si preferís que siempre entren con su celular, apagalo en el panel: **Compartir → Chatear sin cuenta desde tu web, tu link o tu QR**.

Con la llave prendida, al abrir el widget la persona elige **Chatear sin cuenta** (marca que tiene 18 años o más y acepta los Términos) o **Entrar con mi celular**.

- Como invitado puede escribir, tocar botones y usar el menú de atajos, y la atiende tu bot o alguien de tu equipo desde Atención.
- Puede mandar fotos (también con la **Cámara**), videos y documentos de hasta 3 MB y su **Ubicación**, hasta 20 archivos por día, como cualquiera desde **Adjuntar**. No puede mandar audios, compartir datos (no hay teléfono ni perfil) ni aceptar avisos. Si tu bot le pide datos, le aparece "Para compartir tus datos, entrá con tu celular".
- Queda guardado solo en ese navegador y solo para tu negocio: no sirve para hablar con otros agentes. Un link de invitación a un agente privado siempre pide entrar con el celular.
- Si después entra con su celular (desde el widget o desde la app), la charla pasa a su cuenta y tu negocio queda en su lista de chats. Si ya tenía un chat con vos, sigue en ese.
- Cuando tu bot lo pasa a una persona (o le ofrece un aviso para más adelante), le aparece **Para que te llegue la respuesta aunque cierres esta pantalla**, con **Entrá con tu celular** (gratis, recomendado), **Avisame por mail** y, si lo tenés prendido, **Seguir por WhatsApp**. Lo puede cerrar con "Ahora no". Si deja su mail (lo confirma con un código), cuando le contestás y no lo leyó en un par de minutos le llega un mail "Te contestaron en Linkvia" con un link para volver a la charla. El mail no lleva el texto de la charla y vos no lo ves; se borra a los 30 días, con "No avisarme más" o si entra con su celular.
- En Atención aparece como "Invitado" con un código corto. Tu bot lo recibe con `user.guest: true` (ver [Conectar el bot de un negocio](conectar-un-bot.md)).
- Cada charla cuenta para tu plan igual que en la app. Hay topes para que nadie lo use para molestarte: invitados nuevos por hora desde una misma conexión y por día en tu negocio, y mensajes por minuto y por día de cada invitado.
- Un invitado que no vuelve en 90 días se borra con su charla.
- Los agentes privados nunca aceptan invitados.

## Seguir por WhatsApp

Si te preocupa perder a quien no quiere otra app, podés ofrecer seguir la charla en el WhatsApp de tu negocio. Viene apagado: prendelo en el panel, **Compartir → Seguir por WhatsApp**, con el número de WhatsApp de tu negocio. Solo lo puede cambiar el dueño (con la clave de API sola no se puede, para que nadie mande a tus clientes al WhatsApp de otro), y cada cambio queda en el registro.

- Aparece **Seguir por WhatsApp** arriba del campo de texto, en el widget de tu web y en el chat sin cuenta (tu link o tu QR abiertos por alguien sin cuenta). A quien ya usa la app de Linkvia con su cuenta no se le muestra.
- Al tocarlo se abre tu WhatsApp con un mensaje listo: un saludo y lo último que la persona escribió (hasta 3 mensajes, recortados), así no repite todo. Lo que contestó tu agente no va. La persona lo puede cambiar antes de mandarlo.
- En el panel ves cuántas personas lo tocaron este mes y el anterior (cada una cuenta una vez por día). Si son muchas, puede ser una señal de que algo del chat no convence: contanos.
- Los agentes privados no lo muestran.

## Privacidad

- Tu bot sabe desde qué página le escriben: recibe en cada mensaje la página donde está el widget, solo el dominio y la ruta (`https://tuweb.com/carta`), y tu `data-ref` si lo pusiste. Lo que va después de `?` o `#` no se manda nunca, porque ahí suele haber datos personales o de campañas. El iframe se abre con `no-referrer`, así el navegador tampoco manda la dirección completa. No pongas datos de la persona en la ruta ni en `data-ref`.
- La página y el `data-ref` los informa el navegador de la persona, así que alguien los puede falsear. Usalos para dar contexto ("veo que estás mirando la cabaña El Tero Pensativo"), no para dar permisos ni precios especiales.
- Si en tu web la gente entra con su usuario, podés poner en la página un `data-pase` firmado con tu `webhookSecret` (con el SDK: `signPase` en Node o `sign_pase` en Python). Al abrir el chat, tu bot recibe el evento `start` con `start.signed.ref`, y ese sí no se puede falsear. Armalo para cada persona, corto (una hora alcanza) y con un `ref` al azar, sin datos personales. Detalle en "Entrar ya reconocido" de la guía para conectar un bot.
- Tu web no ve los mensajes ni a la persona: el chat vive en el dominio de Linkvia y el navegador lo separa de tu página. Si prendés `data-notify`, tu web se entera de cuándo llega una respuesta y del nombre de quien respondió, nunca del texto. Tu agente recibe lo mismo que en la app: el seudónimo y solo los datos que la persona aceptó compartir.
- Solo la vista del chat (`/@negocio?embed=1`) se puede mostrar dentro de otra web; el resto de la app y el panel, no.
- Si tu agente es privado (panel → **Acceso**), el widget abre el chat solo para quien ya es miembro: a los demás les llega el link de invitación, no el widget.
- **Seguir por WhatsApp** no le pasa nada a WhatsApp ni a Meta: el mensaje lo arma el navegador de la persona con lo que ella escribió y lo manda ella desde su WhatsApp. Linkvia solo cuenta cuántas veces se tocó el botón, sin guardar el texto ni el número de la persona.
