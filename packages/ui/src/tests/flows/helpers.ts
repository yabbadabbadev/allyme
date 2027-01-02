import { createElement } from 'react';
import type { ServerEvent, TestPlan, TestRunResult } from '@allyme/contracts';
import { get, post } from '@yabbadabbadev/pepito';
import { mount } from '@yabbadabbadev/pepito/react';
import { HttpResponse, http } from 'msw';
import type { HttpHandler } from 'msw';
import { expect } from 'vitest';
import type { RenderResult } from 'vitest-browser-react';
import type { AppSettingsPayload } from '@/api/runnerClient.ts';
import { App } from '@/App.tsx';
import {
  buildRunEvents,
  defaultMcpUrl,
  defaultPlans,
  defaultRunResult,
  defaultSettings,
  encodeSseEvent,
} from '@/mocks/handlers.ts';

export interface MountAppOptions {
  plans?: TestPlan[];
  mcpUrl?: string;
  sessionMode?: 'ephemeral' | 'persistent';
  settings?: AppSettingsPayload;
  network?: HttpHandler[];
}

export interface GlobalEventsController {
  handler: HttpHandler;
  emit: (event: ServerEvent) => void;
  close: () => void;
}

export function createGlobalEventsController(): GlobalEventsController {
  const encoder = new TextEncoder();
  const controllers = new Set<ReadableStreamDefaultController<Uint8Array>>();

  const emit = (event: ServerEvent): void => {
    const chunk = encoder.encode(encodeSseEvent(event));
    for (const controller of controllers) {
      try {
        controller.enqueue(chunk);
      } catch {
        controllers.delete(controller);
      }
    }
  };

  const close = (): void => {
    for (const controller of controllers) {
      try {
        controller.close();
      } catch {
        // Already closed.
      }
    }
    controllers.clear();
  };

  const handler = http.get('/api/events', () => {
    let localController: ReadableStreamDefaultController<Uint8Array> | null = null;
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        localController = controller;
        controllers.add(controller);
        controller.enqueue(encoder.encode(': connected\n\n'));
      },
      cancel() {
        if (localController) {
          controllers.delete(localController);
          localController = null;
        }
      },
    });

    return new HttpResponse(stream, {
      status: 200,
      headers: {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
      },
    });
  });

  return { handler, emit, close };
}

export async function mountRunnerApp(options: MountAppOptions = {}): Promise<RenderResult> {
  const {
    plans = defaultPlans,
    mcpUrl = defaultMcpUrl,
    sessionMode = 'ephemeral',
    settings = defaultSettings,
    network = [],
  } = options;

  const handlers: HttpHandler[] = [
    ...network,
    http.get('/api/plans', () => {
      return HttpResponse.json({ plans, mcpUrl, sessionMode });
    }),
    http.get('/api/settings', () => {
      return HttpResponse.json(settings);
    }),
  ];

  return mount(createElement(App), { network: handlers });
}

export async function clickPlay(screen: RenderResult): Promise<void> {
  const button = screen.getByRole('button', { name: /reproducir/i });
  await expect.element(button).toBeEnabled();
  await button.click();
}

export async function clickStop(screen: RenderResult): Promise<void> {
  const button = screen.getByRole('button', { name: /detener/i });
  await expect.element(button).toBeEnabled();
  await button.click();
}

export async function clickRewind(screen: RenderResult): Promise<void> {
  const button = screen.getByRole('button', { name: /rebobinar/i });
  await expect.element(button).toBeEnabled();
  await button.click();
}

export async function clickPreviousStep(screen: RenderResult): Promise<void> {
  const button = screen.getByRole('button', { name: /paso anterior/i });
  await expect.element(button).toBeEnabled();
  await button.click();
}

export async function clickNextStep(screen: RenderResult): Promise<void> {
  const button = screen.getByRole('button', { name: /paso siguiente/i });
  await expect.element(button).toBeEnabled();
  await button.click();
}

export async function selectTestRow(screen: RenderResult, testName: string): Promise<void> {
  const cell = screen.getByRole('button', { name: new RegExp(`^${testName}`, 'i') });
  await expect.element(cell).toBeVisible();
  await cell.click();
}

export async function switchCompareMode(
  screen: RenderResult,
  mode: 'deslizador' | 'lado a lado',
): Promise<void> {
  const tab = screen.getByRole('button', { name: new RegExp(mode, 'i') });
  await expect.element(tab).toBeVisible();
  await tab.click();
}

