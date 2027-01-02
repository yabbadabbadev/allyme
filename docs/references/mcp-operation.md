# Operación de `allyme` vía MCP

Referencia bajo demanda para agentes externos que conectan con el servidor MCP local de `allyme`. Para la guía de instalación pensada para personas usuarias, consulta [`README.md`](../../README.md#conectar-tu-agente-de-ia-mediante-mcp).

## 1. Localizar la URL del servidor MCP

Con la aplicación de escritorio `allyme` abierta, el servidor MCP (Streamable HTTP) escucha exclusivamente en `127.0.0.1`.

- **Puerto preferido:** `http://127.0.0.1:4173/mcp`.
- **Archivo de descubrimiento:** `allyme` escribe `{ "url", "port", "pid" }` en `mcp.json` dentro de `userData`:
  - Windows: `%APPDATA%\allyme\mcp.json`
  - macOS: `~/Library/Application Support/allyme/mcp.json`
  - Linux: `~/.config/allyme/mcp.json`
- Si el puerto `4173` está ocupado, `allyme` asigna automáticamente un puerto libre y lo refleja tanto en `mcp.json` como en la barra superior de la interfaz.

## 2. Conectar el cliente MCP

- **Claude Code (HTTP directo):** `claude mcp add --transport http allyme http://127.0.0.1:4173/mcp`
- **Cursor (HTTP directo):** `{ "mcpServers": { "allyme": { "url": "http://127.0.0.1:4173/mcp" } } }`
- **Antigravity (HTTP directo):** `{ "mcpServers": { "allyme": { "serverUrl": "http://127.0.0.1:4173/mcp" } } }`
- **Claude Desktop (`claude_desktop_config.json`, vía puente local stdio→HTTP):** `{ "mcpServers": { "allyme": { "command": "npx", "args": ["-y", "mcp-remote", "http://127.0.0.1:4173/mcp"] } } }`

## 3. Herramientas MCP disponibles

| Herramienta      | Entrada                                  | Comportamiento                                                                                                                                                              |
| ---------------- | ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `list_plans`     | _(sin parámetros)_                       | Lista los resúmenes (`id`, `name`, `baseUrl`, `testCount`) de los planes válidos en `userData/plans`.                                                                       |
| `get_plan`       | `{ planId: string }`                     | Devuelve el `TestPlan` completo.                                                                                                                                            |
| `save_plan`      | `{ plan: TestPlan }`                     | Valida con `validateTestPlan` y guarda el plan en `userData/plans/<id>.json`.                                                                                               |
| `run_plan`       | `{ planId: string, testIds?: string[] }` | Ejecuta el plan en Chromium con la sesión activa (`ephemeral` o `persistent`), genera `artifact.html` + `artifact.md` y devuelve resumen, violaciones y rutas de evidencia. |
| `stop_run`       | `{ runId: string }`                      | Solicita abortar una ejecución activa iniciada vía MCP.                                                                                                                     |
| `get_run_report` | `{ runId: string }`                      | Devuelve el `TestRunResult` persistido junto con `htmlPath`, `markdownPath`, `videoAttachments` y `warnings`.                                                               |

## 4. Flujo recomendado de operación

1. Llama a `list_plans` para comprobar si ya existe un plan para la URL objetivo.
2. Si creas o actualizas un plan, construye un objeto válido según `TestPlan` (`schemaVersion: 1`, `id`, `name`, `baseUrl`, `locale: 'es' | 'en'`, `tests` con pasos `navigate`, `click`, `fill`, `press`, `waitFor`, `axeCheck`) y guárdalo con `save_plan`.
3. Si el sitio requiere autenticación (borrador/staging), pide a la persona usuaria pulsar **«Abrir sesión persistente»** en `allyme` e iniciar sesión manualmente en el navegador local antes de lanzar la ejecución. Nunca guardes credenciales en planes ni en Git.
4. Ejecuta `run_plan` (opcionalmente filtrando `testIds`).
5. Usa `summary`, `violations`, `htmlPath`, `markdownPath` y `videoAttachments` para redactar una explicación comprensible orientada a la persona usuaria (sin limitarte a trazas crudas de DOM/CSS).
