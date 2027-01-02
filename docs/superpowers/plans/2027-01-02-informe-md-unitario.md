# Resumen Markdown Unitario por Auditoría — Plan de Implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Mover las acciones «Copiar MD» y «Descargar .md» fuera del menú global `Informe ▾` hacia la cabecera de la ficha de cada test (`FailureInspector`), sirviendo al vuelo un resumen Markdown filtrado exclusivamente al `testId` seleccionado mediante la plantilla existente de `@allyme/core/report`.

**Architecture:** `@allyme/core/report` expone una nueva función pura `renderTestAgentMarkdownSummary` que reutiliza `renderAgentMarkdownSummary` sobre un `ReportViewModel` de un único test. `apps/desktop/src/localApiServer.ts` guarda `baseUrl` en `RunRecord`, persiste `run-report.json` también para runs iniciados desde la UI (compatible con `packages/mcp`), y expone `GET /api/artifacts/:runId/tests/:testId/agent-summary.md` (leyendo de memoria o de `run-report.json`). `packages/ui` retira las dos acciones de `ReportMenu`, añade un componente compacto `TestSummaryActions` en la cabecera de `FailureInspector` y consume el nuevo endpoint con caché por `(runId, testId)`.

**Tech Stack:** TypeScript (strict), React 19 + Vite, Node `node:http` / `node:fs/promises`, Vitest (Node + Browser Mode con `@yabbadabbadev/pepito` + MSW), `oxlint` / `oxfmt`.

**Spec:** [2027-01-02-informe-md-unitario-design.md](../specs/2027-01-02-informe-md-unitario-design.md)

## Global Constraints

- Cero dependencias de Electron en `packages/core` y `packages/contracts`; `packages/ui` **no** depende de `@allyme/core`.
- Compatibilidad multiplataforma macOS y Windows (`node:path`, sin comandos exclusivos de POSIX).
- Repositorio público: usar únicamente `https://example.com` o servidores HTTP locales efímeros en tests y fixtures.
- Reglas estrictas de TypeScript/React 19 (`.oxlintrc.json`): tipos explícitos, retorno `ReactElement` en componentes UI, sin `any`, sin `!`, sin `@ts-ignore`/`@ts-expect-error`, `import type` separado, extensiones explícitas en imports relativos (`.ts`/`.tsx`).
- Lint/formato con `oxlint --deny-warnings` y `oxfmt` (nunca Prettier ni ESLint).
- Preservar intactos `artifact.html`, `artifact.md`, `agent-summary.md`, `GET /api/artifacts/:runId/agent-summary.md` y las respuestas MCP (`agentMarkdownPath`).
- TDD en cada tarea: test fallido → comprobación de fallo → implementación mínima → test en verde → commit.

## Review Focus

