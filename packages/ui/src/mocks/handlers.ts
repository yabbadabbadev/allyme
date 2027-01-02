import { HttpResponse, http } from 'msw';
import type { HttpHandler } from 'msw';
import type {
  RunnerEvent,
  ServerEvent,
  StepArtifact,
  TestCaseResult,
  TestPlan,
  TestRunResult,
} from '@allyme/contracts';
import type { AppSettingsPayload } from '@/api/runnerClient.ts';

export interface PlansResponse {
  plans: TestPlan[];
  mcpUrl: string;
  sessionMode: 'ephemeral' | 'persistent';
}

export const defaultMcpUrl = 'http://127.0.0.1:4317/mcp';

export const defaultSettings: AppSettingsPayload = {
  reportsDir: '/tmp/allyme-reports',
  defaultReportsDir: '/tmp/allyme-reports',
  retention: { maxRuns: 20, maxAgeDays: 14 },
  latestReportRunId: null,
};

export const defaultPlans: TestPlan[] = [
  {
    schemaVersion: 1,
    id: 'plan-portada',
    name: 'Auditoría de portada y contacto',
    baseUrl: 'https://example.com',
    locale: 'es',
    tests: [
      {
        id: 'test-portada-contraste',
        name: 'Contraste y navegación en portada',
        description: 'Comprueba enlaces principales, contraste WCAG y acceso por teclado.',
        steps: [
          {
            id: 'step-nav-home',
            type: 'navigate',
            label: 'Abrir portada principal',
            url: 'https://example.com/',
            captureScreenshots: true,
          },
          {
            id: 'step-axe-home',
            type: 'axeCheck',
            label: 'Auditar accesibilidad de la portada',
            tags: ['wcag2a', 'wcag2aa', 'wcag21aa'],
            captureScreenshots: true,
          },
        ],
      },
      {
        id: 'test-formulario-contacto',
        name: 'Envío del formulario de contacto',
        description: 'Valida etiquetas visibles, foco en errores y envío accesible.',
        steps: [
          {
            id: 'step-nav-contact',
            type: 'navigate',
            label: 'Abrir página de contacto',
            url: 'https://example.com/contacto',
            captureScreenshots: true,
          },
          {
            id: 'step-fill-email',
            type: 'fill',
            label: 'Rellenar correo de ejemplo',
            selector: 'input[name="email"]',
            value: 'usuario@example.com',
            captureScreenshots: true,
          },
          {
            id: 'step-axe-contact',
            type: 'axeCheck',
            label: 'Auditar accesibilidad del formulario',
            tags: ['wcag2a', 'wcag2aa'],
            captureScreenshots: true,
          },
        ],
      },
    ],
  },
];

export const defaultFailedHomeSteps: StepArtifact[] = [
  {
    stepId: 'step-nav-home',
    label: 'Abrir portada principal',
    status: 'passed',
    durationMs: 420,
    beforeScreenshotPath: '/api/artifacts/step-nav-home-before.svg',
    afterScreenshotPath: '/api/artifacts/step-nav-home-after.svg',
    violations: [],
  },
  {
    stepId: 'step-axe-home',
    label: 'Auditar accesibilidad de la portada',
    status: 'failed',
    durationMs: 680,
    beforeScreenshotPath: '/api/artifacts/step-axe-home-before.svg',
    afterScreenshotPath: '/api/artifacts/step-axe-home-after.svg',
    errorMessage: 'Se detectaron 2 incumplimientos de accesibilidad en la portada.',
    violations: [
      {
        id: 'color-contrast',
        impact: 'serious',
        description:
          'El texto del botón principal no alcanza la relación de contraste mínima de 4.5:1 frente al fondo.',
        help: 'Los elementos deben tener suficiente contraste de color',
        helpUrl: 'https://dequeuniversity.com/rules/axe/4.10/color-contrast',
        wcagTags: ['wcag2aa', 'wcag143'],
        selector: '.hero-cta-button',
        boundingBox: { x: 48, y: 190, width: 220, height: 48 },
      },
      {
        id: 'image-alt',
        impact: 'critical',
        description:
          'La imagen destacada de la cabecera carece de texto alternativo para lectores de pantalla.',
        help: 'Las imágenes deben tener texto alternativo',
        helpUrl: 'https://dequeuniversity.com/rules/axe/4.10/image-alt',
        wcagTags: ['wcag2a', 'wcag111'],
        selector: '.hero-banner img',
        boundingBox: { x: 340, y: 92, width: 280, height: 180 },
      },
    ],
  },
];

