# AGENTS.md

Guía operativa para agentes que trabajen en `allyme` (para operar la app vía MCP, carga la referencia bajo demanda en [`docs/references/mcp-operation.md`](docs/references/mcp-operation.md)).

## Arquitectura del monorepo

Monorepo TypeScript con npm workspaces (`packages/*`, `apps/*`):

- `packages/contracts` (`@allyme/contracts`): tipos compartidos (`TestPlan`, `TestStep`, `TestRunResult`, `RunnerEvent`, `SessionConfig`) y `validateTestPlan`. Fuente de verdad del resto de paquetes.
- `packages/core` (`@allyme/core`): motor _headless_ con Playwright + `@axe-core/playwright` (`./runner`) y generador determinista `embedded_html` + Markdown (`./report`). **Nunca** depende de Electron.
- `packages/ui` (`@allyme/ui`): interfaz React 19 + Vite estilo Vitest UI.
- `packages/mcp` (`@allyme/mcp`): servidor MCP local (Streamable HTTP en `127.0.0.1`).
- `apps/desktop` (`@allyme/desktop`): envoltorio Electron multiplataforma (`.exe` NSIS/portable y `.dmg`), provisión de Chromium y servidor HTTP/SSE local para la UI y el MCP.

Diseño completo: [`docs/superpowers/specs/2027-01-01-allyme-design.md`](docs/superpowers/specs/2027-01-01-allyme-design.md). Decisiones arquitectónicas: [`docs/adr/README.md`](docs/adr/README.md).

## Operación de `allyme` vía MCP

Si vas a conectar o usar `allyme` como servidor MCP (Streamable HTTP en `http://127.0.0.1:4173/mcp` con descubrimiento en `userData/mcp.json`), lee [`docs/references/mcp-operation.md`](docs/references/mcp-operation.md) antes de operar. Nunca guardes credenciales en planes ni en Git.

## Restricciones obligatorias

- **Repositorio público:** cero datos privados, nombres propios, credenciales o URLs reales de clientes en código, tests, fixtures o documentación. Usa `https://example.com` o servidores HTTP locales efímeros.
- **Sin API tokens ni LLM embebido:** todo el razonamiento en lenguaje natural ocurre en un agente externo vía MCP.
- **Compatibilidad multiplataforma:** todo script y módulo debe funcionar en macOS y Windows (rutas con `node:path`, sin comandos exclusivos de POSIX en código de producción).
- **GitHub Actions:** fija siempre las actions a su commit SHA completo de 40 caracteres acompañado del comentario de versión.

## Convenciones de código

### TypeScript y React 19

Las reglas estrictas de TypeScript y React 19 (tipos explícitos, sin `any`, sin `!`, sin `@ts-ignore`/`@ts-expect-error`, `import type` separado, componentes como funciones flecha e imports directos desde `'react'` sin `React.*` ni `FC`) están aplicadas automáticamente en [`.oxlintrc.json`](.oxlintrc.json) y [`tsconfig.base.json`](tsconfig.base.json) — en `*.test.ts`/`*.test.tsx` se relaja `explicit-function-return-type`.

Convenciones no cubiertas por el linter:

- Retorno explícito `ReactElement` en componentes de `packages/ui` (`.oxlintrc.json` exige retorno explícito, pero no el tipo concreto).
- Alias `@/` apuntando a `src/` dentro de cada paquete.
- Extensiones en imports relativos según paquete: `.ts` en `core`, `mcp` y `desktop` (`rewriteRelativeImportExtensions`); `.ts`/`.tsx` en `packages/ui` (`allowImportingTsExtensions` con Vite); `.js` en `packages/contracts` (`NodeNext`).
- Componentes de `packages/ui` pequeños (~150–200 líneas) con archivo `.css` local.
- Context Providers con la forma `{ state, actions, meta }`.

### Lint, formato y testing

- **Linter y formateador:** `oxlint --deny-warnings` y `oxfmt` ([`.oxfmtrc.json`](.oxfmtrc.json)). **Nunca** uses Prettier ni ESLint.
- **Tests en Node:** Vitest (`*.test.ts` / `*.node.test.ts`) para contratos, lógica pura, core, MCP y desktop.
- **Tests de UI (outside-in):** Vitest Browser Mode (`@vitest/browser-playwright`) + `@yabbadabbadev/pepito` + MSW (`src/tests/flows/*.browser.test.tsx`), locators semánticos y sin mocks internos.
- **TDD:** test fallido primero → comprobar que falla → implementación mínima.

## Decisiones arquitectónicas (ADR)

Registra decisiones difíciles de revertir o transversales (fronteras entre paquetes, contratos públicos/MCP, persistencia, seguridad, CI/releases o librerías centrales) en [`docs/adr/`](docs/adr/README.md) usando `npm run adr:new -- "Título" --alcance <paquete|ci|repo>`. Los ADR aceptados son inmutables (si cambian, crea uno nuevo y marca el anterior como `Superada por ADR-XXXX`). Consulta [`docs/adr/README.md`](docs/adr/README.md) para estados válidos, reglas de renumeración en paralelo y cuándo **no** crear uno.