1. `runId` o `testId` inexistente en `GET /api/artifacts/:runId/tests/:testId/agent-summary.md` → responde `404` JSON sin filtrar stack ni rutas del sistema. *(Cubierto en Task 2)*
2. `runId` o `testId` con `..`, `%2e%2e`, separadores `/` o `\` o byte nulo → responde `400` sin leer fuera de `runsDir`. *(Cubierto en Task 2)*
3. Ejecución con varios tests (uno fallido y uno pasado): el Markdown de cada test no mezcla violaciones, pasos ni conteos del otro, y el test pasado muestra «No se detectaron violaciones WCAG.» y «No hubo tests fallidos ni detenidos.». *(Cubierto en Task 1)*
4. `run-report.json` en disco tras reinicio sin campo `baseUrl` o con JSON corrupto/inválido → sin `baseUrl` responde `200` omitiendo `URL base`; si el JSON está corrupto o no cumple la forma mínima de `TestRunResult`, responde `404` en lugar de `500`. *(Cubierto en Task 2)*
5. Cambio de test seleccionado en `FailureInspector` tras un run completado → solicita y descarga el `.md` del nuevo `testId` sin reutilizar la caché del test previo, y los botones permanecen deshabilitados en `idle`, en `running` y tras cambiar de plan. *(Cubierto en Task 3)*

## Estructura de archivos

- **Modificar:** `packages/core/src/report/agentMarkdownTemplate.ts` — añadir `TestAgentMarkdownInput` y `renderTestAgentMarkdownSummary`.
- **Modificar:** `packages/core/src/report/index.ts` — re-exportar `renderTestAgentMarkdownSummary` y `TestAgentMarkdownInput`.
- **Modificar:** `packages/core/src/report/agentMarkdownTemplate.node.test.ts` — tests unitarios de `renderTestAgentMarkdownSummary`.
- **Modificar:** `apps/desktop/src/reportsStore.ts` — añadir `RUN_REPORT_FILENAME`, `writeRunReport` y `readRunReport` (reutilizando `writeJsonFileAtomic`).
- **Modificar:** `apps/desktop/src/localApiServer.ts` — guardar `baseUrl` en `RunRecord`, persistir `run-report.json` al cerrar runs de UI y añadir `GET`/`HEAD /api/artifacts/:runId/tests/:testId/agent-summary.md`.
- **Modificar:** `apps/desktop/src/localApiServer.node.test.ts` — tests HTTP del nuevo endpoint (memoria, disco tras reinicio, 404, 400 traversal, JSON corrupto, sin `baseUrl`).
- **Modificar:** `packages/ui/src/api/runnerClient.ts` — añadir `fetchTestAgentSummaryMarkdown`.
- **Modificar:** `packages/ui/src/utils/agentSummary.ts` — añadir `buildTestAgentSummaryFilename`.
- **Crear:** `packages/ui/src/components/FailureInspector/TestSummaryActions.tsx` — grupo compacto «Copiar MD» / «Descargar .md» con caché por `(runId, testId)` e invalidación al cambiar `runId` o limpiar informes.
- **Modificar:** `packages/ui/src/components/FailureInspector/FailureInspector.tsx` y `FailureInspector.css` — montar `TestSummaryActions` en la cabecera con layout adaptable a `960×640`.
- **Modificar:** `packages/ui/src/components/ReportMenu/ReportMenu.tsx` — retirar «Copiar resumen MD», «Descargar .md», su estado/caché y el separador sobrante.
- **Modificar:** `packages/ui/src/mocks/handlers.ts` — añadir handler `GET /api/artifacts/:runId/tests/:testId/agent-summary.md`.
- **Modificar:** `packages/ui/src/tests/flows/testRunner.browser.test.tsx` — actualizar flujo para verificar ausencia en `Informe ▾`, presencia/estado en `FailureInspector`, cambio de test sin colisión de caché, descarga y aviso accesible en `404`.

---

### Task 1: Renderizador Markdown unitario en `@allyme/core/report`

**Files:**
- Modify: `packages/core/src/report/agentMarkdownTemplate.ts`
- Modify: `packages/core/src/report/index.ts`
- Test: `packages/core/src/report/agentMarkdownTemplate.node.test.ts`

**Interfaces:**
- Consumes: `TestCaseResult`, `TestRunResult` de `@allyme/contracts`; `ReportViewModel`, `ReportTestView`, `ReportSummary`, `formatTestStatusEs` de `./htmlTemplate.ts`; `renderAgentMarkdownSummary` de `./agentMarkdownTemplate.ts`.
- Produces:
  ```ts
  export interface TestAgentMarkdownInput {
    run: Pick<TestRunResult, 'runId' | 'planId' | 'planName' | 'startedAt' | 'finishedAt'>;
    test: TestCaseResult;
    baseUrl?: string;
    attachedVideoNames?: string[];
    oversizedVideos?: Array<{ fileName: string; sizeBytes: number }>;
  }

  export function renderTestAgentMarkdownSummary(input: TestAgentMarkdownInput): string;
  ```
  (re-exportado desde `@allyme/core/report`).

- [ ] **Step 1: Escribir tests fallidos en `packages/core/src/report/agentMarkdownTemplate.node.test.ts`**

  Añadir un bloque `describe('renderTestAgentMarkdownSummary', ...)` que pruebe:
  - Test fallido con violaciones: incluye el encabezado `# Resumen para agente: <planName> — <testName>`, `planId`, `runId`, `testId`, `baseUrl` (sanitizada), estado en español, conteo de violaciones **solo** de ese test, hallazgos agrupados por prioridad (`critical` → `minor`) y pasos para reproducir solo de ese test.
  - Aislamiento entre tests: dado un `run` con dos tests (`test-home` fallido y `test-contact` pasado), la salida para `test-contact` **no** contiene selectores, reglas ni nombres de `test-home`, y sí contiene `No se detectaron violaciones WCAG.` y `No hubo tests fallidos ni detenidos.`.
  - Omite la línea `URL base` cuando `baseUrl` no está definida.

