import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { IncomingMessage, Server, ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import type { RunnerEvent, TestPlan } from '@allyme/contracts';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { executePlan } from './index.ts';

const execFileAsync = promisify(execFile);

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const VIOLATION_PAGE_HTML = `<!doctype html>
<html lang="es">
  <head>
    <meta charset="utf-8" />
    <title>Fixture con fallos WCAG</title>
    <style>
      body { font-family: sans-serif; padding: 24px; }
      #reveal-btn { width: 48px; height: 48px; background: #2563eb; border: none; }
      #missing-alt { display: none; width: 120px; height: 80px; margin-top: 16px; }
      #missing-alt.visible { display: block; }
    </style>
  </head>
  <body>
    <main>
      <h1>Página de prueba</h1>
      <button id="reveal-btn" type="button"></button>
      <img
        id="missing-alt"
        src="data:image/svg+xml;utf8,%3Csvg%20xmlns%3D'http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg'%20width%3D'120'%20height%3D'80'%3E%3Crect%20width%3D'120'%20height%3D'80'%20fill%3D'%2316a34a'%2F%3E%3C%2Fsvg%3E"
      />
    </main>
    <script>
      document.getElementById('reveal-btn').addEventListener('click', () => {
        document.getElementById('missing-alt').classList.add('visible');
      });
    </script>
  </body>
</html>`;

const ACCESSIBLE_PAGE_HTML = `<!doctype html>
<html lang="es">
  <head>
    <meta charset="utf-8" />
    <title>Fixture accesible</title>
    <style>
      body { font-family: sans-serif; padding: 24px; color: #111827; background: #ffffff; }
    </style>
  </head>
  <body>
    <main>
      <h1>Formulario accesible</h1>
      <label for="search-input">Buscar</label>
      <input id="search-input" type="text" />
      <p id="status" hidden>Búsqueda enviada</p>
    </main>
    <script>
      document.getElementById('search-input').addEventListener('keydown', (event) => {
        if (event.key === 'Enter') {
          document.getElementById('status').hidden = false;
        }
      });
    </script>
  </body>
</html>`;

const SLOW_PAGE_HTML = `<!doctype html>
<html lang="es">
  <head>
    <meta charset="utf-8" />
    <title>Fixture lenta</title>
  </head>
  <body>
    <main>
      <h1>Página de espera</h1>
      <p id="initial">Listo</p>
    </main>
  </body>
</html>`;

function handleRequest(req: IncomingMessage, res: ServerResponse): void {
  const url = new URL(req.url ?? '/', 'http://127.0.0.1');

  if (url.pathname === '/violations') {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end(VIOLATION_PAGE_HTML);
    return;
  }

  if (url.pathname === '/accessible') {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end(ACCESSIBLE_PAGE_HTML);
    return;
  }

  if (url.pathname === '/slow-render') {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end(SLOW_PAGE_HTML);
    return;
  }

  if (url.pathname === '/error-500') {
    res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('Internal Server Error');
    return;
  }

  if (url.pathname === '/hang') {
    const timer = setTimeout(() => {
      if (!res.writableEnded) {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
        res.end(ACCESSIBLE_PAGE_HTML);
      }
    }, 5000);
    req.on('close', () => {
      clearTimeout(timer);
    });
    return;
  }

  if (url.pathname === '/set-cookie') {
    res.writeHead(200, {
      'content-type': 'text/html; charset=utf-8',
      'set-cookie': 'allyme_session=persist123; Path=/; Max-Age=3600',
    });
    res.end(
      '<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Cookie establecida</title></head><body><main><h1>Cookie guardada</h1></main></body></html>',
    );
    return;
  }

  if (url.pathname === '/check-cookie') {
    const cookieHeader = req.headers.cookie ?? '';
    const hasCookie = cookieHeader.includes('allyme_session=persist123');
    const body = hasCookie
      ? '<p data-testid="cookie-ok">Sesión activa</p>'
      : '<p data-testid="cookie-missing">Sin sesión</p>';
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end(
      `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Verificar cookie</title></head><body><main><h1>Estado de sesión</h1>${body}</main></body></html>`,
    );
    return;
  }

  res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
  res.end('Not found');
}

async function startFixtureServer(): Promise<{ server: Server; baseUrl: string }> {
  const server = createServer(handleRequest);
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address() as AddressInfo;
  return { server, baseUrl: `http://127.0.0.1:${address.port}` };
}

async function getClosedPortUrl(): Promise<string> {
  const tempServer = createServer();
  await new Promise<void>((resolve) => {
    tempServer.listen(0, '127.0.0.1', resolve);
  });
  const { port } = tempServer.address() as AddressInfo;
  await new Promise<void>((resolve, reject) => {
    tempServer.close((err) => (err ? reject(err) : resolve()));
  });
  return `http://127.0.0.1:${port}`;
}

async function listChromiumPids(profileMarker?: string): Promise<string[]> {
  if (process.platform === 'win32') {
    return [];
  }
  try {
    const { stdout } = await execFileAsync('ps', ['-eo', 'pid=,args=']);
    return stdout
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => {
        if (!line) return false;
        const isChromium = line.includes('chromium') || line.includes('chrome-headless-shell');
        if (!isChromium) return false;
        return profileMarker ? line.includes(profileMarker) : false;
      })
      .map((line) => line.split(/\s+/)[0] ?? '');
  } catch {
    return [];
  }
}

