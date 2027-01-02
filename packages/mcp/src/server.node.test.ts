import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import type { RunnerEvent, SessionConfig, TestPlan, TestRunResult } from '@allyme/contracts';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { afterEach, describe, expect, it } from 'vitest';
import type { RunnerAdapter } from './index.ts';
import { startMcpServer } from './index.ts';

interface TestWorkspace {
  rootDir: string;
  plansDir: string;
  runsDir: string;
  discoveryFilePath: string;
}

const createTempWorkspace = async (): Promise<TestWorkspace> => {
  const rootDir = await mkdtemp(join(tmpdir(), 'allyme-mcp-test-'));
  return {
    rootDir,
    plansDir: join(rootDir, 'plans'),
    runsDir: join(rootDir, 'runs'),
    discoveryFilePath: join(rootDir, 'discovery', 'mcp.json'),
  };
};

const createSamplePlan = (overrides?: Partial<TestPlan>): TestPlan => ({
  schemaVersion: 1,
  id: 'home-a11y',
  name: 'Auditoría de portada',
  baseUrl: 'https://example.com',
  locale: 'es',
  tests: [
    {
      id: 'smoke-home',
      name: 'Carga inicial y axe',
      steps: [
        { id: 's1', type: 'navigate', label: 'Abrir inicio', url: '/' },
        { id: 's2', type: 'axeCheck', label: 'Comprobar accesibilidad' },
      ],
    },
  ],
  ...overrides,
});

const createStubRunner = (
  onExecute?: (
    plan: TestPlan,
    options: {
      testIds?: string[];
      outputDir: string;
      session: SessionConfig;
      signal?: AbortSignal;
    },
  ) => Promise<TestRunResult>,
): RunnerAdapter => ({
  executePlan: async (plan, options) => {
    if (onExecute) {
      return onExecute(plan, options);
    }

    const runId = basename(options.outputDir);
    return {
      runId,
      planId: plan.id,
      planName: plan.name,
      startedAt: '2027-01-01T10:00:00.000Z',
      finishedAt: '2027-01-01T10:00:02.000Z',
      status: 'failed',
      outputDir: options.outputDir,
      tests: plan.tests.map((testCase) => ({
        testId: testCase.id,
        name: testCase.name,
        status: 'failed',
        durationMs: 2000,
        videoPath: join(options.outputDir, `${testCase.id}.webm`),
        steps: [
          {
            stepId: testCase.steps[0]?.id ?? 's1',
            label: testCase.steps[0]?.label ?? 'Paso',
            status: 'failed',
            durationMs: 2000,
            violations: [
              {
                id: 'color-contrast',
                impact: 'serious',
                description: 'Contraste insuficiente en texto principal.',
                help: 'Asegura un contraste mínimo WCAG AA.',
                helpUrl: 'https://dequeuniversity.com/rules/axe/4.10/color-contrast',
                wcagTags: ['wcag2aa', 'wcag143'],
                selector: 'main h1',
              },
            ],
          },
        ],
      })),
    };
  },
  generateReport: async (_run, outputDir) => {
    const htmlPath = join(outputDir, 'artifact.html');
    const markdownPath = join(outputDir, 'artifact.md');
    const agentMarkdownPath = join(outputDir, 'agent-summary.md');
    const videoAttachments = [join(outputDir, 'smoke-home.webm')];
    await writeFile(htmlPath, '<html><body>Informe</body></html>', 'utf8');
    await writeFile(markdownPath, '# Informe\n', 'utf8');
    await writeFile(agentMarkdownPath, '# Resumen para agente\n', 'utf8');
    return {
      htmlPath,
      markdownPath,
      agentMarkdownPath,
      videoAttachments,
      warnings: ['Aviso de prueba'],
    };
  },
});

const connectClient = async (url: string): Promise<Client> => {
  const client = new Client({ name: 'allyme-mcp-test-client', version: '0.1.0' });
  const transport = new StreamableHTTPClientTransport(new URL(url));
  await client.connect(transport);
  return client;
};

