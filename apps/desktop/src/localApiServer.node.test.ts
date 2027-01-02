import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { request as httpRequest } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { RunnerEvent, ServerEvent, TestPlan, TestRunResult } from '@allyme/contracts';
import type { GeneratedReport } from '@allyme/core/report';
import type {
  InteractiveSession,
  InteractiveSessionOptions,
  RunPlanOptions,
} from '@allyme/core/runner';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { startLocalApiServer } from './localApiServer.ts';
import type { RunningLocalApiServer } from './localApiServer.ts';

interface TestWorkspace {
  rootDir: string;
  plansDir: string;
  runsDir: string;
  profileDir: string;
  uiDistDir: string;
  discoveryFilePath: string;
}

interface McpToolResponse {
  isError?: boolean;
  result?: {
    isError?: boolean;
    content?: Array<{ type: string; text: string }>;
  };
}

const activeServers: RunningLocalApiServer[] = [];
const tempDirs: string[] = [];

const samplePlan: TestPlan = {
  schemaVersion: 1,
  id: 'plan-portada',
  name: 'Auditoría de portada',
  baseUrl: 'https://example.com',
  locale: 'es',
  tests: [
    {
      id: 'test-home',
      name: 'Contraste en portada',
      steps: [
        {
          id: 'step-nav',
          type: 'navigate',
          label: 'Abrir portada',
          url: 'https://example.com',
          captureScreenshots: true,
        },
      ],
    },
  ],
};

const createWorkspace = async (): Promise<TestWorkspace> => {
  const rootDir = await mkdtemp(join(tmpdir(), 'allyme-desktop-api-'));
  tempDirs.push(rootDir);

  const plansDir = join(rootDir, 'plans');
  const runsDir = join(rootDir, 'runs');
  const profileDir = join(rootDir, 'profile');
  const uiDistDir = join(rootDir, 'ui-dist');
  const discoveryFilePath = join(rootDir, 'mcp-discovery.json');

  await Promise.all([
    mkdir(plansDir, { recursive: true }),
    mkdir(runsDir, { recursive: true }),
    mkdir(profileDir, { recursive: true }),
    mkdir(join(uiDistDir, 'assets'), { recursive: true }),
  ]);

  await writeFile(join(plansDir, `${samplePlan.id}.json`), JSON.stringify(samplePlan), 'utf8');
  await writeFile(join(plansDir, 'invalid.json'), '{not-valid-json', 'utf8');
  await writeFile(
    join(uiDistDir, 'index.html'),
    '<!doctype html><html><body>allyme-ui</body></html>',
    'utf8',
  );
  await writeFile(join(uiDistDir, 'assets', 'app.js'), 'console.log("allyme");', 'utf8');

  return {
    rootDir,
    plansDir,
    runsDir,
    profileDir,
    uiDistDir,
    discoveryFilePath,
  };
};

const parseSseEvents = (rawBody: string): RunnerEvent[] => {
  const events: RunnerEvent[] = [];
  for (const block of rawBody.split(/\r?\n\r?\n/)) {
    const dataLine = block.split(/\r?\n/).find((line) => line.startsWith('data:'));
    if (!dataLine) {
      continue;
    }
    const payload = JSON.parse(dataLine.slice(5).trim()) as RunnerEvent;
    events.push(payload);
  }
  return events;
};

const createStubReport = (outputDir: string): GeneratedReport => ({
  htmlPath: join(outputDir, 'artifact.html'),
  markdownPath: join(outputDir, 'artifact.md'),
  agentMarkdownPath: join(outputDir, 'agent-summary.md'),
  videoAttachments: [],
  htmlBytes: 128,
  warnings: [],
  exceedsHtmlLimit: false,
  oversizedVideos: [],
});

const callMcpTool = async (
  mcpUrl: string,
  name: string,
  args: Record<string, unknown>,
  id: number = 1,
): Promise<{ isError: boolean; text: string }> => {
  const response = await fetch(mcpUrl, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
    },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id,
      method: 'tools/call',
      params: { name, arguments: args },
    }),
  });
  expect(response.status).toBe(200);
  const payload = (await response.json()) as McpToolResponse;
  return {
    isError: Boolean(payload.result?.isError ?? payload.isError),
    text: payload.result?.content?.[0]?.text ?? '',
  };
};

