import { describe, expect, it } from 'vitest';
import { renderAgentMarkdownSummary } from './agentMarkdownTemplate.ts';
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
