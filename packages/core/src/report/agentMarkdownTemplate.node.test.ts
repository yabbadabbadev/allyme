import type { TestCaseResult, TestRunResult } from '@allyme/contracts';
import { describe, expect, it } from 'vitest';
import {
  renderAgentMarkdownSummary,
  renderTestAgentMarkdownSummary,
} from './agentMarkdownTemplate.ts';
import type { ReportViewModel } from './htmlTemplate.ts';

function createBaseModel(overrides: Partial<ReportViewModel> = {}): ReportViewModel {
  return {
    runId: 'run-agent-001',
    planId: 'plan-portada',
    planName: 'Auditoría de portada',
    baseUrl: 'https://example.com',
    startedAt: '2027-01-01T10:00:00.000Z',
    finishedAt: '2027-01-01T10:00:04.200Z',
    status: 'failed',
    imageFormatLabel: 'WebP q90',
    summary: {
      totalTests: 2,
      passedTests: 1,
      failedTests: 1,
      stoppedTests: 0,
      pendingTests: 0,
      runningTests: 0,
      totalViolations: 3,
      totalDurationMs: 4200,
    },
    warnings: [],
    assets: {
      'img-1': 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=',
    },
    tests: [
      {
        testId: 'test-home',
        name: 'Portada principal',
        status: 'failed',
        durationMs: 3100,
        video: {
          fileName: 'portada.webm',
          sizeBytes: 120_000,
          oversized: false,
          missing: false,
        },
        steps: [
          {
            stepId: 's1',
            label: 'Abrir portada',
            status: 'passed',
            durationMs: 900,
            beforeAssetId: 'img-1',
            violations: [],
          },
          {
            stepId: 's2',
            label: 'Comprobar contraste e imágenes',
            status: 'failed',
            durationMs: 2200,
            errorMessage: 'Se detectaron problemas WCAG y un timeout al enfocar el modal',
            violations: [
              {
                id: 'color-contrast',
                impact: 'serious',
                description: 'Contraste insuficiente frente al fondo.',
                help: 'El texto debe tener contraste suficiente',
                helpUrl: 'https://dequeuniversity.com/rules/axe/4.10/color-contrast',
                wcagTags: ['wcag2aa', 'wcag143'],
                selector: '.cta-primary',
                boundingBox: { x: 12, y: 34, width: 180, height: 44 },
              },
              {
                id: 'image-alt',
                impact: 'critical',
                description: 'La imagen carece de atributo alt.',
                help: 'Las imágenes deben tener texto alternativo',
                helpUrl: 'https://dequeuniversity.com/rules/axe/4.10/image-alt',
                wcagTags: ['wcag2a', 'wcag111'],
                selector: '.hero img',
              },
              {
                id: 'color-contrast',
                impact: 'serious',
                description: 'Contraste insuficiente frente al fondo.',
                help: 'El texto debe tener contraste suficiente',
                helpUrl: 'https://dequeuniversity.com/rules/axe/4.10/color-contrast',
                wcagTags: ['wcag2aa', 'wcag143'],
                selector: '.footer-link',
              },
            ],
          },
        ],
      },
      {
        testId: 'test-contact',
        name: 'Formulario de contacto',
        status: 'passed',
        durationMs: 1100,
        steps: [
          {
            stepId: 'c1',
            label: 'Abrir contacto',
            status: 'passed',
            durationMs: 1100,
            violations: [],
          },
        ],
      },
    ],
    ...overrides,
  };
}

