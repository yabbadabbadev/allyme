import { createElement } from 'react';
import type { TestPlan, TestRunResult } from '@allyme/contracts';
import { get, post } from '@yabbadabbadev/pepito';
import { mount } from '@yabbadabbadev/pepito/react';
import { HttpResponse, http } from 'msw';
import type { HttpHandler } from 'msw';
import { expect } from 'vitest';
import type { RenderResult } from 'vitest-browser-react';
import { App } from '@/App.tsx';
import {
  buildRunEvents,
  createSseStream,
  defaultMcpUrl,
  defaultPlans,
  defaultRunResult,
  encodeSseEvent,
} from '@/mocks/handlers.ts';

export interface MountAppOptions {
  plans?: TestPlan[];
  mcpUrl?: string;
  sessionMode?: 'ephemeral' | 'persistent';
  network?: HttpHandler[];
}

export async function mountRunnerApp(options: MountAppOptions = {}): Promise<RenderResult> {
  const {
    plans = defaultPlans,
    mcpUrl = defaultMcpUrl,
    sessionMode = 'ephemeral',
    network = [],
  } = options;

  const handlers: HttpHandler[] = [
    http.get('/api/plans', () => {
      return HttpResponse.json({ plans, mcpUrl, sessionMode });
    }),
    ...network,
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

export async function openPersistentSession(screen: RenderResult): Promise<void> {
  const button = screen.getByRole('button', { name: /abrir sesión persistente/i });
  await expect.element(button).toBeEnabled();
  await button.click();
}

export async function selectSessionMode(
  screen: RenderResult,
  label: 'ephemeral' | 'persistent',
): Promise<void> {
  const select = screen.getByLabelText(/modo de sesión/i);
  await expect.element(select).toBeVisible();
  await select.selectOptions(label);
}

export function createCompletedRunHandlers(
  result: TestRunResult = defaultRunResult,
): HttpHandler[] {
  return [
    http.post('/api/runs', () => {
      return HttpResponse.json({ runId: result.runId }, { status: 201 });
    }),
    http.get('/api/runs/:runId/events', () => {
      return new HttpResponse(createSseStream(buildRunEvents(result)), {
        status: 200,
        headers: {
          'Content-Type': 'text/event-stream',
          'Cache-Control': 'no-cache',
        },
      });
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
  const encoder = new TextEncoder();
  let streamController: ReadableStreamDefaultController<Uint8Array> | null = null;

  const finishAsStopped = (): void => {
    if (!streamController) {
      return;
    }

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

    try {
      streamController.enqueue(
        encoder.encode(
          encodeSseEvent({
            type: 'run:finished',
            runId,
            result: stoppedResult,
          }),
        ),
      );
      streamController.close();
    } catch {
      // Stream already closed by client abort.
    }
    streamController = null;
  };

  const handlers: HttpHandler[] = [
    http.post('/api/runs', () => {
      return HttpResponse.json({ runId }, { status: 201 });
    }),
    http.get('/api/runs/:runId/events', () => {
      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          streamController = controller;
          controller.enqueue(
            encoder.encode(
              encodeSseEvent({
                type: 'run:started',
                runId,
                planId: defaultRunResult.planId,
                planName: defaultRunResult.planName,
                startedAt: defaultRunResult.startedAt,
                totalTests: 2,
              }),
            ),
          );
          controller.enqueue(
            encoder.encode(
              encodeSseEvent({
                type: 'test:started',
                runId,
                testId: 'test-portada-contraste',
                name: 'Contraste y navegación en portada',
                startedAt: defaultRunResult.startedAt,
              }),
            ),
          );
        },
        cancel() {
          streamController = null;
        },
      });

      return new HttpResponse(stream, {
        status: 200,
        headers: {
          'Content-Type': 'text/event-stream',
          'Cache-Control': 'no-cache',
        },
      });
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