const readJsonToolText = (result: Awaited<ReturnType<Client['callTool']>>): unknown => {
  const content = Array.isArray(result.content) ? result.content : [];
  const firstText = content.find(
    (entry): entry is { type: 'text'; text: string } =>
      typeof entry === 'object' &&
      entry !== null &&
      'type' in entry &&
      entry.type === 'text' &&
      'text' in entry &&
      typeof entry.text === 'string',
  );
  if (!firstText) {
    throw new Error('La herramienta MCP no devolvió contenido de texto.');
  }
  return JSON.parse(firstText.text);
};

const readPlainToolText = (result: Awaited<ReturnType<Client['callTool']>>): string => {
  const content = Array.isArray(result.content) ? result.content : [];
  const firstText = content.find(
    (entry): entry is { type: 'text'; text: string } =>
      typeof entry === 'object' &&
      entry !== null &&
      'type' in entry &&
      entry.type === 'text' &&
      'text' in entry &&
      typeof entry.text === 'string',
  );
  return firstText?.text ?? '';
};

const occupyPort = async (): Promise<{ port: number; close: () => Promise<void> }> =>
  new Promise((resolve, reject) => {
    const blocker = createServer();
    blocker.on('error', reject);
    blocker.listen(0, '127.0.0.1', () => {
      const address = blocker.address() as AddressInfo;
      resolve({
        port: address.port,
        close: () =>
          new Promise<void>((closeResolve, closeReject) => {
            blocker.close((error) => {
              if (error) {
                closeReject(error);
              } else {
                closeResolve();
              }
            });
          }),
      });
    });
  });

const tempDirs: string[] = [];

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      await rm(dir, { recursive: true, force: true });
    }
  }
});

