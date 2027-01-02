import { mkdir, stat, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import type { TestRunResult } from '@allyme/contracts';
import { renderAgentMarkdownSummary } from './agentMarkdownTemplate.ts';
import type {
  ReportStepView,
  ReportSummary,
  ReportTestView,
  ReportVideoView,
  ReportViewModel,
} from './htmlTemplate.ts';
import { formatMiB, renderHtmlReport } from './htmlTemplate.ts';
import type { ReportImageFormat } from './imageOptimizer.ts';
import { createImageStore } from './imageOptimizer.ts';
import { renderMarkdownReport } from './markdownTemplate.ts';

export const DEFAULT_IMAGE_QUALITY = 90;
export const DEFAULT_MAX_HTML_BYTES = 16 * 1024 * 1024;
export const DEFAULT_MAX_VIDEO_BYTES = 10 * 1024 * 1024;

export interface GenerateReportOptions {
  run: TestRunResult;
  outputDir: string;
  baseUrl?: string;
  imageFormat?: ReportImageFormat;
  imageQuality?: number;
  maxHtmlBytes?: number;
  maxVideoBytes?: number;
}

export interface GeneratedReport {
  htmlPath: string;
  markdownPath: string;
  agentMarkdownPath: string;
  videoAttachments: string[];
  htmlBytes: number;
  warnings: string[];
  exceedsHtmlLimit: boolean;
  oversizedVideos: string[];
}

function buildImageFormatLabel(format: ReportImageFormat, quality: number): string {
  switch (format) {
    case 'webp':
      return `WebP q${quality}`;
    case 'webp-lossless':
      return 'WebP sin pérdida';
    case 'png':
      return 'PNG';
  }
}

function computeSummary(tests: ReportTestView[]): ReportSummary {
  const summary: ReportSummary = {
    totalTests: tests.length,
    passedTests: 0,
    failedTests: 0,
    stoppedTests: 0,
    pendingTests: 0,
    runningTests: 0,
    totalViolations: 0,
    totalDurationMs: 0,
  };

  for (const test of tests) {
    summary.totalDurationMs += test.durationMs;
    switch (test.status) {
      case 'passed':
        summary.passedTests += 1;
        break;
      case 'failed':
        summary.failedTests += 1;
        break;
      case 'stopped':
        summary.stoppedTests += 1;
        break;
      case 'pending':
        summary.pendingTests += 1;
        break;
      case 'running':
        summary.runningTests += 1;
        break;
    }
    for (const step of test.steps) {
      summary.totalViolations += step.violations.length;
    }
  }

  return summary;
}

export async function generateReport(options: GenerateReportOptions): Promise<GeneratedReport> {
  const imageFormat = options.imageFormat ?? 'webp';
  const imageQuality = options.imageQuality ?? DEFAULT_IMAGE_QUALITY;
  const maxHtmlBytes = options.maxHtmlBytes ?? DEFAULT_MAX_HTML_BYTES;
  const maxVideoBytes = options.maxVideoBytes ?? DEFAULT_MAX_VIDEO_BYTES;

  await mkdir(options.outputDir, { recursive: true });

  const imageStore = createImageStore({ format: imageFormat, quality: imageQuality });
  const warnings: string[] = [];
  const videoAttachments: string[] = [];
  const attachedVideoNames: string[] = [];
  const oversizedVideos: string[] = [];
  const oversizedVideoEntries: Array<{ fileName: string; sizeBytes: number }> = [];
  const seenVideoPaths = new Set<string>();
  const testViews: ReportTestView[] = [];

  for (const test of options.run.tests) {
    let videoView: ReportVideoView | undefined;

    if (test.videoPath !== undefined) {
      const fileName = basename(test.videoPath);
      try {
        const videoStats = await stat(test.videoPath);
        const isOversized = videoStats.size > maxVideoBytes;
        videoView = {
          fileName,
          sizeBytes: videoStats.size,
          oversized: isOversized,
          missing: false,
        };

        if (!seenVideoPaths.has(test.videoPath)) {
          seenVideoPaths.add(test.videoPath);
          if (isOversized) {
            oversizedVideos.push(test.videoPath);
            oversizedVideoEntries.push({ fileName, sizeBytes: videoStats.size });
            warnings.push(
              `El vídeo "${fileName}" (${formatMiB(videoStats.size)}) supera el límite de ${formatMiB(maxVideoBytes)} para adjuntos de GitHub PR Artifacts.`,
            );
          } else {
            videoAttachments.push(test.videoPath);
            attachedVideoNames.push(fileName);
          }
        }
      } catch (error) {
        const reason = error instanceof Error ? error.message : 'Error de acceso desconocido';
        videoView = {
          fileName,
          oversized: false,
          missing: true,
        };
        warnings.push(`No se encontró el vídeo "${fileName}": ${reason}.`);
      }
    }

    const stepViews: ReportStepView[] = [];
    for (const step of test.steps) {
      let beforeAssetId: string | undefined;
      let afterAssetId: string | undefined;

      if (step.beforeScreenshotPath !== undefined) {
        const result = await imageStore.register(step.beforeScreenshotPath);
        if (result.ok) {
          beforeAssetId = result.assetId;
        } else {
          warnings.push(result.warning);
        }
      }

      if (step.afterScreenshotPath !== undefined) {
        const result = await imageStore.register(step.afterScreenshotPath);
        if (result.ok) {
          afterAssetId = result.assetId;
        } else {
          warnings.push(result.warning);
        }
      }

      stepViews.push({
        stepId: step.stepId,
        label: step.label,
        status: step.status,
        durationMs: step.durationMs,
        beforeAssetId,
        afterAssetId,
        errorMessage: step.errorMessage,
        violations: step.violations,
      });
    }

    testViews.push({
      testId: test.testId,
      name: test.name,
      status: test.status,
      durationMs: test.durationMs,
      video: videoView,
      steps: stepViews,
    });
  }

  const baseModel: ReportViewModel = {
    runId: options.run.runId,
    planId: options.run.planId,
    planName: options.run.planName,
    ...(options.baseUrl !== undefined ? { baseUrl: options.baseUrl } : {}),
    startedAt: options.run.startedAt,
    finishedAt: options.run.finishedAt,
    status: options.run.status,
    imageFormatLabel: buildImageFormatLabel(imageFormat, imageQuality),
    summary: computeSummary(testViews),
    warnings,
    assets: imageStore.toAssetMap(),
    tests: testViews,
  };

  let agentMarkdown = renderAgentMarkdownSummary({
    model: baseModel,
    attachedVideoNames,
    oversizedVideos: oversizedVideoEntries,
  });
  let html = renderHtmlReport(baseModel, { agentMarkdown });
  let htmlBytes = Buffer.byteLength(html, 'utf8');
  const exceedsHtmlLimit = htmlBytes > maxHtmlBytes;

  if (exceedsHtmlLimit) {
    warnings.push(
      `El informe "artifact.html" (${formatMiB(htmlBytes)}) supera el límite de ${formatMiB(maxHtmlBytes)} para GitHub PR Artifacts.`,
    );
    const updatedModel: ReportViewModel = {
      ...baseModel,
      warnings,
    };
    agentMarkdown = renderAgentMarkdownSummary({
      model: updatedModel,
      attachedVideoNames,
      oversizedVideos: oversizedVideoEntries,
    });
    html = renderHtmlReport(updatedModel, { agentMarkdown });
    htmlBytes = Buffer.byteLength(html, 'utf8');
  }

  const markdown = renderMarkdownReport({
    model: {
      ...baseModel,
      warnings,
    },
    attachedVideoNames,
    oversizedVideos: oversizedVideoEntries,
    htmlBytes,
    maxHtmlBytes,
    maxVideoBytes,
    exceedsHtmlLimit,
  });

  const htmlPath = join(options.outputDir, 'artifact.html');
  const markdownPath = join(options.outputDir, 'artifact.md');
  const agentMarkdownPath = join(options.outputDir, 'agent-summary.md');

  await writeFile(htmlPath, html, 'utf8');
  await writeFile(markdownPath, markdown, 'utf8');
  await writeFile(agentMarkdownPath, agentMarkdown, 'utf8');

  return {
    htmlPath,
    markdownPath,
    agentMarkdownPath,
    videoAttachments,
    htmlBytes,
    warnings,
    exceedsHtmlLimit,
    oversizedVideos,
  };
}
