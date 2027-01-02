# Diseño: resumen Markdown unitario por auditoría en la ficha del test

**Fecha:** 2027-01-02
**Estado:** Aprobado
**Tamaño:** Cambio pequeño

## Intención y por qué

Las acciones «Copiar resumen MD» y «Descargar .md» viven hoy en el menú global `Informe ▾` de la barra superior y exportan `agent-summary.md` de la última ejecución (`latestReportRunId`) de un único plan. Aunque no mezclan distintos sitios web, en la barra superior parecen globales y, cuando un plan incluye varios tests, mezclan todos los hallazgos de esa ejecución. El objetivo es que la persona usuaria pueda copiar o descargar el Markdown únicamente de **la auditoría (test) que está inspeccionando**, para pasárselo a un agente sin ruido de otros tests.

## Objetivos, no-objetivos y anti-objetivos

- **Objetivos:**
  - Mover «Copiar MD» y «Descargar .md» fuera del menú `Informe ▾` de la barra superior hacia la cabecera de `FailureInspector` (la ficha del test seleccionado).
  - Generar al vuelo un resumen Markdown filtrado a un solo `testId` dentro de su ejecución (`runId`), reutilizando la plantilla de `packages/core/src/report/agentMarkdownTemplate.ts`.
  - Mantener en `Informe ▾` únicamente acciones de ejecución/historial: «Abrir informe», «Abrir carpeta» y «Limpiar historial».
  - Preservar sin cambios `artifact.html`, `artifact.md`, `agent-summary.md` en disco y las respuestas MCP (`agentMarkdownPath`).
- **No-objetivos:**
  - Guardar archivos `.md` individuales adicionales por cada test en la carpeta de informes.
  - Añadir botones de exportación por fila en `TestTable` (mantiene solo `▷` para no recargar la tabla en `960×640`).
  - Añadir exportación por paso individual o cambiar `artifact.html`.
  - Reconstruir el estado de `testResults` en `FailureInspector` tras reiniciar la app.
- **Anti-objetivos:**
  - Hacer que `packages/ui` dependa de `@allyme/core` (arrastra Playwright y `sharp`).
  - Duplicar la lógica de formateo Markdown entre `core` y `ui`.
  - Mezclar resultados de planes o sitios web distintos al construir el resumen.

## Restricciones

- Compatibilidad macOS y Windows (`node:path`, sin rutas POSIX ni dependencias de Electron en `core`/`contracts`).
- Mantener la validación de contención y sanitización de segmentos en `apps/desktop/src/localApiServer.ts`.
- Repositorio público: solo URLs `https://example.com` o locales efímeras en tests y ejemplos.
- Tests de UI con Vitest Browser Mode + Pepito + MSW (sin mocks internos) y tests de lógica/servidor en Node.

## Enfoques considerados

- **A — Endpoint local por test en `apps/desktop` reutilizando `@allyme/core/report` *(elegido)*:** añadir una función pura en `@allyme/core/report` para renderizar el resumen filtrado a un `testId` y exponer `GET /api/artifacts/:runId/tests/:testId/agent-summary.md` en `localApiServer.ts`. Cero duplicación del formato, `packages/ui` no toca `@allyme/core` y no se generan archivos sueltos en disco. *Trade-off:* añade un endpoint pequeño y su handler en MSW.
- **B — Generar el Markdown directamente en `packages/ui`:** aprovecha `selectedPlan` y `selectedTest` en memoria sin tocar `core` ni `desktop`, incluso antes de que acabe el resto de tests del plan. *Trade-off (descartado):* duplica la plantilla de `agentMarkdownTemplate.ts` con riesgo de divergencia.
- **C — Mover la plantilla pura a `@allyme/contracts`:** cero duplicación y generación instantánea en cliente. *Trade-off (descartado):* mezcla presentación en español dentro de un paquete pensado para tipos y validación de contratos.

## Diseño decidido

### 1. `@allyme/core/report` (`packages/core/src/report/agentMarkdownTemplate.ts`, `index.ts`)
- Exportar `renderAgentMarkdownSummary` sin cambios de firma ni de salida para la ejecución completa.
- Reutilizar la lógica existente en una nueva función pura `renderTestAgentMarkdownSummary` (o aceptar un filtro/submodelo de un solo `ReportTestView`) que genere el resumen Markdown **solo** para ese `testId`:
  - Incluye plan (`planName`, `planId`), `baseUrl` si existe, `runId`, nombre e identificador del test, estado, duración, hallazgos agrupados por prioridad (`critical` → `minor`) solo de ese test y pasos para reproducir solo de ese test.
  - No incluye datos de otros tests de la misma ejecución.
  - Mantiene la misma sanitización de Markdown/URLs y las mismas etiquetas en español que `agent-summary.md`.