describe('renderAgentMarkdownSummary', () => {
  it('renders header metadata, severity breakdown, and omits base64 assets', () => {
    const md = renderAgentMarkdownSummary({
      model: createBaseModel(),
      attachedVideoNames: ['portada.webm'],
      oversizedVideos: [],
    });

    expect(md).toContain('# Resumen para agente: Auditoría de portada');
    expect(md).toContain('`plan-portada`');
    expect(md).toContain('`https://example.com/`');
    expect(md).toContain('`run-agent-001`');
    expect(md).toContain('Fallido');
    expect(md).toContain('2027-01-01T10:00:00.000Z');
    expect(md).toContain('2027-01-01T10:00:04.200Z');
    expect(md).toContain('1 pasados, 1 fallidos, 0 detenidos (2 totales)');
    expect(md).toContain('3 (1 crítico, 2 grave, 0 moderado, 0 menor)');
    expect(md).not.toContain('data:image/');
    expect(md).not.toContain('UklGRh4AA');
  });

  it('omits URL base line when baseUrl is not provided', () => {
    const md = renderAgentMarkdownSummary({
      model: createBaseModel({ baseUrl: undefined }),
      attachedVideoNames: [],
      oversizedVideos: [],
    });

    expect(md).not.toContain('**URL base:**');
  });

  it('groups findings by impact priority and rule ID with selectors, boundingBox, WCAG tags, and safe links', () => {
    const md = renderAgentMarkdownSummary({
      model: createBaseModel(),
      attachedVideoNames: ['portada.webm'],
      oversizedVideos: [],
    });

    const criticalIndex = md.indexOf('### Crítico');
    const seriousIndex = md.indexOf('### Grave');
    expect(criticalIndex).toBeGreaterThan(-1);
    expect(seriousIndex).toBeGreaterThan(criticalIndex);

    expect(md).toContain(
      '#### `image-alt` — Las imágenes deben tener texto alternativo (1 instancia)',
    );
    expect(md).toContain(
      '#### `color-contrast` — El texto debe tener contraste suficiente (2 instancias)',
    );
    expect(md).toContain('WCAG 1.4.3 (`wcag143`)');
    expect(md).toContain('WCAG 1.1.1 (`wcag111`)');
    expect(md).toContain('https://dequeuniversity.com/rules/axe/4.10/color-contrast');
    expect(md).toContain('`.cta-primary`');
    expect(md).toContain('x=12, y=34, 180×44 px');
    expect(md).toContain('`.footer-link`');
    expect(md).toContain('Portada principal / Comprobar contraste e imágenes');
  });

  it('includes reproduction steps only for failed or stopped tests and documents functional errors', () => {
    const md = renderAgentMarkdownSummary({
      model: createBaseModel(),
      attachedVideoNames: ['portada.webm'],
      oversizedVideos: [],
    });

    expect(md).toContain('## Pasos para reproducir');
    expect(md).toContain('### Portada principal (`test-home`) — Fallido');
    expect(md).toContain('1. [Pasado] Abrir portada');
    expect(md).toContain('2. [Fallido] Comprobar contraste e imágenes');
    expect(md).toContain('Se detectaron problemas WCAG y un timeout al enfocar el modal');
    expect(md).toContain('3 violaciones WCAG');
    expect(md).not.toContain('### Formulario de contacto');
  });

  it('lists evidence files, oversized videos, warnings, and agent footer guidance', () => {
    const md = renderAgentMarkdownSummary({
      model: createBaseModel({
        warnings: ['Aviso de prueba en informe'],
      }),
      attachedVideoNames: ['portada.webm'],
      oversizedVideos: [{ fileName: 'enorme.webm', sizeBytes: 12 * 1024 * 1024 }],
    });

    expect(md).toContain('## Evidencia disponible');
    expect(md).toContain('`artifact.html`');
    expect(md).toContain('`artifact.md`');
    expect(md).toContain('`agent-summary.md`');
    expect(md).toContain('`portada.webm`');
    expect(md).toContain('`enorme.webm`');
    expect(md).toContain('12 MiB');
    expect(md).toContain('Aviso de prueba en informe');
    expect(md).toContain('`run_plan`');
  });

  it('escapes backticks, newlines, and sanitizes unsafe helpUrl schemes', () => {
    const model = createBaseModel({
      planName: 'Plan línea 1\n# Título inyectado',
      baseUrl: 'javascript:alert(1)',
      tests: [
        {
          testId: 't1',
          name: 'Test\ncon salto',
          status: 'failed',
          durationMs: 100,
          steps: [
            {
              stepId: 's1',
              label: 'Paso `raro`',
              status: 'failed',
              durationMs: 100,
              errorMessage: 'Error línea 1\n## Heading falso',
              violations: [
                {
                  id: 'bad-rule',
                  impact: 'moderate',
                  description: 'Desc línea 1\nDesc línea 2',
                  help: 'Ayuda `inline`',
                  helpUrl: 'javascript:alert(1)',
                  wcagTags: ['wcag2a'],
                  selector: 'div[data-x="`quoted`"]',
                },
              ],
            },
          ],
        },
      ],
      summary: {
        totalTests: 1,
        passedTests: 0,
        failedTests: 1,
        stoppedTests: 0,
        pendingTests: 0,
        runningTests: 0,
        totalViolations: 1,
        totalDurationMs: 100,
      },
    });

    const md = renderAgentMarkdownSummary({
      model,
      attachedVideoNames: [],
      oversizedVideos: [],
    });

    expect(md).not.toContain('javascript:alert(1)');
    expect(md).not.toContain('**URL base:**');
    expect(md).not.toContain('\n# Título inyectado');
    expect(md).not.toContain('\n## Heading falso');
    expect(md).toContain('``div[data-x="`quoted`"]``');
  });

  it('handles passing runs with zero violations and is deterministic', () => {
    const passingModel = createBaseModel({
      status: 'passed',
      summary: {
        totalTests: 1,
        passedTests: 1,
        failedTests: 0,
        stoppedTests: 0,
        pendingTests: 0,
        runningTests: 0,
        totalViolations: 0,
        totalDurationMs: 500,
      },
      tests: [
        {
          testId: 't-ok',
          name: 'Todo correcto',
          status: 'passed',
          durationMs: 500,
          steps: [
            {
              stepId: 's1',
              label: 'Abrir página',
              status: 'passed',
              durationMs: 500,
              violations: [],
            },
          ],
        },
      ],
    });

    const mdA = renderAgentMarkdownSummary({
      model: passingModel,
      attachedVideoNames: [],
      oversizedVideos: [],
    });
    const mdB = renderAgentMarkdownSummary({
      model: passingModel,
      attachedVideoNames: [],
      oversizedVideos: [],
    });

    expect(mdA).toBe(mdB);
    expect(mdA).toContain('No se detectaron violaciones WCAG.');
    expect(mdA).toContain('No hubo tests fallidos ni detenidos.');
  });
});

