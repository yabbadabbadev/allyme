import { mkdtemp, readFile, rm, truncate, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { TestRunResult } from '@allyme/contracts';
import sharp from 'sharp';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { generateReport } from './index.ts';

async function createSolidPng(
  filePath: string,
  color: { r: number; g: number; b: number },
  width = 32,
  height = 24,
): Promise<void> {
  await sharp({
    create: {
      width,
      height,
      channels: 4,
      background: { r: color.r, g: color.g, b: color.b, alpha: 1 },
    },
  })
    .png()
    .toFile(filePath);
}

function countOccurrences(haystack: string, needle: string): number {
  if (needle.length === 0) {
    return 0;
  }
  return haystack.split(needle).length - 1;
}

function extractAssetMap(html: string): Record<string, string> {
  const match = html.match(
    /<script id="allyme-assets" type="application\/json">([\s\S]*?)<\/script>/,
  );
  if (!match?.[1]) {
    throw new Error('No se encontró el registro de assets #allyme-assets en artifact.html');
  }
  return JSON.parse(match[1]) as Record<string, string>;
}

function extractAgentSummary(html: string): string {
  const match = html.match(
    /<script id="allyme-agent-summary" type="application\/json">([\s\S]*?)<\/script>/,
  );
  if (!match?.[1]) {
    throw new Error('No se encontró el resumen #allyme-agent-summary en artifact.html');
  }
  return JSON.parse(match[1]) as string;
}

describe('generateReport', () => {
  let tempDir = '';

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'allyme-report-test-'));
  });

  afterEach(async () => {
    if (tempDir.length > 0) {
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  it('generates self-contained artifact.html with deduplicated WebP base64 assets, toggles, and Spanish WCAG cards', async () => {
    const beforePath = join(tempDir, 'before.png');
    const afterPath = join(tempDir, 'after.png');
    const duplicateCopyPath = join(tempDir, 'before-copy.png');
    const videoPath = join(tempDir, 'login-flow.webm');
    const outputDir = join(tempDir, 'report-out');

    await createSolidPng(beforePath, { r: 220, g: 38, b: 38 });
    await createSolidPng(afterPath, { r: 22, g: 163, b: 74 });
    await writeFile(duplicateCopyPath, await readFile(beforePath));
    await writeFile(videoPath, Buffer.alloc(1024, 0x01));

    const run: TestRunResult = {
      runId: 'run-001',
      planId: 'plan-a11y',
      planName: 'Auditoría de inicio <script>alert(1)</script>',
      startedAt: '2027-01-01T10:00:00.000Z',
      finishedAt: '2027-01-01T10:00:05.000Z',
      status: 'failed',
      outputDir,
      tests: [
        {
          testId: 'test-1',
          name: 'Contraste del botón principal',
          status: 'failed',
          durationMs: 2450,
          videoPath,
          steps: [
            {
              stepId: 'step-1',
              label: 'Abrir página de inicio',
              status: 'passed',
              durationMs: 800,
              beforeScreenshotPath: beforePath,
              afterScreenshotPath: beforePath,
              violations: [],
            },
            {
              stepId: 'step-2',
              label: 'Comprobar accesibilidad WCAG',
              status: 'failed',
              durationMs: 1650,
              beforeScreenshotPath: duplicateCopyPath,
              afterScreenshotPath: afterPath,
              errorMessage: 'Se encontraron violaciones de contraste <b>críticas</b>',
              violations: [
                {
                  id: 'color-contrast',
                  impact: 'serious',
                  description: 'El texto no cumple la relación de contraste mínima 4.5:1.',
                  help: 'Los elementos deben tener suficiente contraste de color',
                  helpUrl: 'https://dequeuniversity.com/rules/axe/4.10/color-contrast',
                  wcagTags: ['wcag2aa', 'wcag143'],
                  selector: '#submit-btn > span',
                  boundingBox: { x: 10, y: 20, width: 120, height: 40 },
                },
              ],
            },
          ],
        },
        {
          testId: 'test-2',
          name: 'Navegación por teclado',
          status: 'passed',
          durationMs: 1120,
          steps: [
            {
              stepId: 'step-2-1',
              label: 'Pulsar Tab en menú',
              status: 'passed',
              durationMs: 1120,
              violations: [],
            },
          ],
        },
      ],
    };

    const result = await generateReport({ run, outputDir, baseUrl: 'https://example.com' });

    expect(result.htmlPath).toBe(join(outputDir, 'artifact.html'));
    expect(result.markdownPath).toBe(join(outputDir, 'artifact.md'));
    expect(result.agentMarkdownPath).toBe(join(outputDir, 'agent-summary.md'));
    expect(result.videoAttachments).toEqual([videoPath]);
    expect(result.oversizedVideos).toEqual([]);
    expect(result.exceedsHtmlLimit).toBe(false);
    expect(result.warnings).toEqual([]);

    const html = await readFile(result.htmlPath, 'utf8');
    expect(result.htmlBytes).toBe(Buffer.byteLength(html, 'utf8'));

    expect(html).not.toContain(beforePath);
    expect(html).not.toContain(afterPath);
    expect(html).not.toContain(duplicateCopyPath);
    expect(html).not.toContain(videoPath);
    expect(html).not.toContain(outputDir);
    expect(html).not.toMatch(/<script[^>]+src=/i);
    expect(html).not.toMatch(/<link[^>]+href=/i);
    expect(html).not.toMatch(/<img[^>]+src="https?:/i);

    const assets = extractAssetMap(html);
    const assetValues = Object.values(assets);
    expect(assetValues).toHaveLength(2);
    for (const dataUri of assetValues) {
      expect(dataUri.startsWith('data:image/webp;base64,')).toBe(true);
      expect(countOccurrences(html, dataUri)).toBe(1);
    }

    expect(html).toContain('Deslizador');
    expect(html).toContain('Lado a lado');
    expect(html).not.toContain('type="range"');
    expect(html).toContain('role="slider"');
    expect(html).toContain('aria-label="Comparativa antes y después"');
    expect(html).toContain('Grave');
    expect(html).toContain('color-contrast');
    expect(html).toContain('wcag143');
    expect(html).toContain('WCAG 1.4.3');
    expect(html).toContain('El texto no cumple la relación de contraste mínima 4.5:1.');
    expect(html).toContain('#submit-btn &gt; span');

    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).not.toContain('<b>críticas</b>');

    const markdown = await readFile(result.markdownPath, 'utf8');
    expect(markdown).toContain('Contraste del botón principal');
    expect(markdown).toContain('Navegación por teclado');
    expect(markdown).toContain('Fallido');
    expect(markdown).toContain('Pasado');
    expect(markdown).toContain('login-flow.webm');
    expect(markdown).toContain('color-contrast');
    expect(markdown).toContain('Grave');

    const agentMarkdown = await readFile(result.agentMarkdownPath, 'utf8');
    expect(agentMarkdown).toContain('# Resumen para agente:');
    expect(agentMarkdown).toContain('`https://example.com/`');
    expect(agentMarkdown).toContain('### Grave');
    expect(agentMarkdown).toContain('`color-contrast`');
    expect(agentMarkdown).toContain('`#submit-btn > span`');
    expect(agentMarkdown).not.toContain('data:image/');
    expect(extractAgentSummary(html)).toBe(agentMarkdown);

    expect(html).toContain('Copiar Markdown');
    expect(html).toContain('Descargar .md');
    expect(html).toContain('data-action="copy-agent-md"');
    expect(html).toContain('data-action="download-agent-md"');
    expect(html).toContain('role="status"');
    expect(html).toContain('execCommand');
    expect(html).toContain('new Blob(');
  });

  it('flags videos exceeding default 10 MiB limit without attaching them or throwing', async () => {
    const oversizedVideo = join(tempDir, 'huge-recording.webm');
    const okVideo = join(tempDir, 'small-recording.webm');
    const outputDir = join(tempDir, 'report-video-limit');

    await writeFile(oversizedVideo, Buffer.alloc(0));
    await truncate(oversizedVideo, 10 * 1024 * 1024 + 1);
    await writeFile(okVideo, Buffer.alloc(512, 0x02));

    const run: TestRunResult = {
      runId: 'run-video-limit',
      planId: 'plan-1',
      planName: 'Límite de vídeo',
      startedAt: '2027-01-01T10:00:00.000Z',
      finishedAt: '2027-01-01T10:00:02.000Z',
      status: 'passed',
      outputDir,
      tests: [
        {
          testId: 't1',
          name: 'Test con vídeo grande',
          status: 'passed',
          durationMs: 1000,
          videoPath: oversizedVideo,
          steps: [],
        },
        {
          testId: 't2',
          name: 'Test con vídeo pequeño',
          status: 'passed',
          durationMs: 1000,
          videoPath: okVideo,
          steps: [],
        },
      ],
    };

    const result = await generateReport({ run, outputDir });

    expect(result.oversizedVideos).toEqual([oversizedVideo]);
    expect(result.videoAttachments).toEqual([okVideo]);
    expect(result.warnings.some((warning) => warning.includes('huge-recording.webm'))).toBe(true);
    expect(result.warnings.some((warning) => warning.includes('10 MiB'))).toBe(true);

    const markdown = await readFile(result.markdownPath, 'utf8');
    expect(markdown).toContain('huge-recording.webm');
    expect(markdown).toContain('10 MiB');
    expect(markdown).toContain('small-recording.webm');
  });

  it('sets exceedsHtmlLimit and emits a warning when HTML exceeds maxHtmlBytes', async () => {
    const outputDir = join(tempDir, 'report-html-limit');
    const screenshotPath = join(tempDir, 'shot.png');
    await createSolidPng(screenshotPath, { r: 10, g: 20, b: 30 }, 16, 16);

    const run: TestRunResult = {
      runId: 'run-html-limit',
      planId: 'plan-html',
      planName: 'Límite de HTML',
      startedAt: '2027-01-01T10:00:00.000Z',
      finishedAt: '2027-01-01T10:00:01.000Z',
      status: 'passed',
      outputDir,
      tests: [
        {
          testId: 't1',
          name: 'Test simple',
          status: 'passed',
          durationMs: 500,
          steps: [
            {
              stepId: 's1',
              label: 'Captura',
              status: 'passed',
              durationMs: 500,
              afterScreenshotPath: screenshotPath,
              violations: [],
            },
          ],
        },
      ],
    };

    const result = await generateReport({
      run,
      outputDir,
      maxHtmlBytes: 256,
    });

    expect(result.htmlBytes).toBeGreaterThan(256);
    expect(result.exceedsHtmlLimit).toBe(true);
    expect(result.warnings.some((warning) => warning.includes('artifact.html'))).toBe(true);
  });

  it('supports png and webp-lossless image formats', async () => {
    const outputDirPng = join(tempDir, 'report-png');
    const outputDirLossless = join(tempDir, 'report-lossless');
    const screenshotPath = join(tempDir, 'sample.png');
    await createSolidPng(screenshotPath, { r: 40, g: 80, b: 160 });

    const run: TestRunResult = {
      runId: 'run-formats',
      planId: 'plan-formats',
      planName: 'Formatos de imagen',
      startedAt: '2027-01-01T10:00:00.000Z',
      status: 'passed',
      outputDir: outputDirPng,
      tests: [
        {
          testId: 't1',
          name: 'Test de formato',
          status: 'passed',
          durationMs: 300,
          steps: [
            {
              stepId: 's1',
              label: 'Paso único',
              status: 'passed',
              durationMs: 300,
              afterScreenshotPath: screenshotPath,
              violations: [],
            },
          ],
        },
      ],
    };

    const pngReport = await generateReport({ run, outputDir: outputDirPng, imageFormat: 'png' });
    const pngAssets = extractAssetMap(await readFile(pngReport.htmlPath, 'utf8'));
    expect(Object.values(pngAssets)[0]?.startsWith('data:image/png;base64,')).toBe(true);

    const losslessReport = await generateReport({
      run,
      outputDir: outputDirLossless,
      imageFormat: 'webp-lossless',
    });
    const losslessAssets = extractAssetMap(await readFile(losslessReport.htmlPath, 'utf8'));
    expect(Object.values(losslessAssets)[0]?.startsWith('data:image/webp;base64,')).toBe(true);
  });

  it('is deterministic and warns cleanly on missing media files', async () => {
    const outputDirA = join(tempDir, 'det-a');
    const outputDirB = join(tempDir, 'det-b');
    const missingImage = join(tempDir, 'missing.png');
    const missingVideo = join(tempDir, 'missing.webm');

    const run: TestRunResult = {
      runId: 'run-det',
      planId: 'plan-det',
      planName: 'Determinismo',
      startedAt: '2027-01-01T12:00:00.000Z',
      finishedAt: '2027-01-01T12:00:03.000Z',
      status: 'failed',
      outputDir: outputDirA,
      tests: [
        {
          testId: 't1',
          name: 'Con ficheros ausentes',
          status: 'failed',
          durationMs: 3000,
          videoPath: missingVideo,
          steps: [
            {
              stepId: 's1',
              label: 'Paso roto',
              status: 'failed',
              durationMs: 3000,
              beforeScreenshotPath: missingImage,
              violations: [],
            },
          ],
        },
      ],
    };

    const reportA = await generateReport({ run, outputDir: outputDirA });
    const reportB = await generateReport({ run, outputDir: outputDirB });

    expect(reportA.warnings.length).toBeGreaterThanOrEqual(2);
    expect(reportA.videoAttachments).toEqual([]);
    expect(reportA.oversizedVideos).toEqual([]);

    expect(await readFile(reportA.htmlPath, 'utf8')).toBe(await readFile(reportB.htmlPath, 'utf8'));
    expect(await readFile(reportA.markdownPath, 'utf8')).toBe(
      await readFile(reportB.markdownPath, 'utf8'),
    );
    expect(await readFile(reportA.agentMarkdownPath, 'utf8')).toBe(
      await readFile(reportB.agentMarkdownPath, 'utf8'),
    );
  });

  it('sanitizes unsafe helpUrl schemes in WCAG violation cards', async () => {
    const outputDir = join(tempDir, 'report-url');
    const run: TestRunResult = {
      runId: 'run-url',
      planId: 'plan-url',
      planName: 'Sanitización URL',
      startedAt: '2027-01-01T12:00:00.000Z',
      status: 'failed',
      outputDir,
      tests: [
        {
          testId: 't1',
          name: 'Enlace inseguro',
          status: 'failed',
          durationMs: 100,
          steps: [
            {
              stepId: 's1',
              label: 'Chequeo',
              status: 'failed',
              durationMs: 100,
              violations: [
                {
                  id: 'bad-rule',
                  impact: 'critical',
                  description: 'Regla con URL no segura.',
                  help: 'Revisar regla',
                  helpUrl: 'javascript:alert(1)',
                  wcagTags: ['wcag2a'],
                  selector: 'main',
                },
              ],
            },
          ],
        },
      ],
    };

    const report = await generateReport({ run, outputDir });
    const html = await readFile(report.htmlPath, 'utf8');
    expect(html).not.toContain('javascript:alert(1)');
    expect(html).toContain('Crítico');
  });

  it('renders an accessible draggable divider instead of an input range below images', async () => {
    const beforePath = join(tempDir, 'drag-before.png');
    const afterPath = join(tempDir, 'drag-after.png');
    const outputDir = join(tempDir, 'report-drag');

    await createSolidPng(beforePath, { r: 255, g: 0, b: 0 });
    await createSolidPng(afterPath, { r: 0, g: 255, b: 0 });

    const run: TestRunResult = {
      runId: 'run-drag',
      planId: 'plan-drag',
      planName: 'Comparador arrastrable',
      startedAt: '2027-01-01T12:00:00.000Z',
      status: 'passed',
      outputDir,
      tests: [
        {
          testId: 't1',
          name: 'Comparativa',
          status: 'passed',
          durationMs: 100,
          steps: [
            {
              stepId: 's1',
              label: 'Paso con capturas',
              status: 'passed',
              durationMs: 100,
              beforeScreenshotPath: beforePath,
              afterScreenshotPath: afterPath,
              violations: [],
            },
          ],
        },
      ],
    };

    const report = await generateReport({ run, outputDir });
    const html = await readFile(report.htmlPath, 'utf8');

    expect(html).not.toContain('type="range"');
    expect(html).not.toContain('compare-slider-wrap');
    expect(html).toContain('role="slider"');
    expect(html).toContain('tabindex="0"');
    expect(html).toContain('aria-label="Comparativa antes y después"');
    expect(html).toContain('aria-valuemin="0"');
    expect(html).toContain('aria-valuemax="100"');
    expect(html).toContain('aria-valuenow="50"');
    expect(html).toContain('aria-valuetext="50% antes"');
    expect(html).toContain('pointerdown');
    expect(html).toContain('pointermove');
    expect(html).toContain('keydown');
    expect(html).toContain('ArrowLeft');
    expect(html).toContain('ArrowRight');
    expect(html).toContain('Home');
    expect(html).toContain('End');
    expect(html).toContain('shiftKey');
    expect(html).toContain('Math.max(0, Math.min(100,');
  });
});
