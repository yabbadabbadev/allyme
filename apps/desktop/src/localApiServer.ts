import { randomUUID } from 'node:crypto';
import { mkdir, readFile, readdir, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { IncomingMessage, Server as HttpServer, ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { basename, extname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import type {
  AllymeLocale,
  RunnerEvent,
  SessionConfig,
  StepArtifact,
  TestCaseResult,
  TestPlan,
  TestRunResult,
} from '@allyme/contracts';
import { validateTestPlan } from '@allyme/contracts';
import { generateReport } from '@allyme/core/report';
import type { GeneratedReport, GenerateReportOptions } from '@allyme/core/report';
import { executePlan, openInteractiveSession } from '@allyme/core/runner';
import type {
  InteractiveSession,
  InteractiveSessionOptions,
  RunPlanOptions,
} from '@allyme/core/runner';
import { startMcpServer } from '@allyme/mcp';
import type { RunningMcpServer } from '@allyme/mcp';

const DEFAULT_HOST = '127.0.0.1';
const MAX_BODY_BYTES = 1024 * 1024;
const WINDOWS_RESERVED_CHARS = /[<>:"/\\|?*]/;

const MIME_TYPES: Record<string, string> = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.jpeg': 'image/jpeg',
  '.jpg': 'image/jpeg',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
  '.webm': 'video/webm',
  '.webp': 'image/webp',
};

export interface LocalApiRunnerAdapter {
  executePlan: (options: RunPlanOptions) => Promise<TestRunResult>;
  generateReport: (options: GenerateReportOptions) => Promise<GeneratedReport>;
  openInteractiveSession: (options: InteractiveSessionOptions) => Promise<InteractiveSession>;
}

export interface LocalApiMcpOptions {
  discoveryFilePath: string;
  preferredPort?: number;
}

export interface StartLocalApiServerOptions {
  plansDir: string;
  runsDir: string;
  profileDir: string;
  uiDistDir: string;
  host?: string;
  port?: number;
  mcpUrl?: string;
  mcp?: LocalApiMcpOptions;
  defaultSessionMode?: 'ephemeral' | 'persistent';
  defaultLocale?: AllymeLocale;
  runner?: LocalApiRunnerAdapter;
}

export interface RunningLocalApiServer {
  url: string;
  port: number;
  mcpUrl: string;
  close: () => Promise<void>;
}

interface RunRecord {
  runId: string;
  abortController: AbortController;
  events: RunnerEvent[];
  subscribers: Set<(event: RunnerEvent, done: boolean) => void>;
  finished: boolean;
  result: TestRunResult;
}

const defaultRunnerAdapter: LocalApiRunnerAdapter = {
  executePlan,
  generateReport,
  openInteractiveSession,
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isNodeErrorWithCode = (error: unknown, code: string): boolean =>
  typeof error === 'object' && error !== null && 'code' in error && error.code === code;

const hasControlChars = (value: string): boolean => {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code <= 0x1f || code === 0x7f) {
      return true;
    }
  }
  return false;
};

const isSafeStorageId = (id: string): boolean => {
  const trimmed = id.trim();
  if (trimmed.length === 0 || trimmed !== id) {
    return false;
  }
  if (id === '.' || id === '..' || id.includes('..')) {
    return false;
  }
  if (WINDOWS_RESERVED_CHARS.test(id) || hasControlChars(id)) {
    return false;
  }
  if (id.endsWith('.') || id.endsWith(' ')) {
    return false;
  }
  return true;
};

const resolveContainedRelativePath = (baseDir: string, relativePath: string): string | null => {
  const normalizedBase = resolve(baseDir);
  const candidate = resolve(normalizedBase, relativePath);
  const rel = relative(normalizedBase, candidate);
  if (rel.length === 0 || rel.startsWith('..') || rel.includes(`..${sep}`) || isAbsolute(rel)) {
    return null;
  }
  return candidate;
};

const decodeSafeArtifactSubpath = (rawSubpath: string): string | null => {
  if (rawSubpath.length === 0) {
    return null;
  }

  const rawSegments = rawSubpath.split('/');
  const decodedSegments: string[] = [];

  for (const segment of rawSegments) {
    if (segment.length === 0) {
      continue;
    }
    let decoded: string;
    try {
      decoded = decodeURIComponent(segment);
    } catch {
      return null;
    }
    if (
      decoded === '.' ||
      decoded === '..' ||
      decoded.includes('/') ||
      decoded.includes('\\') ||
      decoded.includes('\0')
    ) {
      return null;
    }
    decodedSegments.push(decoded);
  }

  if (decodedSegments.length === 0) {
    return null;
  }

  return decodedSegments.join(sep);
};

const mapDiskPathToArtifactUrl = (runsDir: string, filePath?: string): string | undefined => {
  if (!filePath) {
    return undefined;
  }
  if (filePath.startsWith('/api/artifacts/')) {
    return filePath;
  }

  const resolvedRuns = resolve(runsDir);
  const resolvedFile = resolve(filePath);
  const rel = relative(resolvedRuns, resolvedFile);
  if (rel.length === 0 || rel.startsWith('..') || rel.includes(`..${sep}`) || isAbsolute(rel)) {
    return filePath;
  }

  const encodedSegments = rel
    .split(sep)
    .filter((segment) => segment.length > 0)
    .map((segment) => encodeURIComponent(segment));

  return `/api/artifacts/${encodedSegments.join('/')}`;
};

const rewriteStepArtifacts = (runsDir: string, step: StepArtifact): StepArtifact => {
  const before = mapDiskPathToArtifactUrl(runsDir, step.beforeScreenshotPath);
  const after = mapDiskPathToArtifactUrl(runsDir, step.afterScreenshotPath);

  return {
    ...step,
    ...(before !== undefined ? { beforeScreenshotPath: before } : {}),
    ...(after !== undefined ? { afterScreenshotPath: after } : {}),
  };
};

const rewriteTestCaseArtifacts = (runsDir: string, testCase: TestCaseResult): TestCaseResult => {
  const video = mapDiskPathToArtifactUrl(runsDir, testCase.videoPath);
  return {
    ...testCase,
    steps: testCase.steps.map((step) => rewriteStepArtifacts(runsDir, step)),
    ...(video !== undefined ? { videoPath: video } : {}),
  };
};

const rewriteRunResultArtifacts = (runsDir: string, run: TestRunResult): TestRunResult => ({
  ...run,
  tests: run.tests.map((testCase) => rewriteTestCaseArtifacts(runsDir, testCase)),
});

const rewriteRunnerEventArtifacts = (
  runsDir: string,
  runId: string,
  event: RunnerEvent,
): RunnerEvent => {
  switch (event.type) {
    case 'step:finished':
      return {
        ...event,
        runId,
        step: rewriteStepArtifacts(runsDir, event.step),
      };
    case 'test:finished':
      return {
        ...event,
        runId,
        result: rewriteTestCaseArtifacts(runsDir, event.result),
      };
    case 'run:finished':
      return {
        ...event,
        runId,
        result: {
          ...rewriteRunResultArtifacts(runsDir, event.result),
          runId,
        },
      };
    default:
      return {
        ...event,
        runId,
      };
  }
};

const loadValidPlans = async (plansDir: string): Promise<TestPlan[]> => {
  let entries: string[];
  try {
    entries = await readdir(plansDir);
  } catch (error) {
    if (isNodeErrorWithCode(error, 'ENOENT')) {
      return [];
    }
    throw error;
  }

  const plans: TestPlan[] = [];
  for (const entry of entries) {
    if (!entry.endsWith('.json')) {
      continue;
    }
    const filePath = join(plansDir, entry);
    try {
      const rawText = await readFile(filePath, 'utf8');
      const parsed: unknown = JSON.parse(rawText);
      const validation = validateTestPlan(parsed);
      if (validation.ok) {
        plans.push(validation.plan);
      }
    } catch {
      continue;
    }
  }

  return plans.toSorted((left, right) => left.id.localeCompare(right.id));
};

const loadPlanById = async (plansDir: string, planId: string): Promise<TestPlan | null> => {
  if (!isSafeStorageId(planId)) {
    return null;
  }
  const filePath = resolveContainedRelativePath(plansDir, `${planId}.json`);
  if (filePath === null) {
    return null;
  }
  try {
    const rawText = await readFile(filePath, 'utf8');
    const parsed: unknown = JSON.parse(rawText);
    const validation = validateTestPlan(parsed);
    return validation.ok ? validation.plan : null;
  } catch {
    return null;
  }
};

const sendJson = (res: ServerResponse, statusCode: number, payload: unknown): void => {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(body),
    'x-content-type-options': 'nosniff',
  });
  res.end(body);
};

