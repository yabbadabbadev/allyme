import { randomUUID } from 'node:crypto';
import { mkdir, readdir, rm, stat } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import type {
  RunnerEvent,
  SessionConfig,
  StepArtifact,
  TestCase,
  TestCaseResult,
  TestCaseStatus,
  TestPlan,
  TestRunResult,
  TestRunStatus,
} from '@allyme/contracts';
import type { BrowserSession } from './browserSession.ts';
import { createBrowserSession } from './browserSession.ts';
import { DEFAULT_STEP_TIMEOUT_MS, executeStep, sanitizePathSegment } from './stepExecutor.ts';

const ABORT_CLOSE_TIMEOUT_MS = 1200;

export interface RunPlanOptions {
  plan: TestPlan;
  testIds?: string[];
  outputDir: string;
  session: SessionConfig;
  signal?: AbortSignal;
  onEvent?: (event: RunnerEvent) => void;
  stepTimeoutMs?: number;
}

class RunAbortedError extends Error {
  constructor() {
    super('La ejecución fue cancelada.');
    this.name = 'RunAbortedError';
  }
}

function selectTests(plan: TestPlan, testIds?: string[]): TestCase[] {
  if (!testIds || testIds.length === 0) {
    return plan.tests;
  }
  const allowed = new Set(testIds);
  return plan.tests.filter((testCase) => allowed.has(testCase.id));
}

function raceWithAbort<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) {
    return promise;
  }
  if (signal.aborted) {
    promise.catch(() => {
      // Evitar rechazo no controlado tras cancelación inmediata.
    });
    return Promise.reject(new RunAbortedError());
  }

  return new Promise<T>((resolvePromise, rejectPromise) => {
    const onAbort = (): void => {
      rejectPromise(new RunAbortedError());
    };
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(
      (value) => {
        signal.removeEventListener('abort', onAbort);
        resolvePromise(value);
      },
      (error: unknown) => {
        signal.removeEventListener('abort', onAbort);
        rejectPromise(error);
      },
    );
  });
}

async function closeSessionBounded(session: BrowserSession, aborted: boolean): Promise<void> {
  if (!aborted) {
    await session.close();
    return;
  }
  await Promise.race([
    session.close(),
    new Promise<void>((resolvePromise) => {
      setTimeout(resolvePromise, ABORT_CLOSE_TIMEOUT_MS);
    }),
  ]);
}

async function cleanupExtraVideos(videoDir: string, keepPath?: string): Promise<void> {
  const normalizedKeep = keepPath ? resolve(keepPath) : null;
  try {
    const entries = await readdir(videoDir);
    for (const entry of entries) {
      if (!entry.endsWith('.webm')) {
        continue;
      }
      const entryPath = resolve(join(videoDir, entry));
      if (entryPath !== normalizedKeep) {
        await rm(entryPath, { force: true });
      }
    }
  } catch {
    // Ignorar errores de limpieza de vídeos auxiliares.
  }
}

