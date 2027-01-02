# AGENTS.md

Reglas esenciales siempre activas para agentes que trabajen en `allyme`. Los detalles operativos viven en `docs/references/` y se cargan solo bajo demanda.

## Arquitectura del monorepo

Monorepo TypeScript con npm workspaces (`packages/*`, `apps/*`):

- `packages/contracts` (`@allyme/contracts`): tipos compartidos y `validateTestPlan`. Fuente de verdad del resto de paquetes.
- `packages/core` (`@allyme/core`): motor _headless_ con Playwright + `@axe-core/playwright` (`./runner`) e informes `embedded_html` + Markdown (`./report`). **Nunca** depende de Electron.
- `packages/ui` (`@allyme/ui`): interfaz React 19 + Vite estilo Vitest UI.
- `packages/mcp` (`@allyme/mcp`): servidor MCP local (Streamable HTTP en `127.0.0.1`).
- `apps/desktop` (`@allyme/desktop`): Electron multiplataforma (`.exe` NSIS/portable y `.dmg`), Chromium y servidor HTTP/SSE local.

## Restricciones obligatorias

- **Repositorio público:** cero datos privados, nombres propios, credenciales o URLs reales de clientes en código, tests, fixtures o docs. Usa `https://example.com` o servidores HTTP locales efímeros.
- **Sin API tokens ni LLM embebido:** todo el razonamiento en lenguaje natural ocurre en un agente externo vía MCP.
- **Compatibilidad multiplataforma:** todo script y módulo debe funcionar en macOS y Windows (`node:path`, sin comandos exclusivos de POSIX en producción).
- **GitHub Actions:** fija siempre las actions a su commit SHA completo de 40 caracteres acompañado del comentario de versión (validado con `npm run actions:check`).
- **Alineación antes de editar:** si un requisito es ambiguo o contradice una restricción o ADR, señálalo y pide aclaración en lugar de asumir.

## Convenciones de código y testing

- **TypeScript y React 19:** las reglas estrictas (tipos explícitos, sin `any`, sin `!`, sin `@ts-ignore`/`@ts-expect-error`, `import type` separado, componentes flecha e imports directos de `'react'` sin `React.*` ni `FC`) están automatizadas en [`.oxlintrc.json`](.oxlintrc.json) y [`tsconfig.base.json`](tsconfig.base.json) — en `*.test.ts`/`*.test.tsx` se relaja `explicit-function-return-type`.
- **No cubierto por el linter:** retorno explícito `ReactElement` en componentes de `packages/ui`; alias `@/` → `src/` en cada paquete; extensiones en imports relativos (`.ts` en `core`/`mcp`/`desktop`, `.ts`/`.tsx` en `ui`, `.js` en `contracts`); componentes pequeños (~150–200 líneas) con `.css` local; Context Providers `{ state, actions, meta }`.
- **Lint y formato:** `oxlint --deny-warnings` y `oxfmt` ([`.oxfmtrc.json`](.oxfmtrc.json)). **Nunca** uses Prettier ni ESLint.
- **Testing y TDD:** Vitest en Node (`*.test.ts` / `*.node.test.ts`) para lógica pura, contratos, core, MCP y desktop; Browser Mode + `@yabbadabbadev/pepito` + MSW (`src/tests/flows/*.browser.test.tsx`, locators semánticos, sin mocks internos) para UI. Sigue TDD (test fallido → comprobación → implementación mínima).
- **Decision Guards (`// ADR-XXXX`):** si ves `// ADR-XXXX`, lee ese ADR en [`docs/adr/`](docs/adr/README.md) antes de tocar la lógica. Los ADR aceptados son inmutables.

## Verificación

Al arrancar un subworktree nuevo: `npm ci`. Antes de abrir o pasar una PR a _Ready_:

```bash
npm run verify
```

Ejecuta `test -- --run`, `lint`, `format:check`, `adr:check`, `actions:check` y `build` (alineado con `.github/workflows/pr.yml`).

## Flujo de trabajo (Orca)

1. Cada subissue es **1 slice = 1 subworktree = 1 PR**; respeta fronteras de archivos y `@allyme/contracts`.
2. Trabaja siempre en tu rama; **nunca** hagas merge directo a `main`.
3. Abre la PR en **Draft** con `Closes #<subissue>` (y `Parte de #<parent>` si aplica); pásala a _Ready_ solo con checks locales y de CI en verde.
4. **Hilos de revisión:** tras aplicar, verificar y subir correcciones, resuelve los hilos resueltos en GitHub (`resolveReviewThread`) y revisa `mergeStateStatus` → [`orca-pr-workflow.md`](docs/references/orca-pr-workflow.md).
5. **Seguimiento de PR:** suscribe `gh event listen` en segundo plano (sin _polling_) tras abrir o retomar una PR y re-suscríbete tras cada evento mientras siga abierta → [`orca-pr-workflow.md`](docs/references/orca-pr-workflow.md).
6. **PR Artifacts de UI:** en cambios visibles de UI o informes HTML, publica y actualiza un PR Artifact visual antes/después (escritorio + `960×640`) sin subir capturas al repo → [`orca-pr-workflow.md`](docs/references/orca-pr-workflow.md).
7. **Cierre automático al fusionar:** al recibir `state === "MERGED"` en `gh event listen`, audita el worktree (incluyendo `git status --short --ignored`, `headRefOid` para _squash-merge_ y `childWorktreeIds`); si está limpio, ciérralo automáticamente con `orca worktree rm --delete-branch`, y si hay algo pendiente (o ignorados no regenerables), pide confirmación → [`orca-pr-workflow.md`](docs/references/orca-pr-workflow.md).

## Mapa de documentación (cargar bajo demanda)

| Documento                                                                                                  | Cuándo cargarlo                                           |
| ---------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| [`docs/references/mcp-operation.md`](docs/references/mcp-operation.md)                                     | Conectar o operar `allyme` vía MCP (sin guardar claves)   |
| [`docs/references/orca-pr-workflow.md`](docs/references/orca-pr-workflow.md)                               | Revisiones, `gh event listen`, PR Artifacts y auto-cierre |
| [`docs/adr/README.md`](docs/adr/README.md)                                                                 | Crear/renumerar ADRs o leer un `// ADR-XXXX`              |
| [`docs/superpowers/specs/2027-01-01-allyme-design.md`](docs/superpowers/specs/2027-01-01-allyme-design.md) | Arquitectura completa y alcance de fases                  |