function createSampleRun(): TestRunResult {
  const failedTest: TestCaseResult = {
    testId: 'test-home',
    name: 'Portada principal',
    status: 'failed',
    durationMs: 3100,
    steps: [
      {
        stepId: 's1',
        label: 'Abrir portada',
        status: 'passed',
        durationMs: 900,
        violations: [],
      },
      {
        stepId: 's2',
        label: 'Comprobar accesibilidad en portada',
        status: 'failed',
        durationMs: 2200,
        errorMessage: 'Fallo al validar contraste en el botón principal',
        violations: [
          {
            id: 'label',
            impact: 'minor',
            description: 'Elemento de formulario con etiqueta mejorable.',
            help: 'Los campos deben tener una etiqueta clara',
            helpUrl: 'https://dequeuniversity.com/rules/axe/4.10/label',
            wcagTags: ['wcag2a', 'wcag412'],
            selector: '.search-input',
          },
          {
            id: 'color-contrast',
            impact: 'serious',
            description: 'Contraste insuficiente frente al fondo.',
            help: 'El texto debe tener contraste suficiente',
            helpUrl: 'https://dequeuniversity.com/rules/axe/4.10/color-contrast',
            wcagTags: ['wcag2aa', 'wcag143'],
            selector: '.cta-primary',
            boundingBox: { x: 12, y: 34, width: 180, height: 44 },
          },
          {
            id: 'image-alt',
            impact: 'critical',
            description: 'La imagen carece de atributo alt.',
            help: 'Las imágenes deben tener texto alternativo',
            helpUrl: 'https://dequeuniversity.com/rules/axe/4.10/image-alt',
            wcagTags: ['wcag2a', 'wcag111'],
            selector: '.hero img',
          },
          {
            id: 'heading-order',
            impact: 'moderate',
            description: 'Salto en la jerarquía de encabezados.',
            help: 'Los encabezados deben mantener orden secuencial',
            helpUrl: 'https://dequeuniversity.com/rules/axe/4.10/heading-order',
            wcagTags: ['best-practice'],
            selector: 'h4.promo-title',
          },
        ],
      },
    ],
  };

  const passedTest: TestCaseResult = {
    testId: 'test-contact',
    name: 'Formulario de contacto',
    status: 'passed',
    durationMs: 850,
    steps: [
      {
        stepId: 'c1',
        label: 'Abrir contacto',
        status: 'passed',
        durationMs: 850,
        violations: [],
      },
    ],
  };

  return {
    runId: 'run-agent-002',
    planId: 'plan-portada',
    planName: 'Auditoría de portada',
    startedAt: '2027-01-01T10:00:00.000Z',
    finishedAt: '2027-01-01T10:00:03.950Z',
    status: 'failed',
    outputDir: '/tmp/allyme-run-002',
    tests: [failedTest, passedTest],
  };
}

