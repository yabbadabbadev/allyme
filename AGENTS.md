# AGENTS.md

Guía operativa para agentes que trabajen en `allyme` o que operen `allyme` vía MCP.

## Arquitectura del monorepo

Monorepo TypeScript gestionado con npm workspaces (`packages/*`, `apps/*`):

- `packages/contracts` (`@allyme/contracts`): tipos compartidos (`TestPlan`, `TestStep`, `TestRunResult`, `RunnerEvent`, `SessionConfig`, etc.) y validadores (`validateTestPlan`). Fuente de verdad para el resto de paquetes.
- `packages/core` (`@allyme/core`): motor _headless_ con Playwright + `@axe-core/playwright` (`./runner`) y generador de informes deterministas `embedded_html` + Markdown (`./report`). **Nunca** debe depender de Electron.
- `packages/ui` (`@allyme/ui`): interfaz gráfica en React 19 + Vite estilo Vitest UI.
- `packages/mcp` (`@allyme/mcp`): servidor MCP local (Streamable HTTP en `127.0.0.1`).
- `apps/desktop` (`@allyme/desktop`): envoltorio Electron multiplataforma (Windows `.exe` NSIS + portable y macOS `.dmg`), provisión de Chromium y servidor HTTP/SSE local para la UI y el MCP.

Consulta el diseño completo en [`docs/superpowers/specs/2027-01-01-allyme-design.md`](docs/superpowers/specs/2027-01-01-allyme-design.md) y las decisiones arquitectónicas en [`docs/adr/README.md`](docs/adr/README.md).

## Instalación y operación de `allyme` vía MCP (para agentes)

### 1. Localizar la URL del servidor MCP

Con la aplicación de escritorio `allyme` abierta, el servidor MCP (Streamable HTTP) escucha exclusivamente en `127.0.0.1`.

- **Puerto preferido:** `http://127.0.0.1:4173/mcp`.
- **Archivo de descubrimiento:** `allyme` escribe `{ "url", "port", "pid" }` en `mcp.json` dentro de `userData`:
  - Windows: `%APPDATA%\allyme\mcp.json`
  - macOS: `~/Library/Application Support/allyme/mcp.json`
  - Linux: `~/.config/allyme/mcp.json`
- Si el puerto `4173` está ocupado, `allyme` asigna automáticamente un puerto libre y lo refleja tanto en `mcp.json` como en la barra superior de la interfaz.

### 2. Conectar el cliente MCP

- **Claude Code (HTTP directo):** `claude mcp add --transport http allyme http://127.0.0.1:4173/mcp`
- **Cursor (HTTP directo):** `{ "mcpServers": { "allyme": { "url": "http://127.0.0.1:4173/mcp" } } }`
- **Antigravity (HTTP directo):** `{ "mcpServers": { "allyme": { "serverUrl": "http://127.0.0.1:4173/mcp" } } }`
- **Claude Desktop (`claude_desktop_config.json`, vía puente local stdio→HTTP):** `{ "mcpServers": { "allyme": { "command": "npx", "args": ["-y", "mcp-remote", "http://127.0.0.1:4173/mcp"] } } }`

### 3. Herramientas MCP disponibles

| Herramienta      | Entrada                                  | Comportamiento                                                                                                                                                              |
| ---------------- | ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `list_plans`     | _(sin parámetros)_                       | Lista los resúmenes (`id`, `name`, `baseUrl`, `testCount`) de los planes válidos en `userData/plans`.                                                                       |
| `get_plan`       | `{ planId: string }`                     | Devuelve el `TestPlan` completo.                                                                                                                                            |
| `save_plan`      | `{ plan: TestPlan }`                     | Valida con `validateTestPlan` y guarda el plan en `userData/plans/<id>.json`.                                                                                               |
| `run_plan`       | `{ planId: string, testIds?: string[] }` | Ejecuta el plan en Chromium con la sesión activa (`ephemeral` o `persistent`), genera `artifact.html` + `artifact.md` y devuelve resumen, violaciones y rutas de evidencia. |
| `stop_run`       | `{ runId: string }`                      | Solicita abortar una ejecución activa iniciada vía MCP.                                                                                                                     |
| `get_run_report` | `{ runId: string }`                      | Devuelve el `TestRunResult` persistido junto con `htmlPath`, `markdownPath`, `videoAttachments` y `warnings`.                                                               |

### 4. Flujo recomendado de operación