- [ ] **Step 2: Ejecutar los tests y comprobar que fallan**

  Run: `npx vitest run packages/core/src/report/agentMarkdownTemplate.node.test.ts`
  Expected: FAIL porque `renderTestAgentMarkdownSummary` no existe.

- [ ] **Step 3: Implementar `renderTestAgentMarkdownSummary` en `packages/core/src/report/agentMarkdownTemplate.ts` y re-exportar en `index.ts`**

  - Construir un `ReportTestView` a partir de `input.test` (sin `assetId` de imágenes) y un `ReportViewModel` con `tests: [testView]`, `summary` calculado solo sobre ese test (`totalTests: 1`), `status` derivado de `input.test.status` (`'passed' | 'failed' | 'stopped' | 'running'`, mapeando `'pending'` a `'stopped'` o preservando la etiqueta de estado si se requiere), `warnings: []`, `assets: {}`, `imageFormatLabel: ''`.
  - Reutilizar `renderAgentMarkdownSummary` pasando `attachedVideoNames: input.attachedVideoNames ?? []` y `oversizedVideos: input.oversizedVideos ?? []`, y ajustar la primera línea `# Resumen para agente: ...` para que incluya el nombre del test (p. ej. vía una opción interna opcional o sustituyendo solo el encabezado inicial) además de incluir `- **Test:** <name> (\`<testId>\`)` y `- **Duración:** <duration>`.
  - Re-exportar `renderTestAgentMarkdownSummary` y `type TestAgentMarkdownInput` en `packages/core/src/report/index.ts`.
  - Mantener `renderAgentMarkdownSummary` sin ningún cambio observable en su salida actual.

- [ ] **Step 4: Ejecutar los tests de `@allyme/core` y el build del paquete**

  Run: `npx vitest run packages/core/src/report/agentMarkdownTemplate.node.test.ts packages/core/src/report/generateReport.node.test.ts && npm run build --workspace @allyme/core`
  Expected: PASS y compilación TypeScript limpia sin errores.

- [ ] **Step 5: Commit**

  ```bash
  git add packages/core/src/report/agentMarkdownTemplate.ts packages/core/src/report/index.ts packages/core/src/report/agentMarkdownTemplate.node.test.ts
  git commit -m "feat(core): add per-test agent markdown summary renderer"
  ```

---

### Task 2: Endpoint por test y persistencia `run-report.json` en `apps/desktop`

**Files:**
- Modify: `apps/desktop/src/reportsStore.ts`
- Modify: `apps/desktop/src/localApiServer.ts`
- Test: `apps/desktop/src/localApiServer.node.test.ts`

