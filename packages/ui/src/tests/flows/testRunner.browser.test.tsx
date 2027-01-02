import { get, post } from '@yabbadabbadev/pepito';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import {
  clickNextStep,
  clickPlay,
  clickPreviousStep,
  clickRewind,
  clickStop,
  createCompletedRunHandlers,
  createInProgressRunHandlers,
  expectPlansLoaded,
  expectRunStopped,
  mountRunnerApp,
  openPersistentSession,
  selectSessionMode,
  selectTestRow,
  switchCompareMode,
} from '@/tests/flows/helpers.ts';
import { defaultAgentSummaryMarkdown, defaultMcpUrl } from '@/mocks/handlers.ts';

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
    await expect.element(screen.getByRole('button', { name: /reproducir/i })).toBeDisabled();

    await clickStop(screen);

    await expectRunStopped(runId);

    await expect.element(screen.getByRole('button', { name: /reproducir/i })).toBeEnabled();
    await expect.element(screen.getByRole('button', { name: /detener/i })).toBeDisabled();
    await expect.element(screen.getByText('Detenido').first()).toBeVisible();

    await expect.network().toHaveNoUnhandledRequests();
  });

  it('recorre los pasos grabados con Rebobinar, Paso anterior y Paso siguiente actualizando la captura', async () => {
    const screen = await mountRunnerApp({
      network: createCompletedRunHandlers(),
    });

    await clickPlay(screen);

    // Tras finalizar selecciona el paso fallido (paso 2 de 2 en el test de portada)
    await expect.element(screen.getByText('Paso 2 de 2')).toBeVisible();
    await switchCompareMode(screen, 'lado a lado');
    await expect
      .element(
        screen.getByRole('img', { name: /captura después: auditar accesibilidad de la portada/i }),
      )
      .toHaveAttribute('src', '/api/artifacts/step-axe-home-after.svg');

    // Rebobinar vuelve al paso 1 de 2
    await clickRewind(screen);
    await expect.element(screen.getByText('Paso 1 de 2')).toBeVisible();
    await expect
      .element(screen.getByRole('img', { name: /captura después: abrir portada principal/i }))
      .toHaveAttribute('src', '/api/artifacts/step-nav-home-after.svg');

    // Paso siguiente avanza al paso 2 de 2
    await clickNextStep(screen);
    await expect.element(screen.getByText('Paso 2 de 2')).toBeVisible();
    await expect
      .element(
        screen.getByRole('img', { name: /captura después: auditar accesibilidad de la portada/i }),
      )
      .toHaveAttribute('src', '/api/artifacts/step-axe-home-after.svg');

    // Paso anterior vuelve al paso 1 de 2
    await clickPreviousStep(screen);
    await expect.element(screen.getByText('Paso 1 de 2')).toBeVisible();
    await expect
      .element(screen.getByRole('img', { name: /captura después: abrir portada principal/i }))
      .toHaveAttribute('src', '/api/artifacts/step-nav-home-after.svg');

    await expect.network().toHaveNoUnhandledRequests();
  });

  it('muestra la URL MCP local y permite abrir la sesión de navegador persistente', async () => {
    const screen = await mountRunnerApp();

    await expectPlansLoaded();
    await expect.element(screen.getByText(defaultMcpUrl)).toBeVisible();

    await selectSessionMode(screen, 'persistent');
    await openPersistentSession(screen);

    await expect(post('/api/session/open')).toHaveBeenRequested();
    await expect
      .element(screen.getByText(/sesión persistente lista para iniciar sesión/i))
      .toBeVisible();

    await expect.network().toHaveNoUnhandledRequests();
  });

  it('habilita Copiar resumen MD y Descargar .md al terminar una ejecución y confirma la acción', async () => {
    const screen = await mountRunnerApp({
      network: [
        ...createCompletedRunHandlers(),
        http.get('/api/artifacts/:runId/agent-summary.md', () => {
          return new HttpResponse(defaultAgentSummaryMarkdown, {
            status: 200,
            headers: { 'Content-Type': 'text/markdown; charset=utf-8' },
          });
        }),
      ],
    });

    await expectPlansLoaded();

    const copyBtn = screen.getByRole('button', { name: /copiar resumen md/i });
    const downloadBtn = screen.getByRole('button', { name: /descargar \.md/i });
    await expect.element(copyBtn).toBeDisabled();
    await expect.element(downloadBtn).toBeDisabled();

    await clickPlay(screen);
    await expect.element(screen.getByText('Fallido').first()).toBeVisible();
    await expect.element(copyBtn).toBeEnabled();
    await expect.element(downloadBtn).toBeEnabled();

    await copyBtn.click();
    await expect(get('/api/artifacts/run-1/agent-summary.md')).toHaveBeenRequested();
    await expect
      .element(screen.getByRole('status').filter({ hasText: /copiado al portapapeles/i }))
      .toBeVisible();

    await downloadBtn.click();
    await expect
      .element(screen.getByRole('status').filter({ hasText: /resumen descargado/i }))
      .toBeVisible();

    await expect.network().toHaveNoUnhandledRequests();
  });

  it('muestra un aviso accesible si agent-summary.md no está disponible', async () => {
    const screen = await mountRunnerApp({
      network: [
        ...createCompletedRunHandlers(),
        http.get('/api/artifacts/:runId/agent-summary.md', () => {
          return HttpResponse.json({ message: 'No encontrado' }, { status: 404 });
        }),
      ],
    });

    await clickPlay(screen);
    await expect.element(screen.getByText('Fallido').first()).toBeVisible();

    const copyBtn = screen.getByRole('button', { name: /copiar resumen md/i });
    await expect.element(copyBtn).toBeEnabled();
    await copyBtn.click();

    await expect
      .element(
        screen.getByRole('status').filter({ hasText: /no se pudo cargar el resumen markdown/i }),
      )
      .toBeVisible();

    await expect.network().toHaveNoUnhandledRequests();
  });
});