async function runSingleTest(options: {
  runId: string;
  testCase: TestCase;
  plan: TestPlan;
  outputDir: string;
  sessionConfig: SessionConfig;
  stepTimeoutMs: number;
  signal?: AbortSignal;
  emit: (event: RunnerEvent) => void;
}): Promise<TestCaseResult> {
  const { runId, testCase, plan, outputDir, sessionConfig, stepTimeoutMs, signal, emit } = options;
  const startedAtMs = Date.now();
  const startedAt = new Date(startedAtMs).toISOString();
  const safeTestId = sanitizePathSegment(testCase.id);
  const testDir = join(outputDir, 'tests', safeTestId);
  const screenshotDir = join(testDir, 'screenshots');
  const videoDir = join(testDir, 'video');

  emit({
    type: 'test:started',
    runId,
    testId: testCase.id,
    name: testCase.name,
    startedAt,
  });

  const steps: StepArtifact[] = [];
  let session: BrowserSession | null = null;
  let videoPath: string | undefined;
  let testFailed = false;
  let testStopped = false;

  const onAbort = (): void => {
    if (session !== null) {
      void session.close();
    }
  };
  signal?.addEventListener('abort', onAbort, { once: true });

  try {
    await mkdir(screenshotDir, { recursive: true });
    await mkdir(videoDir, { recursive: true });

    session = await raceWithAbort(
      createBrowserSession({ session: sessionConfig, videoDir }),
      signal,
    );

    if (signal?.aborted) {
      testStopped = true;
    } else {
      for (let i = 0; i < testCase.steps.length; i += 1) {
        const step = testCase.steps[i];
        if (!step) {
          continue;
        }
        if (signal?.aborted) {
          testStopped = true;
          break;
        }

        const artifact = await raceWithAbort(
          executeStep({
            page: session.page,
            step,
            baseUrl: plan.baseUrl,
            locale: sessionConfig.locale,
            screenshotDir,
            stepTimeoutMs,
            stepIndex: i,
          }),
          signal,
        );

        steps.push(artifact);
        emit({
          type: 'step:finished',
          runId,
          testId: testCase.id,
          step: artifact,
        });

        if (artifact.status === 'failed') {
          testFailed = true;
          if (step.type !== 'axeCheck') {
            break;
          }
        }
      }
    }
  } catch (error) {
    if (error instanceof RunAbortedError || signal?.aborted) {
      testStopped = true;
    } else {
      testFailed = true;
      const message = error instanceof Error ? error.message : String(error);
      emit({
        type: 'run:error',
        runId,
        message,
        occurredAt: new Date().toISOString(),
      });
    }
  } finally {
    signal?.removeEventListener('abort', onAbort);
    const pageVideo = session?.page.video() ?? null;
    if (session !== null) {
      await closeSessionBounded(session, testStopped || Boolean(signal?.aborted));
    }
    if (pageVideo !== null) {
      try {
        const candidatePath = await pageVideo.path();
        const fileStat = await stat(candidatePath);
        if (fileStat.size > 0) {
          videoPath = candidatePath;
        }
      } catch {
        // Ignorar si el vídeo no se finalizó tras una cancelación abrupta.
      }
    }
    await cleanupExtraVideos(videoDir, videoPath);
  }

  let status: TestCaseStatus = 'passed';
  if (testStopped || signal?.aborted) {
    status = 'stopped';
  } else if (testFailed) {
    status = 'failed';
  }

  const result: TestCaseResult = {
    testId: testCase.id,
    name: testCase.name,
    status,
    durationMs: Date.now() - startedAtMs,
    steps,
  };
  if (videoPath !== undefined) {
    result.videoPath = videoPath;
  }

  emit({
    type: 'test:finished',
    runId,
    result,
  });

  return result;
}

export async function executePlan(options: RunPlanOptions): Promise<TestRunResult> {
  const runId = randomUUID();
  const startedAt = new Date().toISOString();
  const stepTimeoutMs = options.stepTimeoutMs ?? DEFAULT_STEP_TIMEOUT_MS;
  const selectedTests = selectTests(options.plan, options.testIds);

  const emit = (event: RunnerEvent): void => {
    options.onEvent?.(event);
  };

  await mkdir(options.outputDir, { recursive: true });

  emit({
    type: 'run:started',
    runId,
    planId: options.plan.id,
    planName: options.plan.name,
    startedAt,
    totalTests: selectedTests.length,
  });

  const testResults: TestCaseResult[] = [];
  let wasStopped = Boolean(options.signal?.aborted);

  if (!wasStopped) {
    for (const testCase of selectedTests) {
      if (options.signal?.aborted) {
        wasStopped = true;
        break;
      }

      const testResult = await runSingleTest({
        runId,
        testCase,
        plan: options.plan,
        outputDir: options.outputDir,
        sessionConfig: options.session,
        stepTimeoutMs,
        signal: options.signal,
        emit,
      });
      testResults.push(testResult);

      if (testResult.status === 'stopped') {
        wasStopped = true;
        break;
      }
    }
  }

  let status: TestRunStatus = 'passed';
  if (wasStopped || options.signal?.aborted) {
    status = 'stopped';
  } else if (testResults.some((testResult) => testResult.status === 'failed')) {
    status = 'failed';
  }

  const runResult: TestRunResult = {
    runId,
    planId: options.plan.id,
    planName: options.plan.name,
    startedAt,
    finishedAt: new Date().toISOString(),
    status,
    outputDir: options.outputDir,
    tests: testResults,
  };

  emit({
    type: 'run:finished',
    runId,
    result: runResult,
  });

  return runResult;
}