const readJsonBody = async (req: IncomingMessage): Promise<unknown> => {
  const chunks: Buffer[] = [];
  let totalBytes = 0;

  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk));
    totalBytes += buffer.length;
    if (totalBytes > MAX_BODY_BYTES) {
      throw new Error('El cuerpo de la petición excede el tamaño máximo permitido.');
    }
    chunks.push(buffer);
  }

  if (chunks.length === 0) {
    return {};
  }

  const rawText = Buffer.concat(chunks).toString('utf8').trim();
  if (rawText.length === 0) {
    return {};
  }

  return JSON.parse(rawText) as unknown;
};

const getMimeType = (filePath: string): string => {
  const ext = extname(filePath).toLowerCase();
  return MIME_TYPES[ext] ?? 'application/octet-stream';
};

const sendFile = async (
  req: IncomingMessage,
  res: ServerResponse,
  filePath: string,
): Promise<boolean> => {
  const info = await stat(filePath).catch(() => null);
  if (!info?.isFile()) {
    return false;
  }

  const headers: Record<string, string | number> = {
    'content-type': getMimeType(filePath),
    'content-length': info.size,
    'x-content-type-options': 'nosniff',
  };

  if (req.method === 'HEAD') {
    res.writeHead(200, headers);
    res.end();
    return true;
  }

  const content = await readFile(filePath);
  res.writeHead(200, headers);
  res.end(content);
  return true;
};