afterEach(async () => {
  while (activeServers.length > 0) {
    const server = activeServers.pop();
    if (server) {
      await server.close();
    }
  }
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('localApiServer', () => {
  it('serves GET /api/plans with valid TestPlan list and MCP url', async () => {
    const ws = await createWorkspace();
    const server = await startLocalApiServer({
      plansDir: ws.plansDir,
      runsDir: ws.runsDir,
      profileDir: ws.profileDir,
      uiDistDir: ws.uiDistDir,
      port: 0,
      mcp: {
        discoveryFilePath: ws.discoveryFilePath,
        preferredPort: 0,
      },
    });
    activeServers.push(server);

    const response = await fetch(`${server.url}/api/plans`);
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      plans: TestPlan[];
      mcpUrl: string;
      sessionMode: string;
    };

    expect(body.plans).toEqual([samplePlan]);
    expect(body.sessionMode).toBe('ephemeral');
    expect(body.mcpUrl).toBe(server.mcpUrl);
    expect(body.mcpUrl).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/mcp$/);

    const discovery = JSON.parse(await readFile(ws.discoveryFilePath, 'utf8')) as {
      url: string;
      port: number;
    };
    expect(discovery.url).toBe(server.mcpUrl);

    const listResult = await callMcpTool(server.mcpUrl, 'list_plans', {});
    expect(listResult.isError).toBe(false);
    expect(listResult.text).toContain('plan-portada');
  });

  it('normalizes runId across SSE events and MCP run_plan/get_run_report', async () => {
    const ws = await createWorkspace();
    const executePlanMock = vi.fn(async (options: RunPlanOptions): Promise<TestRunResult> => {
      const coreRunId = 'core-uuid-different-from-server';
      const startedAt = '2027-01-01T10:00:00.000Z';
      const runResult: TestRunResult = {
        runId: coreRunId,
        planId: options.plan.id,
        planName: options.plan.name,
        startedAt,
        finishedAt: '2027-01-01T10:00:00.100Z',
        status: 'passed',
        outputDir: options.outputDir,
        tests: [],
      };
      options.onEvent?.({
        type: 'run:started',
        runId: coreRunId,
        planId: options.plan.id,
        planName: options.plan.name,
        startedAt,
        totalTests: 0,
      });
      options.onEvent?.({
        type: 'run:finished',
        runId: coreRunId,
        result: runResult,
      });
      return runResult;
    });

    const server = await startLocalApiServer({
      plansDir: ws.plansDir,
      runsDir: ws.runsDir,
      profileDir: ws.profileDir,
      uiDistDir: ws.uiDistDir,
      port: 0,
      mcp: {
        discoveryFilePath: ws.discoveryFilePath,
        preferredPort: 0,
      },
      runner: {
        executePlan: executePlanMock,
        generateReport: vi.fn(async (options) => createStubReport(options.outputDir)),
        openInteractiveSession: vi.fn(async () => ({ close: async () => undefined })),
      },
    });
    activeServers.push(server);

    const startRes = await fetch(`${server.url}/api/runs`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ planId: samplePlan.id, sessionMode: 'ephemeral' }),
    });
    const { runId: apiRunId } = (await startRes.json()) as { runId: string };
    const eventsRes = await fetch(`${server.url}/api/runs/${apiRunId}/events`);
    const events = parseSseEvents(await eventsRes.text());

    expect(events.length).toBeGreaterThanOrEqual(2);
    for (const event of events) {
      expect(event.runId).toBe(apiRunId);
      if (event.type === 'run:finished') {
        expect(event.result.runId).toBe(apiRunId);
      }
    }

    const mcpRun = await callMcpTool(server.mcpUrl, 'run_plan', { planId: samplePlan.id }, 2);
    expect(mcpRun.isError).toBe(false);
    const mcpRunBody = JSON.parse(mcpRun.text) as { runId: string };
    expect(mcpRunBody.runId).not.toBe('core-uuid-different-from-server');

    const mcpReport = await callMcpTool(
      server.mcpUrl,
      'get_run_report',
      { runId: mcpRunBody.runId },
      3,
    );
    expect(mcpReport.isError).toBe(false);
    const mcpReportBody = JSON.parse(mcpReport.text) as { run: TestRunResult; htmlPath: string };
    expect(mcpReportBody.run.runId).toBe(mcpRunBody.runId);
    expect(mcpReportBody.htmlPath).toContain(mcpRunBody.runId);
  });

  it('runs a plan, streams SSE events, rewrites artifact paths, and generates report', async () => {
    const ws = await createWorkspace();
    const generateReportMock = vi.fn(
      async (options: { run: TestRunResult; outputDir: string; baseUrl?: string }) => {
        return createStubReport(options.outputDir);
      },
    );

    const executePlanMock = vi.fn(async (options: RunPlanOptions): Promise<TestRunResult> => {
      const runId = 'core-run-1';
      const screenshotPath = join(options.outputDir, 'tests', 'test-home', 'step-0-after.png');
      await mkdir(join(options.outputDir, 'tests', 'test-home'), { recursive: true });
      await writeFile(screenshotPath, Buffer.from([137, 80, 78, 71]));

      const step = {
        stepId: 'step-nav',
        label: 'Abrir portada',
        status: 'passed' as const,
        durationMs: 120,
        afterScreenshotPath: screenshotPath,
        violations: [],
      };
      const testResult = {
        testId: 'test-home',
        name: 'Contraste en portada',
        status: 'passed' as const,
        durationMs: 120,
        steps: [step],
      };
      const runResult: TestRunResult = {
        runId,
        planId: options.plan.id,
        planName: options.plan.name,
        startedAt: '2027-01-01T10:00:00.000Z',
        finishedAt: '2027-01-01T10:00:00.120Z',
        status: 'passed',
        outputDir: options.outputDir,
        tests: [testResult],
      };

      options.onEvent?.({
        type: 'run:started',
        runId,
        planId: options.plan.id,
        planName: options.plan.name,
        startedAt: runResult.startedAt,
        totalTests: 1,
      });
      options.onEvent?.({
        type: 'test:started',
        runId,
        testId: 'test-home',
        name: 'Contraste en portada',
        startedAt: runResult.startedAt,
      });
      options.onEvent?.({
        type: 'step:finished',
        runId,
        testId: 'test-home',
        step,
      });
      options.onEvent?.({
        type: 'test:finished',
        runId,
        result: testResult,
      });
      options.onEvent?.({
        type: 'run:finished',
        runId,
        result: runResult,
      });

      return runResult;
    });

    const server = await startLocalApiServer({
      plansDir: ws.plansDir,
      runsDir: ws.runsDir,
      profileDir: ws.profileDir,
      uiDistDir: ws.uiDistDir,
      port: 0,
      runner: {
        executePlan: executePlanMock,
        generateReport: generateReportMock,
        openInteractiveSession: vi.fn(async () => ({ close: async () => undefined })),
      },
    });
    activeServers.push(server);

    const startResponse = await fetch(`${server.url}/api/runs`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ planId: samplePlan.id, sessionMode: 'ephemeral' }),
    });
    expect(startResponse.status).toBe(201);
    const { runId } = (await startResponse.json()) as { runId: string };
    expect(runId.length).toBeGreaterThan(0);

    const eventsResponse = await fetch(`${server.url}/api/runs/${runId}/events`, {
      headers: { accept: 'text/event-stream' },
    });
    expect(eventsResponse.status).toBe(200);
    expect(eventsResponse.headers.get('content-type')).toContain('text/event-stream');

    const events = parseSseEvents(await eventsResponse.text());
    expect(events.map((event) => event.type)).toEqual([
      'run:started',
      'test:started',
      'step:finished',
      'test:finished',
      'run:finished',
    ]);

    const stepEvent = events.find((event) => event.type === 'step:finished');
    expect(stepEvent?.type).toBe('step:finished');
    if (stepEvent?.type === 'step:finished') {
      expect(stepEvent.step.afterScreenshotPath).toMatch(/^\/api\/artifacts\//);
      const artifactResponse = await fetch(
        `${server.url}${stepEvent.step.afterScreenshotPath ?? ''}`,
      );
      expect(artifactResponse.status).toBe(200);
      expect(artifactResponse.headers.get('content-type')).toBe('image/png');
    }

    const resultResponse = await fetch(`${server.url}/api/runs/${runId}`);
    expect(resultResponse.status).toBe(200);
    const resultBody = (await resultResponse.json()) as TestRunResult;
    expect(resultBody.status).toBe('passed');
    expect(resultBody.runId).toBe(runId);
    expect(resultBody.tests[0]?.steps[0]?.afterScreenshotPath).toMatch(/^\/api\/artifacts\//);

    expect(generateReportMock).toHaveBeenCalledTimes(1);
    const reportCall = generateReportMock.mock.calls[0]?.[0];
    expect(reportCall?.run.tests[0]?.steps[0]?.afterScreenshotPath).toContain(ws.runsDir);
    expect(reportCall?.baseUrl).toBe(samplePlan.baseUrl);
  });

  it('emits run:error before run:finished when generateReport fails', async () => {
    const ws = await createWorkspace();
    const server = await startLocalApiServer({
      plansDir: ws.plansDir,
      runsDir: ws.runsDir,
      profileDir: ws.profileDir,
      uiDistDir: ws.uiDistDir,
      port: 0,
      runner: {
        executePlan: vi.fn(async (options: RunPlanOptions): Promise<TestRunResult> => {
          const startedAt = '2027-01-01T10:00:00.000Z';
          const result: TestRunResult = {
            runId: 'core-report-fail',
            planId: options.plan.id,
            planName: options.plan.name,
            startedAt,
            finishedAt: '2027-01-01T10:00:00.050Z',
            status: 'passed',
            outputDir: options.outputDir,
            tests: [],
          };
          options.onEvent?.({
            type: 'run:started',
            runId: result.runId,
            planId: options.plan.id,
            planName: options.plan.name,
            startedAt,
            totalTests: 0,
          });
          options.onEvent?.({
            type: 'run:finished',
            runId: result.runId,
            result,
          });
          return result;
        }),
        generateReport: vi.fn(async () => {
          throw new Error('Fallo generando informe HTML');
        }),
        openInteractiveSession: vi.fn(async () => ({ close: async () => undefined })),
      },
    });
    activeServers.push(server);

    const startRes = await fetch(`${server.url}/api/runs`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ planId: samplePlan.id, sessionMode: 'ephemeral' }),
    });
    const { runId } = (await startRes.json()) as { runId: string };

    const eventsRes = await fetch(`${server.url}/api/runs/${runId}/events`);
    const events = parseSseEvents(await eventsRes.text());

    expect(events.map((event) => event.type)).toEqual(['run:started', 'run:error', 'run:finished']);
    const errorEvent = events[1];
    expect(errorEvent?.type).toBe('run:error');
    if (errorEvent?.type === 'run:error') {
      expect(errorEvent.message).toContain('Fallo generando informe HTML');
    }
    const finishedEvent = events[2];
    expect(finishedEvent?.type).toBe('run:finished');
    if (finishedEvent?.type === 'run:finished') {
      expect(finishedEvent.result.status).toBe('failed');
    }
  });

  it('closes interactive session before starting persistent run via HTTP or MCP', async () => {
    const ws = await createWorkspace();
    const callOrder: string[] = [];
    const closeSession = vi.fn<() => Promise<void>>(async () => {
      callOrder.push('closeInteractiveSession');
    });
    const openInteractiveSession = vi.fn<
      (options: InteractiveSessionOptions) => Promise<InteractiveSession>
    >(async () => ({ close: closeSession }));
    const executePlanMock = vi.fn(async (options: RunPlanOptions): Promise<TestRunResult> => {
      callOrder.push(`executePlan:${options.session.mode}`);
      return {
        runId: 'persistent-run',
        planId: options.plan.id,
        planName: options.plan.name,
        startedAt: '2027-01-01T10:00:00.000Z',
        finishedAt: '2027-01-01T10:00:00.050Z',
        status: 'passed',
        outputDir: options.outputDir,
        tests: [],
      };
    });

    const server = await startLocalApiServer({
      plansDir: ws.plansDir,
      runsDir: ws.runsDir,
      profileDir: ws.profileDir,
      uiDistDir: ws.uiDistDir,
      port: 0,
      mcp: {
        discoveryFilePath: ws.discoveryFilePath,
        preferredPort: 0,
      },
      runner: {
        executePlan: executePlanMock,
        generateReport: vi.fn(async (options) => createStubReport(options.outputDir)),
        openInteractiveSession,
      },
    });
    activeServers.push(server);

    await fetch(`${server.url}/api/session/open`, { method: 'POST' });
    const httpRunRes = await fetch(`${server.url}/api/runs`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ planId: samplePlan.id, sessionMode: 'persistent' }),
    });
    const { runId } = (await httpRunRes.json()) as { runId: string };
    await (await fetch(`${server.url}/api/runs/${runId}/events`)).text();

    expect(callOrder.slice(0, 2)).toEqual(['closeInteractiveSession', 'executePlan:persistent']);

    callOrder.length = 0;
    await fetch(`${server.url}/api/session/open`, { method: 'POST' });
    const mcpRun = await callMcpTool(server.mcpUrl, 'run_plan', { planId: samplePlan.id }, 4);
    expect(mcpRun.isError).toBe(false);
    expect(callOrder.slice(0, 2)).toEqual(['closeInteractiveSession', 'executePlan:persistent']);
  });

  it('stops an active run via POST /api/runs/:runId/stop', async () => {
    const ws = await createWorkspace();
    let aborted = false;

    const executePlanMock = vi.fn(async (options: RunPlanOptions): Promise<TestRunResult> => {
      const startedAt = '2027-01-01T10:00:00.000Z';
      options.onEvent?.({
        type: 'run:started',
        runId: 'running-1',
        planId: options.plan.id,
        planName: options.plan.name,
        startedAt,
        totalTests: 1,
      });

      await new Promise<void>((resolve) => {
        if (options.signal?.aborted) {
          aborted = true;
          resolve();
          return;
        }
        options.signal?.addEventListener(
          'abort',
          () => {
            aborted = true;
            resolve();
          },
          { once: true },
        );
      });

      const stoppedResult: TestRunResult = {
        runId: 'running-1',
        planId: options.plan.id,
        planName: options.plan.name,
        startedAt,
        finishedAt: '2027-01-01T10:00:00.500Z',
        status: 'stopped',
        outputDir: options.outputDir,
        tests: [],
      };
      options.onEvent?.({
        type: 'run:finished',
        runId: 'running-1',
        result: stoppedResult,
      });
      return stoppedResult;
    });

    const server = await startLocalApiServer({
      plansDir: ws.plansDir,
      runsDir: ws.runsDir,
      profileDir: ws.profileDir,
      uiDistDir: ws.uiDistDir,
      port: 0,
      runner: {
        executePlan: executePlanMock,
        generateReport: vi.fn(async (options) => createStubReport(options.outputDir)),
        openInteractiveSession: vi.fn(async () => ({ close: async () => undefined })),
      },
    });
    activeServers.push(server);

    const startResponse = await fetch(`${server.url}/api/runs`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ planId: samplePlan.id, sessionMode: 'ephemeral' }),
    });
    const { runId } = (await startResponse.json()) as { runId: string };

    const stopResponse = await fetch(`${server.url}/api/runs/${runId}/stop`, {
      method: 'POST',
    });
    expect(stopResponse.status).toBe(200);
    expect(await stopResponse.json()).toEqual({ status: 'stopped' });
    expect(aborted).toBe(true);

    const eventsResponse = await fetch(`${server.url}/api/runs/${runId}/events`);
    const events = parseSseEvents(await eventsResponse.text());
    const finished = events.at(-1);
    expect(finished?.type).toBe('run:finished');
    if (finished?.type === 'run:finished') {
      expect(finished.result.status).toBe('stopped');
      expect(finished.result.runId).toBe(runId);
    }
  });

  it('opens an interactive persistent session via POST /api/session/open and closes on shutdown', async () => {
    const ws = await createWorkspace();
    const closeSession = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);
    const openInteractiveSession = vi.fn<
      (options: InteractiveSessionOptions) => Promise<InteractiveSession>
    >(async () => ({ close: closeSession }));

    const server = await startLocalApiServer({
      plansDir: ws.plansDir,
      runsDir: ws.runsDir,
      profileDir: ws.profileDir,
      uiDistDir: ws.uiDistDir,
      port: 0,
      runner: {
        executePlan: vi.fn(async (options) => ({
          runId: 'unused',
          planId: options.plan.id,
          planName: options.plan.name,
          startedAt: '2027-01-01T10:00:00.000Z',
          status: 'passed',
          outputDir: options.outputDir,
          tests: [],
        })),
        generateReport: vi.fn(async (options) => createStubReport(options.outputDir)),
        openInteractiveSession,
      },
    });
    activeServers.push(server);

    const response = await fetch(`${server.url}/api/session/open`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ startUrl: 'https://example.com/login' }),
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
    expect(openInteractiveSession).toHaveBeenCalledWith({
      profileDir: ws.profileDir,
      startUrl: 'https://example.com/login',
    });

    const plansResponse = await fetch(`${server.url}/api/plans`);
    const plansBody = (await plansResponse.json()) as { sessionMode: string };
    expect(plansBody.sessionMode).toBe('persistent');

    await server.close();
    activeServers.pop();
    expect(closeSession).toHaveBeenCalledTimes(1);
  });

  it('serves static UI assets with SPA fallback and blocks traversal attempts', async () => {
    const ws = await createWorkspace();
    const server = await startLocalApiServer({
      plansDir: ws.plansDir,
      runsDir: ws.runsDir,
      profileDir: ws.profileDir,
      uiDistDir: ws.uiDistDir,
      port: 0,
    });
    activeServers.push(server);

    const indexRes = await fetch(`${server.url}/`);
    expect(indexRes.status).toBe(200);
    expect(await indexRes.text()).toContain('allyme-ui');

    const assetRes = await fetch(`${server.url}/assets/app.js`);
    expect(assetRes.status).toBe(200);
    expect(assetRes.headers.get('content-type')).toContain('javascript');

    const spaRes = await fetch(`${server.url}/runs/some-view`);
    expect(spaRes.status).toBe(200);
    expect(await spaRes.text()).toContain('allyme-ui');

    const unknownApiRes = await fetch(`${server.url}/api/nonexistent`);
    expect(unknownApiRes.status).toBe(404);

    const traversalRes = await fetch(`${server.url}/api/artifacts/..%2F..%2Fmcp-discovery.json`);
    expect([400, 403, 404]).toContain(traversalRes.status);
  });

  it('broadcasts plans:updated and MCP run events on GET /api/events with rewritten artifact URLs', async () => {
    const ws = await createWorkspace();
    const server = await startLocalApiServer({
      plansDir: ws.plansDir,
      runsDir: ws.runsDir,
      profileDir: ws.profileDir,
      uiDistDir: ws.uiDistDir,
      port: 0,
      mcp: { discoveryFilePath: ws.discoveryFilePath, preferredPort: 0 },
      runner: {
        executePlan: async (options) => {
          const runId = 'placeholder';
          const screenshotPath = join(options.outputDir, 'before.png');
          await writeFile(screenshotPath, 'png-bytes', 'utf8');
          const started: RunnerEvent = {
            type: 'run:started',
            runId,
            planId: options.plan.id,
            planName: options.plan.name,
            startedAt: '2027-01-02T10:00:00.000Z',
            totalTests: 1,
          };
          const stepFinished: RunnerEvent = {
            type: 'step:finished',
            runId,
            testId: 'test-home',
            step: {
              stepId: 'step-nav',
              label: 'Abrir portada',
              status: 'passed',
              durationMs: 100,
              beforeScreenshotPath: screenshotPath,
              violations: [],
            },
          };
          options.onEvent?.(started);
          options.onEvent?.(stepFinished);
          return {
            runId,
            planId: options.plan.id,
            planName: options.plan.name,
            startedAt: '2027-01-02T10:00:00.000Z',
            finishedAt: '2027-01-02T10:00:01.000Z',
            status: 'passed',
            outputDir: options.outputDir,
            tests: [],
          };
        },
        generateReport: async (options) => {
          await writeFile(join(options.outputDir, 'artifact.html'), '<html>ok</html>', 'utf8');
          return createStubReport(options.outputDir);
        },
        openInteractiveSession: vi.fn(async () => ({ close: async () => undefined })),
      },
    });
    activeServers.push(server);

    const abortController = new AbortController();
    const collected: ServerEvent[] = [];
    const sseRes = await fetch(`${server.url}/api/events`, { signal: abortController.signal });
    expect(sseRes.status).toBe(200);
    const reader = sseRes.body?.getReader();
    expect(reader).toBeDefined();
    if (!reader) {
      throw new Error('SSE stream body missing');
    }

    const decoder = new TextDecoder();
    let buffer = '';
    const pump = (async (): Promise<void> => {
      try {
        while (true) {
          const chunk = await reader.read();
          if (chunk.done) {
            break;
          }
          buffer += decoder.decode(chunk.value, { stream: true });
          const blocks = buffer.split(/\r?\n\r?\n/);
          buffer = blocks.pop() ?? '';
          for (const block of blocks) {
            const line = block.split(/\r?\n/).find((l) => l.startsWith('data:'));
            if (line) {
              collected.push(JSON.parse(line.slice(5).trim()) as ServerEvent);
            }
          }
        }
      } catch {
        // Expected abort on teardown
      }
    })();

    const waitForEvent = async (
      predicate: (event: ServerEvent) => boolean,
    ): Promise<ServerEvent> => {
      const deadline = Date.now() + 2000;
      while (Date.now() < deadline) {
        const found = collected.find(predicate);
        if (found) {
          return found;
        }
        await new Promise((r) => setTimeout(r, 15));
      }
      throw new Error(`Timed out waiting for event. Collected: ${JSON.stringify(collected)}`);
    };

    try {
      const newPlan: TestPlan = { ...samplePlan, id: 'plan-nuevo', name: 'Plan nuevo' };
      const saveRes = await callMcpTool(server.mcpUrl, 'save_plan', { plan: newPlan }, 1);
      expect(saveRes.isError).toBe(false);

      await waitForEvent((event) => event.type === 'plans:updated');

      const runRes = await callMcpTool(server.mcpUrl, 'run_plan', { planId: 'plan-nuevo' }, 2);
      expect(runRes.isError).toBe(false);
      const runPayload = JSON.parse(runRes.text) as { runId: string };

      await waitForEvent(
        (event) => event.type === 'run:finished' && event.runId === runPayload.runId,
      );
      const stepEvt = collected.find(
        (event) => event.type === 'step:finished' && event.runId === runPayload.runId,
      );
      expect(stepEvt?.type).toBe('step:finished');
      if (stepEvt?.type === 'step:finished') {
        expect(stepEvt.step.beforeScreenshotPath).toBe(
          `/api/artifacts/${runPayload.runId}/before.png`,
        );
      }
    } finally {
      abortController.abort();
      await pump;
    }
  });

  it('replays buffered active-run events to late-joining GET /api/events clients and blocks concurrent runs', async () => {
    const ws = await createWorkspace();
    let releaseRun: (() => void) | null = null;
    let markStarted: (() => void) | null = null;
    const startedPromise = new Promise<void>((resolvePromise) => {
      markStarted = resolvePromise;
    });

    const server = await startLocalApiServer({
      plansDir: ws.plansDir,
      runsDir: ws.runsDir,
      profileDir: ws.profileDir,
      uiDistDir: ws.uiDistDir,
      port: 0,
      mcp: { discoveryFilePath: ws.discoveryFilePath, preferredPort: 0 },
      runner: {
        executePlan: async (options) => {
          options.onEvent?.({
            type: 'run:started',
            runId: 'ignored',
            planId: options.plan.id,
            planName: options.plan.name,
            startedAt: '2027-01-02T10:00:00.000Z',
            totalTests: 1,
          });
          markStarted?.();
          await new Promise<void>((resolvePromise) => {
            releaseRun = resolvePromise;
          });
          return {
            runId: 'ignored',
            planId: options.plan.id,
            planName: options.plan.name,
            startedAt: '2027-01-02T10:00:00.000Z',
            finishedAt: '2027-01-02T10:00:01.000Z',
            status: 'passed',
            outputDir: options.outputDir,
            tests: [],
          };
        },
        generateReport: async (options) => createStubReport(options.outputDir),
        openInteractiveSession: vi.fn(async () => ({ close: async () => undefined })),
      },
    });
    activeServers.push(server);

    const firstRunRes = await fetch(`${server.url}/api/runs`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ planId: samplePlan.id }),
    });
    expect(firstRunRes.status).toBe(201);
    const { runId } = (await firstRunRes.json()) as { runId: string };
    await startedPromise;

    // Concurrent UI run rejected with 409
    const secondRunRes = await fetch(`${server.url}/api/runs`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ planId: samplePlan.id }),
    });
    expect(secondRunRes.status).toBe(409);

    // Concurrent MCP run rejected with isError
    const mcpRunRes = await callMcpTool(server.mcpUrl, 'run_plan', { planId: samplePlan.id }, 1);
    expect(mcpRunRes.isError).toBe(true);

    // Changing reportsDir while active returns 409, but retention-only change is allowed
    const customDir = join(ws.rootDir, 'other-reports');
    const blockDirChange = await fetch(`${server.url}/api/settings`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        reportsDir: customDir,
        retention: { maxRuns: 10, maxAgeDays: 7 },
      }),
    });
    expect(blockDirChange.status).toBe(409);

    const allowRetentionChange = await fetch(`${server.url}/api/settings`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        reportsDir: ws.runsDir,
        retention: { maxRuns: 10, maxAgeDays: 7 },
      }),
    });
    expect(allowRetentionChange.status).toBe(200);

    // Late join to /api/events receives replayed run:started
    const lateAbort = new AbortController();
    const lateRes = await fetch(`${server.url}/api/events`, { signal: lateAbort.signal });
    const reader = lateRes.body?.getReader();
    expect(reader).toBeDefined();
    let raw = '';
    if (reader) {
      const deadline = Date.now() + 1500;
      const decoder = new TextDecoder();
      while (Date.now() < deadline && !raw.includes('run:started')) {
        const chunk = await reader.read();
        if (chunk.done) {
          break;
        }
        raw += decoder.decode(chunk.value, { stream: true });
      }
    }
    expect(raw).toContain('"type":"run:started"');
    expect(raw).toContain(runId);

    releaseRun?.();
    lateAbort.abort();
  });

  it('persists settings, keeps serving previous run artifacts after changing reportsDir, and supports report actions', async () => {
    const ws = await createWorkspace();
    const settingsFilePath = join(ws.rootDir, 'settings.json');
    const openedPaths: string[] = [];

    const server = await startLocalApiServer({
      plansDir: ws.plansDir,
      runsDir: ws.runsDir,
      defaultReportsDir: ws.runsDir,
      settingsFilePath,
      profileDir: ws.profileDir,
      uiDistDir: ws.uiDistDir,
      port: 0,
      openPath: async (targetPath) => {
        openedPaths.push(targetPath);
        return '';
      },
      runner: {
        executePlan: async (options) => {
          await writeFile(join(options.outputDir, 'shot.png'), 'shot-bytes', 'utf8');
          return {
            runId: 'ignored',
            planId: options.plan.id,
            planName: options.plan.name,
            startedAt: '2027-01-02T10:00:00.000Z',
            finishedAt: '2027-01-02T10:00:01.000Z',
            status: 'passed',
            outputDir: options.outputDir,
            tests: [],
          };
        },
        generateReport: async (options) => {
          await writeFile(join(options.outputDir, 'artifact.html'), '<html>report</html>', 'utf8');
          return createStubReport(options.outputDir);
        },
        openInteractiveSession: vi.fn(async () => ({ close: async () => undefined })),
      },
    });
    activeServers.push(server);

    const runRes = await fetch(`${server.url}/api/runs`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ planId: samplePlan.id }),
    });
    expect(runRes.status).toBe(201);
    const { runId } = (await runRes.json()) as { runId: string };

    // Wait for completion
    const eventsRes = await fetch(`${server.url}/api/runs/${runId}/events`);
    expect(eventsRes.status).toBe(200);
    await eventsRes.text();

    // Invalid settings rejected with 400
    const badSettings = await fetch(`${server.url}/api/settings`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        reportsDir: 'relative/path',
        retention: { maxRuns: 0, maxAgeDays: 14 },
      }),
    });
    expect(badSettings.status).toBe(400);

    // Open report & folder work
    const openReportRes = await fetch(`${server.url}/api/reports/open`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({}),
    });
    expect(openReportRes.status).toBe(200);
    expect(openedPaths.at(-1)).toBe(join(ws.runsDir, runId, 'artifact.html'));

    const openFolderRes = await fetch(`${server.url}/api/reports/open-folder`, {
      method: 'POST',
    });
    expect(openFolderRes.status).toBe(200);
    expect(openedPaths.at(-1)).toBe(ws.runsDir);

    // Traversal on open report blocked
    const badOpenRes = await fetch(`${server.url}/api/reports/open`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ runId: '../escape' }),
    });
    expect([400, 403, 404]).toContain(badOpenRes.status);

    // Change reportsDir while idle; previous run artifact still served from its own runsDir
    const newReportsDir = join(ws.rootDir, 'moved-reports');
    const updateRes = await fetch(`${server.url}/api/settings`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        reportsDir: newReportsDir,
        retention: { maxRuns: 5, maxAgeDays: 7 },
      }),
    });
    expect(updateRes.status).toBe(200);
    const updatedBody = (await updateRes.json()) as {
      reportsDir: string;
      latestReportRunId: string | null;
    };
    expect(updatedBody.reportsDir).toBe(newReportsDir);
    expect(updatedBody.latestReportRunId).toBeNull();

    const oldArtifactRes = await fetch(`${server.url}/api/artifacts/${runId}/shot.png`);
    expect(oldArtifactRes.status).toBe(200);
    expect(await oldArtifactRes.text()).toBe('shot-bytes');

    // Switch back and cleanup removes managed run
    await fetch(`${server.url}/api/settings`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        reportsDir: ws.runsDir,
        retention: { maxRuns: 5, maxAgeDays: 7 },
      }),
    });
    const cleanupRes = await fetch(`${server.url}/api/reports/cleanup`, {
      method: 'POST',
    });
    expect(cleanupRes.status).toBe(200);
    const cleanupBody = (await cleanupRes.json()) as {
      ok: boolean;
      deletedCount: number;
      keptActiveCount: number;
      latestReportRunId: string | null;
    };
    expect(cleanupBody.ok).toBe(true);
    expect(cleanupBody.deletedCount).toBe(1);
    expect(cleanupBody.keptActiveCount).toBe(0);
    expect(cleanupBody.latestReportRunId).toBeNull();
  });

  it('does not deadlock hasActiveRun when mkdir fails, serializes simultaneous POST /api/runs, and handles trailing slash for MCP runs', async () => {
    const ws = await createWorkspace();
    const badRunsDir = join(ws.rootDir, 'will-become-file');

    const badServer = await startLocalApiServer({
      plansDir: ws.plansDir,
      runsDir: badRunsDir,
      profileDir: ws.profileDir,
      uiDistDir: ws.uiDistDir,
      port: 0,
      runner: {
        executePlan: async (options) => ({
          runId: 'ignored',
          planId: options.plan.id,
          planName: options.plan.name,
          startedAt: '2027-01-02T10:00:00.000Z',
          finishedAt: '2027-01-02T10:00:01.000Z',
          status: 'passed',
          outputDir: options.outputDir,
          tests: [],
        }),
        generateReport: async (options) => createStubReport(options.outputDir),
        openInteractiveSession: vi.fn(async () => ({ close: async () => undefined })),
      },
    });
    activeServers.push(badServer);

    // Replace runsDir with a regular file after boot so mkdir/writeRunMarker fails in POST /api/runs
    await writeFile(badRunsDir, 'file', 'utf8');

    const failedStart = await fetch(`${badServer.url}/api/runs`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ planId: samplePlan.id }),
    });
    expect(failedStart.status).toBe(500);

    // Must not deadlock future calls into 409
    const secondAttempt = await fetch(`${badServer.url}/api/runs`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ planId: samplePlan.id }),
    });
    expect(secondAttempt.status).toBe(500);

    // Trailing slash on reportsDir + simultaneous POST /api/runs serialization + orphan MCP dir check
    const trailingSlashDir = `${ws.runsDir}/`;
    let releaseRun: (() => void) | null = null;
    const server = await startLocalApiServer({
      plansDir: ws.plansDir,
      runsDir: trailingSlashDir,
      defaultReportsDir: trailingSlashDir,
      profileDir: ws.profileDir,
      uiDistDir: ws.uiDistDir,
      port: 0,
      mcp: { discoveryFilePath: ws.discoveryFilePath, preferredPort: 0 },
      runner: {
        executePlan: async (options) => {
          await new Promise<void>((resolvePromise) => {
            releaseRun = resolvePromise;
          });
          return {
            runId: 'ignored',
            planId: options.plan.id,
            planName: options.plan.name,
            startedAt: '2027-01-02T10:00:00.000Z',
            finishedAt: '2027-01-02T10:00:01.000Z',
            status: 'passed',
            outputDir: options.outputDir,
            tests: [],
          };
        },
        generateReport: async (options) => {
          await writeFile(join(options.outputDir, 'artifact.html'), '<html>ok</html>', 'utf8');
          return createStubReport(options.outputDir);
        },
        openInteractiveSession: vi.fn(async () => ({ close: async () => undefined })),
      },
    });
    activeServers.push(server);

    const [resA, resB] = await Promise.all([
      fetch(`${server.url}/api/runs`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ planId: samplePlan.id }),
      }),
      fetch(`${server.url}/api/runs`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ planId: samplePlan.id }),
      }),
    ]);
    const statuses = [resA.status, resB.status].toSorted();
    expect(statuses).toEqual([201, 409]);

    const acceptedRes = resA.status === 201 ? resA : resB;
    const { runId: activeId } = (await acceptedRes.json()) as { runId: string };

    // Concurrent MCP run must be rejected and leave NO orphan run dir
    const rejectedMcp = await callMcpTool(server.mcpUrl, 'run_plan', { planId: samplePlan.id }, 1);
    expect(rejectedMcp.isError).toBe(true);

    const { readdir } = await import('node:fs/promises');
    const dirsWhileActive = (await readdir(ws.runsDir)).filter((name) => name.startsWith('run-'));
    expect(dirsWhileActive).toEqual([activeId]);

    releaseRun?.();
    const waitRes = await fetch(`${server.url}/api/runs/${activeId}/events`);
    await waitRes.text();

    // Now run via MCP and verify latestReportRunId is updated despite trailing slash
    const mcpPromise = callMcpTool(server.mcpUrl, 'run_plan', { planId: samplePlan.id }, 2);
    await new Promise((r) => setTimeout(r, 30));
    releaseRun?.();
    const mcpDone = await mcpPromise;
    expect(mcpDone.isError).toBe(false);
    const mcpRunId = (JSON.parse(mcpDone.text) as { runId: string }).runId;

    const settingsRes = await fetch(`${server.url}/api/settings`);
    const settingsBody = (await settingsRes.json()) as { latestReportRunId: string | null };
    expect(settingsBody.latestReportRunId).toBe(mcpRunId);
  });
});