async function assertValidPng(filePath: string): Promise<Buffer> {
  const buffer = await readFile(filePath);
  expect(buffer.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE)).toBe(true);
  return buffer;
}

describe('executePlan', () => {
  let server: Server;
  let baseUrl: string;
  const tempDirs: string[] = [];

  beforeAll(async () => {
    const fixture = await startFixtureServer();
    server = fixture.server;
    baseUrl = fixture.baseUrl;
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  });

  afterEach(async () => {
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop();
      if (dir) {
        await rm(dir, { recursive: true, force: true });
      }
    }
  });

  async function createTempDir(prefix: string): Promise<string> {
    const dir = await mkdtemp(join(tmpdir(), prefix));
    tempDirs.push(dir);
    return dir;
  }

  it('detecta violaciones WCAG en español, guarda PNG antes/después anotados, graba vídeo y emite eventos', async () => {
    const outputDir = await createTempDir('allyme-runner-violations-');
    const events: RunnerEvent[] = [];

    const plan: TestPlan = {
      schemaVersion: 1,
      id: 'plan-violations',
      name: 'Auditoría con fallos',
      baseUrl,
      locale: 'es',
      tests: [
        {
          id: 'test-violations',
          name: 'Botón sin nombre e imagen sin alt',
          steps: [
            { id: 's1', type: 'navigate', label: 'Abrir fixture', url: '/violations' },
            { id: 's2', type: 'click', label: 'Mostrar imagen', selector: '#reveal-btn' },
            { id: 's3', type: 'axeCheck', label: 'Comprobar accesibilidad' },
          ],
        },
      ],
    };

    const result = await executePlan({
      plan,
      outputDir,
      session: { mode: 'ephemeral', locale: 'es' },
      onEvent: (event) => {
        events.push(event);
      },
    });

    expect(result.status).toBe('failed');
    expect(result.tests).toHaveLength(1);

    const testResult = result.tests[0];
    expect(testResult).toBeDefined();
    expect(testResult?.status).toBe('failed');
    expect(testResult?.steps).toHaveLength(3);

    const axeStep = testResult?.steps[2];
    expect(axeStep?.status).toBe('failed');
    expect(axeStep?.errorMessage).toBeDefined();
    expect(axeStep?.violations.length).toBeGreaterThanOrEqual(2);

    const violationIds = axeStep?.violations.map((v) => v.id) ?? [];
    expect(violationIds).toContain('button-name');
    expect(violationIds).toContain('image-alt');

    const imgViolation = axeStep?.violations.find((v) => v.id === 'image-alt');
    expect(imgViolation?.help).toMatch(/alternativo|imagen|alt/i);
    expect(imgViolation?.description).not.toMatch(/^Ensures /);
    expect(imgViolation?.boundingBox).toBeDefined();
    expect(imgViolation?.boundingBox?.width ?? 0).toBeGreaterThan(0);
    expect(imgViolation?.boundingBox?.height ?? 0).toBeGreaterThan(0);

    expect(axeStep?.beforeScreenshotPath).toBeDefined();
    expect(axeStep?.afterScreenshotPath).toBeDefined();
    const beforePng = await assertValidPng(axeStep?.beforeScreenshotPath ?? '');
    const afterPng = await assertValidPng(axeStep?.afterScreenshotPath ?? '');
    expect(afterPng.equals(beforePng)).toBe(false);

    expect(testResult?.videoPath).toBeDefined();
    expect(testResult?.videoPath?.endsWith('.webm')).toBe(true);
    const videoStat = await stat(testResult?.videoPath ?? '');
    expect(videoStat.size).toBeGreaterThan(0);

    const eventTypes = events.map((event) => event.type);
    expect(eventTypes).toEqual([
      'run:started',
      'test:started',
      'step:finished',
      'step:finished',
      'step:finished',
      'test:finished',
      'run:finished',
    ]);
  });

  it('aprueba una página accesible con fill, press, waitFor y axeCheck', async () => {
    const outputDir = await createTempDir('allyme-runner-pass-');

    const plan: TestPlan = {
      schemaVersion: 1,
      id: 'plan-accessible',
      name: 'Página accesible',
      baseUrl,
      locale: 'es',
      tests: [
        {
          id: 'test-pass',
          name: 'Formulario completo',
          steps: [
            { id: 's1', type: 'navigate', label: 'Abrir formulario', url: '/accessible' },
            {
              id: 's2',
              type: 'fill',
              label: 'Escribir consulta',
              selector: '#search-input',
              value: 'accesibilidad',
            },
            {
              id: 's3',
              type: 'press',
              label: 'Enviar con Enter',
              selector: '#search-input',
              key: 'Enter',
            },
            {
              id: 's4',
              type: 'waitFor',
              label: 'Esperar confirmación',
              selector: '#status',
              state: 'visible',
            },
            { id: 's5', type: 'axeCheck', label: 'Auditar accesibilidad' },
          ],
        },
      ],
    };

    const result = await executePlan({
      plan,
      outputDir,
      session: { mode: 'ephemeral', locale: 'es' },
    });

    expect(result.status).toBe('passed');
    expect(result.tests[0]?.status).toBe('passed');
    expect(result.tests[0]?.steps[4]?.violations).toEqual([]);
    expect(result.tests[0]?.videoPath?.endsWith('.webm')).toBe(true);
  });

  it('falla con mensaje en español ante puerto cerrado sin dejar procesos Chromium huérfanos', async () => {
    const outputDir = await createTempDir('allyme-runner-closed-');
    const profileDir = await createTempDir('allyme-profile-closed-');
    const closedUrl = await getClosedPortUrl();

    const plan: TestPlan = {
      schemaVersion: 1,
      id: 'plan-closed',
      name: 'Puerto cerrado',
      baseUrl: closedUrl,
      locale: 'es',
      tests: [
        {
          id: 'test-closed',
          name: 'Navegar a puerto cerrado',
          steps: [{ id: 's1', type: 'navigate', label: 'Abrir URL caída', url: '/' }],
        },
      ],
    };

    const result = await executePlan({
      plan,
      outputDir,
      session: { mode: 'persistent', profileDir, locale: 'es' },
      stepTimeoutMs: 2000,
    });

    expect(result.status).toBe('failed');
    expect(result.tests[0]?.status).toBe('failed');
    expect(result.tests[0]?.steps[0]?.status).toBe('failed');
    expect(result.tests[0]?.steps[0]?.errorMessage).toMatch(/conectar|navegar|error/i);

    const leaked = await listChromiumPids(profileDir);
    expect(leaked).toEqual([]);
  });

  it('falla con mensaje en español ante respuesta HTTP 500 sin dejar procesos Chromium huérfanos', async () => {
    const outputDir = await createTempDir('allyme-runner-500-');
    const profileDir = await createTempDir('allyme-profile-500-');

    const plan: TestPlan = {
      schemaVersion: 1,
      id: 'plan-500',
      name: 'Error HTTP 500',
      baseUrl,
      locale: 'es',
      tests: [
        {
          id: 'test-500',
          name: 'Navegar a endpoint 500',
          steps: [{ id: 's1', type: 'navigate', label: 'Abrir ruta con error', url: '/error-500' }],
        },
      ],
    };

    const result = await executePlan({
      plan,
      outputDir,
      session: { mode: 'persistent', profileDir, locale: 'es' },
    });

    expect(result.status).toBe('failed');
    expect(result.tests[0]?.status).toBe('failed');
    expect(result.tests[0]?.steps[0]?.status).toBe('failed');
    expect(result.tests[0]?.steps[0]?.errorMessage).toContain('500');

    const leaked = await listChromiumPids(profileDir);
    expect(leaked).toEqual([]);
  });

  it('falla con mensaje en español al superar stepTimeoutMs sin dejar procesos Chromium huérfanos', async () => {
    const outputDir = await createTempDir('allyme-runner-timeout-');
    const profileDir = await createTempDir('allyme-profile-timeout-');

    const plan: TestPlan = {
      schemaVersion: 1,
      id: 'plan-timeout',
      name: 'Timeout de navegación',
      baseUrl,
      locale: 'es',
      tests: [
        {
          id: 'test-timeout',
          name: 'Navegar a ruta lenta',
          steps: [{ id: 's1', type: 'navigate', label: 'Abrir ruta lenta', url: '/hang' }],
        },
      ],
    };

    const result = await executePlan({
      plan,
      outputDir,
      session: { mode: 'persistent', profileDir, locale: 'es' },
      stepTimeoutMs: 500,
    });

    expect(result.status).toBe('failed');
    expect(result.tests[0]?.status).toBe('failed');
    expect(result.tests[0]?.steps[0]?.status).toBe('failed');
    expect(result.tests[0]?.steps[0]?.errorMessage).toMatch(/tiempo de espera|timeout/i);

    const leaked = await listChromiumPids(profileDir);
    expect(leaked).toEqual([]);
  });

  it('cancela mid-run vía AbortSignal en menos de 2000 ms y preserva artefactos previos', async () => {
    const outputDir = await createTempDir('allyme-runner-abort-');
    const profileDir = await createTempDir('allyme-profile-abort-');
    const controller = new AbortController();
    const events: RunnerEvent[] = [];
    let abortStartedAt = 0;

    const plan: TestPlan = {
      schemaVersion: 1,
      id: 'plan-abort',
      name: 'Cancelación en curso',
      baseUrl,
      locale: 'es',
      tests: [
        {
          id: 'test-abort',
          name: 'Paso largo cancelable',
          steps: [
            { id: 's1', type: 'navigate', label: 'Abrir página', url: '/slow-render' },
            {
              id: 's2',
              type: 'waitFor',
              label: 'Esperar elemento inexistente',
              selector: '#never-appears',
              state: 'visible',
              timeoutMs: 15000,
            },
          ],
        },
      ],
    };

    const result = await executePlan({
      plan,
      outputDir,
      session: { mode: 'persistent', profileDir, locale: 'es' },
      signal: controller.signal,
      stepTimeoutMs: 15000,
      onEvent: (event) => {
        events.push(event);
        if (event.type === 'step:finished' && event.step.stepId === 's1') {
          setTimeout(() => {
            abortStartedAt = Date.now();
            controller.abort();
          }, 100);
        }
      },
    });

    const elapsedSinceAbortMs = Date.now() - abortStartedAt;

    expect(abortStartedAt).toBeGreaterThan(0);
    expect(elapsedSinceAbortMs).toBeLessThan(2000);
    expect(result.status).toBe('stopped');
    expect(result.tests[0]?.status).toBe('stopped');

    const firstStep = result.tests[0]?.steps[0];
    expect(firstStep?.status).toBe('passed');
    expect(firstStep?.afterScreenshotPath).toBeDefined();
    await assertValidPng(firstStep?.afterScreenshotPath ?? '');

    const finishedEvent = events.find((event) => event.type === 'run:finished');
    expect(finishedEvent?.type).toBe('run:finished');
    if (finishedEvent?.type === 'run:finished') {
      expect(finishedEvent.result.status).toBe('stopped');
    }

    const leaked = await listChromiumPids(profileDir);
    expect(leaked).toEqual([]);
  });

  it('conserva cookies entre ejecuciones en modo persistent', async () => {
    const profileDir = await createTempDir('allyme-profile-persist-');
    const firstOutputDir = await createTempDir('allyme-runner-persist-1-');
    const secondOutputDir = await createTempDir('allyme-runner-persist-2-');

    const setCookiePlan: TestPlan = {
      schemaVersion: 1,
      id: 'plan-cookie-set',
      name: 'Guardar cookie',
      baseUrl,
      locale: 'es',
      tests: [
        {
          id: 'test-set',
          name: 'Establecer sesión',
          steps: [{ id: 's1', type: 'navigate', label: 'Guardar cookie', url: '/set-cookie' }],
        },
      ],
    };

    const firstResult = await executePlan({
      plan: setCookiePlan,
      outputDir: firstOutputDir,
      session: { mode: 'persistent', profileDir, locale: 'es' },
    });
    expect(firstResult.status).toBe('passed');

    const checkCookiePlan: TestPlan = {
      schemaVersion: 1,
      id: 'plan-cookie-check',
      name: 'Verificar cookie',
      baseUrl,
      locale: 'es',
      tests: [
        {
          id: 'test-check',
          name: 'Comprobar sesión persistida',
          steps: [
            { id: 's1', type: 'navigate', label: 'Consultar cookie', url: '/check-cookie' },
            {
              id: 's2',
              type: 'waitFor',
              label: 'Confirmar sesión activa',
              selector: '[data-testid="cookie-ok"]',
              state: 'visible',
            },
          ],
        },
      ],
    };

    const secondResult = await executePlan({
      plan: checkCookiePlan,
      outputDir: secondOutputDir,
      session: { mode: 'persistent', profileDir, locale: 'es' },
    });
    expect(secondResult.status).toBe('passed');
  });

  it('filtra la ejecución cuando se especifica testIds', async () => {
    const outputDir = await createTempDir('allyme-runner-filter-');
    const events: RunnerEvent[] = [];

    const plan: TestPlan = {
      schemaVersion: 1,
      id: 'plan-filter',
      name: 'Filtro por testIds',
      baseUrl,
      locale: 'es',
      tests: [
        {
          id: 'test-1',
          name: 'No debería ejecutarse',
          steps: [{ id: 's1', type: 'navigate', label: 'Error 500', url: '/error-500' }],
        },
        {
          id: 'test-2',
          name: 'Sí debería ejecutarse',
          steps: [{ id: 's1', type: 'navigate', label: 'Accesible', url: '/accessible' }],
        },
      ],
    };

    const result = await executePlan({
      plan,
      testIds: ['test-2'],
      outputDir,
      session: { mode: 'ephemeral', locale: 'es' },
      onEvent: (event) => {
        events.push(event);
      },
    });

    expect(result.status).toBe('passed');
    expect(result.tests).toHaveLength(1);
    expect(result.tests[0]?.testId).toBe('test-2');

    const startedEvent = events.find((event) => event.type === 'run:started');
    expect(startedEvent?.type).toBe('run:started');
    if (startedEvent?.type === 'run:started') {
      expect(startedEvent.totalTests).toBe(1);
    }
  });
});