**Interfaces:**
- Consumes: `renderTestAgentMarkdownSummary` de `@allyme/core/report`; `TestRunResult` de `@allyme/contracts`; `writeJsonFileAtomic` (ya existente en `reportsStore.ts`).
- Produces:
  - En `apps/desktop/src/reportsStore.ts`:
    ```ts
    export const RUN_REPORT_FILENAME = 'run-report.json';

    export interface StoredRunReport {
      run: TestRunResult;
      baseUrl?: string;
    }

    export const writeRunReport = async (
      outputDir: string,
      data: { run: TestRunResult; report: unknown; baseUrl?: string },
    ): Promise<void>;

    export const readRunReport = async (
      outputDir: string,
    ): Promise<StoredRunReport | null>;
    ```
  - En `apps/desktop/src/localApiServer.ts`:
    - `GET` / `HEAD /api/artifacts/:runId/tests/:testId/agent-summary.md`:
      - `200 text/markdown; charset=utf-8` con el Markdown unitario del test.
      - `400 { message }` si `runId` o `testId` no son segmentos seguros.
      - `404 { message }` si el run o el `testId` no existen o `run-report.json` es inválido/corrupto.
    - Al finalizar un run iniciado por UI en `launchRun`, escribe `run-report.json` con `{ run: rawResult, report, baseUrl: plan.baseUrl }` (compatible con `packages/mcp`, que lee `record.run` y `record.report`).

- [ ] **Step 1: Escribir tests fallidos en `apps/desktop/src/localApiServer.node.test.ts`**

  Añadir un bloque `describe('GET /api/artifacts/:runId/tests/:testId/agent-summary.md', ...)` con:
  1. Run ejecutado desde `POST /api/runs` con 2 tests (uno fallido y uno pasado): solicita ambos endpoints y verifica `200`, `Content-Type: text/markdown; charset=utf-8`, que el Markdown del fallido incluye su `testId`, `baseUrl` y violación (y no el otro test), y que el del pasado no incluye violaciones del primero. También verifica que se ha escrito `run-report.json` en `outputDir`.
  2. Persistencia tras reinicio: crea un `run-report.json` válido en disco (sin `baseUrl` para simular un run previo de MCP), arranca un `localApiServer` limpio que no tiene ese `runId` en memoria, y comprueba que responde `200` con el Markdown del test sin línea `URL base`.
  3. `testId` inexistente en run existente → `404` JSON.
  4. `runId` inexistente → `404` JSON.
  5. Path traversal (`%2e%2e`, `..` o segmento extra/barra codificada en `runId` o `testId`) → `400` JSON sin leer fuera de `runsDir`.
  6. `run-report.json` corrupto (JSON inválido o sin array `tests`) → `404` JSON (nunca `500`).

- [ ] **Step 2: Ejecutar los tests y comprobar que fallan**

  Run: `npx vitest run apps/desktop/src/localApiServer.node.test.ts`
  Expected: FAIL con 404/no coincidencia en los nuevos casos del endpoint.

- [ ] **Step 3: Implementar `writeRunReport` y `readRunReport` en `apps/desktop/src/reportsStore.ts`**

  - Exportar `RUN_REPORT_FILENAME = 'run-report.json'` y reutilizarlo en `OWNERSHIP_MARKERS`.
  - `writeRunReport` delega en `writeJsonFileAtomic(join(outputDir, RUN_REPORT_FILENAME), data)`.
  - `readRunReport` lee el archivo, parsea JSON y valida mínimamente que `run` sea un objeto con `runId`, `planId`, `planName`, `startedAt` (strings) y `tests` (array de objetos con `testId`, `name`, `status` y `steps` array); lee `baseUrl` opcional si es string no vacío. Ante `ENOENT`, JSON inválido o forma inválida devuelve `null`.

