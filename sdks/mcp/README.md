# Linkvia en Claude (servidor MCP)

Para el dueño de un negocio que usa Claude: le decís "¿cómo nos fue esta semana?" o "mandá la promo del finde a los clientes de Carlos Paz", y Claude le pregunta a Linkvia. Antes de mandar una difusión te muestra el texto, cómo entendió el grupo y a cuántos les llega, y la manda solo si le decís que sí.

Es un servidor MCP que corre en tu compu (por stdio) con la **clave de API** del negocio (`lv_…`). La clave queda en la configuración de tu compu: nunca la escribas en el chat. No tiene dependencias: alcanza con Node 20 o más nuevo.

## Herramientas

| Herramienta | Qué hace |
| --- | --- |
| `linkvia_negocio` | El nombre, el @, el plan, las charlas del mes y si las difusiones con la clave están prendidas. Solo lee. |
| `linkvia_estadisticas` | Los números de los últimos días (1 a 90): charlas, personas nuevas y que volvieron, cuántas resolvió el bot solo, cuántas pasaron a una persona y por qué, y cuánto tarda el bot. Solo lee. |
| `linkvia_alcance_difusion` | El grupo en palabras y cómo lo entendió Linkvia: a cuántos les llega, a cuántos no y por qué, y cuántas difusiones te quedan esta semana. Solo lee. |
| `linkvia_como_les_fue` | Las últimas difusiones y cómo les fue: a cuántos les llegó, cuántos la leyeron, contestaron o se dieron de baja. Solo números, sin quién. Solo lee. |
| `linkvia_mandar_difusion` | Manda la difusión al grupo que mostró el alcance en los últimos 10 minutos (no a uno inventado). Pide `confirmado: true`, que Claude pone solo cuando le dijiste que sí, y además tu cliente de Claude te pide permiso antes de usarla. No se puede deshacer. |

Los frenos son los de Linkvia, igual que en el panel: solo a quien ya le escribió al negocio, una difusión por semana a cada persona, 2 por semana por negocio, en silencio, con "No recibir más" a un toque y sin teléfonos. Para mandar difusiones con la clave, el dueño tiene que prender **Mandar difusiones con la clave de API** en el panel (Atención).

**Nunca marques "Permitir siempre" en `linkvia_mandar_difusion`.** El permiso que te pide Claude antes de mandarla es tu último control: si lo salteás, un error del modelo o un texto raro que llegue en los datos podría mandar una difusión sin que la veas.

## Instalarlo en Claude Desktop

1. Bajá `linkvia-mcp.js` solo del repo oficial, https://github.com/linkvia/linkvia-agentes (carpeta `sdks/mcp`). Una copia de otro lado podría llevarse tu clave.
2. En Claude Desktop: **Settings → Developer → Edit Config** y sumá:

```json
{
  "mcpServers": {
    "linkvia": {
      "command": "node",
      "args": ["/ruta/a/linkvia-mcp.js"],
      "env": { "LINKVIA_API_KEY": "lv_…la clave de API de tu negocio" }
    }
  }
}
```

3. Reiniciá Claude Desktop. En Claude Code: `claude mcp add linkvia -e LINKVIA_API_KEY=lv_… -- node /ruta/a/linkvia-mcp.js` (con el alcance de siempre, nunca `--scope project`: ese archivo suele subirse al repo). Para que la clave no quede en el historial de la terminal, en bash y zsh empezá el comando con un espacio.

La clave de API está en el panel, en **Seguridad y claves**. La del bot (`lvb_…`) no sirve: solo manda y recibe mensajes. Ojo: la clave de API abre todo el negocio (también las charlas), y queda en texto plano en el archivo de configuración de Claude. Usala solo en una compu tuya, que no compartas, y si se filtra, cambiala ahí mismo y actualizá la configuración. `LINKVIA_API_URL` cambia la dirección de la API (por defecto `https://app.linkvia.com.ar/api`).

## Sin instalar nada: el conector de Linkvia

Si usás Claude, ChatGPT, Codex o Cursor, no hace falta este servidor: agregá en tu IA un conector con la dirección `https://app.linkvia.com.ar/api/mcp`. Tu IA te lleva al panel de Linkvia, entrás con el mail del dueño (sin copiar claves), ves qué IA lo pide y elegís si además de ver los números puede mandar difusiones. Lo desconectás cuando quieras en el panel, en **Seguridad y claves → Conectado con tu IA**.

Cómo agregarlo en cada una:

  - **Claude**: Configuración → Conectores → conector personalizado. En Claude Code: `claude mcp add --transport http linkvia https://app.linkvia.com.ar/api/mcp`.
  - **ChatGPT**: Configuración → Apps, con el modo desarrollador prendido (Configuración avanzada); creá una app con la dirección y OAuth.
  - **Codex**: `codex mcp add linkvia --url https://app.linkvia.com.ar/api/mcp` y `codex mcp login linkvia`.
  - **Cursor**: en `~/.cursor/mcp.json`, `{"mcpServers": {"linkvia": {"url": "https://app.linkvia.com.ar/api/mcp"}}}`.

Grok todavía no. ChatGPT, Codex y Cursor son nuevos: Si en alguna no anda, escribinos a hola@linkvia.com.ar con qué IA usaste y qué error viste.

Este servidor sigue sirviendo para usarlo con la clave de API (por ejemplo, en una compu sin el panel a mano).
