import type { RunnerEvent, TestPlan, TestRunResult } from '@allyme/contracts';

export type SessionMode = 'ephemeral' | 'persistent';

export interface PlansPayload {
  plans: TestPlan[];
  mcpUrl: string;
  sessionMode: SessionMode;
}

export interface StartRunRequest {
  planId: string;
  testIds?: string[];
  sessionMode: SessionMode;
}

export interface StartRunResponse {
  runId: string;
}

export interface StopRunResponse {
  status: 'stopped';
}

export interface OpenSessionResponse {
  ok: true;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isSessionMode(value: unknown): value is SessionMode {
  return value === 'ephemeral' || value === 'persistent';
}

function isRunnerEvent(value: unknown): value is RunnerEvent {
  if (!isRecord(value) || typeof value.type !== 'string' || typeof value.runId !== 'string') {
    return false;
  }

  return (
    value.type === 'run:started' ||
    value.type === 'test:started' ||
    value.type === 'step:finished' ||
    value.type === 'test:finished' ||
    value.type === 'run:finished' ||
    value.type === 'run:error'
  );
}

async function readErrorMessage(response: Response, fallback: string): Promise<string> {
  try {
    const body: unknown = await response.json();
    if (isRecord(body) && typeof body.message === 'string' && body.message.trim().length > 0) {
      return body.message;
    }
  } catch {
    // Fallback to HTTP status message.
  }
  return `${fallback} (HTTP ${response.status})`;
}

export async function fetchPlans(signal?: AbortSignal): Promise<PlansPayload> {
  const response = await fetch('/api/plans', { signal });
  if (!response.ok) {
    throw new Error(await readErrorMessage(response, 'No se pudieron cargar los planes de test'));
  }

  const data: unknown = await response.json();
  if (!isRecord(data) || !Array.isArray(data.plans) || typeof data.mcpUrl !== 'string') {
    throw new Error('Respuesta inválida al cargar los planes de test');
  }

  return {
    plans: data.plans as TestPlan[],
    mcpUrl: data.mcpUrl,
    sessionMode: isSessionMode(data.sessionMode) ? data.sessionMode : 'ephemeral',
  };
}

export async function startRun(request: StartRunRequest): Promise<StartRunResponse> {
  const response = await fetch('/api/runs', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(request),
  });

  if (!response.ok) {
    throw new Error(await readErrorMessage(response, 'No se pudo iniciar la ejecución'));
  }

  const data: unknown = await response.json();
  if (!isRecord(data) || typeof data.runId !== 'string' || data.runId.length === 0) {
    throw new Error('Respuesta inválida al iniciar la ejecución');
  }

  return { runId: data.runId };
}

export async function stopRun(runId: string): Promise<StopRunResponse> {
  const response = await fetch(`/api/runs/${encodeURIComponent(runId)}/stop`, {
    method: 'POST',
  });

  if (!response.ok) {
    throw new Error(await readErrorMessage(response, 'No se pudo detener la ejecución'));
  }

  return { status: 'stopped' };
}

export async function fetchRunResult(runId: string, signal?: AbortSignal): Promise<TestRunResult> {
  const response = await fetch(`/api/runs/${encodeURIComponent(runId)}`, { signal });
  if (!response.ok) {
    throw new Error(await readErrorMessage(response, 'No se pudo obtener el resultado del test'));
  }

  const data: unknown = await response.json();
  if (!isRecord(data) || typeof data.runId !== 'string' || !Array.isArray(data.tests)) {
    throw new Error('Respuesta inválida al obtener el resultado del test');
  }

  return data as unknown as TestRunResult;
}

export async function openPersistentSession(): Promise<OpenSessionResponse> {
  const response = await fetch('/api/session/open', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ mode: 'persistent' }),
  });

  if (!response.ok) {
    throw new Error(await readErrorMessage(response, 'No se pudo abrir la sesión persistente'));
  }

  return { ok: true };
}

export async function fetchAgentSummaryMarkdown(
  runId: string,
  signal?: AbortSignal,
): Promise<string> {
  const response = await fetch(`/api/artifacts/${encodeURIComponent(runId)}/agent-summary.md`, {
    signal,
  });
  if (!response.ok) {
    throw new Error(await readErrorMessage(response, 'No se pudo cargar el resumen Markdown'));
  }
  return response.text();
}

export async function subscribeRunEvents(
  runId: string,
  onEvent: (event: RunnerEvent) => void,
  signal: AbortSignal,
): Promise<void> {
  const response = await fetch(`/api/runs/${encodeURIComponent(runId)}/events`, {
    headers: { Accept: 'text/event-stream' },
    signal,
  });

  if (!response.ok) {
    throw new Error(await readErrorMessage(response, 'No se pudo conectar al flujo de eventos'));
  }

  if (!response.body) {
    return;
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  const processBuffer = (): void => {
    const blocks = buffer.split(/\r?\n\r?\n/);
    const remainder = blocks.pop();
    buffer = remainder ?? '';

    for (const block of blocks) {
      const dataLines = block
        .split(/\r?\n/)
        .filter((line) => line.startsWith('data:'))
        .map((line) => line.slice(5).trim());

      if (dataLines.length === 0) {
        continue;
      }

      const payloadText = dataLines.join('\n');
      try {
        const parsed: unknown = JSON.parse(payloadText);
        if (isRunnerEvent(parsed)) {
          onEvent(parsed);
        }
      } catch {
        // Ignora tramas SSE malformadas o incompletas.
      }
    }
  };

  while (true) {
    const chunk = await reader.read();
    if (chunk.done) {
      buffer += decoder.decode();
      if (buffer.trim().length > 0) {
        buffer += '\n\n';
        processBuffer();
      }
      break;
    }

    buffer += decoder.decode(chunk.value, { stream: true });
    processBuffer();
  }
}