describe('startMcpServer', () => {
  it('saves, lists, reads, runs a plan and retrieves the generated run report over Streamable HTTP', async () => {
    const workspace = await createTempWorkspace();
    tempDirs.push(workspace.rootDir);

    const sessionConfig: SessionConfig = {
      mode: 'ephemeral',
      locale: 'es',
    };

    let capturedTestIds: string[] | undefined;
    let capturedSession: SessionConfig | undefined;

    const baseRunner = createStubRunner();
    const runner: RunnerAdapter = {
      executePlan: async (plan, options) => {
        capturedTestIds = options.testIds;
        capturedSession = options.session;
        return baseRunner.executePlan(plan, options);
      },
      generateReport: baseRunner.generateReport,
    };

    const server = await startMcpServer({
      plansDir: workspace.plansDir,
      runsDir: workspace.runsDir,
      discoveryFilePath: workspace.discoveryFilePath,
      preferredPort: 0,
      runner,
      getSessionConfig: () => sessionConfig,
    });

    const client = await connectClient(server.url);
    try {
      expect(server.url).toBe(`http://127.0.0.1:${server.port}/mcp`);

      const discoveryRaw = await readFile(workspace.discoveryFilePath, 'utf8');
      const discovery = JSON.parse(discoveryRaw) as { url: string; port: number; pid: number };
      expect(discovery).toEqual({
        url: server.url,
        port: server.port,
        pid: process.pid,
      });

      const toolsList = await client.listTools();
      expect(toolsList.tools.map((tool) => tool.name).toSorted()).toEqual([
        'get_plan',
        'get_run_report',
        'list_plans',
        'run_plan',
        'save_plan',
        'stop_run',
      ]);

      const plan = createSamplePlan();
      const saveResult = await client.callTool({
        name: 'save_plan',
        arguments: { plan },
      });
      expect(saveResult.isError).toBeFalsy();

      const listResult = await client.callTool({ name: 'list_plans', arguments: {} });
      expect(listResult.isError).toBeFalsy();
      expect(readJsonToolText(listResult)).toEqual({
        plans: [
          {
            id: 'home-a11y',
            name: 'Auditoría de portada',
            baseUrl: 'https://example.com',
            testCount: 1,
          },
        ],
      });

      const getResult = await client.callTool({
        name: 'get_plan',
        arguments: { planId: 'home-a11y' },
      });
      expect(getResult.isError).toBeFalsy();
      expect(readJsonToolText(getResult)).toEqual({ plan });

      const runResult = await client.callTool({
        name: 'run_plan',
        arguments: { planId: 'home-a11y', testIds: ['smoke-home'] },
      });
      expect(runResult.isError).toBeFalsy();
      expect(capturedTestIds).toEqual(['smoke-home']);
      expect(capturedSession).toEqual(sessionConfig);

      const runPayload = readJsonToolText(runResult) as {
        runId: string;
        status: string;
        summary: {
          totalTests: number;
          passedTests: number;
          failedTests: number;
          stoppedTests: number;
          totalViolations: number;
        };
        violations: Array<{ id: string; selector: string }>;
        htmlPath: string;
        markdownPath: string;
        agentMarkdownPath?: string;
        videoAttachments: string[];
        warnings: string[];
      };

      expect(runPayload.status).toBe('failed');
      expect(runPayload.summary).toEqual({
        totalTests: 1,
        passedTests: 0,
        failedTests: 1,
        stoppedTests: 0,
        totalViolations: 1,
      });
      expect(runPayload.violations).toHaveLength(1);
      expect(runPayload.violations[0]?.id).toBe('color-contrast');
      expect(runPayload.htmlPath).toBe(join(workspace.runsDir, runPayload.runId, 'artifact.html'));
      expect(runPayload.markdownPath).toBe(
        join(workspace.runsDir, runPayload.runId, 'artifact.md'),
      );
      expect(runPayload.agentMarkdownPath).toBe(
        join(workspace.runsDir, runPayload.runId, 'agent-summary.md'),
      );
      expect(runPayload.videoAttachments).toEqual([
        join(workspace.runsDir, runPayload.runId, 'smoke-home.webm'),
      ]);
      expect(runPayload.warnings).toEqual(['Aviso de prueba']);

      const reportResult = await client.callTool({
        name: 'get_run_report',
        arguments: { runId: runPayload.runId },
      });
      expect(reportResult.isError).toBeFalsy();

      const reportPayload = readJsonToolText(reportResult) as {
        run: TestRunResult;
        htmlPath: string;
        markdownPath: string;
        agentMarkdownPath?: string;
        agentSummary?: string;
        videoAttachments: string[];
      };
      expect(reportPayload.run.runId).toBe(runPayload.runId);
      expect(reportPayload.run.planId).toBe('home-a11y');
      expect(reportPayload.htmlPath).toBe(runPayload.htmlPath);
      expect(reportPayload.markdownPath).toBe(runPayload.markdownPath);
      expect(reportPayload.agentMarkdownPath).toBe(runPayload.agentMarkdownPath);
      expect(reportPayload.agentSummary).toBe('# Resumen para agente\n');
      expect(reportPayload.videoAttachments).toEqual(runPayload.videoAttachments);
    } finally {
      await client.close();
      await server.close();
    }
  });

  it('rejects an invalid plan in save_plan with Spanish validation errors', async () => {
    const workspace = await createTempWorkspace();
    tempDirs.push(workspace.rootDir);

    const server = await startMcpServer({
      plansDir: workspace.plansDir,
      runsDir: workspace.runsDir,
      discoveryFilePath: workspace.discoveryFilePath,
      preferredPort: 0,
      runner: createStubRunner(),
      getSessionConfig: () => ({ mode: 'ephemeral', locale: 'es' }),
    });

    const client = await connectClient(server.url);
    try {
      const result = await client.callTool({
        name: 'save_plan',
        arguments: {
          plan: {
            schemaVersion: 2,
            id: '',
            name: 'Plan roto',
            baseUrl: 'ftp://example.com',
            tests: [],
          },
        },
      });

      expect(result.isError).toBe(true);
      const message = readPlainToolText(result);
      expect(message).toContain('schemaVersion');
      expect(message).toContain('baseUrl');
      expect(message).toContain('tests');
      expect(message).toMatch(/debe|obligatorio/i);
    } finally {
      await client.close();
      await server.close();
    }
  });

  it('rejects path-traversal plan IDs in save_plan', async () => {
    const workspace = await createTempWorkspace();
    tempDirs.push(workspace.rootDir);

    const server = await startMcpServer({
      plansDir: workspace.plansDir,
      runsDir: workspace.runsDir,
      discoveryFilePath: workspace.discoveryFilePath,
      preferredPort: 0,
      runner: createStubRunner(),
      getSessionConfig: () => ({ mode: 'ephemeral', locale: 'es' }),
    });

    const client = await connectClient(server.url);
    try {
      const result = await client.callTool({
        name: 'save_plan',
        arguments: {
          plan: createSamplePlan({ id: '../escape' }),
        },
      });

      expect(result.isError).toBe(true);
      expect(readPlainToolText(result)).toMatch(/id|ruta|inválid/i);
    } finally {
      await client.close();
      await server.close();
    }
  });

  it('triggers the RunnerAdapter AbortSignal when stop_run is called during an active run', async () => {
    const workspace = await createTempWorkspace();
    tempDirs.push(workspace.rootDir);

    let signalAborted = false;
    let stopResponseIsError: boolean | undefined;
    let activeRunId: string | undefined;

    const server = await startMcpServer({
      plansDir: workspace.plansDir,
      runsDir: workspace.runsDir,
      discoveryFilePath: workspace.discoveryFilePath,
      preferredPort: 0,
      runner: createStubRunner(async (plan, options) => {
        activeRunId = basename(options.outputDir);
        const stopClient = await connectClient(server.url);
        const waitForAbort = new Promise<void>((resolve) => {
          if (options.signal?.aborted) {
            signalAborted = true;
            resolve();
            return;
          }
          options.signal?.addEventListener(
            'abort',
            () => {
              signalAborted = true;
              resolve();
            },
            { once: true },
          );
        });

        try {
          const stopResult = await stopClient.callTool({
            name: 'stop_run',
            arguments: { runId: activeRunId },
          });
          stopResponseIsError = stopResult.isError === true;
          await waitForAbort;
        } finally {
          await stopClient.close();
        }

        return {
          runId: activeRunId,
          planId: plan.id,
          planName: plan.name,
          startedAt: '2027-01-01T10:00:00.000Z',
          finishedAt: '2027-01-01T10:00:01.000Z',
          status: 'stopped',
          outputDir: options.outputDir,
          tests: [],
        };
      }),
      getSessionConfig: () => ({ mode: 'ephemeral', locale: 'es' }),
    });

    const client = await connectClient(server.url);
    try {
      await client.callTool({
        name: 'save_plan',
        arguments: { plan: createSamplePlan() },
      });

      const runResult = await client.callTool({
        name: 'run_plan',
        arguments: { planId: 'home-a11y' },
      });

      expect(runResult.isError).toBeFalsy();
      expect(stopResponseIsError).toBe(false);
      expect(signalAborted).toBe(true);

      const payload = readJsonToolText(runResult) as { runId: string; status: string };
      expect(payload.runId).toBe(activeRunId);
      expect(payload.status).toBe('stopped');
    } finally {
      await client.close();
      await server.close();
    }
  });

  it('falls back to a free port on 127.0.0.1 and writes discovery metadata when preferredPort is occupied', async () => {
    const workspace = await createTempWorkspace();
    tempDirs.push(workspace.rootDir);

    const occupied = await occupyPort();
    let server: Awaited<ReturnType<typeof startMcpServer>> | undefined;
    try {
      server = await startMcpServer({
        plansDir: workspace.plansDir,
        runsDir: workspace.runsDir,
        discoveryFilePath: workspace.discoveryFilePath,
        preferredPort: occupied.port,
        runner: createStubRunner(),
        getSessionConfig: () => ({ mode: 'ephemeral', locale: 'es' }),
      });

      expect(server.port).not.toBe(occupied.port);
      expect(server.port).toBeGreaterThan(0);
      expect(server.url).toBe(`http://127.0.0.1:${server.port}/mcp`);

      const discovery = JSON.parse(await readFile(workspace.discoveryFilePath, 'utf8')) as {
        url: string;
        port: number;
        pid: number;
      };
      expect(discovery).toEqual({
        url: server.url,
        port: server.port,
        pid: process.pid,
      });

      const client = await connectClient(server.url);
      try {
        const listResult = await client.callTool({ name: 'list_plans', arguments: {} });
        expect(listResult.isError).toBeFalsy();
        expect(readJsonToolText(listResult)).toEqual({ plans: [] });
      } finally {
        await client.close();
      }
    } finally {
      await server?.close();
      await occupied.close();
    }
  });

  it('returns clear Spanish errors for unknown plan or run IDs and loads persisted run reports across restarts', async () => {
    const workspace = await createTempWorkspace();
    tempDirs.push(workspace.rootDir);

    const firstServer = await startMcpServer({
      plansDir: workspace.plansDir,
      runsDir: workspace.runsDir,
      discoveryFilePath: workspace.discoveryFilePath,
      preferredPort: 0,
      runner: createStubRunner(),
      getSessionConfig: () => ({ mode: 'ephemeral', locale: 'es' }),
    });

    let savedRunId = '';
    const firstClient = await connectClient(firstServer.url);
    try {
      const missingPlan = await firstClient.callTool({
        name: 'get_plan',
        arguments: { planId: 'does-not-exist' },
      });
      expect(missingPlan.isError).toBe(true);
      expect(readPlainToolText(missingPlan)).toMatch(/no se encontró|does-not-exist/i);

      const missingStop = await firstClient.callTool({
        name: 'stop_run',
        arguments: { runId: 'run-missing' },
      });
      expect(missingStop.isError).toBe(true);
      expect(readPlainToolText(missingStop)).toMatch(/activa|run-missing/i);

      const missingReport = await firstClient.callTool({
        name: 'get_run_report',
        arguments: { runId: 'run-missing' },
      });
      expect(missingReport.isError).toBe(true);
      expect(readPlainToolText(missingReport)).toMatch(/informe|run-missing/i);

      await firstClient.callTool({
        name: 'save_plan',
        arguments: { plan: createSamplePlan() },
      });
      const runResult = await firstClient.callTool({
        name: 'run_plan',
        arguments: { planId: 'home-a11y' },
      });
      savedRunId = (readJsonToolText(runResult) as { runId: string }).runId;
    } finally {
      await firstClient.close();
      await firstServer.close();
    }

    const secondServer = await startMcpServer({
      plansDir: workspace.plansDir,
      runsDir: workspace.runsDir,
      discoveryFilePath: workspace.discoveryFilePath,
      preferredPort: 0,
      runner: createStubRunner(),
      getSessionConfig: () => ({ mode: 'ephemeral', locale: 'es' }),
    });

    const secondClient = await connectClient(secondServer.url);
    try {
      const reportResult = await secondClient.callTool({
        name: 'get_run_report',
        arguments: { runId: savedRunId },
      });
      expect(reportResult.isError).toBeFalsy();
      const report = readJsonToolText(reportResult) as { run: TestRunResult; htmlPath: string };
      expect(report.run.runId).toBe(savedRunId);
      expect(report.htmlPath).toBe(join(workspace.runsDir, savedRunId, 'artifact.html'));
    } finally {
      await secondClient.close();
      await secondServer.close();
    }
  });

  it('invoca onPlansUpdated al guardar un plan válido y no cuando falla la validación', async () => {
    const workspace = await createTempWorkspace();
    let updates = 0;

    const server = await startMcpServer({
      plansDir: workspace.plansDir,
      runsDir: workspace.runsDir,
      discoveryFilePath: workspace.discoveryFilePath,
      preferredPort: 0,
      runner: createStubRunner(),
      getSessionConfig: () => ({ mode: 'ephemeral', locale: 'es' }),
      onPlansUpdated: () => {
        updates += 1;
      },
    });

    const client = await connectClient(server.url);
    try {
      const invalid = await client.callTool({
        name: 'save_plan',
        arguments: { plan: { id: 'broken' } },
      });
      expect(invalid.isError).toBe(true);
      expect(updates).toBe(0);

      const valid = await client.callTool({
        name: 'save_plan',
        arguments: { plan: createSamplePlan() },
      });
      expect(valid.isError).toBeFalsy();
      expect(updates).toBe(1);
    } finally {
      await client.close();
      await server.close();
    }
  });

  it('usa getRunsDir dinámico, escribe marcador .allyme-run y propaga eventos por onRunnerEvent', async () => {
    const workspace = await createTempWorkspace();
    const customRunsDir = join(workspace.rootDir, 'custom-runs');
    const receivedEvents: RunnerEvent[] = [];

    const runner: RunnerAdapter = {
      executePlan: async (plan, options) => {
        const runId = basename(options.outputDir);
        const started: RunnerEvent = {
          type: 'run:started',
          runId,
          planId: plan.id,
          planName: plan.name,
          startedAt: '2027-01-02T10:00:00.000Z',
          totalTests: plan.tests.length,
        };
        options.onEvent?.(started);
        return {
          runId,
          planId: plan.id,
          planName: plan.name,
          startedAt: '2027-01-02T10:00:00.000Z',
          finishedAt: '2027-01-02T10:00:01.000Z',
          status: 'passed',
          outputDir: options.outputDir,
          tests: [],
        };
      },
      generateReport: async (_run, outputDir) => ({
        htmlPath: join(outputDir, 'artifact.html'),
        markdownPath: join(outputDir, 'artifact.md'),
        videoAttachments: [],
        warnings: [],
      }),
    };

    const server = await startMcpServer({
      plansDir: workspace.plansDir,
      runsDir: workspace.runsDir,
      getRunsDir: () => customRunsDir,
      discoveryFilePath: workspace.discoveryFilePath,
      preferredPort: 0,
      runner,
      getSessionConfig: () => ({ mode: 'ephemeral', locale: 'es' }),
      onRunnerEvent: (event) => {
        receivedEvents.push(event);
      },
    });

    const client = await connectClient(server.url);
    try {
      await client.callTool({
        name: 'save_plan',
        arguments: { plan: createSamplePlan() },
      });
      const result = await client.callTool({
        name: 'run_plan',
        arguments: { planId: 'home-a11y' },
      });
      expect(result.isError).toBeFalsy();
      const payload = readJsonToolText(result) as { runId: string; htmlPath: string };
      expect(payload.htmlPath).toBe(join(customRunsDir, payload.runId, 'artifact.html'));
      expect(receivedEvents).toHaveLength(1);
      expect(receivedEvents[0]?.type).toBe('run:started');

      const markerRaw = await readFile(join(customRunsDir, payload.runId, '.allyme-run'), 'utf8');
      const marker = JSON.parse(markerRaw) as { runId: string; createdAt: string };
      expect(marker.runId).toBe(payload.runId);
      expect(typeof marker.createdAt).toBe('string');

      const reportResult = await client.callTool({
        name: 'get_run_report',
        arguments: { runId: payload.runId },
      });
      expect(reportResult.isError).toBeFalsy();
    } finally {
      await client.close();
      await server.close();
    }
  });

  it('emite run:error por onRunnerEvent cuando runner.executePlan lanza', async () => {
    const workspace = await createTempWorkspace();
    const receivedEvents: RunnerEvent[] = [];

    const failingRunner = createStubRunner(async () => {
      throw new Error('fallo de navegador');
    });

    const server = await startMcpServer({
      plansDir: workspace.plansDir,
      runsDir: workspace.runsDir,
      discoveryFilePath: workspace.discoveryFilePath,
      preferredPort: 0,
      runner: failingRunner,
      getSessionConfig: () => ({ mode: 'ephemeral', locale: 'es' }),
      onRunnerEvent: (event) => {
        receivedEvents.push(event);
      },
    });

    const client = await connectClient(server.url);
    try {
      await client.callTool({
        name: 'save_plan',
        arguments: { plan: createSamplePlan() },
      });
      const result = await client.callTool({
        name: 'run_plan',
        arguments: { planId: 'home-a11y' },
      });
      expect(result.isError).toBe(true);
      expect(receivedEvents).toHaveLength(1);
      expect(receivedEvents[0]?.type).toBe('run:error');
      if (receivedEvents[0]?.type === 'run:error') {
        expect(receivedEvents[0].message).toContain('fallo de navegador');
      }

      const { readdir } = await import('node:fs/promises');
      const runDirs = await readdir(workspace.runsDir);
      expect(runDirs).toEqual([]);
    } finally {
      await client.close();
      await server.close();
    }
  });
});
