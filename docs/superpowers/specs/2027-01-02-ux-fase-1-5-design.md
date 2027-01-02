# Diseño UX Fase 1.5: informes visibles con retención, comparador arrastrable y sincronización en vivo

**Fecha:** 2027-01-02  
**Estado:** Aprobado  
**Issue relacionada:** [#15](https://github.com/yabbadabbadev/allyme/issues/15)

## 1. Intención y por qué

Tras probar `allyme` en vivo en macOS al completar la Fase 1 (#1), aparecieron tres fricciones de experiencia de uso:

1. **Informes ocultos y sin limpieza:** los runs se guardan en `~/Library/Application Support/@allyme/desktop/runs/` (carpeta oculta y con el nombre del workspace `@allyme/desktop` en lugar de `allyme`), sin retención automática ni controles para abrir el informe, abrir la carpeta o limpiar el historial.
2. **Comparador antes/después incómodo:** tanto `FailureInspector` (`packages/ui`) como `artifact.html` (`packages/core/src/report`) colocan un `<input type="range">` debajo de las capturas en lugar de permitir arrastrar directamente la línea divisoria sobre la imagen.
3. **UI desincronizada ante llamadas MCP:** cuando un agente externo ejecuta `save_plan` o `run_plan` por MCP, la ventana de Electron no se actualiza hasta recargar manualmente (`Cmd+R`).

**Quién se beneficia:** la persona usuaria (no técnica, en Windows o macOS) y quien opera `allyme` junto a un agente externo vía MCP.

---

## 2. Objetivos, no-objetivos y anti-objetivos

### Objetivos
- Normalizar `userData` de Electron fijando `app.setName('allyme')`.
- Guardar los informes en una carpeta visible y configurable (por defecto `Documentos/allyme`), con política de retención automática configurable (por defecto últimos `20` runs y `14` días).
- Añadir en la UI botones «Abrir informe», «Abrir carpeta», «Limpiar historial» (con confirmación inline) y «Ajustes» (modal para elegir carpeta con selector nativo de Electron y configurar retención).
- Sustituir el `<input type="range">` inferior por una línea divisoria vertical con tirador arrastrable directamente sobre las capturas (ratón, táctil y teclado) tanto en `FailureInspector` como en `artifact.html`.
- Mantener la UI sincronizada en tiempo real mediante un stream SSE global (`GET /api/events`) que emita `plans:updated` y todos los `RunnerEvent` también para ejecuciones lanzadas vía MCP.

### No-objetivos
- Migración automática de datos antiguos desde `~/Library/Application Support/@allyme/desktop/` (solo afectaba a entorno de desarrollo; la app empaquetada ya usa `allyme` por `productName`).
- Reconstruir una base de datos de histórico completo de runs pasados tras reiniciar la app (solo se gestiona la limpieza/retención en disco y la apertura del último informe disponible).
- Cambiar el formato `embedded_html` o el artefacto compañero Markdown generado por `packages/core/src/report`.

### Anti-objetivos
- Borrar archivos o carpetas que no pertenezcan a `allyme` si la persona usuaria selecciona una carpeta con contenido previo (p. ej. `~/Documents`).
- Acoplar `packages/ui` o `packages/core` a Electron (el contrato de datos y acciones salvo el selector nativo de carpetas vive en HTTP/SSE local).
- Perder accesibilidad por teclado o lector de pantalla al eliminar `<input type="range">`.

---

## 3. Restricciones

- Compatibilidad multiplataforma Windows y macOS (`node:path`, `shell.openPath`, `dialog.showOpenDialog`, `app.getPath('documents')`).
- Mantener `packages/core` y `packages/contracts` 100 % libres de dependencias de Electron.
- Cambios en `packages/contracts` y `packages/mcp` compatibles hacia atrás para callers y tests existentes.
- `artifact.html` debe seguir siendo un único HTML autocontenido con CSS/JS inline sin dependencias externas.
- Todos los tests de UI en Vitest Browser Mode con MSW/Pepito y sin mocks internos.
- Repositorio público: sin rutas personales, dominios de clientes ni credenciales.

---

## 4. Enfoques considerados

### Enfoque 1: Todo por HTTP/SSE local, IPC solo para el diálogo nativo *(Elegido)*
- Exponer `GET /api/events`, `GET/PUT /api/settings`, `POST /api/reports/open`, `POST /api/reports/open-folder` y `POST /api/reports/cleanup` en `localApiServer.ts`, inyectando `openPath` desde `main.ts`.
- Añadir únicamente `pickReportsFolder()` en `preload.ts` / IPC para abrir `dialog.showOpenDialog`.
- Propagar cambios de `packages/mcp` mediante callbacks opcionales (`onPlansUpdated`, `onRunnerEvent`, `getRunsDir`).
- **Trade-off:** añade unos endpoints locales y dos callbacks opcionales en MCP, a cambio de mantener la UI completamente desacoplada de Electron y testeable de extremo a extremo con MSW/Pepito en Browser Mode y en Node sin Electron.

### Enfoque 2: Informes y ajustes por IPC en Electron (`preload.ts`)
- Mover lectura/escritura de ajustes, apertura de informes/carpeta y limpieza a canales IPC en `window.allymeDesktop`.
- **Trade-off (descartado):** divide la comunicación en dos canales (HTTP para runner, IPC para informes/ajustes), dificulta probar la UI con MSW/Pepito y acopla la UI a Electron.

---

## 5. Diseño detallado

### 5.1 `@allyme/contracts` (`packages/contracts/src/events.ts`)
Cambio aditivo exportado desde `index.ts`:
- Nuevo tipo:
  ```ts
  export interface PlansUpdatedEvent {
    type: 'plans:updated';
    updatedAt: string;
  }

  export type ServerEvent = RunnerEvent | PlansUpdatedEvent;
  ```

### 5.2 `@allyme/mcp` (`packages/mcp/src/server.ts`, `packages/mcp/src/tools.ts`)
Cambios aditivos y retrocompatibles:
- En `tools.ts`:
  - `ExecutePlanOptions` añade `onEvent?: (event: RunnerEvent) => void`.
  - `RegisterToolsOptions` mantiene `runsDir` y añade opcionalmente `getRunsDir?: () => string`, `onPlansUpdated?: () => void`, `onRunnerEvent?: (event: RunnerEvent) => void`.
  - `save_plan` invoca `onPlansUpdated?.()` cuando `savePlan(...)` devuelve `ok: true`.
  - `run_plan` resuelve `const activeRunsDir = getRunsDir?.() ?? runsDir`, pasa `onEvent: onRunnerEvent` a `runner.executePlan(...)`, y en el `catch` emite un `run:error` vía `onRunnerEvent` si está definido.
- En `server.ts`:
  - `StartMcpServerOptions` añade opcionalmente `getRunsDir?: () => string`, `onPlansUpdated?: () => void`, `onRunnerEvent?: (event: RunnerEvent) => void` y los reenvía a `registerMcpTools`.

### 5.3 `apps/desktop`

#### Normalización de rutas (`apps/desktop/src/main.ts`)
- Llamar a `app.setName('allyme')` antes de `app.whenReady()` y antes de cualquier lectura de `app.getPath('userData')`.
- Calcular `defaultReportsDir = join(app.getPath('documents'), 'allyme')`.
- Pasar `settingsFilePath: join(userDataDir, 'settings.json')`, `defaultReportsDir` y `openPath: (targetPath) => shell.openPath(targetPath)` a `startLocalApiServer`.
- Registrar `ipcMain.handle('allyme:pick-reports-folder', ...)` que abre `dialog.showOpenDialog` con `{ properties: ['openDirectory', 'createDirectory'] }` y devuelve la primera ruta elegida o `null`.

#### Bridge IPC (`apps/desktop/src/preload.ts`)
- Añadir `pickReportsFolder: () => Promise<string | null>` en `AllymeDesktopBridge`.

#### Persistencia y retención de informes (`apps/desktop/src/reportsStore.ts`)
Nuevo módulo puro Node (sin dependencias de Electron):
- Tipos:
  ```ts
  export interface RetentionPolicy {
    maxRuns: number;     // entero 1..500, por defecto 20
    maxAgeDays: number;  // entero 1..365, por defecto 14
  }

  export interface AppSettings {
    reportsDir: string;
    retention: RetentionPolicy;
  }
  ```
- `DEFAULT_RETENTION: RetentionPolicy = { maxRuns: 20, maxAgeDays: 14 }`.
- `loadAppSettings(settingsFilePath, defaultReportsDir)`: lee y valida `settings.json`; si no existe o está corrupto, devuelve los valores por defecto.
- `validateAppSettings(raw)`: valida ruta absoluta no vacía, `maxRuns` entero `1..500` y `maxAgeDays` entero `1..365`, devolviendo errores legibles en español.
- `saveAppSettings(settingsFilePath, settings)`: escritura atómica (archivo temporal + `rename`).
- `listManagedRunDirs(reportsDir)`: *(decisión técnica)* enumera **únicamente** subdirectorios directos (sin enlaces simbólicos vía `lstat`) cuyo nombre coincida exactamente con `/^run-\d{13}-[0-9a-f]{8}$/` **y** que contengan al menos un marcador de propiedad de `allyme` (`artifact.html`, `run-report.json` o `.allyme-run`). Al crear cada `outputDir` (UI o MCP), se escribe un archivo `.allyme-run` con metadatos mínimos para que también se limpien runs interrumpidos sin tocar nunca carpetas ajenas como `run-backup/` o `run-logs/`. Ordena de más reciente a más antiguo por `mtimeMs` (desempate descendente por nombre).
- `applyRetentionPolicy(reportsDir, retention, activeRunIds, now?)`: conserva un run si está en `activeRunIds`, **o** si su índice `< maxRuns` **y** `now - mtimeMs <= maxAgeDays * 86_400_000`. Elimina el resto con `rm(..., { recursive: true, force: true })` y devuelve `{ deletedRunIds, keptActiveCount }`.
- `cleanupAllReports(reportsDir, activeRunIds)`: elimina todos los directorios gestionados que no estén en `activeRunIds` y devuelve `{ deletedRunIds, keptActiveCount }`.
- `findLatestReportRunId(reportsDir)`: devuelve el `runId` gestionado más reciente que contenga `artifact.html`, o `null`.

#### Servidor HTTP y SSE global (`apps/desktop/src/localApiServer.ts`)
- `StartLocalApiServerOptions` añade opcionalmente:
  - `settingsFilePath?: string`
  - `defaultReportsDir?: string` (por defecto `options.runsDir`)
  - `openPath?: (targetPath: string) => Promise<string>`
- Mantener `currentSettings` en memoria (cargado al iniciar si hay `settingsFilePath`, o inicializado con `defaultReportsDir` y `DEFAULT_RETENTION`).
- Helper `getCurrentRunsDir(): string` usado al iniciar nuevos runs (`launchRun` y MCP `getRunsDir`) y en los endpoints de informes.
- *(Decisión técnica — aislamiento de `runsDir` por ejecución y ejecuciones secuenciales)*:
  - Cada `RunRecord` guarda su propio `runsDir` y `outputDir`. `publishEvent` reescribe rutas contra `record.runsDir`, y `/api/artifacts/<runId>/...` resuelve primero en `runs.get(runId)?.runsDir ?? getCurrentRunsDir()` (manteniendo la validación de contención). Así las capturas y vídeos visibles en la UI no se rompen si se cambia la carpeta en ajustes.
  - Solo se permite una ejecución activa a la vez (entre UI y MCP) para evitar colisiones sobre el perfil persistente de Chromium y eventos mezclados: un segundo `POST /api/runs` responde `409` y una llamada concurrente a `run_plan` en MCP devuelve un error claro en español.
  - `PUT /api/settings` responde `409` si intenta cambiar `reportsDir` mientras hay un run activo (sí permite actualizar los límites de retención en cualquier momento). Al cambiar `reportsDir` en reposo, `latestReportRunId` se recalcula con `findLatestReportRunId(newReportsDir)`.
- **SSE global `GET /api/events`:**
  - Cabeceras `text/event-stream; charset=utf-8`, `cache-control: no-cache`, `connection: keep-alive`, `x-content-type-options: nosniff`.
  - Envía `: connected\n\n` tras `flushHeaders()` para resolver inmediatamente la conexión.
  - *(Decisión técnica — reconexión y entrada tardía)*: si hay un `RunRecord` activo al conectarse, reenvía inmediatamente sus eventos ya acumulados (`record.events`) para hidratar ventanas abiertas o reconectadas a mitad de ejecución.
  - Emite un heartbeat `: ping\n\n` cada 15 s (limpiado al desconectar y en `close()`).
  - Suscriptores en `globalSubscribers: Set<(event: ServerEvent) => void>`.
  - `broadcastServerEvent(event)` envía a todos los suscriptores globales.
  - Los runs lanzados desde MCP usan un `RunRecord` (con `abortController` enlazado a `runOptions.signal` y al stop desde UI) y publican sus eventos mediante `publishEvent`, que actualiza `record`, reescribe rutas de artefactos a `/api/artifacts/...`, notifica a los suscriptores de `/api/runs/:runId/events` **y** llama a `broadcastServerEvent`. Al finalizar `generateReport`, se ejecuta `applyRetentionPolicy` y se actualiza `latestReportRunId`.
  - El callback `onPlansUpdated` de MCP llama a `broadcastServerEvent({ type: 'plans:updated', updatedAt: new Date().toISOString() })`.
  - `GET /api/runs/:runId/events` se mantiene operativo para retrocompatibilidad.
- **Endpoints de ajustes e informes:**
  - `GET /api/settings` → `200 { reportsDir, defaultReportsDir, retention, latestReportRunId }`.
  - `PUT /api/settings` → valida con `validateAppSettings`, crea `reportsDir` (`mkdir -p`), persiste `settings.json` si hay `settingsFilePath`, actualiza `currentSettings`, ejecuta `applyRetentionPolicy` y devuelve `200 { reportsDir, defaultReportsDir, retention, latestReportRunId }`. Si la ruta falla o los valores son inválidos, devuelve `400 { message }`.
  - `POST /api/reports/open` → acepta `{ runId?: string }`. Resuelve `runId` (o `latestReportRunId` / `findLatestReportRunId(getCurrentRunsDir())`), comprueba contención y existencia de `artifact.html`, e invoca `openPath(htmlPath)`. Devuelve `200 { ok: true, path }`, `404` si no hay informe, o `500` si `openPath` falla (p. ej. no inyectado o devuelve cadena de error).
  - `POST /api/reports/open-folder` → asegura que `getCurrentRunsDir()` exista (`mkdir -p`) e invoca `openPath(getCurrentRunsDir())`. Devuelve `200 { ok: true, path }` o `500`.
  - `POST /api/reports/cleanup` → llama a `cleanupAllReports(getCurrentRunsDir(), activeRunIds)`, elimina los `runId` borrados del mapa `runs`, recalcula `latestReportRunId` y devuelve `200 { ok: true, deletedCount, keptActiveCount, latestReportRunId }`.

### 5.4 `@allyme/core` (`packages/core/src/report/htmlTemplate.ts`)
- En `renderComparisonBlock`, eliminar `.compare-slider-wrap` y `<input type="range">`.
- En `.compare-stage`:
  - Mantener la imagen «Después» de base, el overlay recortado con `clip-path: inset(0 calc(100% - var(--split, 50%)) 0 0)` para «Antes» y los indicadores `Antes` / `Después`.
  - Convertir `.compare-stage__divider` en un control interactivo posicionado en `left: var(--split, 50%)` con zona de agarre amplia (`width: 36px`, transform `translateX(-50%)`) que dibuja la línea vertical de `2px` (`::before`) y un tirador circular central de `36px` con flechas `‹ ›` y estado `:focus-visible`.
  - Atributos de accesibilidad en el tirador: `role="slider"`, `tabindex="0"`, `aria-label="Comparativa antes y después"`, `aria-valuemin="0"`, `aria-valuemax="100"`, `aria-valuenow="50"`, `aria-valuetext="50% antes"`.
  - `touch-action: none` y `user-select: none` en `.compare-stage` y cursor `ew-resize`.
- En `REPORT_SCRIPT` (JS inline vanilla):
  - `pointerdown` en `.compare-stage` actualiza posición al punto pulsado, llama a `setPointerCapture` si está disponible y enlaza `pointermove` / `pointerup` / `pointercancel`.
  - `keydown` en el tirador: `ArrowLeft` (-1%, `Shift` -10%), `ArrowRight` (+1%, `Shift` +10%), `Home` (0%), `End` (100%), con `preventDefault()`.
  - Sincroniza `--split`, `aria-valuenow`, `aria-valuetext` y `[data-split-readout]`.
  - Mantiene intacto el toggle `Deslizador` / `Lado a lado`.

### 5.5 `packages/ui`

#### Cliente HTTP/SSE (`packages/ui/src/api/runnerClient.ts`)
- Añadir tipos `AppSettingsPayload`, `UpdateSettingsRequest`, `CleanupReportsResponse`, `OpenReportResponse`.
- Añadir funciones: `fetchSettings`, `updateSettings`, `openReport`, `openReportsFolder`, `cleanupReports`, `subscribeServerEvents(onEvent: (event: ServerEvent) => void, signal: AbortSignal)`.
- `subscribeServerEvents` consume `GET /api/events` usando `fetch` streaming (consistente con `subscribeRunEvents` y compatible con MSW/Pepito).

#### Componente `BeforeAfterCompare` (`packages/ui/src/components/BeforeAfterCompare/`)
- Reutilizado por `FailureInspector` en lugar del bloque `<input type="range">`.
- Props: `beforeSrc`, `afterSrc`, `label`.
- Misma interacción que `artifact.html`:
  - Línea vertical de `2px` + tirador circular de `36px` con `‹ ›` directamente sobre las imágenes.
  - Arrastrar o hacer clic/tocar en cualquier punto del viewport actualiza la división con `setPointerCapture` (`touch-action: none`, `user-select: none`).
  - Tirador con `role="slider"`, `tabIndex={0}`, `aria-label="Comparativa antes y después"`, `aria-valuemin={0}`, `aria-valuemax={100}`, `aria-valuenow={position}`, `aria-valuetext={`${position}% antes`}`, flechas `←`/`→` (`Shift` ±10%), `Home` y `End`.
  - Etiquetas `Antes` y `Después` en las esquinas inferiores.

#### Sincronización en vivo (`packages/ui/src/context/RunnerContext/RunnerProvider.tsx`)
- Al montar, mantener una suscripción persistente a `GET /api/events` (`subscribeServerEvents`) con reconexión automática con backoff (`1000 ms`, `2000 ms`, `5000 ms`) si el stream se cierra o falla mientras el componente siga montado.
- *(Decisión técnica — hidratación y filtrado por `runId`)*: al reconectar si había un `activeRunId` en estado `running`, consulta `GET /api/runs/:activeRunId` por si la ejecución terminó durante la caída; además `applyEvent` ignora eventos de un `runId` ya finalizado (distinto de `run:started`) y deduplica pasos por `stepId`.
- Usar refs para `plans` y `runStatus` dentro del manejador de eventos para evitar cierres obsoletos y evitar reconectar el stream al cambiar estado.
- Ante `plans:updated`: recargar `GET /api/plans`, conservar `selectedPlanId` si sigue existiendo y actualizar `testResults` solo cuando no haya una ejecución en curso para ese plan (o si no había plan seleccionado).
- Ante `run:started`: si `event.planId` coincide con un plan cargado (o tras refrescar planes si aún no estaba cargado), seleccionarlo, inicializar `testResults` desde ese plan, poner `runStatus = 'running'`, `activeRunId = event.runId`, `selectedStepIndex = 0` y limpiar `errorMessage`.
- Ante `test:started`, `step:finished`, `test:finished`, `run:finished`, `run:error`: actualizar estado igual que hoy (cuando `run:finished` llega, actualizar `latestReportRunId` a `event.runId`).
- `startRun()` envía `POST /api/runs` sin abrir una segunda suscripción SSE por run, evitando eventos duplicados.
- Exponer en el contexto (`state` / `actions` / `meta`):
  - `settings: AppSettingsPayload | null`, `latestReportRunId: string | null`, `reportsMessage: string | null`
  - `openLatestReport()`, `openReportsFolder()`, `cleanupReports()`, `saveSettings(request)`
  - `isOpeningReport`, `isCleaningReports`, `isSavingSettings`

#### Controles de informes y `SettingsModal`
- En `SessionToolbar` (`packages/ui/src/components/SessionToolbar/SessionToolbar.tsx`): añadir botón «Ajustes» junto a los controles de sesión/MCP.
- En `PlaybackControls` (`packages/ui/src/components/PlaybackControls/PlaybackControls.tsx`) o una barra compacta de informes en `SessionToolbar` / `PlaybackControls`:
  - Botón «Abrir informe» (deshabilitado si no hay `latestReportRunId`).
  - Botón «Abrir carpeta».
  - Botón «Limpiar historial» con confirmación inline de dos pasos («Confirmar limpieza» / «Cancelar», evitando `window.confirm`).
- Nuevo componente `SettingsModal` (`packages/ui/src/components/SettingsModal/`):
  - `role="dialog"`, `aria-modal="true"`, cierre con `Escape` y botón «Cerrar».
  - Campo «Carpeta de informes» (input de texto editable + botón «Elegir…» visible cuando exista `window.allymeDesktop?.pickReportsFolder`).
  - Campos numéricos «Máximo de ejecuciones a conservar» (`1–500`) y «Días de retención» (`1–365`).
  - Botón «Restaurar valores por defecto» (carga `defaultReportsDir`, `20`, `14` en el formulario).
  - Botón «Guardar» que llama a `PUT /api/settings`, muestra error inline si falla o cierra el modal y muestra aviso de confirmación.

---

## 6. Casos límite y decisiones delegadas al builder

- **Si un run se inicia por MCP cuando la ventana de Electron no tiene aún el `planId` cargado:** `RunnerProvider` refresca `/api/plans` al recibir `run:started` para poder mostrar los nombres y la tabla del plan sin recargar.
- **Si un run de la UI falla o se aborta a mitad:** el archivo `.allyme-run` escrito al crear `outputDir` permite que la política de retención y «Limpiar historial» lo eliminen igualmente sin afectar a carpetas ajenas.
- **Si la carpeta de informes configurada es eliminada manualmente fuera de la app:** `open-folder` y el siguiente run la recrean con `mkdir(..., { recursive: true })`; `cleanup` y `applyRetentionPolicy` ignoran `ENOENT` y devuelven `deletedRunIds: []`.
- **Si `artifact.html` aún no existe mientras el run está en curso:** «Abrir informe» usa `latestReportRunId` (actualizado al terminar `generateReport`).
- **Detalles visuales menores** (espaciados exactos, colores exactos dentro de los tokens CSS existentes, iconos SVG de botones) quedan a criterio del builder siguiendo el estilo actual de `packages/ui` y `htmlTemplate.ts`.
