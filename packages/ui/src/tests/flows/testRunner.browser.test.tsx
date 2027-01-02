import type { TestPlan, TestRunResult } from '@allyme/contracts';
import { get, post, put } from '@yabbadabbadev/pepito';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { userEvent } from 'vitest/browser';
import {
  clickNextStep,
  clickPlay,
  clickPreviousStep,
  clickRewind,
  clickStop,
  createCompletedRunHandlers,
  createGlobalEventsController,
  createInProgressRunHandlers,
  expectPlansLoaded,
  expectRunStopped,
  mountRunnerApp,
  openMcpPopover,
  openPersistentSession,
  openReportMenu,
  openSessionMenu,
  selectSessionMode,
  selectTestRow,
  switchCompareMode,
} from '@/tests/flows/helpers.ts';
import { buildRunEvents, defaultMcpUrl, defaultPlans, defaultSettings } from '@/mocks/handlers.ts';

describe('Flujo principal del runner de accesibilidad', () => {
  it('carga la tabla de tests, ejecuta con Reproducir y muestra evidencia WCAG, comparativa y vídeo', async () => {
    const screen = await mountRunnerApp({
      network: createCompletedRunHandlers(),
    });

    await expectPlansLoaded();

    await expect.element(screen.getByRole('heading', { name: /allyme/i })).toBeVisible();
    await expect.element(screen.getByRole('table', { name: /lista de tests/i })).toBeVisible();
    await expect
      .element(screen.getByRole('button', { name: /^contraste y navegación en portada/i }))
      .toBeVisible();
    await expect
      .element(screen.getByRole('button', { name: /^envío del formulario de contacto/i }))
      .toBeVisible();

    await clickPlay(screen);

    await expect(post('/api/runs', { body: { planId: 'plan-portada' } })).toHaveBeenRequested();

    // Actualiza estados de la tabla a fallido y pasado
    await expect.element(screen.getByText('Fallido').first()).toBeVisible();
    await expect.element(screen.getByText('Pasado').first()).toBeVisible();

    // Muestra explicación WCAG clara en español
    await expect
      .element(screen.getByText('Los elementos deben tener suficiente contraste de color'))
      .toBeVisible();
    await expect.element(screen.getByText('wcag143')).toBeVisible();
    await expect
      .element(screen.getByText('Las imágenes deben tener texto alternativo'))
      .toBeVisible();

    // Modo deslizador por defecto con control accesible
    const slider = screen.getByRole('slider', { name: /comparativa antes y después/i });
    await expect.element(slider).toBeVisible();

    // Cambia a modo lado a lado
    await switchCompareMode(screen, 'lado a lado');
    await expect
      .element(
        screen.getByRole('img', { name: /captura antes: auditar accesibilidad de la portada/i }),
      )
      .toBeVisible();
    await expect
      .element(
        screen.getByRole('img', { name: /captura después: auditar accesibilidad de la portada/i }),
      )
      .toBeVisible();

    // Muestra vídeo de la ejecución
    await expect
      .element(screen.getByLabelText(/vídeo de la ejecución: contraste y navegación en portada/i))
      .toBeVisible();

    // Al seleccionar el test pasado muestra resumen sin fallos
    await selectTestRow(screen, 'Envío del formulario de contacto');
    await expect
      .element(screen.getByText(/no se detectaron incumplimientos de accesibilidad/i))
      .toBeVisible();

    await expect.network().toHaveNoUnhandledRequests();
  });

  it('detiene una ejecución en curso al pulsar Detener y restaura los controles', async () => {
    const runId = 'run-stop-test';
    const deferredRun = createInProgressRunHandlers(runId);

    const screen = await mountRunnerApp({
      network: deferredRun.handlers,
    });

    await clickPlay(screen);

    await expect(post('/api/runs')).toHaveBeenRequested();
    await expect.element(screen.getByText('Ejecutando').first()).toBeVisible();
    await expect.element(screen.getByRole('button', { name: /detener/i })).toBeEnabled();
    await expect
      .element(screen.getByRole('button', { name: /reproducir/i }))
      .not.toBeInTheDocument();

    await clickStop(screen);

    await expectRunStopped(runId);

    await expect.element(screen.getByRole('button', { name: /reproducir/i })).toBeEnabled();
    await expect.element(screen.getByRole('button', { name: /detener/i })).not.toBeInTheDocument();
    await expect.element(screen.getByText('Detenido').first()).toBeVisible();

    await expect.network().toHaveNoUnhandledRequests();
  });

  it('recorre los pasos grabados con Rebobinar, Paso anterior y Paso siguiente actualizando la captura', async () => {
    const screen = await mountRunnerApp({
      network: createCompletedRunHandlers(),
    });

    await clickPlay(screen);

    // Los controles de pasos viven dentro del inspector del test seleccionado
    const inspector = screen.getByRole('region', { name: /inspector de fallos y evidencias/i });
    await expect.element(inspector.getByText('Paso 2 de 2')).toBeVisible();
    await expect
      .element(inspector.getByRole('button', { name: /rebobinar al primer paso/i }))
      .toBeVisible();
    await expect.element(inspector.getByRole('button', { name: /paso anterior/i })).toBeVisible();
    await expect.element(inspector.getByRole('button', { name: /paso siguiente/i })).toBeVisible();

    await switchCompareMode(screen, 'lado a lado');
    await expect
      .element(
        screen.getByRole('img', { name: /captura después: auditar accesibilidad de la portada/i }),
      )
      .toHaveAttribute('src', '/api/artifacts/step-axe-home-after.svg');

    // Rebobinar vuelve al paso 1 de 2
    await clickRewind(screen);
    await expect.element(inspector.getByText('Paso 1 de 2')).toBeVisible();
    await expect
      .element(screen.getByRole('img', { name: /captura después: abrir portada principal/i }))
      .toHaveAttribute('src', '/api/artifacts/step-nav-home-after.svg');

    // Paso siguiente avanza al paso 2 de 2
    await clickNextStep(screen);
    await expect.element(inspector.getByText('Paso 2 de 2')).toBeVisible();
    await expect
      .element(
        screen.getByRole('img', { name: /captura después: auditar accesibilidad de la portada/i }),
      )
      .toHaveAttribute('src', '/api/artifacts/step-axe-home-after.svg');

    // Paso anterior vuelve al paso 1 de 2
    await clickPreviousStep(screen);
    await expect.element(inspector.getByText('Paso 1 de 2')).toBeVisible();
    await expect
      .element(screen.getByRole('img', { name: /captura después: abrir portada principal/i }))
      .toHaveAttribute('src', '/api/artifacts/step-nav-home-after.svg');

    await expect.network().toHaveNoUnhandledRequests();
  });

  it('muestra la URL MCP local en un popover y permite abrir la sesión de navegador persistente desde el menú de sesión', async () => {
    const screen = await mountRunnerApp();

    await expectPlansLoaded();

    // La URL MCP no recarga la cabecera hasta abrir el popover
    await expect.element(screen.getByText(defaultMcpUrl)).not.toBeInTheDocument();

    const mcpTrigger = screen.getByRole('button', { name: /conexión mcp local/i });
    await openMcpPopover(screen);
    await expect.element(mcpTrigger).toHaveAttribute('aria-expanded', 'true');
    await expect.element(screen.getByText(defaultMcpUrl)).toBeVisible();
    await expect
      .element(screen.getByRole('button', { name: /copiar url del servidor mcp/i }))
      .toBeVisible();

    // Escape cierra el popover y devuelve el foco al botón
    await userEvent.keyboard('{Escape}');
    await expect.element(mcpTrigger).toHaveAttribute('aria-expanded', 'false');
    await expect.element(screen.getByText(defaultMcpUrl)).not.toBeInTheDocument();
    expect(document.activeElement).toBe(mcpTrigger.element());

    // Cambia de modo de sesión y abre la sesión persistente desde el menú de sesión
    await selectSessionMode(screen, 'persistent');
    await expect.element(screen.getByRole('button', { name: /sesión: borrador/i })).toBeVisible();

    await openPersistentSession(screen);

    await expect(post('/api/session/open')).toHaveBeenRequested();
    const toast = screen.getByRole('status');
    await expect.element(toast).toBeVisible();
    await expect
      .element(toast)
      .toHaveTextContent(
        'Sesión persistente lista para iniciar sesión en páginas privadas o en borrador.',
      );
    expect(getComputedStyle(toast.element()).position).toBe('fixed');

    await screen.getByRole('button', { name: /cerrar aviso/i }).click();
    await expect.element(toast).not.toBeInTheDocument();

    // Escape también cierra el menú de sesión
    const sessionTrigger = screen.getByRole('button', { name: /sesión: borrador/i });
    await openSessionMenu(screen);
    await expect.element(sessionTrigger).toHaveAttribute('aria-expanded', 'true');
    await userEvent.keyboard('{Escape}');
    await expect.element(sessionTrigger).toHaveAttribute('aria-expanded', 'false');
    expect(document.activeElement).toBe(sessionTrigger.element());

    await expect.network().toHaveNoUnhandledRequests();
  });

  it('integra el resumen de ejecución dentro del panel de la tabla de tests', async () => {
    const screen = await mountRunnerApp({
      network: createCompletedRunHandlers(),
    });

    const tablePanel = screen.getByRole('region', { name: /tests del plan/i });
    await expect.element(tablePanel.getByText('En espera')).toBeVisible();

    await clickPlay(screen);

    await expect.element(tablePanel.getByText('Total')).toBeVisible();
    await expect.element(tablePanel.getByText('Pasados')).toBeVisible();
    await expect.element(tablePanel.getByText('Fallidos')).toBeVisible();
    await expect.element(tablePanel.getByText('Pendientes')).toBeVisible();
    await expect.element(tablePanel.getByText('Duración').first()).toBeVisible();

    await expect.network().toHaveNoUnhandledRequests();
  });

  it('mueve el comparador arrastrable con teclado y acota el valor entre 0 y 100', async () => {
    const screen = await mountRunnerApp({
      network: createCompletedRunHandlers(),
    });

    await clickPlay(screen);

    const slider = screen.getByRole('slider', { name: /comparativa antes y después/i });
    await expect.element(slider).toBeVisible();
    await expect.element(slider).toHaveAttribute('aria-valuenow', '50');
    await expect.element(slider).toHaveAttribute('aria-valuetext', '50% antes');

    await slider.click();
    const element = slider.element();
    if (element instanceof HTMLElement) {
      element.focus();
    }

    await userEvent.keyboard('{End}');
    await expect.element(slider).toHaveAttribute('aria-valuenow', '100');
    await expect.element(slider).toHaveAttribute('aria-valuetext', '100% antes');

    await userEvent.keyboard('{ArrowRight}');
    await expect.element(slider).toHaveAttribute('aria-valuenow', '100');

    await userEvent.keyboard('{Shift>}{ArrowLeft}{/Shift}');
    await expect.element(slider).toHaveAttribute('aria-valuenow', '90');

    await userEvent.keyboard('{ArrowLeft}');
    await expect.element(slider).toHaveAttribute('aria-valuenow', '89');

    await userEvent.keyboard('{Home}');
    await expect.element(slider).toHaveAttribute('aria-valuenow', '0');
    await expect.element(slider).toHaveAttribute('aria-valuetext', '0% antes');

    await userEvent.keyboard('{Shift>}{ArrowRight}{/Shift}');
    await expect.element(slider).toHaveAttribute('aria-valuenow', '10');

    await userEvent.keyboard('{Home}');
    await userEvent.keyboard('{ArrowLeft}');
    await expect.element(slider).toHaveAttribute('aria-valuenow', '0');

    // Drag outside left and right bounds of viewport clamps strictly to [0, 100]
    const viewport = slider.element().parentElement;
    expect(viewport).not.toBeNull();
    if (viewport) {
      const rect = viewport.getBoundingClientRect();
      viewport.dispatchEvent(
        new PointerEvent('pointerdown', {
          pointerId: 1,
          pointerType: 'mouse',
          button: 0,
          clientX: rect.right + 200,
          bubbles: true,
        }),
      );
      await expect.element(slider).toHaveAttribute('aria-valuenow', '100');

      viewport.dispatchEvent(
        new PointerEvent('pointermove', {
          pointerId: 1,
          pointerType: 'mouse',
          button: 0,
          clientX: rect.left - 200,
          bubbles: true,
        }),
      );
      await expect.element(slider).toHaveAttribute('aria-valuenow', '0');

      viewport.dispatchEvent(
        new PointerEvent('pointerup', {
          pointerId: 1,
          pointerType: 'mouse',
          button: 0,
          clientX: rect.left - 200,
          bubbles: true,
        }),
      );

      // Right-click must not move divider
      viewport.dispatchEvent(
        new PointerEvent('pointerdown', {
          pointerId: 2,
          pointerType: 'mouse',
          button: 2,
          clientX: rect.right - 10,
          bubbles: true,
        }),
      );
      await expect.element(slider).toHaveAttribute('aria-valuenow', '0');
    }

    await expect.network().toHaveNoUnhandledRequests();
  });

  it('sincroniza planes y ejecuciones lanzadas por MCP en vivo mediante GET /api/events', async () => {
    const globalEvents = createGlobalEventsController();
    let currentPlans: TestPlan[] = defaultPlans;

    const mcpPlan: TestPlan = {
      schemaVersion: 1,
      id: 'plan-mcp',
      name: 'Plan creado por MCP',
      baseUrl: 'https://example.com',
      locale: 'es',
      tests: [
        {
          id: 'test-mcp-check',
          name: 'Verificación lanzada por agente',
          steps: [
            {
              id: 'step-mcp-1',
              type: 'axeCheck',
              label: 'Auditar desde MCP',
              captureScreenshots: true,
            },
          ],
        },
      ],
    };

    const mcpResult: TestRunResult = {
      runId: 'run-1700000000999-aabbccdd',
      planId: mcpPlan.id,
      planName: mcpPlan.name,
      startedAt: '2027-01-02T10:00:00.000Z',
      finishedAt: '2027-01-02T10:00:02.000Z',
      status: 'passed',
      outputDir: '/tmp/allyme-reports/run-1700000000999-aabbccdd',
      tests: [
        {
          testId: 'test-mcp-check',
          name: 'Verificación lanzada por agente',
          status: 'passed',
          durationMs: 420,
          steps: [
            {
              stepId: 'step-mcp-1',
              label: 'Auditar desde MCP',
              status: 'passed',
              durationMs: 420,
              violations: [],
            },
          ],
        },
      ],
    };

    const screen = await mountRunnerApp({
      network: [
        globalEvents.handler,
        http.get('/api/plans', () =>
          HttpResponse.json({
            plans: currentPlans,
            mcpUrl: defaultMcpUrl,
            sessionMode: 'ephemeral',
          }),
        ),
      ],
    });

    await expectPlansLoaded();

    currentPlans = [...defaultPlans, mcpPlan];
    globalEvents.emit({ type: 'plans:updated', updatedAt: '2027-01-02T10:00:00.000Z' });

    const planSelect = screen.getByLabelText(/^plan$/i);
    await expect.element(planSelect).toBeVisible();
    await expect
      .element(screen.getByRole('option', { name: /plan creado por mcp/i }))
      .toBeInTheDocument();

    for (const event of buildRunEvents(mcpResult)) {
      globalEvents.emit(event);
    }

    await expect
      .element(screen.getByRole('button', { name: /^verificación lanzada por agente/i }))
      .toBeVisible();
    await expect.element(screen.getByText('Pasado').first()).toBeVisible();

    globalEvents.close();
  });

  it('muestra errores del servidor inline dentro del modal de Ajustes sin quedar ocultos tras el fondo', async () => {
    const screen = await mountRunnerApp({
      network: [
        http.put('/api/settings', () =>
          HttpResponse.json(
            {
              message:
                'No se puede cambiar la carpeta de informes mientras hay una ejecución en curso.',
            },
            { status: 409 },
          ),
        ),
      ],
    });

    await expectPlansLoaded();

    await screen.getByRole('button', { name: /ajustes/i }).click();
    const dialog = screen.getByRole('dialog');
    await expect.element(dialog).toBeVisible();

    await screen.getByLabelText(/carpeta de informes/i).fill('/tmp/blocked-dir');
    await screen.getByRole('button', { name: /guardar/i }).click();

    await expect
      .element(dialog.getByRole('alert'))
      .toHaveTextContent(
        'No se puede cambiar la carpeta de informes mientras hay una ejecución en curso.',
      );
    await expect.element(dialog).toBeVisible();

    await expect.network().toHaveNoUnhandledRequests();
  });

  it('permite abrir informe, abrir carpeta y limpiar historial desde el menú Informe con confirmación inline', async () => {
    const screen = await mountRunnerApp({
      network: createCompletedRunHandlers(),
    });

    const openReportBtn = screen.getByRole('button', { name: /abrir informe/i });
    const moreReportBtn = screen.getByRole('button', { name: /más opciones de informe/i });

    await expect.element(openReportBtn).toBeDisabled();
    await expect.element(moreReportBtn).toBeEnabled();

    await clickPlay(screen);
    await expect.element(openReportBtn).toBeEnabled();

    await openReportBtn.click();
    await expect(post('/api/reports/open')).toHaveBeenRequested();

    await openReportMenu(screen);
    const openFolderItem = screen.getByRole('menuitem', { name: /abrir carpeta/i });
    await expect.element(openFolderItem).toBeVisible();
    await openFolderItem.click();
    await expect(post('/api/reports/open-folder')).toHaveBeenRequested();

    // Abrir el toast no desplaza el layout
    const folderToast = screen.getByRole('status');
    await expect.element(folderToast).toHaveTextContent('Carpeta de informes abierta.');
    expect(getComputedStyle(folderToast.element()).position).toBe('fixed');

    // Cancelar limpieza no borra
    await openReportMenu(screen);
    await screen.getByRole('menuitem', { name: /limpiar historial/i }).click();
    const cancelBtn = screen.getByRole('button', { name: /cancelar/i });
    await expect.element(cancelBtn).toBeVisible();
    await cancelBtn.click();
    await expect
      .element(screen.getByRole('menuitem', { name: /limpiar historial/i }))
      .toBeVisible();

    // Confirmar limpieza llama a POST /api/reports/cleanup
    await screen.getByRole('menuitem', { name: /limpiar historial/i }).click();
    const confirmBtn = screen.getByRole('button', { name: /confirmar limpieza/i });
    await confirmBtn.click();
    await expect(post('/api/reports/cleanup')).toHaveBeenRequested();
    await expect
      .element(screen.getByRole('status'))
      .toHaveTextContent('Se eliminaron 2 informes antiguos.');
    await expect.element(screen.getByRole('button', { name: /abrir informe/i })).toBeDisabled();

    // Escape cierra el menú Informe y restaura el foco
    await openReportMenu(screen);
    await expect.element(moreReportBtn).toHaveAttribute('aria-expanded', 'true');
    await userEvent.keyboard('{Escape}');
    await expect.element(moreReportBtn).toHaveAttribute('aria-expanded', 'false');
    expect(document.activeElement).toBe(moreReportBtn.element());

    await expect.network().toHaveNoUnhandledRequests();
  });

  it('abre el modal de Ajustes, guarda retención/carpeta, restaura valores por defecto y cierra con Escape', async () => {
    let savedSettings = { ...defaultSettings };
    const screen = await mountRunnerApp({
      settings: savedSettings,
      network: [
        http.get('/api/settings', () => HttpResponse.json(savedSettings)),
        http.put('/api/settings', async ({ request }) => {
          const body = (await request.json()) as {
            reportsDir: string;
            retention: { maxRuns: number; maxAgeDays: number };
          };
          savedSettings = {
            reportsDir: body.reportsDir,
            defaultReportsDir: defaultSettings.defaultReportsDir,
            retention: body.retention,
            latestReportRunId: null,
          };
          return HttpResponse.json(savedSettings);
        }),
      ],
    });

    await expectPlansLoaded();

    await screen.getByRole('button', { name: /ajustes/i }).click();
    const dialog = screen.getByRole('dialog');
    await expect.element(dialog).toBeVisible();

    const dirInput = screen.getByLabelText(/carpeta de informes/i);
    const maxRunsInput = screen.getByLabelText(/máximo de ejecuciones/i);
    const maxDaysInput = screen.getByLabelText(/días de retención/i);

    await dirInput.fill('/tmp/custom-allyme');
    await maxRunsInput.fill('30');
    await maxDaysInput.fill('7');

    await screen.getByRole('button', { name: /guardar/i }).click();
    await expect(
      put('/api/settings', {
        body: {
          reportsDir: '/tmp/custom-allyme',
          retention: { maxRuns: 30, maxAgeDays: 7 },
        },
      }),
    ).toHaveBeenRequested();
    await expect.element(dialog).not.toBeInTheDocument();

    // Reabrir, restaurar valores por defecto y cerrar con Escape
    await screen.getByRole('button', { name: /ajustes/i }).click();
    await expect.element(screen.getByRole('dialog')).toBeVisible();
    await screen.getByRole('button', { name: /restaurar valores por defecto/i }).click();
    await expect
      .element(screen.getByLabelText(/carpeta de informes/i))
      .toHaveValue(defaultSettings.defaultReportsDir);
    await expect.element(screen.getByLabelText(/máximo de ejecuciones/i)).toHaveValue(20);
    await expect.element(screen.getByLabelText(/días de retención/i)).toHaveValue(14);

    await userEvent.keyboard('{Escape}');
    await expect.element(screen.getByRole('dialog')).not.toBeInTheDocument();

    await expect.network().toHaveNoUnhandledRequests();
  });

  it('exporta el resumen Markdown por test desde la cabecera del inspector y lo retira del menú Informe', async () => {
    const screen = await mountRunnerApp({
      network: [
        ...createCompletedRunHandlers(),
        http.get('/api/artifacts/:runId/tests/:testId/agent-summary.md', ({ params }) => {
          return new HttpResponse(
            `# Resumen por test\n\n- **Ejecución:** \`${String(params.runId)}\`\n- **Test:** \`${String(params.testId)}\`\n`,
            {
              status: 200,
              headers: { 'Content-Type': 'text/markdown; charset=utf-8' },
            },
          );
        }),
      ],
    });

    await expectPlansLoaded();

    await openReportMenu(screen);
    await expect
      .element(screen.getByRole('menuitem', { name: /copiar resumen md/i }))
      .not.toBeInTheDocument();
    await expect
      .element(screen.getByRole('menuitem', { name: /descargar \.md/i }))
      .not.toBeInTheDocument();
    await expect.element(screen.getByRole('menuitem', { name: /abrir carpeta/i })).toBeVisible();
    await expect
      .element(screen.getByRole('menuitem', { name: /limpiar historial/i }))
      .toBeVisible();
    await userEvent.keyboard('{Escape}');

    const mdGroup = screen.getByRole('group', { name: /resumen markdown del test/i });
    await expect.element(mdGroup.getByRole('button', { name: /copiar md/i })).toBeDisabled();
    await expect.element(mdGroup.getByRole('button', { name: /descargar \.md/i })).toBeDisabled();

    await clickPlay(screen);
    await expect.element(screen.getByText('Fallido').first()).toBeVisible();

    const copyBtn = mdGroup.getByRole('button', { name: /copiar md/i });
    const downloadBtn = mdGroup.getByRole('button', { name: /descargar \.md/i });
    await expect.element(copyBtn).toBeEnabled();
    await expect.element(downloadBtn).toBeEnabled();

    await copyBtn.click();
    await expect(
      get('/api/artifacts/run-1/tests/test-portada-contraste/agent-summary.md'),
    ).toHaveBeenRequested();
    await expect.element(screen.getByRole('status')).toHaveTextContent('Copiado al portapapeles');

    await downloadBtn.click();
    await expect.element(screen.getByRole('status')).toHaveTextContent('Resumen descargado');

    await selectTestRow(screen, 'Envío del formulario de contacto');
    await mdGroup.getByRole('button', { name: /copiar md/i }).click();
    await expect(
      get('/api/artifacts/run-1/tests/test-formulario-contacto/agent-summary.md'),
    ).toHaveBeenRequested();
    await expect.element(screen.getByRole('status')).toHaveTextContent('Copiado al portapapeles');

    await expect.network().toHaveNoUnhandledRequests();
  });

  it('muestra un aviso accesible si el resumen Markdown del test no está disponible', async () => {
    const screen = await mountRunnerApp({
      network: [
        ...createCompletedRunHandlers(),
        http.get('/api/artifacts/:runId/tests/:testId/agent-summary.md', () => {
          return HttpResponse.json({ message: 'No encontrado' }, { status: 404 });
        }),
      ],
    });

    await clickPlay(screen);
    await expect.element(screen.getByText('Fallido').first()).toBeVisible();

    const mdGroup = screen.getByRole('group', { name: /resumen markdown del test/i });
    const copyBtn = mdGroup.getByRole('button', { name: /copiar md/i });
    await expect.element(copyBtn).toBeEnabled();
    await copyBtn.click();

    await expect
      .element(screen.getByRole('status'))
      .toHaveTextContent('No se pudo cargar el resumen Markdown.');

    await expect.network().toHaveNoUnhandledRequests();
  });

  it('deshabilita Copiar MD y Descargar .md al cambiar de plan tras una ejecución', async () => {
    const secondPlan: TestPlan = {
      schemaVersion: 1,
      id: 'plan-secundario',
      name: 'Auditoría secundaria',
      baseUrl: 'https://example.com',
      locale: 'es',
      tests: [
        {
          id: 'test-secundario',
          name: 'Revisión secundaria',
          steps: [
            {
              id: 'step-secundario',
              type: 'axeCheck',
              label: 'Auditar página secundaria',
              captureScreenshots: true,
            },
          ],
        },
      ],
    };

    const screen = await mountRunnerApp({
      plans: [...defaultPlans, secondPlan],
      network: createCompletedRunHandlers(),
    });

    await expectPlansLoaded();
    await clickPlay(screen);
    await expect.element(screen.getByText('Fallido').first()).toBeVisible();

    const mdGroup = screen.getByRole('group', { name: /resumen markdown del test/i });
    await expect.element(mdGroup.getByRole('button', { name: /copiar md/i })).toBeEnabled();
    await expect.element(mdGroup.getByRole('button', { name: /descargar \.md/i })).toBeEnabled();

    await screen.getByLabelText(/^plan$/i).selectOptions(secondPlan.id);

    await expect.element(mdGroup.getByRole('button', { name: /copiar md/i })).toBeDisabled();
    await expect.element(mdGroup.getByRole('button', { name: /descargar \.md/i })).toBeDisabled();

    await expect.network().toHaveNoUnhandledRequests();
  });
});
