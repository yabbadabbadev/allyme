import { randomUUID } from 'node:crypto';
import { mkdir, readFile, readdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import type {
  A11yViolation,
  RunnerEvent,
  SessionConfig,
  TestPlan,
  TestRunResult,
} from '@allyme/contracts';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import {
  getPlan,
  listPlans,
  resolveContainedPath,
  savePlan,
  writeJsonFileAtomic,
} from './planStore.ts';

export interface GeneratedReport {
  htmlPath: string;
  markdownPath: string;
  agentMarkdownPath?: string;
  videoAttachments: string[];
  warnings: string[];
}

export interface GenerateReportOptions {
  baseUrl?: string;
}

export interface ExecutePlanOptions {
  testIds?: string[];
  outputDir: string;
  session: SessionConfig;
  signal?: AbortSignal;
  onEvent?: (event: RunnerEvent) => void;
}

export interface RunnerAdapter {
  executePlan: (plan: TestPlan, options: ExecutePlanOptions) => Promise<TestRunResult>;
  generateReport: (
    run: TestRunResult,
    outputDir: string,
    options?: GenerateReportOptions,
  ) => Promise<GeneratedReport>;
}

export interface RunReportRecord {
  run: TestRunResult;
  report: GeneratedReport;
}

export interface RunViolationEntry extends A11yViolation {
  testId: string;
  testName: string;
  stepId: string;
  stepLabel: string;
}

export interface RunPlanSummary {
  totalTests: number;
  passedTests: number;
  failedTests: number;
  stoppedTests: number;
  totalViolations: number;
}

export interface RunState {
  activeRuns: Map<string, AbortController>;
  reports: Map<string, RunReportRecord>;
}

export interface RegisterToolsOptions {
  plansDir: string;
  runsDir: string;
  getRunsDir?: () => string;
  runner: RunnerAdapter;
  getSessionConfig: () => SessionConfig;
  runState: RunState;
  onPlansUpdated?: () => void;
  onRunnerEvent?: (event: RunnerEvent) => void;
}

const RUN_REPORT_FILENAME = 'run-report.json';
const AGENT_SUMMARY_FILENAME = 'agent-summary.md';
const RUN_MARKER_FILENAME = '.allyme-run';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isStringArray = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === 'string');

const isRunReportRecord = (value: unknown): value is RunReportRecord => {
  if (!isRecord(value)) {
    return false;
  }
  const run = value['run'];
  const report = value['report'];
  if (!isRecord(run) || !isRecord(report)) {
    return false;
  }
  return (
    typeof run['runId'] === 'string' &&
    typeof run['planId'] === 'string' &&
    typeof report['htmlPath'] === 'string' &&
    typeof report['markdownPath'] === 'string' &&
    isStringArray(report['videoAttachments']) &&
    isStringArray(report['warnings'])
  );
};

const toJsonResult = (payload: unknown): CallToolResult => ({
  content: [
    {
      type: 'text',
      text: JSON.stringify(payload, null, 2),
    },
  ],
});

const toErrorResult = (message: string): CallToolResult => ({
  isError: true,
  content: [
    {
      type: 'text',
      text: message,
    },
  ],
});

const getErrorMessage = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

const summarizeRun = (
  run: TestRunResult,
): { summary: RunPlanSummary; violations: RunViolationEntry[] } => {
  let passedTests = 0;
  let failedTests = 0;
  let stoppedTests = 0;
  const violations: RunViolationEntry[] = [];

  for (const testResult of run.tests) {
    if (testResult.status === 'passed') {
      passedTests += 1;
    } else if (testResult.status === 'failed') {
      failedTests += 1;
    } else if (testResult.status === 'stopped') {
      stoppedTests += 1;
    }

    for (const step of testResult.steps) {
      for (const violation of step.violations) {
        violations.push({
          testId: testResult.testId,
          testName: testResult.name,
          stepId: step.stepId,
          stepLabel: step.label,
          ...violation,
        });
      }
    }
  }

  return {
    summary: {
      totalTests: run.tests.length,
      passedTests,
      failedTests,
      stoppedTests,
      totalViolations: violations.length,
    },
    violations,
  };
};