Si ves un comentario `// ADR-XXXX` en el código, lee ese ADR antes de modificar la lógica asociada.

## Comandos de verificación

Al arrancar un subworktree nuevo: `npm ci`.

Validación completa obligatoria antes de abrir o marcar una PR como _Ready_ (alineada con `.github/workflows/pr.yml`):

```bash
npm ci && npm test -- --run && npm run lint && npm run format:check && npm run adr:check && npm run build
```

Comandos habituales fuera de la puerta de CI:

- `npm run format`: aplica formato con `oxfmt`.
- `npm run adr:new -- "Título" [--alcance X] [--estado Y]` / `npm run adr:sync`: crea un ADR o regenera el índice.
- `npm run dev --workspace=apps/desktop`: arranca la app Electron en local (requiere `build`).
- `npm run package --workspace=apps/desktop`: genera los instaladores locales con `electron-builder`.

## Flujo de trabajo (Orca)

1. Cada subissue corresponde a **1 slice = 1 subworktree = 1 PR**.
2. Respeta las fronteras de archivos de tu slice y los contratos exportados por `@allyme/contracts`.
3. Trabaja siempre en tu rama de trabajo; **nunca** hagas merge directo a `main`.
4. Abre la PR en **Draft** incluyendo `Closes #<subissue>` y mencionando `Parte de #<parent>`.
5. Pasa la PR a _Ready_ solo cuando las validaciones locales y de CI estén en verde.
6. Tras aplicar, verificar y subir correcciones de revisión (CodeRabbit u otros revisores), resuelve los hilos correspondientes en GitHub (`resolveReviewThread` vía `gh api graphql`) y comprueba que `mergeStateStatus` no quede bloqueado. Nunca resuelvas hilos pospuestos, descartados o aún en discusión.
7. **Seguimiento de PR con `gh event listen`:** nada más abrir una PR en `github.com` (o seguir una abierta a la espera de revisión, CI o merge), lánzala en segundo plano con `gh event listen --resource <PR_URL> --event com.github.pull_request.review.submitted.v1,com.github.pull_request.state.changed.v1,com.github.pull_request.check_suite.status.changed.v1` (sin `--follow` ni bucles de _polling_). Lee el estado actual una vez al suscribirte (`gh pr view` / `gh pr checks`), porque no se reenvían eventos anteriores; cuando se dispare un evento, inspecciona qué cambió y vuelve a suscribirte mientras la PR siga abierta.
8. **PR Artifacts visuales en cambios de UI:** en PRs con cambios visibles de UI (`packages/ui` o estilos/plantillas de `packages/core/src/report/`), publica un **PR Artifact** visual con `gh pr-artifact publish` (nombre estable, p. ej. `Informe visual de cambios`) incluyendo capturas reales antes/después (escritorio y ventana mínima `960×640`), métricas si aplican y resumen de verificación. Actualiza el artefacto si cambian las pantallas o el commit `HEAD` (`gh pr-artifact edit <pr> <num> --commit <sha>` cuando solo cambien docs/metadatos). No uses comentarios ni la descripción de la PR para volcar el informe visual completo, y nunca subas capturas temporales al repositorio.
9. **Cierre automático del worktree al fusionarse la PR:** al recibir el evento `com.github.pull_request.state.changed.v1` con `state === "MERGED"` en `gh event listen` (coherente con la auditoría de la skill `close-orca-worktree`, autorizando cierre sin confirmación adicional solo si el worktree está limpio y fusionado):
   - Audita el worktree con `orca worktree current` (lee `identity.key`, `baseRef`, `linkedPR` y `childWorktreeIds`), `git fetch origin`, `git status --short --ignored`, `git stash list`, `git log <baseRef>..HEAD --oneline` y `gh pr view <linkedPR> --json state,mergedAt,headRefOid,url`.
   - **Nota de _squash-merge_:** con la PR en `MERGED`, `git log <baseRef>..HEAD` puede seguir listando los commits de la rama porque el SHA cambia; comprueba que `HEAD` coincida con (o sea ancestro de) `headRefOid` de la PR fusionada para descartar commits locales posteriores al merge.
   - Confirma que no haya cambios sin confirmar, archivos sin seguimiento, stashes, commits locales posteriores al merge ni subworktrees abiertos (`childWorktreeIds` vacío). Trata cualquier entrada ignorada (`!!`) distinta de salidas regenerables (`node_modules/`, `dist/`, `build/`, `out/`, `release/`, `coverage/` o `*.tsbuildinfo`, p. ej. `.env*`, `.allyme/` o `artifacts/`) como pendiente que requiere confirmación.
   - Si todo está limpio y fusionado, presenta un breve resumen de auditoría y cierra automáticamente el worktree con `orca worktree rm --worktree "identity:<identity.key>" --delete-branch --json` (recuerda que `stopsCaller: true` detiene la sesión actual al ejecutarse desde dentro del propio worktree). Si queda cualquier cosa pendiente, **no** cierres: informa y pide confirmación explícita. Nunca uses `--force` salvo indicación expresa.