const rawGet = (
  baseUrl: string,
  rawPath: string,
): Promise<{ status: number; contentType: string; body: string }> =>
  new Promise((resolvePromise, rejectPromise) => {
    const parsed = new URL(baseUrl);
    const req = httpRequest(
      {
        hostname: parsed.hostname,
        port: parsed.port,
        path: rawPath,
        method: 'GET',
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => {
          chunks.push(chunk);
        });
        res.on('end', () => {
          resolvePromise({
            status: res.statusCode ?? 0,
            contentType: String(res.headers['content-type'] ?? ''),
            body: Buffer.concat(chunks).toString('utf8'),
          });
        });
      },
    );
    req.on('error', rejectPromise);
    req.end();
  });

describe('GET /api/artifacts/:runId/tests/:testId/agent-summary.md', () => {
  it('serves per-test markdown for failed and passed tests, supports HEAD, and persists run-report.json', async () => {
    const ws = await createWorkspace();
    const twoTestPlan: TestPlan = {
      schemaVersion: 1,
      id: 'plan-dos-tests',
      name: 'Auditoría de dos pruebas',
      baseUrl: 'https://example.com/app',
      locale: 'es',
      tests: [
        {
          id: 'test-failed',
          name: 'Formulario de contacto',
          steps: [
            {
              id: 'step-form',
              type: 'navigate',
              label: 'Abrir formulario',
              url: 'https://example.com/app/contacto',
              captureScreenshots: true,
            },
          ],
        },
        {
          id: 'test-passed',
          name: 'Página de ayuda',
          steps: [
            {
              id: 'step-help',
              type: 'navigate',
              label: 'Abrir ayuda',
              url: 'https://example.com/app/ayuda',
              captureScreenshots: true,
            },
          ],
        },
      ],
    };
    await writeFile(
      join(ws.plansDir, `${twoTestPlan.id}.json`),
      JSON.stringify(twoTestPlan),
      'utf8',
    );

    let capturedOutputDir = '';
    const server = await startLocalApiServer({
      plansDir: ws.plansDir,
      runsDir: ws.runsDir,
      profileDir: ws.profileDir,
      uiDistDir: ws.uiDistDir,
      port: 0,
      runner: {
        executePlan: async (options) => {
          capturedOutputDir = options.outputDir;
          const result: TestRunResult = {
            runId: 'core-two-tests',
            planId: options.plan.id,
            planName: options.plan.name,
            startedAt: '2027-01-02T10:00:00.000Z',
            finishedAt: '2027-01-02T10:00:01.200Z',
            status: 'failed',
            outputDir: options.outputDir,
            tests: [
              {
                testId: 'test-failed',
                name: 'Formulario de contacto',
                status: 'failed',
                durationMs: 700,
                steps: [
                  {
                    stepId: 'step-form',
                    label: 'Abrir formulario',
                    status: 'failed',
                    durationMs: 700,
                    violations: [
                      {
                        id: 'color-contrast',
                        impact: 'serious',
                        help: 'Los elementos deben tener suficiente contraste de color',
                        description: 'El contraste del botón enviar es insuficiente.',
                        helpUrl: 'https://example.com/rules/color-contrast',
                        wcagTags: ['wcag2aa', 'wcag143'],
                        selector: 'button.submit',
                      },
                    ],
                  },
                ],
              },
              {
                testId: 'test-passed',
                name: 'Página de ayuda',
                status: 'passed',
                durationMs: 500,
                steps: [
                  {
                    stepId: 'step-help',
                    label: 'Abrir ayuda',
                    status: 'passed',
                    durationMs: 500,
                    violations: [],
                  },
                ],
              },
            ],
          };
          options.onEvent?.({
            type: 'run:finished',
            runId: result.runId,
            result,
          });
          return result;
        },
        generateReport: async (options) => createStubReport(options.outputDir),
        openInteractiveSession: vi.fn(async () => ({ close: async () => undefined })),
      },
    });
    activeServers.push(server);

    const startRes = await fetch(`${server.url}/api/runs`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ planId: twoTestPlan.id, sessionMode: 'ephemeral' }),
    });
    expect(startRes.status).toBe(201);
    const { runId } = (await startRes.json()) as { runId: string };

    // Wait for run completion
    const eventsRes = await fetch(`${server.url}/api/runs/${runId}/events`);
    await eventsRes.text();

    // Verify run-report.json persisted in outputDir
    const persistedRaw = await readFile(join(capturedOutputDir, 'run-report.json'), 'utf8');
    const persisted = JSON.parse(persistedRaw) as {
      run: TestRunResult;
      baseUrl?: string;
      report: GeneratedReport;
    };
    expect(persisted.baseUrl).toBe('https://example.com/app');
    expect(persisted.run.tests).toHaveLength(2);
    expect(persisted.report.htmlPath).toContain('artifact.html');

    // Failed test markdown
    const failedRes = await fetch(
      `${server.url}/api/artifacts/${runId}/tests/test-failed/agent-summary.md`,
    );
    expect(failedRes.status).toBe(200);
    expect(failedRes.headers.get('content-type')).toBe('text/markdown; charset=utf-8');
    expect(failedRes.headers.get('x-content-type-options')).toBe('nosniff');
    const failedMd = await failedRes.text();
    expect(failedMd).toContain('test-failed');
    expect(failedMd).toContain('https://example.com/app');
    expect(failedMd).toContain('color-contrast');
    expect(failedMd).not.toContain('test-passed');
    expect(failedMd).not.toContain('Página de ayuda');

    // Passed test markdown
    const passedRes = await fetch(
      `${server.url}/api/artifacts/${runId}/tests/test-passed/agent-summary.md`,
    );
    expect(passedRes.status).toBe(200);
    expect(passedRes.headers.get('content-type')).toBe('text/markdown; charset=utf-8');
    const passedMd = await passedRes.text();
    expect(passedMd).toContain('test-passed');
    expect(passedMd).toContain('https://example.com/app');
    expect(passedMd).not.toContain('color-contrast');
    expect(passedMd).not.toContain('test-failed');

    // HEAD request returns 200 with empty body
    const headRes = await fetch(
      `${server.url}/api/artifacts/${runId}/tests/test-failed/agent-summary.md`,
      { method: 'HEAD' },
    );
    expect(headRes.status).toBe(200);
    expect(headRes.headers.get('content-type')).toBe('text/markdown; charset=utf-8');
    expect(await headRes.text()).toBe('');
  });

  it('serves per-test markdown from legacy disk run-report.json after restart without baseUrl line', async () => {
    const ws = await createWorkspace();
    const runId = 'run-1700000000001-deadbeef';
    const runDir = join(ws.runsDir, runId);
    await mkdir(runDir, { recursive: true });

    const legacyReport = {
      run: {
        runId,
        planId: 'plan-legacy',
        planName: 'Plan heredado',
        startedAt: '2027-01-01T08:00:00.000Z',
        finishedAt: '2027-01-01T08:00:01.000Z',
        status: 'passed',
        outputDir: runDir,
        tests: [
          {
            testId: 'test-legacy-1',
            name: 'Inicio heredado',
            status: 'passed',
            durationMs: 300,
            steps: [
              {
                stepId: 'step-1',
                label: 'Abrir inicio',
                status: 'passed',
                durationMs: 300,
                violations: [],
              },
            ],
          },
        ],
      },
      report: {
        htmlPath: join(runDir, 'artifact.html'),
        markdownPath: join(runDir, 'artifact.md'),
        videoAttachments: [],
        warnings: [],
      },
    };
    await writeFile(join(runDir, 'run-report.json'), JSON.stringify(legacyReport), 'utf8');

    const server = await startLocalApiServer({
      plansDir: ws.plansDir,
      runsDir: ws.runsDir,
      profileDir: ws.profileDir,
      uiDistDir: ws.uiDistDir,
      port: 0,
    });
    activeServers.push(server);

    const res = await fetch(
      `${server.url}/api/artifacts/${runId}/tests/test-legacy-1/agent-summary.md`,
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('text/markdown; charset=utf-8');
    const markdown = await res.text();
    expect(markdown).toContain('test-legacy-1');
    expect(markdown).toContain('Plan heredado');
    expect(markdown).not.toContain('URL base');
  });

  it('returns 404 JSON for missing testId or missing runId', async () => {
    const ws = await createWorkspace();
    const runId = 'run-1700000000002-abcdef12';
    const runDir = join(ws.runsDir, runId);
    await mkdir(runDir, { recursive: true });
    await writeFile(
      join(runDir, 'run-report.json'),
      JSON.stringify({
        run: {
          runId,
          planId: 'plan-1',
          planName: 'Plan 1',
          startedAt: '2027-01-01T08:00:00.000Z',
          status: 'passed',
          outputDir: runDir,
          tests: [
            {
              testId: 'existing-test',
              name: 'Existente',
              status: 'passed',
              durationMs: 100,
              steps: [],
            },
          ],
        },
        report: {},
      }),
      'utf8',
    );

    const server = await startLocalApiServer({
      plansDir: ws.plansDir,
      runsDir: ws.runsDir,
      profileDir: ws.profileDir,
      uiDistDir: ws.uiDistDir,
      port: 0,
    });
    activeServers.push(server);

    const missingTestRes = await fetch(
      `${server.url}/api/artifacts/${runId}/tests/does-not-exist/agent-summary.md`,
    );
    expect(missingTestRes.status).toBe(404);
    expect(missingTestRes.headers.get('content-type')).toContain('application/json');

    const missingRunRes = await fetch(
      `${server.url}/api/artifacts/run-missing/tests/existing-test/agent-summary.md`,
    );
    expect(missingRunRes.status).toBe(404);
    expect(missingRunRes.headers.get('content-type')).toContain('application/json');
  });

  it('returns 400 JSON for path traversal segments in runId or testId', async () => {
    const ws = await createWorkspace();
    const server = await startLocalApiServer({
      plansDir: ws.plansDir,
      runsDir: ws.runsDir,
      profileDir: ws.profileDir,
      uiDistDir: ws.uiDistDir,
      port: 0,
    });
    activeServers.push(server);

    const traversalPaths = [
      '/api/artifacts/../tests/test-1/agent-summary.md',
      '/api/artifacts/run-1/tests/../agent-summary.md',
      '/api/artifacts/%2e%2e/tests/test-1/agent-summary.md',
      '/api/artifacts/run-1/tests/%2e%2e/agent-summary.md',
      '/api/artifacts/a%2fb/tests/test-1/agent-summary.md',
      '/api/artifacts/run-1/tests/a%2fb/agent-summary.md',
      '/api/artifacts/a%5cb/tests/test-1/agent-summary.md',
      '/api/artifacts/run-1/tests/a%5cb/agent-summary.md',
    ];

    for (const rawPath of traversalPaths) {
      const res = await rawGet(server.url, rawPath);
      expect(res.status, `expected 400 for ${rawPath}`).toBe(400);
      expect(res.contentType).toContain('application/json');
      const body = JSON.parse(res.body) as { message: string };
      expect(body.message).toBe('Ruta de artefacto inválida.');
    }
  });

  it('returns 404 JSON (never 500) for corrupt run-report.json', async () => {
    const ws = await createWorkspace();
    const invalidJsonRunId = 'run-1700000000003-11111111';
    const invalidJsonDir = join(ws.runsDir, invalidJsonRunId);
    await mkdir(invalidJsonDir, { recursive: true });
    await writeFile(join(invalidJsonDir, 'run-report.json'), '{not-valid-json', 'utf8');

    const missingTestsRunId = 'run-1700000000004-22222222';
    const missingTestsDir = join(ws.runsDir, missingTestsRunId);
    await mkdir(missingTestsDir, { recursive: true });
    await writeFile(
      join(missingTestsDir, 'run-report.json'),
      JSON.stringify({
        run: {
          runId: missingTestsRunId,
          planId: 'plan-1',
          planName: 'Plan 1',
          startedAt: '2027-01-01T08:00:00.000Z',
        },
        report: {},
      }),
      'utf8',
    );

    const server = await startLocalApiServer({
      plansDir: ws.plansDir,
      runsDir: ws.runsDir,
      profileDir: ws.profileDir,
      uiDistDir: ws.uiDistDir,
      port: 0,
    });
    activeServers.push(server);

    const invalidJsonRes = await fetch(
      `${server.url}/api/artifacts/${invalidJsonRunId}/tests/test-1/agent-summary.md`,
    );
    expect(invalidJsonRes.status).toBe(404);
    expect(invalidJsonRes.headers.get('content-type')).toContain('application/json');

    const missingTestsRes = await fetch(
      `${server.url}/api/artifacts/${missingTestsRunId}/tests/test-1/agent-summary.md`,
    );
    expect(missingTestsRes.status).toBe(404);
    expect(missingTestsRes.headers.get('content-type')).toContain('application/json');
  });
});