const writeSseEvent = (res: ServerResponse, event: RunnerEvent): void => {
  if (!res.writableEnded) {
    res.write(`data: ${JSON.stringify(event)}\n\n`);
  }
};

const listenOnPort = (server: HttpServer, host: string, port: number): Promise<number> =>
  new Promise<number>((resolvePromise, rejectPromise) => {
    const onError = (error: Error): void => {
      server.removeListener('listening', onListening);
      rejectPromise(error);
    };
    const onListening = (): void => {
      server.removeListener('error', onError);
      const address = server.address();
      if (address === null || typeof address === 'string') {
        rejectPromise(new Error('No se pudo determinar el puerto del servidor local.'));
        return;
      }
      resolvePromise((address as AddressInfo).port);
    };

    server.once('error', onError);
    server.once('listening', onListening);
    server.listen(port, host);
  });

const closeHttpServer = (server: HttpServer): Promise<void> =>
  new Promise<void>((resolvePromise, rejectPromise) => {
    server.closeAllConnections();
    server.close((error) => {
      if (error) {
        rejectPromise(error);
      } else {
        resolvePromise();
      }
    });
  });

const createSessionConfig = (
  mode: 'ephemeral' | 'persistent',
  profileDir: string,
  locale: AllymeLocale,
): SessionConfig =>
  mode === 'persistent'
    ? { mode: 'persistent', profileDir, locale }
    : { mode: 'ephemeral', locale };