1. Llama a `list_plans` para comprobar si ya existe un plan para la URL objetivo.
2. Si creas o actualizas un plan, construye un objeto válido según `TestPlan` (`schemaVersion: 1`, `id`, `name`, `baseUrl`, `locale: 'es' | 'en'`, `tests` con pasos `navigate`, `click`, `fill`, `press`, `waitFor`, `axeCheck`) y guárdalo con `save_plan`.
3. Si el sitio requiere autenticación (borrador/staging), pide a la persona usuaria pulsar **«Abrir sesión persistente»** en `allyme` e iniciar sesión manualmente en el navegador local antes de lanzar la ejecución. Nunca guardes credenciales en planes ni en Git.
4. Ejecuta `run_plan` (opcionalmente filtrando `testIds`).
5. Usa `summary`, `violations`, `htmlPath`, `markdownPath` y `videoAttachments` para redactar una explicación comprensible orientada a la persona usuaria (sin limitarte a trazas crudas de DOM/CSS).

## Restricciones obligatorias

- **Repositorio público:** cero datos privados, nombres propios, credenciales o URLs reales de clientes en código, tests, fixtures o documentación. Usa `https://example.com` o servidores HTTP locales efímeros.
- **Sin API tokens ni LLM embebido:** todo el razonamiento en lenguaje natural ocurre en un agente externo vía MCP.
- **Compatibilidad multiplataforma:** todo script y módulo debe funcionar tanto en macOS como en Windows (rutas con `node:path`, sin comandos exclusivos de POSIX en código de producción).
- **GitHub Actions:** fija siempre las actions a su commit SHA completo de 40 caracteres acompañado del comentario de versión.

## Convenciones de código

### TypeScript estricto

- Tipos explícitos en parámetros y retornos de funciones exportadas y utilidades (`explicit-module-boundary-types`, `explicit-function-return-type`).
- Sin `any` (usa `unknown` + _type narrowing_).
- Sin _non-null assertions_ (`!`) ni directivas `@ts-ignore` / `@ts-expect-error`.
- Imports de tipos separados con `import type` (`consistent-type-imports`).
- Alias `@/` apuntando a `src/` dentro de cada paquete.
- En paquetes con `"rewriteRelativeImportExtensions": true` (`core`, `mcp`, `desktop`), usa extensiones `.ts` en imports relativos. En `packages/ui`, `tsconfig.json` usa `"allowImportingTsExtensions": true` (modo no-emit con Vite) con extensiones `.ts` / `.tsx`. En `packages/contracts`, mantén `.js` bajo `moduleResolution: "NodeNext"`.

### React 19 (`packages/ui`)

- Componentes declarados como funciones flecha con retorno explícito `ReactElement`.
- Imports directos desde `'react'` (sin `import React`, sin `React.*`, sin `FC` / `FunctionComponent` / `VFC`).
- Componentes pequeños (~150–200 líneas) con archivo `.css` local.
- Context Providers con la forma `{ state, actions, meta }`.

### Lint y formato

- **Linter:** `oxlint --deny-warnings` (configuración en `.oxlintrc.json`).
- **Formateador:** `oxfmt` (configuración en `.oxfmtrc.json`). **Nunca** uses Prettier ni ESLint.

### Testing

- **Lógica pura, contratos, core, MCP y desktop:** tests unitarios/integración en Node con Vitest (`*.test.ts` / `*.node.test.ts`).
- **Flujos observables de UI:** Vitest Browser Mode (`@vitest/browser-playwright`) + `@yabbadabbadev/pepito` + MSW (`src/tests/flows/*.browser.test.tsx`), locators semánticos y sin mocks internos.
- **TDD:** escribe el test fallido primero, comprueba que falla y luego implementa lo mínimo para pasarlo.

## Decisiones arquitectónicas (ADR)

El proyecto registra las decisiones arquitectónicas relevantes como **ADR** individuales en [`docs/adr/`](docs/adr/README.md) (formato MADR ligero, validado en CI).