export const defaultPassedContactSteps: StepArtifact[] = [
  {
    stepId: 'step-nav-contact',
    label: 'Abrir página de contacto',
    status: 'passed',
    durationMs: 310,
    beforeScreenshotPath: '/api/artifacts/step-nav-contact-before.svg',
    afterScreenshotPath: '/api/artifacts/step-nav-contact-after.svg',
    violations: [],
  },
  {
    stepId: 'step-fill-email',
    label: 'Rellenar correo de ejemplo',
    status: 'passed',
    durationMs: 180,
    beforeScreenshotPath: '/api/artifacts/step-fill-email-before.svg',
    afterScreenshotPath: '/api/artifacts/step-fill-email-after.svg',
    violations: [],
  },
  {
    stepId: 'step-axe-contact',
    label: 'Auditar accesibilidad del formulario',
    status: 'passed',
    durationMs: 520,
    beforeScreenshotPath: '/api/artifacts/step-axe-contact-before.svg',
    afterScreenshotPath: '/api/artifacts/step-axe-contact-after.svg',
    violations: [],
  },
];

export const defaultRunResult: TestRunResult = {
  runId: 'run-1',
  planId: 'plan-portada',
  planName: 'Auditoría de portada y contacto',
  startedAt: '2027-01-01T10:00:00.000Z',
  finishedAt: '2027-01-01T10:00:02.110Z',
  status: 'failed',
  outputDir: '/tmp/allyme-runs/run-1',
  tests: [
    {
      testId: 'test-portada-contraste',
      name: 'Contraste y navegación en portada',
      status: 'failed',
      durationMs: 1100,
      steps: defaultFailedHomeSteps,
      videoPath: '/api/artifacts/test-portada-contraste.webm',
    },
    {
      testId: 'test-formulario-contacto',
      name: 'Envío del formulario de contacto',
      status: 'passed',
      durationMs: 1010,
      steps: defaultPassedContactSteps,
      videoPath: '/api/artifacts/test-formulario-contacto.webm',
    },
  ],
};