export async function openSessionMenu(screen: RenderResult): Promise<void> {
  const trigger = screen.getByRole('button', { name: /sesión:/i });
  await expect.element(trigger).toBeVisible();
  if (trigger.element().getAttribute('aria-expanded') !== 'true') {
    await trigger.click();
  }
}

export async function openPersistentSession(screen: RenderResult): Promise<void> {
  await openSessionMenu(screen);
  const button = screen.getByRole('button', { name: /abrir sesión persistente/i });
  await expect.element(button).toBeEnabled();
  await button.click();
}

export async function selectSessionMode(
  screen: RenderResult,
  label: 'ephemeral' | 'persistent',
): Promise<void> {
  await openSessionMenu(screen);
  const optionName = label === 'ephemeral' ? /efímera \(pública\)/i : /persistente \(borrador\)/i;
  const radio = screen.getByRole('radio', { name: optionName });
  await expect.element(radio).toBeVisible();
  await radio.click();
}

export async function openMcpPopover(screen: RenderResult): Promise<void> {
  const trigger = screen.getByRole('button', { name: /conexión mcp local/i });
  await expect.element(trigger).toBeVisible();
  if (trigger.element().getAttribute('aria-expanded') !== 'true') {
    await trigger.click();
  }
}

export async function openReportMenu(screen: RenderResult): Promise<void> {
  const trigger = screen.getByRole('button', { name: /más opciones de informe/i });
  await expect.element(trigger).toBeVisible();
  if (trigger.element().getAttribute('aria-expanded') !== 'true') {
    await trigger.click();
  }
}

export function createCompletedRunHandlers(
  result: TestRunResult = defaultRunResult,
): HttpHandler[] {
  const eventsController = createGlobalEventsController();

  return [
    eventsController.handler,
    http.post('/api/runs', () => {
      window.setTimeout(() => {
        for (const event of buildRunEvents(result)) {
          eventsController.emit(event);
        }
      }, 0);
      return HttpResponse.json({ runId: result.runId }, { status: 201 });
    }),
    http.get('/api/runs/:runId', () => {
      return HttpResponse.json(result);
    }),
  ];
}

export interface DeferredRunControl {
  handlers: HttpHandler[];
  finishAsStopped: () => void;
}

export function createInProgressRunHandlers(runId: string): DeferredRunControl {
  const eventsController = createGlobalEventsController();

  const finishAsStopped = (): void => {
    const stoppedResult: TestRunResult = {
      runId,
      planId: defaultRunResult.planId,
      planName: defaultRunResult.planName,
      startedAt: defaultRunResult.startedAt,
      finishedAt: '2027-01-01T10:00:01.000Z',
      status: 'stopped',
      outputDir: defaultRunResult.outputDir,
      tests: [
        {
          testId: 'test-portada-contraste',
          name: 'Contraste y navegación en portada',
          status: 'stopped',
          durationMs: 320,
          steps: [],
        },
        {
          testId: 'test-formulario-contacto',
          name: 'Envío del formulario de contacto',
          status: 'pending',
          durationMs: 0,
          steps: [],
        },
      ],
    };

    eventsController.emit({
      type: 'run:finished',
      runId,
      result: stoppedResult,
    });
  };

  const handlers: HttpHandler[] = [
    eventsController.handler,
    http.post('/api/runs', () => {
      window.setTimeout(() => {
        eventsController.emit({
          type: 'run:started',
          runId,
          planId: defaultRunResult.planId,
          planName: defaultRunResult.planName,
          startedAt: defaultRunResult.startedAt,
          totalTests: 2,
        });
        eventsController.emit({
          type: 'test:started',
          runId,
          testId: 'test-portada-contraste',
          name: 'Contraste y navegación en portada',
          startedAt: defaultRunResult.startedAt,
        });
      }, 0);
      return HttpResponse.json({ runId }, { status: 201 });
    }),
    http.post('/api/runs/:runId/stop', () => {
      finishAsStopped();
      return HttpResponse.json({ status: 'stopped' });
    }),
  ];

  return { handlers, finishAsStopped };
}

export async function expectPlansLoaded(): Promise<void> {
  await expect(get('/api/plans')).toHaveBeenRequested();
}

export async function expectRunStopped(runId: string): Promise<void> {
  await expect(post(`/api/runs/${runId}/stop`)).toHaveBeenRequested();
}
