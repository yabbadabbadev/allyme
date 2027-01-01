import type { ReportViewModel } from './htmlTemplate.ts';
import {
  formatDurationMs,
  formatImpactEs,
  formatMiB,
  formatRunStatusEs,
  formatTestStatusEs,
  formatWcagTag,
} from './htmlTemplate.ts';

export interface MarkdownReportInput {
  model: ReportViewModel;
  attachedVideoNames: string[];
  oversizedVideos: Array<{ fileName: string; sizeBytes: number }>;
  htmlBytes: number;
  maxHtmlBytes: number;
  maxVideoBytes: number;
  exceedsHtmlLimit: boolean;
}

function escapeMarkdownCell(value: string): string {
  return value.replaceAll('\\', '\\\\').replaceAll('|', '\\|').replaceAll(/\r?\n/g, ' ');
}

export function renderMarkdownReport(input: MarkdownReportInput): string {
  const { model } = input;
  const lines: string[] = [];

  lines.push(`# Informe de accesibilidad: ${model.planName}`);
  lines.push('');
  lines.push(`- **Estado:** ${formatRunStatusEs(model.status)}`);
  lines.push(`- **Ejecución:** \`${model.runId}\``);
  lines.push(`- **Plan:** \`${model.planId}\``);
  lines.push(`- **Inicio:** ${model.startedAt}`);
  if (model.finishedAt !== undefined) {
    lines.push(`- **Fin:** ${model.finishedAt}`);
  }
  lines.push(
    `- **Resumen:** ${model.summary.passedTests} pasados, ${model.summary.failedTests} fallidos, ${model.summary.stoppedTests} detenidos (${model.summary.totalTests} totales) · ${model.summary.totalViolations} violaciones WCAG`,
  );
  lines.push(
    `- **Tamaño de \`artifact.html\`:** ${formatMiB(input.htmlBytes)} (límite: ${formatMiB(input.maxHtmlBytes)})${input.exceedsHtmlLimit ? ' ⚠️ Supera el límite' : ''}`,
  );
  lines.push('');

  if (model.warnings.length > 0) {
    lines.push('## Avisos');
    lines.push('');
    for (const warning of model.warnings) {
      lines.push(`- ⚠️ ${warning}`);
    }
    lines.push('');
  }

  lines.push('## Resumen de tests');
  lines.push('');

  if (model.tests.length === 0) {
    lines.push('No se ejecutaron tests en este plan.');
  } else {
    lines.push('| Test | Estado | Duración | Pasos | Violaciones | Vídeo |');
    lines.push('| --- | --- | --- | --- | --- | --- |');
    for (const test of model.tests) {
      const violationCount = test.steps.reduce((acc, step) => acc + step.violations.length, 0);
      let videoCell = '—';
      if (test.video !== undefined) {
        if (test.video.missing) {
          videoCell = `No encontrado (\`${escapeMarkdownCell(test.video.fileName)}\`)`;
        } else if (test.video.oversized) {
          const sizeLabel =
            test.video.sizeBytes !== undefined ? ` (${formatMiB(test.video.sizeBytes)})` : '';
          videoCell = `Excede ${formatMiB(input.maxVideoBytes)}${sizeLabel}: \`${escapeMarkdownCell(test.video.fileName)}\``;
        } else {
          videoCell = `\`${escapeMarkdownCell(test.video.fileName)}\``;
        }
      }

      lines.push(
        `| ${escapeMarkdownCell(test.name)} | ${formatTestStatusEs(test.status)} | ${formatDurationMs(test.durationMs)} | ${test.steps.length} | ${violationCount} | ${videoCell} |`,
      );
    }
  }
  lines.push('');

  lines.push('## Vídeos adjuntos');
  lines.push('');
  if (input.attachedVideoNames.length === 0) {
    lines.push('No hay vídeos adjuntos dentro del límite permitido.');
  } else {
    for (const fileName of input.attachedVideoNames) {
      lines.push(`- \`${fileName}\` ([ver vídeo](./${encodeURIComponent(fileName)}))`);
    }
  }
  lines.push('');

  if (input.oversizedVideos.length > 0) {
    lines.push('### Vídeos omitidos por tamaño');
    lines.push('');
    lines.push(
      `Los siguientes vídeos superan el límite de ${formatMiB(input.maxVideoBytes)} por adjunto en GitHub PR Artifacts y no se han incluido en \`videoAttachments\`:`,
    );
    lines.push('');
    for (const entry of input.oversizedVideos) {
      lines.push(`- \`${entry.fileName}\` (${formatMiB(entry.sizeBytes)})`);
    }
    lines.push('');
  }

  const testsWithViolations = model.tests.filter((test) =>
    test.steps.some((step) => step.violations.length > 0),
  );
  if (testsWithViolations.length > 0) {
    lines.push('## Violaciones WCAG detectadas');
    lines.push('');
    for (const test of testsWithViolations) {
      lines.push(`### ${test.name}`);
      lines.push('');
      for (const step of test.steps) {
        for (const violation of step.violations) {
          const tags = violation.wcagTags.map(formatWcagTag).join(', ');
          lines.push(
            `- **${formatImpactEs(violation.impact)}** — \`${violation.id}\`: ${violation.help}`,
          );
          lines.push(`  - Paso: ${step.label}`);
          lines.push(`  - Selector: \`${violation.selector}\``);
          if (tags.length > 0) {
            lines.push(`  - Criterios: ${tags}`);
          }
          lines.push(`  - Detalle: ${violation.description}`);
        }
      }
      lines.push('');
    }
  }

  lines.push('---');
  lines.push('');
  lines.push('Consulta el informe visual interactivo completo en `artifact.html`.');
  lines.push('');

  return lines.join('\n');
}
