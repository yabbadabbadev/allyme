import type { RunnerEvent, ServerEvent, TestPlan, TestRunResult } from '@allyme/contracts';

export type SessionMode = 'ephemeral' | 'persistent';

export interface RetentionPolicy {
  maxRuns: number;
  maxAgeDays: number;
}

export interface AppSettingsPayload {
  reportsDir: string;
  defaultReportsDir: string;
  retention: RetentionPolicy;
  latestReportRunId: string | null;
}

export interface UpdateSettingsRequest {
  reportsDir: string;
  retention: RetentionPolicy;
}

export interface OpenReportResponse {
  ok: true;
  path: string;
}

export interface CleanupReportsResponse {
  ok: true;
  deletedCount: number;
  keptActiveCount: number;
  latestReportRunId: string | null;
}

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

function isServerEvent(value: unknown): value is ServerEvent {
  if (!isRecord(value) || typeof value.type !== 'string') {
    return false;
  }
  if (value.type === 'plans:updated') {
    return typeof value.updatedAt === 'string';
  }
  return isRunnerEvent(value);
}

function isRetentionPolicy(value: unknown): value is RetentionPolicy {
  return (
    isRecord(value) && typeof value.maxRuns === 'number' && typeof value.maxAgeDays === 'number'
  );
}

function isAppSettingsPayload(value: unknown): value is AppSettingsPayload {
  return (
    isRecord(value) &&
    typeof value.reportsDir === 'string' &&
    typeof value.defaultReportsDir === 'string' &&
    isRetentionPolicy(value.retention) &&
    (value.latestReportRunId === null || typeof value.latestReportRunId === 'string')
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

export async function fetchTestAgentSummaryMarkdown(
  runId: string,
  testId: string,
  signal?: AbortSignal,
): Promise<string> {
  const response = await fetch(
    `/api/artifacts/${encodeURIComponent(runId)}/tests/${encodeURIComponent(testId)}/agent-summary.md`,
    { signal },
  );
  if (!response.ok) {
    throw new Error(await readErrorMessage(response, 'No se pudo cargar el resumen Markdown'));
  }
  return response.text();
}

export async function fetchSettings(signal?: AbortSignal): Promise<AppSettingsPayload> {
  const response = await fetch('/api/settings', { signal });
  if (!response.ok) {
    throw new Error(await readErrorMessage(response, 'No se pudo cargar la configuración'));
  }

  const data: unknown = await response.json();
  if (!isAppSettingsPayload(data)) {
    throw new Error('Respuesta inválida al cargar la configuración');
  }

  return data;
}

export async function updateSettings(request: UpdateSettingsRequest): Promise<AppSettingsPayload> {
  const response = await fetch('/api/settings', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(request),
  });

  if (!response.ok) {
    throw new Error(await readErrorMessage(response, 'No se pudo guardar la configuración'));
  }

  const data: unknown = await response.json();
  if (!isAppSettingsPayload(data)) {
    throw new Error('Respuesta inválida al guardar la configuración');
  }

  return data;
}

export async function openReport(runId?: string): Promise<OpenReportResponse> {
  const response = await fetch('/api/reports/open', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(runId ? { runId } : {}),
  });

  if (!response.ok) {
    throw new Error(await readErrorMessage(response, 'No se pudo abrir el informe'));
  }

  const data: unknown = await response.json();
  if (!isRecord(data) || typeof data.path !== 'string') {
    throw new Error('Respuesta inválida al abrir el informe');
  }

  return { ok: true, path: data.path };
}

export async function openReportsFolder(): Promise<OpenReportResponse> {
  const response = await fetch('/api/reports/open-folder', {
    method: 'POST',
  });

  if (!response.ok) {
    throw new Error(await readErrorMessage(response, 'No se pudo abrir la carpeta de informes'));
  }

  const data: unknown = await response.json();
  if (!isRecord(data) || typeof data.path !== 'string') {
    throw new Error('Respuesta inválida al abrir la carpeta de informes');
  }

  return { ok: true, path: data.path };
}

export async function cleanupReports(): Promise<CleanupReportsResponse> {
  const response = await fetch('/api/reports/cleanup', {
    method: 'POST',
  });

  if (!response.ok) {
    throw new Error(await readErrorMessage(response, 'No se pudo limpiar el historial'));
  }

  const data: unknown = await response.json();
  if (
    !isRecord(data) ||
    typeof data.deletedCount !== 'number' ||
    typeof data.keptActiveCount !== 'number' ||
    (data.latestReportRunId !== null && typeof data.latestReportRunId !== 'string')
  ) {
    throw new Error('Respuesta inválida al limpiar el historial');
  }

  return {
    ok: true,
    deletedCount: data.deletedCount,
    keptActiveCount: data.keptActiveCount,
    latestReportRunId: data.latestReportRunId,
  };
}

async function consumeSseStream<T>(
  url: string,
  parse: (value: unknown) => value is T,
  onEvent: (event: T) => void,
  signal: AbortSignal,
): Promise<void> {
  const response = await fetch(url, {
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
        if (parse(parsed)) {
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

export async function subscribeRunEvents(
  runId: string,
  onEvent: (event: RunnerEvent) => void,
  signal: AbortSignal,
): Promise<void> {
  await consumeSseStream(
    `/api/runs/${encodeURIComponent(runId)}/events`,
    isRunnerEvent,
    onEvent,
    signal,
  );
}

export async function subscribeServerEvents(
  onEvent: (event: ServerEvent) => void,
  signal: AbortSignal,
): Promise<void> {
  await consumeSseStream('/api/events', isServerEvent, onEvent, signal);
}