const readPersistedReport = async (
  runsDir: string,
  runId: string,
): Promise<RunReportRecord | null> => {
  const runDir = resolveContainedPath(runsDir, runId);
  if (runDir === null) {
    return null;
  }
  const reportPath = join(runDir, RUN_REPORT_FILENAME);
  let rawText: string;
  try {
    rawText = await readFile(reportPath, 'utf8');
  } catch {
    return null;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return null;
  }

  return isRunReportRecord(parsed) ? parsed : null;
};

const readAgentSummary = async (runsDir: string, runId: string): Promise<string | undefined> => {
  const runDir = resolveContainedPath(runsDir, runId);
  if (runDir === null) {
    return undefined;
  }
  try {
    return await readFile(join(runDir, AGENT_SUMMARY_FILENAME), 'utf8');
  } catch {
    return undefined;
  }
};

export const createRunState = (): RunState => ({
  activeRuns: new Map<string, AbortController>(),
  reports: new Map<string, RunReportRecord>(),
});

export const registerMcpTools = (server: McpServer, options: RegisterToolsOptions): void => {
  const {
    plansDir,
    runsDir,
    getRunsDir,
    runner,
    getSessionConfig,
    runState,
    onPlansUpdated,
    onRunnerEvent,
  } = options;
  const resolveRunsDir = (): string => getRunsDir?.() ?? runsDir;

  server.registerTool(
    'list_plans',
    {
      description: 'Lista los planes de test guardados localmente.',
    },
    async (): Promise<CallToolResult> => {
      try {
        const plans = await listPlans(plansDir);
        return toJsonResult({ plans });
      } catch (error) {
        return toErrorResult(`No se pudieron listar los planes: ${getErrorMessage(error)}`);
      }
    },
  );

  server.registerTool(
    'get_plan',
    {
      description: 'Obtiene la definición completa de un plan de test por su id.',
      inputSchema: {
        planId: z.string().min(1),
      },
    },
    async ({ planId }): Promise<CallToolResult> => {
      try {
        const plan = await getPlan(plansDir, planId);
        if (plan === null) {
          return toErrorResult(`No se encontró ningún plan con id '${planId}'.`);
        }
        return toJsonResult({ plan });
      } catch (error) {
        return toErrorResult(`No se pudo cargar el plan '${planId}': ${getErrorMessage(error)}`);
      }
    },
  );

  server.registerTool(
    'save_plan',
    {
      description: 'Valida un TestPlan y lo guarda en el directorio de planes.',
      inputSchema: {
        plan: z.unknown(),
      },
    },
    async ({ plan }): Promise<CallToolResult> => {
      try {
        const result = await savePlan(plansDir, plan);
        if (!result.ok) {
          return toErrorResult(`El plan de test no es válido:\n- ${result.errors.join('\n- ')}`);
        }
        onPlansUpdated?.();
        return toJsonResult({
          ok: true,
          plan: result.plan,
          summary: {
            id: result.plan.id,
            name: result.plan.name,
            baseUrl: result.plan.baseUrl,
            testCount: result.plan.tests.length,
          },
        });
      } catch (error) {
        return toErrorResult(`No se pudo guardar el plan: ${getErrorMessage(error)}`);
      }
    },
  );

  server.registerTool(
    'run_plan',
    {
      description:
        'Ejecuta un plan de test guardado, genera el informe local y devuelve el resumen estructurado y rutas de evidencia.',
      inputSchema: {
        planId: z.string().min(1),
        testIds: z.array(z.string().min(1)).optional(),
      },
    },
    async ({ planId, testIds }): Promise<CallToolResult> => {
      let plan: TestPlan | null;
      try {
        plan = await getPlan(plansDir, planId);
      } catch (error) {
        return toErrorResult(`No se pudo cargar el plan '${planId}': ${getErrorMessage(error)}`);
      }

      if (plan === null) {
        return toErrorResult(`No se encontró ningún plan con id '${planId}'.`);
      }

      const runId = `run-${Date.now()}-${randomUUID().slice(0, 8)}`;
      const activeRunsDir = resolveRunsDir();
      const outputDir = join(activeRunsDir, runId);
      const abortController = new AbortController();
      runState.activeRuns.set(runId, abortController);

      try {
        await mkdir(outputDir, { recursive: true });
        await writeJsonFileAtomic(join(outputDir, RUN_MARKER_FILENAME), {
          runId,
          createdAt: new Date().toISOString(),
        });
        const run = await runner.executePlan(plan, {
          ...(testIds !== undefined ? { testIds } : {}),
          outputDir,
          session: getSessionConfig(),
          signal: abortController.signal,
          ...(onRunnerEvent !== undefined ? { onEvent: onRunnerEvent } : {}),
        });
        const report = await runner.generateReport(run, outputDir, { baseUrl: plan.baseUrl });
        const record: RunReportRecord = { run, report };
        runState.reports.set(runId, record);
        await writeJsonFileAtomic(join(outputDir, RUN_REPORT_FILENAME), record);

        const { summary, violations } = summarizeRun(run);
        return toJsonResult({
          runId: run.runId,
          planId: run.planId,
          planName: run.planName,
          status: run.status,
          startedAt: run.startedAt,
          finishedAt: run.finishedAt,
          summary,
          violations,
          htmlPath: report.htmlPath,
          markdownPath: report.markdownPath,
          ...(report.agentMarkdownPath !== undefined
            ? { agentMarkdownPath: report.agentMarkdownPath }
            : {}),
          videoAttachments: report.videoAttachments,
          warnings: report.warnings,
        });
      } catch (error) {
        const message = getErrorMessage(error);
        try {
          const entries = await readdir(outputDir);
          if (entries.every((entry) => entry === RUN_MARKER_FILENAME)) {
            await rm(outputDir, { recursive: true, force: true });
          }
        } catch {
          // Ignorar errores de limpieza si el directorio no existe o no es accesible.
        }
        onRunnerEvent?.({
          type: 'run:error',
          runId,
          message,
          occurredAt: new Date().toISOString(),
        });
        return toErrorResult(`Falló la ejecución del plan '${planId}': ${message}`);
      } finally {
        runState.activeRuns.delete(runId);
      }
    },
  );

  server.registerTool(
    'stop_run',
    {
      description: 'Aborta una ejecución activa mediante AbortController.',
      inputSchema: {
        runId: z.string().min(1),
      },
    },
    async ({ runId }): Promise<CallToolResult> => {
      const controller = runState.activeRuns.get(runId);
      if (!controller) {
        return toErrorResult(`No hay ninguna ejecución activa con id '${runId}'.`);
      }
      controller.abort();
      return toJsonResult({
        ok: true,
        runId,
        status: 'abort_requested',
      });
    },
  );

  server.registerTool(
    'get_run_report',
    {
      description: 'Devuelve el TestRunResult y las rutas de artefactos de una ejecución.',
      inputSchema: {
        runId: z.string().min(1),
      },
    },
    async ({ runId }): Promise<CallToolResult> => {
      const cached = runState.reports.get(runId);
      const record = cached ?? (await readPersistedReport(resolveRunsDir(), runId));
      if (!record) {
        return toErrorResult(`No se encontró ningún informe para la ejecución '${runId}'.`);
      }
      const agentSummary = await readAgentSummary(runsDir, runId);
      return toJsonResult({
        run: record.run,
        htmlPath: record.report.htmlPath,
        markdownPath: record.report.markdownPath,
        ...(record.report.agentMarkdownPath !== undefined
          ? { agentMarkdownPath: record.report.agentMarkdownPath }
          : {}),
        ...(agentSummary !== undefined ? { agentSummary } : {}),
        videoAttachments: record.report.videoAttachments,
        warnings: record.report.warnings,
      });
    },
  );
};