- **Cuándo crear un ADR:** decisiones difíciles de revertir o transversales (fronteras entre paquetes, contratos públicos/MCP, persistencia, seguridad, CI/releases o selección de librerías centrales).
- **Cuándo no crear un ADR:** refactors locales, bugfixes, ajustes de estilo o planes puntuales (los diseños de _feature_ siguen viviendo en `docs/superpowers/specs/`).
- **Cómo crearlo:** ejecuta `npm run adr:new -- "Título de la decisión" --alcance <paquete|ci|repo>`, completa el archivo generado a partir de `docs/adr/0000-plantilla.md` y verifica con `npm run adr:check`.
- **Inmutabilidad:** no reescribas el fondo de un ADR aceptado. Si cambia la decisión, crea un ADR nuevo y actualiza solo el campo `**Estado:**` del anterior a `Superada por ADR-XXXX`.
- **Referencias en código:** usa comentarios `// ADR-XXXX` en los puntos clave donde una decisión no sea obvia.
- **Trabajo en paralelo (Orca):** si dos PRs toman el mismo número `NNNN`, al hacer _rebase_ renumera tu ADR al siguiente entero libre, actualiza su encabezado `# ADR-NNNN:` y cualquier referencia al ID o archivo anterior (metadatos `Superada por ADR-XXXX`, enlaces Markdown y comentarios `// ADR-XXXX` en código), ejecuta `npm run adr:sync` y comprueba `npm run adr:check`.

## Comandos de verificación

Al arrancar un subworktree nuevo:

```bash
npm ci
```

Validación completa obligatoria antes de abrir o marcar una PR como _Ready_:

```bash
npm ci && npm test -- --run && npm run lint && npm run format:check && npm run adr:check && npm run build
```

Comandos individuales:

- `npm test -- --run`: ejecuta todos los proyectos Vitest sin modo _watch_.
- `npm run lint`: ejecuta `oxlint --deny-warnings`.
- `npm run format`: aplica formato con `oxfmt`.
- `npm run format:check`: comprueba el formato con `oxfmt --check`.
- `npm run adr:new -- "Título" [--alcance X] [--estado Y]`: crea un ADR nuevo y actualiza `docs/adr/README.md`.
- `npm run adr:sync`: regenera la tabla índice de `docs/adr/README.md`.
- `npm run adr:check`: valida numeración, metadatos, secciones, referencias e índice de `docs/adr/`.
- `npm run build`: compila todos los workspaces con `tsc` (y Vite en `packages/ui`).
- `npm run dev --workspace=apps/desktop`: compila y arranca la app Electron en local.
- `npm run package --workspace=apps/desktop`: genera los instaladores locales con `electron-builder`.

## Flujo de trabajo (Orca)

1. Cada subissue corresponde a **1 slice = 1 subworktree = 1 PR**.
2. Respeta las fronteras de archivos de tu slice y los contratos exportados por `@allyme/contracts`.
3. Trabaja siempre en tu rama de trabajo; **nunca** hagas merge directo a `main`.
4. Abre la PR en **Draft** incluyendo `Closes #<subissue>` y mencionando `Parte de #<parent>`.
5. Solo pasa la PR a _Ready_ cuando las validaciones locales y de CI estén en verde.
6. Tras aplicar, verificar y subir correcciones de revisión (CodeRabbit u otros revisores), resuelve los hilos correspondientes en GitHub (`resolveReviewThread` vía `gh api graphql`) y comprueba que `mergeStateStatus` no quede bloqueado. Nunca resuelvas hilos pospuestos, descartados o aún en discusión.
7. **Seguimiento de PR con `gh event listen`:** nada más abrir una PR en `github.com` (o seguir una PR abierta a la espera de revisión, CI o merge), lánzala en segundo plano con `gh event listen --resource <PR_URL> --event com.github.pull_request.review.submitted.v1,com.github.pull_request.state.changed.v1,com.github.pull_request.check_suite.status.changed.v1` (sin `--follow` ni bucles de _polling_). Lee el estado actual una vez al suscribirte (`gh pr view` / `gh pr checks`), porque no se reenvían eventos anteriores; cuando se dispare un evento, inspecciona qué cambió y vuelve a suscribirte mientras la PR siga abierta.
8. **PR Artifacts visuales en cambios de UI:** en PRs con cambios visibles de UI (`packages/ui` o estilos/plantillas de `packages/core/src/report/`), publica un **PR Artifact** visual con `gh pr-artifact publish` (nombre estable, p. ej. `Informe visual de cambios`) incluyendo capturas reales antes/después (escritorio y ventana mínima `960×640`), métricas si aplican y resumen de verificación. Actualiza el artefacto si cambian las pantallas o el commit `HEAD` (`gh pr-artifact edit <pr> <num> --commit <sha>` cuando solo cambien docs/metadatos). No uses comentarios ni la descripción de la PR para volcar el informe visual completo, y nunca subas capturas temporales al repositorio.