function buildScreenshotSvg(
  title: string,
  subtitle: string,
  variant: 'before' | 'after-pass' | 'after-fail',
): string {
  const accent =
    variant === 'after-fail' ? '#dc2626' : variant === 'after-pass' ? '#059669' : '#64748b';
  const badgeBg =
    variant === 'after-fail' ? '#fef2f2' : variant === 'after-pass' ? '#ecfdf5' : '#f1f5f9';
  const badgeText = variant === 'before' ? 'ANTES' : 'DESPUÉS';
  const ctaFill = variant === 'after-fail' ? '#cbd5e1' : '#1d4ed8';
  const ctaText = variant === 'after-fail' ? '#f8fafc' : '#ffffff';
  const highlightBox =
    variant === 'after-fail'
      ? `<rect x="38" y="182" width="240" height="62" rx="8" fill="none" stroke="#dc2626" stroke-width="3" stroke-dasharray="6 4"/>
         <rect x="330" y="84" width="272" height="178" rx="8" fill="none" stroke="#dc2626" stroke-width="3" stroke-dasharray="6 4"/>
         <rect x="38" y="160" width="136" height="20" rx="4" fill="#dc2626"/>
         <text x="46" y="174" fill="#ffffff" font-family="system-ui, sans-serif" font-size="11" font-weight="600">Contraste 2.1:1</text>
         <rect x="330" y="62" width="142" height="20" rx="4" fill="#dc2626"/>
         <text x="338" y="76" fill="#ffffff" font-family="system-ui, sans-serif" font-size="11" font-weight="600">Sin atributo alt</text>`
      : '';

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 360" width="640" height="360">
    <rect width="640" height="360" fill="#f8fafc"/>
    <rect width="640" height="36" fill="#e2e8f0"/>
    <circle cx="20" cy="18" r="5" fill="#94a3b8"/>
    <circle cx="38" cy="18" r="5" fill="#94a3b8"/>
    <circle cx="56" cy="18" r="5" fill="#94a3b8"/>
    <rect x="80" y="9" width="440" height="18" rx="4" fill="#ffffff"/>
    <text x="92" y="22" fill="#475569" font-family="system-ui, sans-serif" font-size="11">https://example.com</text>
    <rect x="538" y="8" width="84" height="20" rx="10" fill="${badgeBg}" stroke="${accent}" stroke-width="1"/>
    <text x="580" y="22" text-anchor="middle" fill="${accent}" font-family="system-ui, sans-serif" font-size="10" font-weight="700">${badgeText}</text>
    <rect x="24" y="54" width="592" height="282" rx="10" fill="#ffffff" stroke="#cbd5e1" stroke-width="1"/>
    <text x="48" y="114" fill="#0f172a" font-family="system-ui, sans-serif" font-size="22" font-weight="700">${title}</text>
    <text x="48" y="142" fill="#475569" font-family="system-ui, sans-serif" font-size="13">${subtitle}</text>
    <rect x="48" y="192" width="220" height="42" rx="8" fill="${ctaFill}"/>
    <text x="158" y="218" text-anchor="middle" fill="${ctaText}" font-family="system-ui, sans-serif" font-size="14" font-weight="600">Solicitar información</text>
    <rect x="48" y="260" width="220" height="12" rx="4" fill="#e2e8f0"/>
    <rect x="48" y="282" width="180" height="12" rx="4" fill="#e2e8f0"/>
    <rect x="340" y="94" width="252" height="158" rx="8" fill="#dbeafe"/>
    <path d="M366 226 L432 162 L488 214 L526 178 L572 226 Z" fill="#93c5fd"/>
    <circle cx="534" cy="128" r="18" fill="#60a5fa"/>
    ${highlightBox}
  </svg>`;
}

export function encodeSseEvent(event: ServerEvent): string {
  return `data: ${JSON.stringify(event)}\n\n`;
}

export function createSseStream(events: ServerEvent[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const event of events) {
        controller.enqueue(encoder.encode(encodeSseEvent(event)));
      }
      controller.close();
    },
  });
}

export function buildRunEvents(result: TestRunResult): RunnerEvent[] {
  const events: RunnerEvent[] = [
    {
      type: 'run:started',
      runId: result.runId,
      planId: result.planId,
      planName: result.planName,
      startedAt: result.startedAt,
      totalTests: result.tests.length,
    },
  ];

  for (const testCase of result.tests) {
    events.push({
      type: 'test:started',
      runId: result.runId,
      testId: testCase.testId,
      name: testCase.name,
      startedAt: result.startedAt,
    });

    for (const step of testCase.steps) {
      events.push({
        type: 'step:finished',
        runId: result.runId,
        testId: testCase.testId,
        step,
      });
    }

    const finishedCase: TestCaseResult = testCase;
    events.push({
      type: 'test:finished',
      runId: result.runId,
      result: finishedCase,
    });
  }

  events.push({
    type: 'run:finished',
    runId: result.runId,
    result,
  });

  return events;
}

export const defaultAgentSummaryMarkdown = `# Resumen para agente: Auditoría de portada y contacto

- **Plan:** Auditoría de portada y contacto (\`plan-portada\`)
- **URL base:** \`https://example.com/\`
- **Ejecución:** \`run-1\`
- **Estado:** Fallido
- **Violaciones WCAG:** 2 (1 crítico, 1 grave, 0 moderado, 0 menor)
`;

export const handlers: HttpHandler[] = [
  http.get('/api/plans', () => {
    const response: PlansResponse = {
      plans: defaultPlans,
      mcpUrl: defaultMcpUrl,
      sessionMode: 'ephemeral',
    };
    return HttpResponse.json(response);
  }),

  http.post('/api/runs', () => {
    return HttpResponse.json({ runId: defaultRunResult.runId }, { status: 201 });
  }),

  http.post('/api/runs/:runId/stop', () => {
    return HttpResponse.json({ status: 'stopped' });
  }),

  http.get('/api/runs/:runId', () => {
    return HttpResponse.json(defaultRunResult);
  }),

  http.get('/api/runs/:runId/events', () => {
    const stream = createSseStream(buildRunEvents(defaultRunResult));
    return new HttpResponse(stream, {
      status: 200,
      headers: {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
      },
    });
  }),

  http.get('/api/events', () => {
    const encoder = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encoder.encode(': connected\n\n'));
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

  http.get('/api/settings', () => {
    return HttpResponse.json(defaultSettings);
  }),

  http.put('/api/settings', async ({ request }) => {
    const body = (await request.json()) as {
      reportsDir: string;
      retention: { maxRuns: number; maxAgeDays: number };
    };
    return HttpResponse.json({
      reportsDir: body.reportsDir,
      defaultReportsDir: defaultSettings.defaultReportsDir,
      retention: body.retention,
      latestReportRunId: defaultSettings.latestReportRunId,
    });
  }),

  http.post('/api/reports/open', () => {
    return HttpResponse.json({ ok: true, path: `${defaultSettings.reportsDir}/artifact.html` });
  }),

  http.post('/api/reports/open-folder', () => {
    return HttpResponse.json({ ok: true, path: defaultSettings.reportsDir });
  }),

  http.post('/api/reports/cleanup', () => {
    return HttpResponse.json({
      ok: true,
      deletedCount: 2,
      keptActiveCount: 0,
      latestReportRunId: null,
    });
  }),

  http.post('/api/session/open', () => {
    return HttpResponse.json({ ok: true });
  }),

  http.get('/api/artifacts/:runId/tests/:testId/agent-summary.md', ({ params }) => {
    const runId = String(params.runId ?? '');
    const testId = String(params.testId ?? '');
    const markdown = `# Resumen para agente: ${testId}

- **Ejecución:** \`${runId}\`
- **Test:** \`${testId}\`
`;
    return new HttpResponse(markdown, {
      status: 200,
      headers: { 'Content-Type': 'text/markdown; charset=utf-8' },
    });
  }),

  http.get('/api/artifacts/:runId/agent-summary.md', () => {
    return new HttpResponse(defaultAgentSummaryMarkdown, {
      status: 200,
      headers: { 'Content-Type': 'text/markdown; charset=utf-8' },
    });
  }),

  http.get('/api/artifacts/:filename', ({ params }) => {
    const filename = String(params.filename ?? '');
    if (filename.endsWith('.webm')) {
      return new HttpResponse(new Uint8Array(), {
        status: 200,
        headers: { 'Content-Type': 'video/webm' },
      });
    }

    const isBefore = filename.includes('before');
    const isFail = filename.includes('axe-home') && !isBefore;
    const isNav = filename.includes('nav-');
    const title = filename.includes('contact')
      ? 'Contacto accesible'
      : isNav
        ? 'Portada principal'
        : 'Revisión de portada';
    const subtitle = isFail
      ? '2 incidencias detectadas por axe-core'
      : isBefore
        ? 'Estado inicial antes del paso'
        : 'Estado capturado tras completar el paso';

    const svg = buildScreenshotSvg(
      title,
      subtitle,
      isBefore ? 'before' : isFail ? 'after-fail' : 'after-pass',
    );
    return new HttpResponse(svg, {
      status: 200,
      headers: { 'Content-Type': 'image/svg+xml' },
    });
  }),
];