### 2. `apps/desktop` (`apps/desktop/src/localApiServer.ts`)
- Guardar `baseUrl` en `RunRecord` al iniciar cada run (UI y MCP) para poder incluirlo en el Markdown aunque solo se consulte en memoria.
- Al finalizar una ejecución iniciada desde la UI, escribir también `run-report.json` en `outputDir` con el mismo formato `{ run, report }` que ya escribe `packages/mcp/src/tools.ts`, para que el endpoint funcione tras reiniciar la app igual que para runs lanzados vía MCP (opcionalmente leyendo `baseUrl` si está guardado o usando el dato disponible).
- Añadir el endpoint `GET /api/artifacts/:runId/tests/:testId/agent-summary.md` (y `HEAD`):
  - Valida `runId` y `testId` contra path traversal y caracteres inválidos (`400` si son inválidos).
  - Resuelve el `TestRunResult` desde `runs.get(runId)` en memoria o, si no está en memoria, desde `run-report.json` dentro de `runsDir` respetando la contención de ruta (`404` si no existe el run o el `testId`).
  - Devuelve `200` con `Content-Type: text/markdown; charset=utf-8` y el resultado de `renderTestAgentMarkdownSummary`.
  - Mantiene intacto `GET /api/artifacts/:runId/agent-summary.md`.

### 3. `packages/ui`
- **Cliente (`src/api/runnerClient.ts`):** añadir `fetchTestAgentSummaryMarkdown(runId: string, testId: string): Promise<string>` contra `/api/artifacts/:runId/tests/:testId/agent-summary.md` (conservando `fetchAgentSummaryMarkdown` solo si algo lo usa o eliminándolo si queda sin consumidores).
- **Nombre de archivo (`src/utils/agentSummary.ts`):** añadir helper para construir un nombre legible y seguro por test (p. ej. `allyme-resumen-<testId>-<runId>.md`).
- **Barra superior (`src/components/ReportMenu/ReportMenu.tsx`):** retirar «Copiar resumen MD» y «Descargar .md» (y su caché/estado asociados) y el separador sobrante. Quedan «Abrir informe» (botón principal), «Abrir carpeta» y «Limpiar historial».
- **Ficha de la auditoría (`src/components/FailureInspector/FailureInspector.tsx` y `.css`):**
  - Añadir en la cabecera un grupo compacto de acciones (`role="group"`) con «Copiar MD» y «Descargar .md» (iconos + texto breve, bien alineados y con `flex-wrap` limpio en `960×640`).
  - Habilitados solo cuando la ejecución actual haya terminado y corresponda al test visible (`activeRunId !== null && runStatus !== 'idle' && runStatus !== 'running' && selectedTest.status !== 'pending' && selectedTest.status !== 'running'`).
  - Reutilizar `copyMarkdownToClipboard`, `triggerMarkdownDownload` y `actions.showNotice(...)` con los mismos avisos accesibles (`Copiado al portapapeles`, `Resumen descargado`, errores de carga/copia).
  - Cachear por `(runId, testId)` dentro del componente e invalidar cuando cambie el `runId` o tras limpiar historial.
- **Mocks y tests (`src/mocks/handlers.ts`, `src/tests/flows/`):** actualizar el handler de MSW y los tests de Browser Mode para verificar que las acciones ya no están en `Informe ▾`, viven en la ficha del test, llaman al endpoint del `testId` seleccionado y muestran el aviso accesible en éxito y en error `404`.

## Qué no cambia (impacto respecto a hoy)

- En disco se siguen generando exactamente los mismos archivos (`artifact.html`, `artifact.md`, `agent-summary.md`), y `artifact.html` conserva sus propios botones «Copiar Markdown» / «Descargar .md».
- La única pérdida menor es en la UI tras reiniciar la app: antes `Informe ▾` permitía copiar `agent-summary.md` del último run incluso con la tabla en `pending`; ahora esa recuperación tras reinicio sigue disponible abriendo `artifact.html` o la carpeta, mientras que la ficha del test ofrece siempre el `.md` unitario de las auditorías ejecutadas en la sesión.

## Detalles delegados al builder

- Iconos SVG exactos, espaciados y tamaños dentro de los tokens CSS existentes de `FailureInspector.css`.
- Decidir si `renderTestAgentMarkdownSummary` construye internamente un `ReportViewModel` de un solo test sobre `renderAgentMarkdownSummary` (evitando duplicar código) y si `run-report.json` incluye `baseUrl` opcionalmente de forma retrocompatible con `packages/mcp`.
- Mensajes exactos de `aria-label`/`title` en los botones de la cabecera (diferenciando claramente que exportan el test actual).