describe('renderTestAgentMarkdownSummary', () => {
  it('renders a single failed test with header metadata, counts, priority order, and scoped steps', () => {
    const run = createSampleRun();
    const failedTest = run.tests[0];
    if (!failedTest) {
      throw new Error('Expected failed test fixture');
    }

    const md = renderTestAgentMarkdownSummary({
      run: {
        runId: run.runId,
        planId: run.planId,
        planName: run.planName,
        startedAt: run.startedAt,
        finishedAt: run.finishedAt,
      },
      test: failedTest,
      baseUrl: 'https://example.com',
      attachedVideoNames: ['portada.webm'],
      oversizedVideos: [{ fileName: 'extra.webm', sizeBytes: 12 * 1024 * 1024 }],
    });

    expect(md).toContain('# Resumen para agente: Auditoría de portada — Portada principal');
    expect(md).toContain('- **Plan:** Auditoría de portada (`plan-portada`)');
    expect(md).toContain('- **Test:** Portada principal (`test-home`)');
    expect(md).toContain('- **URL base:** `https://example.com/`');
    expect(md).toContain('- **Ejecución:** `run-agent-002`');
    expect(md).toContain('- **Estado:** Fallido');
    expect(md).toContain('- **Duración:** 3.10 s');
    expect(md).toContain('- **Tests:** 0 pasados, 1 fallidos, 0 detenidos (1 totales)');
    expect(md).toContain('4 (1 crítico, 1 grave, 1 moderado, 1 menor)');

    const criticalIndex = md.indexOf('### Crítico');
    const seriousIndex = md.indexOf('### Grave');
    const moderateIndex = md.indexOf('### Moderado');
    const minorIndex = md.indexOf('### Menor');
    expect(criticalIndex).toBeGreaterThan(-1);
    expect(seriousIndex).toBeGreaterThan(criticalIndex);
    expect(moderateIndex).toBeGreaterThan(seriousIndex);
    expect(minorIndex).toBeGreaterThan(moderateIndex);

    expect(md).toContain('### Portada principal (`test-home`) — Fallido');
    expect(md).toContain('1. [Pasado] Abrir portada');
    expect(md).toContain('2. [Fallido] Comprobar accesibilidad en portada');
    expect(md).toContain('Fallo al validar contraste en el botón principal');
    expect(md).not.toContain('Formulario de contacto');
    expect(md).not.toContain('Abrir contacto');
    expect(md).toContain('`artifact.html`');
    expect(md).toContain('`artifact.md`');
    expect(md).toContain('`agent-summary.md`');
    expect(md).toContain('`portada.webm`');
    expect(md).toContain('`extra.webm` (12 MiB)');
  });

  it('strictly isolates a passed test from sibling failed tests in the same run', () => {
    const run = createSampleRun();
    const passedTest = run.tests[1];
    if (!passedTest) {
      throw new Error('Expected passed test fixture');
    }

    const md = renderTestAgentMarkdownSummary({
      run: {
        runId: run.runId,
        planId: run.planId,
        planName: run.planName,
        startedAt: run.startedAt,
        finishedAt: run.finishedAt,
      },
      test: passedTest,
      baseUrl: 'https://example.com',
    });

    expect(md).toContain('# Resumen para agente: Auditoría de portada — Formulario de contacto');
    expect(md).toContain('- **Test:** Formulario de contacto (`test-contact`)');
    expect(md).toContain('- **Estado:** Pasado');
    expect(md).toContain('- **Duración:** 850 ms');
    expect(md).toContain('- **Tests:** 1 pasados, 0 fallidos, 0 detenidos (1 totales)');
    expect(md).toContain('0 (0 crítico, 0 grave, 0 moderado, 0 menor)');
    expect(md).toContain('No se detectaron violaciones WCAG.');
    expect(md).toContain('No hubo tests fallidos ni detenidos.');

    expect(md).not.toContain('Portada principal');
    expect(md).not.toContain('test-home');
    expect(md).not.toContain('.hero img');
    expect(md).not.toContain('.cta-primary');
    expect(md).not.toContain('h4.promo-title');
    expect(md).not.toContain('.search-input');
    expect(md).not.toContain('image-alt');
    expect(md).not.toContain('color-contrast');
    expect(md).not.toContain('heading-order');
    expect(md).not.toContain('label');
  });

  it('omits URL base line when baseUrl is omitted or unsafe', () => {
    const run = createSampleRun();
    const passedTest = run.tests[1];
    if (!passedTest) {
      throw new Error('Expected passed test fixture');
    }

    const withoutBaseUrl = renderTestAgentMarkdownSummary({
      run: {
        runId: run.runId,
        planId: run.planId,
        planName: run.planName,
        startedAt: run.startedAt,
        finishedAt: run.finishedAt,
      },
      test: passedTest,
    });
    expect(withoutBaseUrl).not.toContain('**URL base:**');

    const withUnsafeBaseUrl = renderTestAgentMarkdownSummary({
      run: {
        runId: run.runId,
        planId: run.planId,
        planName: run.planName,
        startedAt: run.startedAt,
        finishedAt: run.finishedAt,
      },
      test: passedTest,
      baseUrl: 'javascript:alert(1)',
    });
    expect(withUnsafeBaseUrl).not.toContain('**URL base:**');
    expect(withUnsafeBaseUrl).not.toContain('javascript:alert(1)');
  });

  it('formats pending test status in Spanish cleanly', () => {
    const run = createSampleRun();
    const pendingTest: TestCaseResult = {
      testId: 'test-pending',
      name: 'Prueba pendiente',
      status: 'pending',
      durationMs: 0,
      steps: [],
    };

    const md = renderTestAgentMarkdownSummary({
      run: {
        runId: run.runId,
        planId: run.planId,
        planName: run.planName,
        startedAt: run.startedAt,
        finishedAt: run.finishedAt,
      },
      test: pendingTest,
    });

    expect(md).toContain('- **Test:** Prueba pendiente (`test-pending`)');
    expect(md).toContain('- **Estado:** Pendiente');
    expect(md).toContain('- **Duración:** 0 ms');
    expect(md).toContain(
      '- **Tests:** 0 pasados, 0 fallidos, 0 detenidos, 1 pendiente (1 totales)',
    );
    expect(md).toContain('0 (0 crítico, 0 grave, 0 moderado, 0 menor)');
    expect(md).toContain('No se detectaron violaciones WCAG.');

    const runningMd = renderTestAgentMarkdownSummary({
      run: {
        runId: run.runId,
        planId: run.planId,
        planName: run.planName,
        startedAt: run.startedAt,
        finishedAt: run.finishedAt,
      },
      test: {
        ...pendingTest,
        testId: 'test-running',
        name: 'Prueba en curso',
        status: 'running',
      },
    });
    expect(runningMd).toContain('- **Estado:** En ejecución');
    expect(runningMd).toContain(
      '- **Tests:** 0 pasados, 0 fallidos, 0 detenidos, 1 en ejecución (1 totales)',
    );
  });
});