export const startLocalApiServer = async (
  options: StartLocalApiServerOptions,
): Promise<RunningLocalApiServer> => {
  const host = options.host ?? DEFAULT_HOST;
  const preferredPort = options.port ?? 0;
  const locale: AllymeLocale = options.defaultLocale ?? 'es';
  const runner = options.runner ?? defaultRunnerAdapter;

  let currentSessionMode: 'ephemeral' | 'persistent' = options.defaultSessionMode ?? 'ephemeral';
  let activeInteractiveSession: InteractiveSession | null = null;
  let runningMcpServer: RunningMcpServer | null = null;
  const runs = new Map<string, RunRecord>();

  const closeActiveInteractiveSessionIfOpen = async (): Promise<void> => {
    if (activeInteractiveSession !== null) {
      const sessionToClose = activeInteractiveSession;
      activeInteractiveSession = null;
      await sessionToClose.close();
    }
  };

  if (options.mcp) {
    runningMcpServer = await startMcpServer({
      plansDir: options.plansDir,
      runsDir: options.runsDir,
      discoveryFilePath: options.mcp.discoveryFilePath,
      preferredPort: options.mcp.preferredPort,
      getSessionConfig: () => createSessionConfig(currentSessionMode, options.profileDir, locale),
      runner: {
        executePlan: async (plan, runOptions) => {
          if (runOptions.session.mode === 'persistent') {
            await closeActiveInteractiveSessionIfOpen();
          }
          const rawResult = await runner.executePlan({
            plan,
            testIds: runOptions.testIds,
            outputDir: runOptions.outputDir,
            session: runOptions.session,
            signal: runOptions.signal,
          });
          return {
            ...rawResult,
            runId: basename(runOptions.outputDir),
          };
        },
        generateReport: (run, outputDir, reportOptions) =>
          runner.generateReport({
            run,
            outputDir,
            ...(reportOptions?.baseUrl !== undefined ? { baseUrl: reportOptions.baseUrl } : {}),
          }),
      },
    });
  }

  const resolvedMcpUrl = runningMcpServer?.url ?? options.mcpUrl ?? '';

  const publishEvent = (record: RunRecord, rawEvent: RunnerEvent, done: boolean): void => {
    const mappedEvent = rewriteRunnerEventArtifacts(options.runsDir, record.runId, rawEvent);
    record.events.push(mappedEvent);

    if (mappedEvent.type === 'test:started') {
      const existing = record.result.tests.find((item) => item.testId === mappedEvent.testId);
      if (existing) {
        existing.status = 'running';
      }
    } else if (mappedEvent.type === 'step:finished') {
      const existing = record.result.tests.find((item) => item.testId === mappedEvent.testId);
      if (existing) {
        existing.steps.push(mappedEvent.step);
      }
    } else if (mappedEvent.type === 'test:finished') {
      const index = record.result.tests.findIndex(
        (item) => item.testId === mappedEvent.result.testId,
      );
      if (index >= 0) {
        record.result.tests[index] = mappedEvent.result;
      } else {
        record.result.tests.push(mappedEvent.result);
      }
    } else if (mappedEvent.type === 'run:finished') {
      record.result = mappedEvent.result;
      record.finished = true;
    }

    if (done) {
      record.finished = true;
    }

    for (const subscriber of record.subscribers) {
      subscriber(mappedEvent, done);
    }

    if (done) {
      record.subscribers.clear();
    }
  };

  const launchRun = (
    record: RunRecord,
    plan: TestPlan,
    testIds: string[] | undefined,
    sessionConfig: SessionConfig,
    outputDir: string,
  ): void => {
    void (async (): Promise<void> => {
      let pendingFinishedEvent: RunnerEvent | null = null;
      try {
        await mkdir(outputDir, { recursive: true });
        if (sessionConfig.mode === 'persistent') {
          await closeActiveInteractiveSessionIfOpen();
        }
        const rawResult = await runner.executePlan({
          plan,
          testIds,
          outputDir,
          session: sessionConfig,
          signal: record.abortController.signal,
          onEvent: (event) => {
            if (event.type === 'run:finished') {
              pendingFinishedEvent = event;
              return;
            }
            publishEvent(record, event, false);
          },
        });

        await runner.generateReport({ run: rawResult, outputDir, baseUrl: plan.baseUrl });

        const finalEvent: RunnerEvent = pendingFinishedEvent ?? {
          type: 'run:finished',
          runId: record.runId,
          result: rawResult,
        };
        if (!record.finished) {
          publishEvent(record, finalEvent, true);
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        const now = new Date().toISOString();
        publishEvent(
          record,
          {
            type: 'run:error',
            runId: record.runId,
            message,
            occurredAt: now,
          },
          false,
        );
        if (!record.finished) {
          publishEvent(
            record,
            {
              type: 'run:finished',
              runId: record.runId,
              result: {
                ...record.result,
                status: record.abortController.signal.aborted ? 'stopped' : 'failed',
                finishedAt: now,
              },
            },
            true,
          );
        }
      }
    })();
  };

  const handleRequest = async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    const method = req.method ?? 'GET';
    const requestUrl = new URL(req.url ?? '/', `http://${host}`);
    const pathname = requestUrl.pathname;

    if (method === 'GET' && pathname === '/api/plans') {
      const plans = await loadValidPlans(options.plansDir);
      sendJson(res, 200, {
        plans,
        mcpUrl: resolvedMcpUrl,
        sessionMode: currentSessionMode,
      });
      return;
    }

    if (method === 'POST' && pathname === '/api/runs') {
      let body: unknown;
      try {
        body = await readJsonBody(req);
      } catch {
        sendJson(res, 400, { message: 'Cuerpo JSON inválido.' });
        return;
      }

      if (!isRecord(body) || typeof body['planId'] !== 'string') {
        sendJson(res, 400, { message: 'Se requiere un "planId" válido.' });
        return;
      }

      const planId = body['planId'];
      const plan = await loadPlanById(options.plansDir, planId);
      if (plan === null) {
        sendJson(res, 404, { message: `No se encontró el plan "${planId}".` });
        return;
      }

      const rawTestIds = body['testIds'];
      let testIds: string[] | undefined;
      if (Array.isArray(rawTestIds)) {
        if (!rawTestIds.every((item) => typeof item === 'string')) {
          sendJson(res, 400, { message: '"testIds" debe ser una lista de identificadores.' });
          return;
        }
        testIds = rawTestIds;
      }

      const requestedMode = body['sessionMode'];
      const effectiveMode: 'ephemeral' | 'persistent' =
        requestedMode === 'persistent' || requestedMode === 'ephemeral'
          ? requestedMode
          : currentSessionMode;
      currentSessionMode = effectiveMode;

      const runId = `run-${Date.now()}-${randomUUID().slice(0, 8)}`;
      const outputDir = join(options.runsDir, runId);
      const startedAt = new Date().toISOString();
      const sessionLocale = plan.locale ?? locale;
      const sessionConfig = createSessionConfig(effectiveMode, options.profileDir, sessionLocale);

      const selectedTests =
        testIds && testIds.length > 0
          ? plan.tests.filter((testCase) => testIds.includes(testCase.id))
          : plan.tests;

      const record: RunRecord = {
        runId,
        abortController: new AbortController(),
        events: [],
        subscribers: new Set(),
        finished: false,
        result: {
          runId,
          planId: plan.id,
          planName: plan.name,
          startedAt,
          status: 'running',
          outputDir,
          tests: selectedTests.map((testCase) => ({
            testId: testCase.id,
            name: testCase.name,
            status: 'pending',
            durationMs: 0,
            steps: [],
          })),
        },
      };
      runs.set(runId, record);

      launchRun(record, plan, testIds, sessionConfig, outputDir);
      sendJson(res, 201, { runId });
      return;
    }

    const stopMatch = pathname.match(/^\/api\/runs\/([^/]+)\/stop$/);
    if (method === 'POST' && stopMatch && stopMatch[1]) {
      const runId = decodeURIComponent(stopMatch[1]);
      const record = runs.get(runId);
      if (!record) {
        sendJson(res, 404, { message: `No se encontró la ejecución "${runId}".` });
        return;
      }
      record.abortController.abort();
      sendJson(res, 200, { status: 'stopped' });
      return;
    }

    const eventsMatch = pathname.match(/^\/api\/runs\/([^/]+)\/events$/);
    if (method === 'GET' && eventsMatch && eventsMatch[1]) {
      const runId = decodeURIComponent(eventsMatch[1]);
      const record = runs.get(runId);
      if (!record) {
        sendJson(res, 404, { message: `No se encontró la ejecución "${runId}".` });
        return;
      }

      res.writeHead(200, {
        'content-type': 'text/event-stream; charset=utf-8',
        'cache-control': 'no-cache',
        connection: 'keep-alive',
        'x-content-type-options': 'nosniff',
      });
      res.flushHeaders();

      for (const bufferedEvent of record.events) {
        writeSseEvent(res, bufferedEvent);
      }

      if (record.finished) {
        res.end();
        return;
      }

      const subscriber = (event: RunnerEvent, done: boolean): void => {
        writeSseEvent(res, event);
        if (done && !res.writableEnded) {
          res.end();
        }
      };

      record.subscribers.add(subscriber);
      req.once('close', () => {
        record.subscribers.delete(subscriber);
      });
      return;
    }

    const runResultMatch = pathname.match(/^\/api\/runs\/([^/]+)$/);
    if (method === 'GET' && runResultMatch && runResultMatch[1]) {
      const runId = decodeURIComponent(runResultMatch[1]);
      const record = runs.get(runId);
      if (!record) {
        sendJson(res, 404, { message: `No se encontró la ejecución "${runId}".` });
        return;
      }
      sendJson(res, 200, record.result);
      return;
    }

    if (method === 'POST' && pathname === '/api/session/open') {
      let body: unknown = {};
      try {
        body = await readJsonBody(req);
      } catch {
        sendJson(res, 400, { message: 'Cuerpo JSON inválido.' });
        return;
      }

      const startUrl =
        isRecord(body) && typeof body['startUrl'] === 'string' && body['startUrl'].length > 0
          ? body['startUrl']
          : undefined;

      try {
        await closeActiveInteractiveSessionIfOpen();
        activeInteractiveSession = await runner.openInteractiveSession({
          profileDir: options.profileDir,
          ...(startUrl !== undefined ? { startUrl } : {}),
        });
        currentSessionMode = 'persistent';
        sendJson(res, 200, { ok: true });
      } catch (error) {
        const message =
          error instanceof Error ? error.message : 'No se pudo abrir la sesión persistente.';
        sendJson(res, 500, { message });
      }
      return;
    }

    if ((method === 'GET' || method === 'HEAD') && pathname.startsWith('/api/artifacts/')) {
      const rawSubpath = pathname.slice('/api/artifacts/'.length);
      const safeSubpath = decodeSafeArtifactSubpath(rawSubpath);
      if (safeSubpath === null) {
        sendJson(res, 400, { message: 'Ruta de artefacto inválida.' });
        return;
      }

      const targetPath = resolveContainedRelativePath(options.runsDir, safeSubpath);
      if (targetPath === null) {
        sendJson(res, 403, { message: 'Acceso denegado.' });
        return;
      }

      const served = await sendFile(req, res, targetPath);
      if (!served) {
        sendJson(res, 404, { message: 'Artefacto no encontrado.' });
      }
      return;
    }

    if (pathname.startsWith('/api/')) {
      sendJson(res, 404, { message: 'Ruta de API no encontrada.' });
      return;
    }

    if (method === 'GET' || method === 'HEAD') {
      const requestedPath = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
      const safeSubpath = decodeSafeArtifactSubpath(requestedPath);

      if (safeSubpath !== null) {
        const candidatePath = resolveContainedRelativePath(options.uiDistDir, safeSubpath);
        if (candidatePath !== null) {
          const served = await sendFile(req, res, candidatePath);
          if (served) {
            return;
          }
        }
      }

      if (extname(pathname) === '') {
        const fallbackIndex = join(options.uiDistDir, 'index.html');
        const servedFallback = await sendFile(req, res, fallbackIndex);
        if (servedFallback) {
          return;
        }
      }
    }

    sendJson(res, 404, { message: 'Recurso no encontrado.' });
  };

  const httpServer = createServer((req, res) => {
    void handleRequest(req, res).catch((error: unknown) => {
      if (!res.headersSent) {
        const message = error instanceof Error ? error.message : 'Error interno del servidor.';
        sendJson(res, 500, { message });
      } else if (!res.writableEnded) {
        res.end();
      }
    });
  });

  let port: number;
  try {
    port = await listenOnPort(httpServer, host, preferredPort);
  } catch (error) {
    if (runningMcpServer !== null) {
      await runningMcpServer.close();
    }
    throw error;
  }

  return {
    url: `http://${host}:${port}`,
    port,
    mcpUrl: resolvedMcpUrl,
    close: async (): Promise<void> => {
      for (const record of runs.values()) {
        record.abortController.abort();
        for (const subscriber of record.subscribers) {
          subscriber(
            {
              type: 'run:finished',
              runId: record.runId,
              result: {
                ...record.result,
                status: record.finished ? record.result.status : 'stopped',
                finishedAt: record.result.finishedAt ?? new Date().toISOString(),
              },
            },
            true,
          );
        }
        record.subscribers.clear();
      }

      await closeActiveInteractiveSessionIfOpen();

      if (runningMcpServer !== null) {
        await runningMcpServer.close();
        runningMcpServer = null;
      }

      await closeHttpServer(httpServer);
    },
  };
};