- [ ] **Step 4: Actualizar `apps/desktop/src/localApiServer.ts`**

  - Importar `renderTestAgentMarkdownSummary` desde `@allyme/core/report` y `readRunReport`/`writeRunReport` desde `./reportsStore.ts`.
  - Añadir `baseUrl?: string` a `RunRecord` y poblarlo con `plan.baseUrl` tanto en el `RunRecord` de MCP (línea ~658) como en el de UI (línea ~1109).
  - En `launchRun`, capturar `const report = await runner.generateReport(...)` y llamar a `await writeRunReport(outputDir, { run: rawResult, report, baseUrl: plan.baseUrl })`.
  - Antes del bloque genérico `pathname.startsWith('/api/artifacts/')`, detectar rutas que coincidan con `/^\/api\/artifacts\/([^/]+)\/tests\/([^/]+)\/agent-summary\.md$/`:
    - Decodificar ambos segmentos con `decodeURIComponent` en `try/catch` y validar cada uno con la misma regla de seguridad que `decodeSafeArtifactSubpath` (no vacío, no `.`, no `..`, sin `/`, sin `\`, sin `\0`). Si falla → `400`.
    - Resolver `baseRunsDir = runs.get(runId)?.runsDir ?? getCurrentRunsDir()`.
    - Si `runs.has(runId)`, usar `{ run: record.result, baseUrl: record.baseUrl }`; en caso contrario resolver `runDir = resolveContainedRelativePath(baseRunsDir, runId)` (si es `null` → `403`) y llamar a `readRunReport(runDir)`.
    - Buscar `test = stored.run.tests.find((item) => item.testId === testId)`. Si no existe → `404`.
    - Renderizar con `renderTestAgentMarkdownSummary({ run: stored.run, test, ...(stored.baseUrl !== undefined ? { baseUrl: stored.baseUrl } : {}) })` y enviar `200` con `Content-Type: text/markdown; charset=utf-8` (y cuerpo vacío si `method === 'HEAD'`).

- [ ] **Step 5: Ejecutar los tests de `apps/desktop` y `packages/mcp` (compatibilidad)**

  Run: `npx vitest run apps/desktop/src/localApiServer.node.test.ts apps/desktop/src/reportsStore.node.test.ts packages/mcp/src/server.node.test.ts`
  Expected: PASS en todos los tests.

- [ ] **Step 6: Commit**

  ```bash
  git add apps/desktop/src/reportsStore.ts apps/desktop/src/localApiServer.ts apps/desktop/src/localApiServer.node.test.ts
  git commit -m "feat(desktop): add per-test agent markdown endpoint and persist UI run-report.json"
  ```

---

### Task 3: Mover acciones MD de `ReportMenu` a `FailureInspector` en `packages/ui`

**Files:**
- Modify: `packages/ui/src/api/runnerClient.ts`
- Modify: `packages/ui/src/utils/agentSummary.ts`
- Create: `packages/ui/src/components/FailureInspector/TestSummaryActions.tsx`
- Modify: `packages/ui/src/components/FailureInspector/FailureInspector.tsx`
- Modify: `packages/ui/src/components/FailureInspector/FailureInspector.css`
- Modify: `packages/ui/src/components/ReportMenu/ReportMenu.tsx`
- Modify: `packages/ui/src/mocks/handlers.ts`
- Modify: `packages/ui/src/tests/flows/testRunner.browser.test.tsx`

**Interfaces:**
- Consumes: `GET /api/artifacts/:runId/tests/:testId/agent-summary.md` de Task 2; `useRunner()` (`state.activeRunId`, `state.runStatus`, `state.latestReportRunId`, `actions.showNotice`); `copyMarkdownToClipboard`, `triggerMarkdownDownload` de `@/utils/agentSummary.ts`.
- Produces:
  - `fetchTestAgentSummaryMarkdown(runId: string, testId: string, signal?: AbortSignal): Promise<string>` en `runnerClient.ts`.
  - `buildTestAgentSummaryFilename(runId: string, testId: string): string` en `agentSummary.ts` (p. ej. `allyme-resumen-<testId>-<runId>.md`, sanitizando caracteres no seguros).
  - `<TestSummaryActions runId={...} testId={...} testName={...} enabled={...} />` en `TestSummaryActions.tsx`.

- [ ] **Step 1: Actualizar los tests de flujo en `packages/ui/src/tests/flows/testRunner.browser.test.tsx`**

  Reemplazar/actualizar los 2 últimos tests (`habilita Copiar resumen MD...` y `muestra un aviso accesible...`) para verificar:
  1. Al abrir `Informe ▾`, **no** existen elementos `menuitem` con nombre `/copiar resumen md/i` ni `/descargar \.md/i` (sí siguen «Abrir carpeta» y «Limpiar historial»).
  2. Antes de ejecutar (estado `idle`), en la cabecera de la ficha (`role="group"`, `name="Resumen Markdown del test"`) los botones «Copiar MD» y «Descargar .md» están deshabilitados.
  3. Tras terminar el run (`run-1`, con `test-portada-contraste` y `test-formulario-contacto`):
     - Ambos botones se habilitan para el test seleccionado (`test-portada-contraste`).
     - Pulsar «Copiar MD» llama a `/api/artifacts/run-1/tests/test-portada-contraste/agent-summary.md` y muestra `Copiado al portapapeles`.
     - Pulsar «Descargar .md» muestra `Resumen descargado`.
     - Seleccionar el segundo test (`test-formulario-contacto`) y pulsar «Copiar MD» llama a `/api/artifacts/run-1/tests/test-formulario-contacto/agent-summary.md` (sin reutilizar la caché del primer test).
  4. Si `/api/artifacts/:runId/tests/:testId/agent-summary.md` responde `404`, se muestra el aviso accesible `No se pudo cargar el resumen Markdown.`.
  5. Si se cambia a otro plan (cuando haya >1 plan) o está en curso un run, los botones vuelven a estar deshabilitados.

- [ ] **Step 2: Ejecutar los tests de Browser Mode y comprobar que fallan**

  Run: `npm run test --workspace @allyme/ui -- --run src/tests/flows/testRunner.browser.test.tsx`
  Expected: FAIL porque `ReportMenu` aún contiene las acciones MD y `FailureInspector` aún no tiene `TestSummaryActions`.

- [ ] **Step 3: Añadir helper de API y nombre de archivo**

  - En `packages/ui/src/api/runnerClient.ts`: añadir `fetchTestAgentSummaryMarkdown(runId: string, testId: string, signal?: AbortSignal): Promise<string>`. Mantener `fetchAgentSummaryMarkdown` si alguna referencia externa lo usa; si queda sin usos en el repo, retirarlo limpiamente.
  - En `packages/ui/src/utils/agentSummary.ts`: añadir `buildTestAgentSummaryFilename(runId: string, testId: string): string` reutilizando la misma sanitización de segmentos.

- [ ] **Step 4: Crear `TestSummaryActions.tsx` y montarlo en `FailureInspector`**

  - `TestSummaryActions.tsx`:
    - Props: `{ runId: string | null; testId: string; testName: string; enabled: boolean }`.
    - Caché interna en `useRef<Map<string, string>>(new Map())` indexada por `${runId}::${testId}`; se limpia cuando cambia `runId` (p. ej. al iniciar otro run) o cuando `state.latestReportRunId` pasa a `null` tras «Limpiar historial».
    - Renderiza `<div className="inspector-md-actions" role="group" aria-label="Resumen Markdown del test">` con:
      - Botón `Copiar MD` (`aria-label={`Copiar Markdown de ${testName}`}`, `title={`Copiar resumen Markdown de ${testName}`}`).
      - Botón `Descargar .md` (`aria-label={`Descargar Markdown de ${testName}`}`, `title={`Descargar resumen Markdown de ${testName}`}`).
    - Deshabilitados cuando `!enabled || !runId || isExporting`.
    - Usa `fetchTestAgentSummaryMarkdown`, `copyMarkdownToClipboard`, `triggerMarkdownDownload`, `buildTestAgentSummaryFilename` y `actions.showNotice(...)` con los mensajes exactos: `'Copiado al portapapeles'`, `'Resumen descargado'`, `'No se pudo copiar el resumen Markdown.'` y `'No se pudo cargar el resumen Markdown.'`.
  - `FailureInspector.tsx`:
    - Calcular:
      ```ts
      const canExportTestSummary =
        state.activeRunId !== null &&
        state.runStatus !== 'idle' &&
        state.runStatus !== 'running' &&
        selectedTest.status !== 'pending' &&
        selectedTest.status !== 'running';
      ```
    - Renderizar `<div className="failure-inspector__header-actions">` con la duración (si `> 0`) y `<TestSummaryActions ... />`.
  - `FailureInspector.css`: añadir estilos compactos para `.failure-inspector__header-actions`, `.inspector-md-actions` y `.inspector-md-actions__btn` usando solo tokens CSS existentes (`--color-*`, `--space-*`, `--radius-*`), con `flex-wrap: wrap` para que en `960×640` se vea limpio sin desbordamiento horizontal.

- [ ] **Step 5: Simplificar `packages/ui/src/components/ReportMenu/ReportMenu.tsx`**

  - Retirar `handleCopySummary`, `handleDownloadSummary`, `isExportingSummary`, `summaryCacheRef`, `reportRunId`, `isSummaryDisabled`, los dos `<button>` de MD, el `<div className="toolbar-popover__divider">` sobrante y los imports sin uso (`useRef`, `fetchAgentSummaryMarkdown`, utilidades de `agentSummary.ts`).
  - Quedan únicamente «Abrir informe» (botón principal), «Abrir carpeta» y «Limpiar historial» (con su confirmación inline).

- [ ] **Step 6: Actualizar `packages/ui/src/mocks/handlers.ts`**

  - Añadir el handler `http.get('/api/artifacts/:runId/tests/:testId/agent-summary.md', ({ params }) => ...)` devolviendo un Markdown coherente que incluya `params.runId` y `params.testId` con `Content-Type: text/markdown; charset=utf-8` (manteniendo también el handler de `/api/artifacts/:runId/agent-summary.md` por si algún test existente lo referencia, o retirándolo solo si no lo usa nadie).

- [ ] **Step 7: Ejecutar verificación completa del monorepo (`npm run verify`)**

  Run: `npm run verify`
  Expected: PASS en `test -- --run`, `lint`, `format:check`, `adr:check`, `actions:check` y `build`.

- [ ] **Step 8: Commit**

  ```bash
  git add packages/ui/src/api/runnerClient.ts packages/ui/src/utils/agentSummary.ts packages/ui/src/components/FailureInspector/TestSummaryActions.tsx packages/ui/src/components/FailureInspector/FailureInspector.tsx packages/ui/src/components/FailureInspector/FailureInspector.css packages/ui/src/components/ReportMenu/ReportMenu.tsx packages/ui/src/mocks/handlers.ts packages/ui/src/tests/flows/testRunner.browser.test.tsx
  git commit -m "feat(ui): move agent markdown export into per-test inspector header"
  ```

---

## Autocomprobación frente a la spec

- **Cobertura:** todos los apartados del diseño (`@allyme/core/report`, `apps/desktop`, `packages/ui`, preservación de `artifact.html`/`artifact.md`/`agent-summary.md`/MCP, limpieza de `ReportMenu`, tests de Browser Mode y Node) están cubiertos en Tasks 1–3.
- **Consistencia de tipos:** `renderTestAgentMarkdownSummary(input: TestAgentMarkdownInput): string` y `fetchTestAgentSummaryMarkdown(runId: string, testId: string, signal?: AbortSignal): Promise<string>` coinciden entre todas las tareas; el endpoint `/api/artifacts/:runId/tests/:testId/agent-summary.md` es idéntico en Task 2 y Task 3.
- **Review Focus:** las 5 clases de fallo identificadas tienen test explícito asignado en la tarea correspondiente.
- **Nota de flujo PR (`AGENTS.md`):** dado que hay un cambio visible de UI en la cabecera de `FailureInspector` y `ReportMenu`, cuando se abra PR habrá que adjuntar capturas antes/después (escritorio + `960×640`) como PR Artifact según `docs/references/orca-pr-workflow.md`.
