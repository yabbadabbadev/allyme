import { randomUUID } from 'node:crypto';
import { mkdir, readFile, readdir, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { IncomingMessage, Server as HttpServer, ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { basename, dirname, extname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import type {
  AllymeLocale,
  RunnerEvent,
  ServerEvent,
  SessionConfig,
  StepArtifact,
  TestCaseResult,
  TestPlan,
  TestRunResult,
} from '@allyme/contracts';
import { validateTestPlan } from '@allyme/contracts';
import { generateReport, renderTestAgentMarkdownSummary } from '@allyme/core/report';
import type { GeneratedReport, GenerateReportOptions } from '@allyme/core/report';
import { executePlan, openInteractiveSession } from '@allyme/core/runner';
import type {
  InteractiveSession,
  InteractiveSessionOptions,
  RunPlanOptions,
} from '@allyme/core/runner';
import { startMcpServer } from '@allyme/mcp';
import type { RunningMcpServer } from '@allyme/mcp';
import {
  DEFAULT_RETENTION,
  applyRetentionPolicy,
  cleanupAllReports,
  findLatestReportRunId,
  loadAppSettings,
  readRunReport,
  saveAppSettings,
  validateAppSettings,
  writeRunMarker,
  writeRunReport,
} from './reportsStore.ts';
import type { AppSettings } from './reportsStore.ts';

const DEFAULT_HOST = '127.0.0.1';
const MAX_BODY_BYTES = 1024 * 1024;
const WINDOWS_RESERVED_CHARS = /[<>:"/\\|?*]/;
const PER_TEST_AGENT_MD_PATTERN = /^\/api\/artifacts\/([^/]+)\/tests\/([^/]+)\/agent-summary\.md$/;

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
  defaultReportsDir?: string;
  settingsFilePath?: string;
  openPath?: (targetPath: string) => Promise<string>;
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
  runsDir: string;
  outputDir: string;
  baseUrl?: string;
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

const decodeSafePathSegment = (rawSegment: string): string | null => {
  if (rawSegment.length === 0) {
    return null;
  }
  let decoded: string;
  try {
    decoded = decodeURIComponent(rawSegment);
  } catch {
    return null;
  }
  if (
    decoded.length === 0 ||
    decoded === '.' ||
    decoded === '..' ||
    decoded.includes('/') ||
    decoded.includes('\\') ||
    decoded.includes('\0')
  ) {
    return null;
  }
  return decoded;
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
    const decoded = decodeSafePathSegment(segment);
    if (decoded === null) {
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

const writeSseEvent = (res: ServerResponse, event: ServerEvent): void => {
  if (!res.writableEnded) {
    res.write(`data: ${JSON.stringify(event)}\n\n`);
  }
};

const SSE_HEARTBEAT_INTERVAL_MS = 15_000;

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

  const defaultReportsDir = options.defaultReportsDir ?? options.runsDir;
  let currentSettings: AppSettings = options.settingsFilePath
    ? await loadAppSettings(options.settingsFilePath, defaultReportsDir)
    : {
        reportsDir: defaultReportsDir,
        retention: { ...DEFAULT_RETENTION },
      };
  let latestReportRunId: string | null = await findLatestReportRunId(currentSettings.reportsDir);
  let currentSessionMode: 'ephemeral' | 'persistent' = options.defaultSessionMode ?? 'ephemeral';
  let activeInteractiveSession: InteractiveSession | null = null;
  let runningMcpServer: RunningMcpServer | null = null;
  const runs = new Map<string, RunRecord>();
  const pendingMcpFinished = new Map<string, RunnerEvent>();
  const globalSubscribers = new Set<(event: ServerEvent) => void>();
  const activeSseResponses = new Set<ServerResponse>();
  const sseHeartbeats = new Set<ReturnType<typeof setInterval>>();
  let isStartingRun = false;

  const getCurrentRunsDir = (): string => currentSettings.reportsDir;

  const getActiveRunIds = (): Set<string> => {
    const active = new Set<string>();
    for (const record of runs.values()) {
      if (!record.finished) {
        active.add(record.runId);
      }
    }
    return active;
  };

  const getActiveRecord = (): RunRecord | null => {
    for (const record of runs.values()) {
      if (!record.finished) {
        return record;
      }
    }
    return null;
  };

  const hasActiveRun = (): boolean => isStartingRun || getActiveRecord() !== null;

  const broadcastServerEvent = (event: ServerEvent): void => {
    for (const subscriber of globalSubscribers) {
      subscriber(event);
    }
  };

  const pruneDeletedRuns = (deletedRunIds: string[]): void => {
    for (const runId of deletedRunIds) {
      runs.delete(runId);
    }
  };

  const applyRetentionSafe = async (targetRunsDir: string): Promise<void> => {
    const cleanup = await applyRetentionPolicy(
      targetRunsDir,
      currentSettings.retention,
      getActiveRunIds(),
    );
    pruneDeletedRuns(cleanup.deletedRunIds);
  };

  const buildSettingsPayload = (): {
    reportsDir: string;
    defaultReportsDir: string;
    retention: AppSettings['retention'];
    latestReportRunId: string | null;
  } => ({
    reportsDir: currentSettings.reportsDir,
    defaultReportsDir,
    retention: currentSettings.retention,
    latestReportRunId,
  });

  const closeActiveInteractiveSessionIfOpen = async (): Promise<void> => {
    if (activeInteractiveSession !== null) {
      const sessionToClose = activeInteractiveSession;
      activeInteractiveSession = null;
      await sessionToClose.close();
    }
  };

  const publishEvent = (record: RunRecord, rawEvent: RunnerEvent, done: boolean): void => {
    const mappedEvent = rewriteRunnerEventArtifacts(record.runsDir, record.runId, rawEvent);
    record.events.push(mappedEvent);

    if (mappedEvent.type === 'test:started') {
      const existing = record.result.tests.find((item) => item.testId === mappedEvent.testId);
      if (existing) {
        existing.status = 'running';
      }
    } else if (mappedEvent.type === 'step:finished') {
      const existing = record.result.tests.find((item) => item.testId === mappedEvent.testId);
      if (existing) {
        const existingIndex = existing.steps.findIndex(
          (item) => item.stepId === mappedEvent.step.stepId,
        );
        if (existingIndex >= 0) {
          existing.steps[existingIndex] = mappedEvent.step;
        } else {
          existing.steps.push(mappedEvent.step);
        }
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

    broadcastServerEvent(mappedEvent);

    if (done) {
      record.subscribers.clear();
    }
  };

  if (options.mcp) {
    runningMcpServer = await startMcpServer({
      plansDir: options.plansDir,
      runsDir: getCurrentRunsDir(),
      getRunsDir: getCurrentRunsDir,
      discoveryFilePath: options.mcp.discoveryFilePath,
      preferredPort: options.mcp.preferredPort,
      getSessionConfig: () => createSessionConfig(currentSessionMode, options.profileDir, locale),
      onPlansUpdated: () => {
        broadcastServerEvent({
          type: 'plans:updated',
          updatedAt: new Date().toISOString(),
        });
      },
      onRunnerEvent: (event) => {
        const record = runs.get(event.runId);
        if (!record || record.finished) {
          return;
        }
        if (event.type === 'run:error') {
          publishEvent(record, event, false);
          if (!record.finished) {
            publishEvent(
              record,
              {
                type: 'run:finished',
                runId: record.runId,
                result: {
                  ...record.result,
                  status: record.abortController.signal.aborted ? 'stopped' : 'failed',
                  finishedAt: event.occurredAt,
                },
              },
              true,
            );
          }
          pendingMcpFinished.delete(record.runId);
          void applyRetentionSafe(record.runsDir);
        }
      },
      runner: {
        executePlan: async (plan, runOptions) => {
          if (hasActiveRun()) {
            throw new Error(
              'Ya hay una ejecución en curso. Espera a que termine o detenla antes de iniciar otra.',
            );
          }
          isStartingRun = true;
          const runId = basename(runOptions.outputDir);
          const runDirParent = dirname(runOptions.outputDir);
          const startedAt = new Date().toISOString();
          const abortController = new AbortController();
          const forwardAbort = (): void => {
            abortController.abort();
          };
          if (runOptions.signal) {
            if (runOptions.signal.aborted) {
              abortController.abort();
            } else {
              runOptions.signal.addEventListener('abort', forwardAbort, { once: true });
            }
          }

          let registered = false;
          try {
            if (runOptions.session.mode === 'persistent') {
              await closeActiveInteractiveSessionIfOpen();
            }

            const selectedTests =
              runOptions.testIds && runOptions.testIds.length > 0
                ? plan.tests.filter((testCase) => runOptions.testIds?.includes(testCase.id))
                : plan.tests;

            const record: RunRecord = {
              runId,
              runsDir: runDirParent,
              outputDir: runOptions.outputDir,
              baseUrl: plan.baseUrl,
              abortController,
              events: [],
              subscribers: new Set(),
              finished: false,
              result: {
                runId,
                planId: plan.id,
                planName: plan.name,
                startedAt,
                status: 'running',
                outputDir: runOptions.outputDir,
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
            registered = true;
            isStartingRun = false;

            const rawResult = await runner.executePlan({
              plan,
              testIds: runOptions.testIds,
              outputDir: runOptions.outputDir,
              session: runOptions.session,
              signal: abortController.signal,
              onEvent: (event) => {
                if (event.type === 'run:finished') {
                  pendingMcpFinished.set(runId, event);
                  return;
                }
                publishEvent(record, event, false);
              },
            });
            const normalizedResult: TestRunResult = {
              ...rawResult,
              runId,
            };
            record.result = normalizedResult;
            if (!pendingMcpFinished.has(runId)) {
              pendingMcpFinished.set(runId, {
                type: 'run:finished',
                runId,
                result: normalizedResult,
              });
            }
            return normalizedResult;
          } finally {
            if (!registered) {
              isStartingRun = false;
            }
            runOptions.signal?.removeEventListener('abort', forwardAbort);
          }
        },
        generateReport: async (run, outputDir, reportOptions) => {
          const runId = basename(outputDir);
          const report = await runner.generateReport({
            run,
            outputDir,
            ...(reportOptions?.baseUrl !== undefined ? { baseUrl: reportOptions.baseUrl } : {}),
          });
          const record = runs.get(runId);
          if (record && !record.finished) {
            const finishedEvent = pendingMcpFinished.get(runId) ?? {
              type: 'run:finished',
              runId,
              result: run,
            };
            pendingMcpFinished.delete(runId);
            publishEvent(record, finishedEvent, true);
            if (resolve(record.runsDir) === resolve(getCurrentRunsDir())) {
              latestReportRunId = runId;
            }
            await applyRetentionSafe(record.runsDir);
          }
          return report;
        },
      },
    });
  }

  const resolvedMcpUrl = runningMcpServer?.url ?? options.mcpUrl ?? '';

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

        const report = await runner.generateReport({
          run: rawResult,
          outputDir,
          baseUrl: plan.baseUrl,
        });
        await writeRunReport(outputDir, { run: rawResult, report, baseUrl: plan.baseUrl });

        const finalEvent: RunnerEvent = pendingFinishedEvent ?? {
          type: 'run:finished',
          runId: record.runId,
          result: rawResult,
        };
        if (!record.finished) {
          publishEvent(record, finalEvent, true);
        }
        if (resolve(record.runsDir) === resolve(getCurrentRunsDir())) {
          latestReportRunId = record.runId;
        }
        await applyRetentionSafe(record.runsDir);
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
        await applyRetentionSafe(record.runsDir);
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

    if (method === 'GET' && pathname === '/api/events') {
      res.writeHead(200, {
        'content-type': 'text/event-stream; charset=utf-8',
        'cache-control': 'no-cache',
        connection: 'keep-alive',
        'x-content-type-options': 'nosniff',
      });
      res.flushHeaders();
      res.write(': connected\n\n');
      activeSseResponses.add(res);

      const activeRecord = getActiveRecord();
      if (activeRecord) {
        for (const bufferedEvent of activeRecord.events) {
          writeSseEvent(res, bufferedEvent);
        }
      }

      const subscriber = (event: ServerEvent): void => {
        writeSseEvent(res, event);
      };
      globalSubscribers.add(subscriber);

      const heartbeat = setInterval(() => {
        if (!res.writableEnded) {
          res.write(': ping\n\n');
        }
      }, SSE_HEARTBEAT_INTERVAL_MS);
      heartbeat.unref?.();
      sseHeartbeats.add(heartbeat);

      req.once('close', () => {
        globalSubscribers.delete(subscriber);
        activeSseResponses.delete(res);
        clearInterval(heartbeat);
        sseHeartbeats.delete(heartbeat);
      });
      return;
    }

    if (method === 'GET' && pathname === '/api/settings') {
      latestReportRunId = latestReportRunId ?? (await findLatestReportRunId(getCurrentRunsDir()));
      sendJson(res, 200, buildSettingsPayload());
      return;
    }

    if (method === 'PUT' && pathname === '/api/settings') {
      let body: unknown;
      try {
        body = await readJsonBody(req);
      } catch {
        sendJson(res, 400, { message: 'Cuerpo JSON inválido.' });
        return;
      }

      const validation = validateAppSettings(body);
      if (!validation.ok) {
        sendJson(res, 400, { message: validation.errors.join(' ') });
        return;
      }

      const changingDir =
        resolve(validation.settings.reportsDir) !== resolve(currentSettings.reportsDir);
      if (changingDir && hasActiveRun()) {
        sendJson(res, 409, {
          message:
            'No se puede cambiar la carpeta de informes mientras hay una ejecución en curso.',
        });
        return;
      }

      try {
        await mkdir(validation.settings.reportsDir, { recursive: true });
      } catch {
        sendJson(res, 400, {
          message: 'No se pudo crear o acceder a la carpeta de informes indicada.',
        });
        return;
      }

      if (changingDir && hasActiveRun()) {
        sendJson(res, 409, {
          message:
            'No se puede cambiar la carpeta de informes mientras hay una ejecución en curso.',
        });
        return;
      }

      if (options.settingsFilePath) {
        await saveAppSettings(options.settingsFilePath, validation.settings);
      }

      currentSettings = validation.settings;
      await applyRetentionSafe(currentSettings.reportsDir);
      latestReportRunId = await findLatestReportRunId(currentSettings.reportsDir);
      sendJson(res, 200, buildSettingsPayload());
      return;
    }

    if (method === 'POST' && pathname === '/api/reports/open') {
      let body: unknown = {};
      try {
        body = await readJsonBody(req);
      } catch {
        sendJson(res, 400, { message: 'Cuerpo JSON inválido.' });
        return;
      }

      let requestedRunId: string | undefined;
      if (isRecord(body) && body['runId'] !== undefined) {
        if (typeof body['runId'] !== 'string' || !isSafeStorageId(body['runId'])) {
          sendJson(res, 400, { message: 'Identificador de ejecución inválido.' });
          return;
        }
        requestedRunId = body['runId'];
      }

      const targetRunId =
        requestedRunId ?? latestReportRunId ?? (await findLatestReportRunId(getCurrentRunsDir()));
      if (!targetRunId) {
        sendJson(res, 404, { message: 'No hay ningún informe disponible todavía.' });
        return;
      }

      const baseRunsDir = runs.get(targetRunId)?.runsDir ?? getCurrentRunsDir();
      const htmlPath = resolveContainedRelativePath(
        baseRunsDir,
        join(targetRunId, 'artifact.html'),
      );
      if (htmlPath === null) {
        sendJson(res, 403, { message: 'Acceso denegado.' });
        return;
      }

      const info = await stat(htmlPath).catch(() => null);
      if (!info?.isFile()) {
        sendJson(res, 404, { message: 'No se encontró el archivo del informe.' });
        return;
      }

      if (!options.openPath) {
        sendJson(res, 500, { message: 'La apertura externa no está disponible en este entorno.' });
        return;
      }

      const openError = await options.openPath(htmlPath);
      if (openError.length > 0) {
        sendJson(res, 500, { message: `No se pudo abrir el informe: ${openError}` });
        return;
      }

      sendJson(res, 200, { ok: true, path: htmlPath });
      return;
    }

    if (method === 'POST' && pathname === '/api/reports/open-folder') {
      const folderPath = getCurrentRunsDir();
      try {
        await mkdir(folderPath, { recursive: true });
      } catch {
        sendJson(res, 500, { message: 'No se pudo preparar la carpeta de informes.' });
        return;
      }

      if (!options.openPath) {
        sendJson(res, 500, { message: 'La apertura externa no está disponible en este entorno.' });
        return;
      }

      const openError = await options.openPath(folderPath);
      if (openError.length > 0) {
        sendJson(res, 500, { message: `No se pudo abrir la carpeta: ${openError}` });
        return;
      }

      sendJson(res, 200, { ok: true, path: folderPath });
      return;
    }

    if (method === 'POST' && pathname === '/api/reports/cleanup') {
      const cleanup = await cleanupAllReports(getCurrentRunsDir(), getActiveRunIds());
      pruneDeletedRuns(cleanup.deletedRunIds);
      latestReportRunId = await findLatestReportRunId(getCurrentRunsDir());
      sendJson(res, 200, {
        ok: true,
        deletedCount: cleanup.deletedRunIds.length,
        keptActiveCount: cleanup.keptActiveCount,
        latestReportRunId,
      });
      return;
    }

    if (method === 'POST' && pathname === '/api/runs') {
      if (hasActiveRun()) {
        sendJson(res, 409, {
          message:
            'Ya hay una ejecución en curso. Espera a que termine o detenla antes de iniciar otra.',
        });
        return;
      }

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

      if (hasActiveRun()) {
        sendJson(res, 409, {
          message:
            'Ya hay una ejecución en curso. Espera a que termine o detenla antes de iniciar otra.',
        });
        return;
      }

      const runId = `run-${Date.now()}-${randomUUID().slice(0, 8)}`;
      const currentRunsDir = getCurrentRunsDir();
      const outputDir = join(currentRunsDir, runId);
      const startedAt = new Date().toISOString();
      const sessionLocale = plan.locale ?? locale;
      const sessionConfig = createSessionConfig(effectiveMode, options.profileDir, sessionLocale);

      const selectedTests =
        testIds && testIds.length > 0
          ? plan.tests.filter((testCase) => testIds.includes(testCase.id))
          : plan.tests;

      isStartingRun = true;
      try {
        await mkdir(outputDir, { recursive: true });
        await writeRunMarker(outputDir, runId);
      } catch (error) {
        isStartingRun = false;
        const message =
          error instanceof Error ? error.message : 'No se pudo preparar la carpeta del informe.';
        sendJson(res, 500, { message });
        return;
      }

      const record: RunRecord = {
        runId,
        runsDir: currentRunsDir,
        outputDir,
        baseUrl: plan.baseUrl,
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
      isStartingRun = false;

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

    const rawTarget = req.url ?? '/';
    const queryIndex = rawTarget.indexOf('?');
    const rawPathname = queryIndex >= 0 ? rawTarget.slice(0, queryIndex) : rawTarget;
    const perTestMdMatch =
      rawPathname.match(PER_TEST_AGENT_MD_PATTERN) ?? pathname.match(PER_TEST_AGENT_MD_PATTERN);
    if (
      (method === 'GET' || method === 'HEAD') &&
      perTestMdMatch &&
      perTestMdMatch[1] &&
      perTestMdMatch[2]
    ) {
      const runId = decodeSafePathSegment(perTestMdMatch[1]);
      const testId = decodeSafePathSegment(perTestMdMatch[2]);
      if (runId === null || testId === null) {
        sendJson(res, 400, { message: 'Ruta de artefacto inválida.' });
        return;
      }

      const inMemoryRecord = runs.get(runId);
      const baseRunsDir = inMemoryRecord?.runsDir ?? getCurrentRunsDir();
      let stored: { run: TestRunResult; baseUrl?: string } | null;

      if (inMemoryRecord) {
        stored = {
          run: inMemoryRecord.result,
          ...(inMemoryRecord.baseUrl !== undefined ? { baseUrl: inMemoryRecord.baseUrl } : {}),
        };
      } else {
        const runDir = resolveContainedRelativePath(baseRunsDir, runId);
        if (runDir === null) {
          sendJson(res, 403, { message: 'Acceso denegado.' });
          return;
        }
        stored = await readRunReport(runDir);
      }

      if (stored === null) {
        sendJson(res, 404, { message: 'Informe de ejecución no encontrado.' });
        return;
      }

      const testCase = stored.run.tests.find((item) => item.testId === testId);
      if (!testCase) {
        sendJson(res, 404, { message: `No se encontró el test "${testId}" en la ejecución.` });
        return;
      }

      const markdown = renderTestAgentMarkdownSummary({
        run: stored.run,
        test: testCase,
        ...(stored.baseUrl !== undefined ? { baseUrl: stored.baseUrl } : {}),
      });
      res.writeHead(200, {
        'content-type': 'text/markdown; charset=utf-8',
        'content-length': Buffer.byteLength(markdown),
        'x-content-type-options': 'nosniff',
      });
      if (method === 'HEAD') {
        res.end();
      } else {
        res.end(markdown);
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

      const firstSegment = safeSubpath.split(sep)[0];
      const baseRunsDir =
        firstSegment && runs.has(firstSegment)
          ? (runs.get(firstSegment)?.runsDir ?? getCurrentRunsDir())
          : getCurrentRunsDir();

      const targetPath = resolveContainedRelativePath(baseRunsDir, safeSubpath);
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
      for (const heartbeat of sseHeartbeats) {
        clearInterval(heartbeat);
      }
      sseHeartbeats.clear();
      globalSubscribers.clear();
      for (const sseRes of activeSseResponses) {
        if (!sseRes.writableEnded) {
          sseRes.end();
        }
      }
      activeSseResponses.clear();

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
